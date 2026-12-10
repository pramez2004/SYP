"""Eligibility and inventory operations shared by order fulfillment endpoints."""

from collections import Counter
import re
from dataclasses import dataclass

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db.models import Q
from rest_framework.exceptions import APIException, NotFound, PermissionDenied, ValidationError

from apps.marketplace.models import Product
from .models import Checkout, Order, OrderItem, PaymentReconciliationReceipt, PaymentTransaction
from .payments import PaymentGatewayError, interpret_esewa_status, interpret_khalti_lookup


CONFIRM = 'confirm'
PACK = 'pack'
CANCEL = 'cancel'
ASSIGN_RIDER = 'assign_rider'
PICKUP = 'pickup'
DELIVER = 'deliver'
COMPLETE_PICKUP = 'complete_pickup'

RECONCILIATION_REQUIRED = 'reconciliation_required'
PAYMENT_PENDING = 'payment_pending'
REVIEW_REQUIRED = 'review_required'
PAYMENT_LOCKED = 'payment_locked'
PAYMENT_INITIALIZATION_HOLD = 'payment_initialization_uncertain'

HOLD_MESSAGES = {
    RECONCILIATION_REQUIRED: 'This order is on hold for payment reconciliation.',
    PAYMENT_PENDING: 'Verified payment is required before this order can proceed.',
    REVIEW_REQUIRED: 'This order requires review. Please contact support.',
    PAYMENT_LOCKED: 'An order with recorded payment cannot be cancelled here.',
    PAYMENT_INITIALIZATION_HOLD: 'Payment setup is unresolved. Please check its status or contact support.',
}


class OrderConflict(APIException):
    status_code = 409

    def __init__(self, reason=REVIEW_REQUIRED):
        super().__init__({'code': reason, 'detail': HOLD_MESSAGES[reason]})


def is_cod(order):
    return order.payment_method in {Order.PaymentMethod.COD, 'cash_on_delivery'}


def valid_pin(pin):
    return isinstance(pin, str) and re.fullmatch(r'[0-9]{4}', pin) is not None


def recorded_completion(tx):
    if tx.status != PaymentTransaction.Status.COMPLETED:
        return None
    evidence = tx.raw_response
    if not isinstance(evidence, dict):
        return None
    canonical = 'provider_reference' in evidence
    try:
        if tx.gateway == PaymentTransaction.Gateway.KHALTI:
            data = {
                'pidx': evidence.get('provider_payment_id'), 'status': evidence.get('status'),
                'transaction_id': evidence.get('provider_reference'), 'total_amount': evidence.get('total_amount_paisa'),
            } if canonical else evidence
            prior = interpret_khalti_lookup(tx.pidx, data)
        elif tx.gateway == PaymentTransaction.Gateway.ESEWA:
            data = {
                'transaction_uuid': evidence.get('provider_payment_id'), 'status': evidence.get('status'),
                'ref_id': evidence.get('provider_reference'), 'total_amount': evidence.get('amount'),
                'product_code': evidence.get('product_code'),
            } if canonical else evidence
            prior = interpret_esewa_status(tx, data, settings.ESEWA_PRODUCT_CODE)
        else:
            return None
    except PaymentGatewayError:
        return None
    if prior.amount == tx.amount and prior.evidence.get('provider_reference') == tx.gateway_ref_id:
        return prior
    return None



def _attempt_ids(order_id):
    return list(
        PaymentTransaction.objects.filter(orders=order_id)
        .order_by('pk').values_list('pk', flat=True)
    )


def wallet_matches_checkout(attempt, orders):
    """Preserve historical allocation while requiring new attempts to match their purchase parent."""
    if attempt.checkout_id is None:
        return all(order.checkout_id is None for order in orders)
    if not Checkout.objects.filter(
        pk=attempt.checkout_id, cart__customer_id=attempt.user_id, disposition=Checkout.Disposition.COMMITTED,
    ).exists():
        return False
    ids = {order.pk for order in orders}
    parent_ids = set(Order.objects.filter(checkout_id=attempt.checkout_id).values_list('pk', flat=True))
    return ids == parent_ids and PaymentTransaction.orders.through.objects.filter(order_id__in=ids).count() == len(ids)


def initiation_on_hold(attempt):
    return attempt.initiation_state in {
        PaymentTransaction.InitiationState.DISPATCHING, PaymentTransaction.InitiationState.UNCERTAIN,
    }


def _is_whole_checkout(attempt, orders):
    if not orders or attempt.amount <= 0 or sum(order.total for order in orders) != attempt.amount:
        return False
    if any(
        order.customer_id != attempt.user_id or order.payment_method != attempt.gateway
        for order in orders
    ):
        return False
    if attempt.checkout_id is not None or any(order.checkout_id is not None for order in orders):
        return wallet_matches_checkout(attempt, orders)

    # Historical allocation still rejects any linked order allocated by a second attempt.
    membership = PaymentTransaction.orders.through.objects.filter(
        order_id__in=[order.pk for order in orders]
    ).count()
    return membership == len(orders)


def _wallet_holds(attempts, orders):
    if any(receipt_exists(attempt.pk) for attempt in attempts):
        return RECONCILIATION_REQUIRED, RECONCILIATION_REQUIRED
    if any(initiation_on_hold(attempt) for attempt in attempts):
        return PAYMENT_INITIALIZATION_HOLD, PAYMENT_INITIALIZATION_HOLD
    if len(attempts) != 1 or not _is_whole_checkout(attempts[0], orders):
        return REVIEW_REQUIRED, REVIEW_REQUIRED
    attempt = attempts[0]
    if attempt.status == PaymentTransaction.Status.COMPLETED:
        allocated = recorded_completion(attempt) is not None and all(
            order.payment_status == Order.PaymentStatus.PAID and order.is_paid
            and order.status != Order.Status.CANCELLED
            for order in orders
        )
        return (None if allocated else REVIEW_REQUIRED), PAYMENT_LOCKED
    if (
        attempt.status in {PaymentTransaction.Status.INITIATED, PaymentTransaction.Status.FAILED}
        and not attempt.gateway_ref_id
        and all(
            not order.is_paid and order.payment_status in {Order.PaymentStatus.PENDING, Order.PaymentStatus.FAILED}
            for order in orders
        )
    ):
        return PAYMENT_PENDING, None
    return REVIEW_REQUIRED, REVIEW_REQUIRED


def receipt_exists(attempt_id):
    return PaymentReconciliationReceipt.objects.filter(
        payment_id=attempt_id, status=PaymentReconciliationReceipt.Status.PENDING,
    ).exists()


def payment_holds(order, attempts, orders):
    if is_cod(order) and not attempts:
        return (None, None) if not order.is_paid and order.payment_status == Order.PaymentStatus.PENDING else (
            REVIEW_REQUIRED, REVIEW_REQUIRED,
        )
    return _wallet_holds(attempts, orders)


def active_reservations(items):
    return bool(items) and all(
        item.reservation_state == OrderItem.ReservationState.RESERVED
        and item.product_id and item.quantity > 0
        for item in items
    )


def _valid_rider_assignment(order, rider):
    return bool(
        rider and rider.pk == order.delivery_partner_id and rider.pk != order.customer_id and rider.role == 'delivery'
        and rider.is_active and order.assigned_at and valid_pin(order.delivery_otp)
    )


def delivery_handoff_eligible(order, rider):
    return bool(
        order.fulfillment_type == Order.FulfillmentType.DELIVERY
        and order.status == Order.Status.OUT_FOR_DELIVERY and not order.delivered_at
        and _valid_rider_assignment(order, rider)
        and order.picked_up_at and order.assigned_at <= order.picked_up_at
    )


def _eligible_state_actions(order, user):
    owner = user.role == 'seller' and order.shop.owner_id == user.pk
    dispatcher = owner or user.role == 'admin' or user.is_staff
    actions = []
    if order.delivered_at:
        return []
    if order.status == Order.Status.PLACED:
        if owner:
            actions.append(CONFIRM)
        if (owner or order.customer_id == user.pk) and not (order.delivery_partner_id or order.picked_up_at):
            actions.append(CANCEL)
    elif order.status == Order.Status.CONFIRMED and owner:
        actions.append(PACK)
        if not (order.delivery_partner_id or order.picked_up_at):
            actions.append(CANCEL)
    if order.fulfillment_type == Order.FulfillmentType.DELIVERY:
        if order.status == Order.Status.PACKED and dispatcher and not order.picked_up_at:
            actions.append(ASSIGN_RIDER)
        if order.delivery_partner_id == user.pk:
            if (
                order.status == Order.Status.PACKED and not order.picked_up_at
                and _valid_rider_assignment(order, order.delivery_partner)
            ):
                actions.append(PICKUP)
            if delivery_handoff_eligible(order, order.delivery_partner):
                actions.append(DELIVER)
    elif (
        owner and order.fulfillment_type == Order.FulfillmentType.PICKUP
        and order.status in {Order.Status.PACKED, Order.Status.OUT_FOR_DELIVERY}
        and not (order.delivery_partner_id or order.assigned_at or order.picked_up_at or order.delivery_otp)
    ):
        actions.append(COMPLETE_PICKUP)
    return actions


def read_actions(order, user):
    if (
        user is None or not user.is_authenticated or not user.is_active
        or order.status in {Order.Status.DELIVERED, Order.Status.CANCELLED}
    ):
        return [], None

    related = user.pk in {order.customer_id, order.shop.owner_id, order.delivery_partner_id}
    if not (related or user.role == 'admin' or user.is_staff):
        return [], None

    attempts = list(order.payment_transactions.all())
    orders = list(attempts[0].orders.all()) if len(attempts) == 1 else []
    fulfillment_hold, cancel_hold = payment_holds(order, attempts, orders)
    if fulfillment_hold == RECONCILIATION_REQUIRED:
        return [], RECONCILIATION_REQUIRED
    if not active_reservations(list(order.items.all())):
        return [], REVIEW_REQUIRED
    if (
        order.fulfillment_type == Order.FulfillmentType.DELIVERY
        and order.status == Order.Status.OUT_FOR_DELIVERY
        and not delivery_handoff_eligible(order, order.delivery_partner)
    ):
        return [], REVIEW_REQUIRED

    candidates = _eligible_state_actions(order, user)
    allowed = [action for action in candidates if not (cancel_hold if action == CANCEL else fulfillment_hold)]
    return allowed, fulfillment_hold


@dataclass
class LockedCheckout:
    order: Order
    attempts: list
    linked_orders: list

    def require(self, action, actor, *, seller_cancel=False):
        actor = get_user_model().objects.filter(pk=actor.pk, is_active=True).first()
        if actor is None:
            raise PermissionDenied('An active account is required.')
        owns_shop = actor.role == 'seller' and self.order.shop.owner_id == actor.pk
        if (action in {CONFIRM, PACK, COMPLETE_PICKUP} or seller_cancel) and not owns_shop:
            raise PermissionDenied('Only the shop owner can manage this order.')
        if action == CANCEL and not (owns_shop if seller_cancel else actor.pk == self.order.customer_id):
            raise PermissionDenied('You cannot cancel this order.')
        if action == ASSIGN_RIDER and not (
            owns_shop or actor.role == 'admin' or actor.is_staff
        ):
            raise PermissionDenied('Only the shop owner or an admin can assign a delivery partner.')
        if action in {PICKUP, DELIVER} and (
            actor.role != 'delivery' or actor.pk != self.order.delivery_partner_id or actor.pk == self.order.customer_id
        ):
            raise PermissionDenied('You are not assigned to this order.')

        eligible = _eligible_state_actions(self.order, actor)
        if action not in eligible:
            if (
                action in {PICKUP, DELIVER} and self.order.status == {
                    PICKUP: Order.Status.PACKED, DELIVER: Order.Status.OUT_FOR_DELIVERY,
                }[action] and self.order.fulfillment_type == Order.FulfillmentType.DELIVERY
            ):
                raise OrderConflict()
            raise ValidationError({'detail': 'This action is not available at the current order stage.'})

        fulfillment_hold, cancel_hold = payment_holds(self.order, self.attempts, self.linked_orders)
        hold = cancel_hold if action == CANCEL else fulfillment_hold
        if hold:
            raise OrderConflict(hold)
        return lock_reservations([self.order])


def lock_checkout(order_id):
    """Lock existing attempts and their orders in ID order. Caller owns the atomic block."""
    attempt_ids = _attempt_ids(order_id)
    attempts = list(PaymentTransaction.objects.select_for_update().filter(pk__in=attempt_ids).order_by('pk'))
    orders = Order.objects.filter(Q(pk=order_id) | Q(payment_transactions__in=attempts)).values('pk')
    locked = list(
        Order.objects.filter(pk__in=orders).select_for_update(of=('self',))
        .select_related('shop', 'delivery_partner').order_by('pk')
    )
    order = next((candidate for candidate in locked if candidate.pk == order_id), None)
    if order is None:
        raise NotFound('Order not found.')
    if _attempt_ids(order_id) != attempt_ids:
        raise OrderConflict()
    return LockedCheckout(order, attempts, locked)


def lock_reservations(orders):
    order_ids = [order.pk for order in orders]
    items = list(OrderItem.objects.select_for_update().filter(order_id__in=order_ids).order_by('pk'))
    if {item.order_id for item in items} != set(order_ids) or (order_ids and not active_reservations(items)):
        raise OrderConflict()
    return items


def release_stock(items):
    quantities = Counter()
    for line in items:
        quantities[line.product_id] += line.quantity
    products = list(Product.objects.select_for_update().filter(pk__in=quantities).order_by('pk'))
    if len(products) != len(quantities):
        raise OrderConflict()
    for product in products:
        product.stock += quantities[product.pk]
        product.save(update_fields=['stock'])
    record_reservation_state(items, OrderItem.ReservationState.RELEASED)


def record_reservation_state(items, state):
    OrderItem.objects.filter(pk__in=[line.pk for line in items]).update(reservation_state=state)
