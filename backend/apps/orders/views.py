import hmac
import logging
import secrets
from datetime import timedelta
from decimal import Decimal
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import Case, Count, IntegerField, Q, Sum, When
from django.db.models.functions import Coalesce
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.utils.html import escape
from django.views.decorators.cache import never_cache
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

security_logger = logging.getLogger('security')

from apps.authentication.models import DeliveryPartnerProfile
from apps.authentication.permissions import IsAdminUser, IsDeliveryPartner, IsSeller
from apps.festivals.models import Festival
from apps.marketplace.models import Product, Shop
from apps.pandits.models import PanditBooking, PanditProfile
from .models import (
    KHALTI_PIDX_CONSTRAINT,
    KHALTI_REFERENCE_CONSTRAINT,
    CartItem,
    Order,
    OrderItem,
    OrderTrackingEvent,
    PaymentReconciliationReceipt,
    PaymentTransaction,
)
from .payments import (
    KHALTI_SESSION_KEY,
    PaymentConfigurationError,
    PaymentGatewayError,
    build_esewa_form_fields,
    check_esewa_status,
    decode_esewa_callback_data,
    format_esewa_amount,
    generate_transaction_uuid,
    get_public_base_url,
    initiate_khalti_payment,
    interpret_esewa_status,
    interpret_khalti_lookup,
    khalti_lookup_allows_resume,
    khalti_session_url,
    lookup_khalti_payment,
    valid_provider_identifier,
    verify_esewa_callback_signature,
)
from .serializers import (
    OrderListSerializer,
    OrderDetailSerializer,
    OrderTrackingEventSerializer,
    CartItemSerializer,
    CartItemCreateSerializer,
    CartItemUpdateSerializer,
    CheckoutSerializer,
    DeliveryPartnerListSerializer,
    RiderProfileSerializer,
    RiderAvailabilityUpdateSerializer,
    RiderOrderSerializer,
    RiderGPSUpdateSerializer,
    RiderLocationUpdateSerializer,
    RiderDeliverSerializer,
    build_delivery_partner_summary,
    build_shop_location,
)


SELLER_ALLOWED_TRANSITIONS = {
    Order.Status.PLACED: [Order.Status.CONFIRMED, Order.Status.CANCELLED],
    Order.Status.CONFIRMED: [Order.Status.PACKED, Order.Status.CANCELLED],
    Order.Status.PACKED: [Order.Status.OUT_FOR_DELIVERY],
    Order.Status.OUT_FOR_DELIVERY: [Order.Status.DELIVERED],
    Order.Status.DELIVERED: [],
    Order.Status.CANCELLED: [],
}

STATUS_EVENT_METADATA = {
    Order.Status.CONFIRMED: (
        OrderTrackingEvent.EventType.CONFIRMED,
        'Order Confirmed',
        'Seller confirmed your order and is preparing items.',
    ),
    Order.Status.PACKED: (
        OrderTrackingEvent.EventType.PACKED,
        'Order Packed',
        'Order is packed and ready for dispatch.',
    ),
    Order.Status.OUT_FOR_DELIVERY: (
        OrderTrackingEvent.EventType.OUT_FOR_DELIVERY,
        'Out for Delivery',
        'Order is on the way to the customer.',
    ),
    Order.Status.DELIVERED: (
        OrderTrackingEvent.EventType.DELIVERED,
        'Delivered',
        'Order has been delivered successfully.',
    ),
    Order.Status.CANCELLED: (
        OrderTrackingEvent.EventType.CANCELLED,
        'Order Cancelled',
        'Order was cancelled.',
    ),
}


def create_tracking_event(
    order,
    event_type,
    title,
    description='',
    actor=None,
    latitude=None,
    longitude=None,
):
    """Append an OrderTrackingEvent to the order's chronological timeline."""
    return OrderTrackingEvent.objects.create(
        order=order,
        event_type=event_type,
        title=title,
        description=description,
        actor=actor,
        latitude=latitude,
        longitude=longitude,
    )


def restore_order_stock(order):
    """
    Lock referenced products inside an active transaction (ordered by id to
    prevent deadlocks) and restore stock for every line item.
    """
    items = list(order.items.all())
    product_ids = sorted({item.product_id for item in items if item.product_id})
    if not product_ids:
        return

    locked_products = {
        p.id: p
        for p in Product.objects.select_for_update()
        .filter(id__in=product_ids)
        .order_by('id')
    }
    for item in items:
        product = locked_products.get(item.product_id)
        if product is not None:
            product.stock += item.quantity
            product.save(update_fields=['stock'])


class PaymentConflict(Exception):
    """A verification cannot be applied to the current checkout binding or history."""


class PaymentReconciliationRequired(Exception):
    """The provider receipt is recorded separately from order settlement."""


class PaymentCallbackAmountMismatch(Exception):
    """A signed callback differs from the checkout without authoritative evidence of discrepant funds."""


RECONCILIATION_MESSAGE = (
    'Your payment was received and requires reconciliation. '
    'Please do not pay again. Contact Chaad Baad support for assistance.'
)
ESEWA_BRIDGE_KEY = 'esewa_bridge'


def _payment_reconciliation_response():
    return Response(
        {'code': 'payment_reconciliation_required', 'detail': RECONCILIATION_MESSAGE},
        status=status.HTTP_409_CONFLICT,
    )


def _is_khalti_identity_collision(error):
    constraint = getattr(getattr(error.__cause__, 'diag', None), 'constraint_name', None)
    return constraint in {KHALTI_PIDX_CONSTRAINT, KHALTI_REFERENCE_CONSTRAINT} or str(error) in {
        'UNIQUE constraint failed: orders_paymenttransaction.pidx',
        'UNIQUE constraint failed: orders_paymenttransaction.gateway_ref_id',
    }


def _payment_orders(tx):
    return Order.objects.filter(payment_transactions=tx).order_by('id')


def _payment_binding(tx):
    return tx.transaction_uuid, tx.gateway, tx.pidx, tx.amount, tx.user_id


def _order_bindings(orders):
    return [(order.pk, order.customer_id, order.payment_method, order.total) for order in orders]


def _unpaid_wallet_allocation(tx, orders):
    return (
        tx.status == PaymentTransaction.Status.INITIATED and not tx.gateway_ref_id
        and bool(orders) and tx.amount > 0 and sum(order.total for order in orders) == tx.amount
        and all(
            order.customer_id == tx.user_id and order.payment_method == tx.gateway
            and order.status in {Order.Status.PLACED, Order.Status.CONFIRMED, Order.Status.PACKED, Order.Status.OUT_FOR_DELIVERY}
            and order.payment_status == Order.PaymentStatus.PENDING and not order.is_paid
            for order in orders
        )
    )


def _operational_field(tx, key):
    return tx.raw_response.get(key) if isinstance(tx.raw_response, dict) else None


def _record_wallet_receipt(tx, orders, observation, reason, verified_at, checkout_canceled):
    evidence = observation.evidence
    reference = evidence['provider_reference']
    if tx.status != PaymentTransaction.Status.COMPLETED:
        tx.gateway_ref_id = reference
        tx.save(update_fields=['gateway_ref_id', 'updated_at'])
    return PaymentReconciliationReceipt.objects.create(
        payment=tx,
        gateway=tx.gateway,
        provider_payment_id=evidence['provider_payment_id'],
        provider_reference=reference,
        expected_amount=tx.amount,
        received_amount=observation.amount,
        verified_at=verified_at,
        reason=reason,
        order_snapshot=[
            {
                'id': order.id, 'total': str(order.total), 'status': order.status,
                'payment_status': order.payment_status, 'is_paid': order.is_paid,
            }
            for order in orders
        ],
        verification_evidence={
            **evidence, 'checkout_canceled': checkout_canceled, 'prior_payment_status': tx.status,
        },
    )


def _recorded_completion(tx):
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


def _apply_wallet_observation(attempt, allocations, observation, verified_at):
    """Lock attempt then orders in ID order, after provider I/O has finished."""
    try:
        with transaction.atomic():
            tx = PaymentTransaction.objects.select_for_update().get(pk=attempt.pk)
            if _payment_binding(tx) != _payment_binding(attempt):
                raise PaymentConflict('The payment details changed during verification. Please verify again.')
            orders = list(_payment_orders(tx).select_for_update(of=('self',)))
            current = _order_bindings(orders)
            if (
                not orders or tx.amount <= 0 or current != allocations
                or sum(o.total for o in orders) != tx.amount
                or not all(o.customer_id == tx.user_id and o.payment_method == tx.gateway for o in orders)
            ):
                raise PaymentConflict('The checkout allocation could not be verified. Please contact support.')

            receipt = PaymentReconciliationReceipt.objects.filter(payment=tx).first()
            if receipt is not None:
                if observation.amount is not None and any(
                    receipt.verification_evidence.get(key) != value
                    for key, value in observation.evidence.items()
                ):
                    raise PaymentConflict('The current provider response conflicts with a recorded receipt. Please contact support.')
                return tx, receipt

            if observation.amount is None:
                if tx.status == PaymentTransaction.Status.COMPLETED:
                    raise PaymentConflict('The current provider status conflicts with payment history. Please contact support.')
                if observation.failed and tx.status == PaymentTransaction.Status.INITIATED:
                    tx.status = PaymentTransaction.Status.FAILED
                    tx.raw_response = observation.evidence
                    tx.save(update_fields=['status', 'raw_response', 'updated_at'])
                return tx, None

            reference = observation.evidence['provider_reference']
            has_reference = bool(tx.gateway_ref_id) and not tx.gateway_ref_id.isspace()
            if has_reference and tx.gateway_ref_id != reference:
                raise PaymentConflict('The current provider reference conflicts with payment history. Please contact support.')
            checkout_canceled = tx.status == PaymentTransaction.Status.CANCELED or any(
                order.status == Order.Status.CANCELLED for order in orders
            )
            mismatch = observation.amount != tx.amount
            reason = None
            if tx.status == PaymentTransaction.Status.COMPLETED:
                if not has_reference or not all(
                    order.is_paid and order.payment_status == Order.PaymentStatus.PAID for order in orders
                ):
                    raise PaymentConflict('The recorded checkout could not be verified. Please contact support.')
                if not mismatch:
                    return tx, None
                reason = PaymentReconciliationReceipt.Reason.AMOUNT_MISMATCH_AFTER_SETTLEMENT
            elif mismatch:
                reason = PaymentReconciliationReceipt.Reason.AMOUNT_MISMATCH
            elif checkout_canceled:
                reason = PaymentReconciliationReceipt.Reason.CANCELED_CHECKOUT

            if reason:
                return tx, _record_wallet_receipt(tx, orders, observation, reason, verified_at, checkout_canceled)
            if any(order.is_paid or order.payment_status != Order.PaymentStatus.PENDING for order in orders):
                raise PaymentConflict('The existing order payment state could not be verified. Please contact support.')

            tx.status = PaymentTransaction.Status.COMPLETED
            tx.gateway_ref_id = reference
            tx.raw_response = observation.evidence
            tx.save(update_fields=['status', 'gateway_ref_id', 'raw_response', 'updated_at'])
            for order in orders:
                order.payment_status = Order.PaymentStatus.PAID
                order.is_paid = True
                order.save(update_fields=['payment_status', 'is_paid', 'updated_at'])
            return tx, None
    except PaymentTransaction.DoesNotExist:
        raise PaymentConflict('The payment is no longer available for verification.') from None
    except IntegrityError as exc:
        if not _is_khalti_identity_collision(exc):
            raise
        raise PaymentConflict('The provider identity is already associated with another payment.') from None


def verify_wallet_payment(tx, *, callback_amount_mismatch=False):
    allocations = list(_payment_orders(tx).values_list('id', 'customer_id', 'payment_method', 'total'))
    if tx.gateway == PaymentTransaction.Gateway.KHALTI:
        observation = interpret_khalti_lookup(tx.pidx, lookup_khalti_payment(tx.pidx))
    elif tx.gateway == PaymentTransaction.Gateway.ESEWA:
        product_code = settings.ESEWA_PRODUCT_CODE
        data = check_esewa_status(tx, product_code=product_code)
        observation = interpret_esewa_status(tx, data, product_code)
    else:
        raise PaymentConflict('The checkout gateway could not be verified. Please contact support.')
    if callback_amount_mismatch and (observation.amount is None or observation.amount == tx.amount):
        raise PaymentCallbackAmountMismatch
    tx, receipt = _apply_wallet_observation(tx, allocations, observation, timezone.now())
    if receipt is not None:
        raise PaymentReconciliationRequired(RECONCILIATION_MESSAGE)
    return tx, observation


def cancel_payment_transaction(tx_id):
    """
    Atomically cancel an uncompleted PaymentTransaction, mark unpaid orders
    cancelled/failed, and restore product stock.
    """
    with transaction.atomic():
        tx = PaymentTransaction.objects.select_for_update().get(pk=tx_id)
        if PaymentReconciliationReceipt.objects.filter(payment=tx).exists():
            raise PaymentReconciliationRequired(RECONCILIATION_MESSAGE)
        if tx.status == PaymentTransaction.Status.COMPLETED:
            raise ValueError('Completed payment cannot be canceled.')

        orders = list(
            _payment_orders(tx).select_for_update(of=('self',)).prefetch_related('items')
        )

        if tx.status != PaymentTransaction.Status.CANCELED:
            for order in orders:
                if (
                    order.status != Order.Status.CANCELLED
                    and not order.is_paid
                    and order.payment_status != Order.PaymentStatus.PAID
                ):
                    order.status = Order.Status.CANCELLED
                    order.payment_status = Order.PaymentStatus.FAILED
                    order.save(update_fields=['status', 'payment_status', 'updated_at'])
                    restore_order_stock(order)
                    create_tracking_event(
                        order,
                        OrderTrackingEvent.EventType.CANCELLED,
                        'Order Cancelled',
                        'Unpaid payment session cancelled.',
                        actor=tx.user,
                    )

            tx.status = PaymentTransaction.Status.CANCELED
            tx.save(update_fields=['status', 'updated_at'])

    refreshed_orders = list(_payment_orders(tx).select_related('shop', 'customer').prefetch_related('items'))
    return tx, refreshed_orders


def _render_payment_html(title, heading, message, tone='info', detail_line='', auto_submit_form=None):
    """Render a minimal mobile-friendly HTML page for browser gateway handoff/callback."""
    accent_map = {
        'success': ('#15803D', '#DCFCE7'),
        'error': ('#B91C1C', '#FEE2E2'),
        'info': ('#A81C1C', '#FCE8E8'),
    }
    fg_color, bg_color = accent_map.get(tone, accent_map['info'])

    form_html = ''
    script_html = ''
    if auto_submit_form:
        action_url = escape(auto_submit_form['action'])
        inputs_html = '\n'.join(
            f'<input type="hidden" name="{escape(str(k))}" value="{escape(str(v))}" />'
            for k, v in auto_submit_form['fields'].items()
        )
        form_html = (
            f'<form id="esewa-pay-form" action="{action_url}" method="POST">'
            f'{inputs_html}'
            '<noscript><button type="submit" class="btn">Continue to eSewa</button></noscript>'
            '</form>'
        )
        script_html = (
            '<script>window.addEventListener("DOMContentLoaded",function(){'
            'var f=document.getElementById("esewa-pay-form");if(f){f.submit();}'
            '});</script>'
        )

    detail_html = (
        f'<p class="detail">{escape(detail_line)}</p>' if detail_line else ''
    )

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{escape(title)} — Chaad Baad</title>
  <style>
    body {{
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #FFF9F3;
      color: #261614;
      display: flex;
      min-height: 100vh;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
    }}
    .card {{
      width: 100%;
      max-width: 420px;
      background: #FFFFFF;
      border: 1px solid #EBD7C7;
      border-radius: 16px;
      padding: 24px;
      box-sizing: border-box;
      text-align: center;
    }}
    .badge {{
      display: inline-block;
      padding: 6px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
      color: {fg_color};
      background: {bg_color};
      margin-bottom: 14px;
    }}
    h1 {{
      font-size: 20px;
      margin: 0 0 10px 0;
    }}
    p {{
      font-size: 15px;
      line-height: 1.5;
      color: #5C433F;
      margin: 0 0 12px 0;
    }}
    .detail {{
      font-size: 13px;
      color: #7D645F;
      word-break: break-all;
    }}
    .btn {{
      margin-top: 12px;
      background: #A81C1C;
      color: #FFFFFF;
      border: 0;
      border-radius: 10px;
      padding: 12px 20px;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
    }}
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">Chaad Baad</div>
    <h1>{escape(heading)}</h1>
    <p>{escape(message)}</p>
    {detail_html}
    {form_html}
  </div>
  {script_html}
</body>
</html>"""
    return html


class CartViewSet(viewsets.GenericViewSet):
    """
    GET    /api/orders/cart/           — View cart items & computed totals
    POST   /api/orders/cart/           — Add / update cart item quantity
    PATCH  /api/orders/cart/{id}/      — Update cart item quantity
    DELETE /api/orders/cart/{id}/      — Remove item from cart
    DELETE /api/orders/cart/clear/     — Clear entire cart
    POST   /api/orders/cart/checkout/  — Atomic Cash-on-Delivery checkout
    """

    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = None

    def get_queryset(self):
        return (
            CartItem.objects.filter(user=self.request.user)
            .select_related('product', 'product__shop', 'product__category')
            .order_by('-added_at', 'id')
        )

    def list(self, request):
        """GET — list all cart items with computed line totals and cart total."""
        items = list(self.get_queryset())
        serializer = CartItemSerializer(items, many=True, context={'request': request})
        cart_total = sum((item.line_total for item in items), Decimal('0.00'))

        return Response({
            'items': serializer.data,
            'item_count': len(items),
            'cart_total': str(cart_total),
        })

    def create(self, request):
        """POST — add or update a cart item after stock and availability validation."""
        serializer = CartItemCreateSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        cart_item = serializer.save()
        return Response(
            CartItemSerializer(cart_item, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )

    def partial_update(self, request, pk=None):
        """PATCH — update quantity of an existing cart item owned by request.user."""
        try:
            cart_item = CartItem.objects.select_related('product', 'product__shop').get(
                pk=pk,
                user=request.user,
            )
        except CartItem.DoesNotExist:
            return Response(
                {'detail': 'Cart item not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = CartItemUpdateSerializer(
            data=request.data,
            context={'request': request, 'cart_item': cart_item},
        )
        serializer.is_valid(raise_exception=True)
        cart_item.quantity = serializer.validated_data['quantity']
        cart_item.save(update_fields=['quantity'])
        return Response(CartItemSerializer(cart_item, context={'request': request}).data)

    def update(self, request, pk=None):
        """PUT — update quantity of an existing cart item owned by request.user."""
        return self.partial_update(request, pk=pk)

    def destroy(self, request, pk=None):
        """DELETE — remove a specific cart item owned by request.user."""
        try:
            item = CartItem.objects.get(pk=pk, user=request.user)
            item.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except CartItem.DoesNotExist:
            return Response(
                {'detail': 'Cart item not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

    @action(detail=False, methods=['delete'])
    def clear(self, request):
        """DELETE /api/orders/cart/clear/ — Empty the current user's cart."""
        CartItem.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(
        detail=False,
        methods=['post'],
        throttle_classes=[ScopedRateThrottle],
        throttle_scope='payment_init',
    )
    def checkout(self, request):
        """
        POST /api/orders/cart/checkout/
        Convert cart items into per-shop order(s) inside an atomic transaction.
        Locks products ordered by ID, re-validates stock/availability/shop status/city,
        deducts stock, snapshots line items, and handles COD / eSewa / Khalti initiation.
        """
        serializer = CheckoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        delivery_city = serializer.validated_data['delivery_city']
        fulfillment_type = serializer.validated_data.get(
            'fulfillment_type', Order.FulfillmentType.DELIVERY
        )
        payment_method = serializer.validated_data.get(
            'payment_method', Order.PaymentMethod.COD
        )

        gateway_error_response = None
        tx = None
        khalti_data = None

        with transaction.atomic():
            cart_items = list(
                CartItem.objects.filter(user=request.user)
                .select_related('product', 'product__shop')
                .order_by('product_id', 'id')
            )
            if not cart_items:
                return Response(
                    {'detail': 'Your cart is empty.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            product_ids = sorted({item.product_id for item in cart_items})
            locked_products = {
                p.id: p
                for p in Product.objects.select_for_update()
                .select_related('shop')
                .filter(id__in=product_ids)
                .order_by('id')
            }

            for item in cart_items:
                product = locked_products.get(item.product_id)
                if not product:
                    return Response(
                        {'detail': f'Product "{item.product.name_en}" is no longer available.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                shop = product.shop
                if not shop.is_active or not shop.is_verified:
                    return Response(
                        {'detail': f'Shop "{shop.name}" is currently inactive or not verified.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if (
                    fulfillment_type == Order.FulfillmentType.DELIVERY
                    and delivery_city.lower() != shop.city.strip().lower()
                ):
                    return Response(
                        {
                            'detail': (
                                f'Delivery city "{delivery_city}" does not match '
                                f'shop city "{shop.city}" for shop "{shop.name}" '
                                f'(product "{product.name_en}").'
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if not product.is_available:
                    return Response(
                        {'detail': f'Product "{product.name_en}" is currently unavailable.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if item.quantity > product.stock:
                    return Response(
                        {
                            'detail': (
                                f'Insufficient stock for "{product.name_en}". '
                                f'Requested: {item.quantity}, available: {product.stock}.'
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            shops = {}
            for item in cart_items:
                product = locked_products[item.product_id]
                shop = product.shop
                if shop.id not in shops:
                    shops[shop.id] = {'shop': shop, 'items': []}
                shops[shop.id]['items'].append((item, product))

            created_orders = []
            for shop_data in shops.values():
                shop = shop_data['shop']
                items_with_products = shop_data['items']

                subtotal = sum(
                    (product.effective_price * item.quantity for item, product in items_with_products),
                    Decimal('0.00'),
                )
                delivery_fee = Decimal('0.00')
                total = subtotal + delivery_fee

                order = Order.objects.create(
                    customer=request.user,
                    shop=shop,
                    status=Order.Status.PLACED,
                    recipient_name=serializer.validated_data.get('recipient_name', ''),
                    delivery_province=serializer.validated_data.get(
                        'delivery_province', 'Koshi Province'
                    ),
                    delivery_city=delivery_city,
                    delivery_area=serializer.validated_data.get('delivery_area', ''),
                    delivery_landmark=serializer.validated_data.get('delivery_landmark', ''),
                    delivery_address=serializer.validated_data['delivery_address'],
                    delivery_phone=serializer.validated_data['delivery_phone'],
                    address_label=serializer.validated_data.get(
                        'address_label', Order.AddressLabel.HOME
                    ),
                    fulfillment_type=fulfillment_type,
                    customer_note=serializer.validated_data.get('customer_note', ''),
                    subtotal=subtotal,
                    delivery_fee=delivery_fee,
                    total=total,
                    payment_method=payment_method,
                    payment_status=Order.PaymentStatus.PENDING,
                    is_paid=False,
                )

                for item, product in items_with_products:
                    OrderItem.objects.create(
                        order=order,
                        product=product,
                        product_name=product.name_en,
                        unit_price=product.effective_price,
                        quantity=item.quantity,
                        line_total=product.effective_price * item.quantity,
                    )
                    product.stock -= item.quantity
                    product.save(update_fields=['stock'])

                create_tracking_event(
                    order,
                    OrderTrackingEvent.EventType.PLACED,
                    'Order Placed',
                    f'Order placed at {shop.name} ({payment_method.upper()}).',
                    actor=request.user,
                )
                created_orders.append(order)

            CartItem.objects.filter(user=request.user).delete()

            if payment_method in (Order.PaymentMethod.ESEWA, Order.PaymentMethod.KHALTI):
                total_tx_amount = sum(
                    (o.total for o in created_orders),
                    Decimal('0.00'),
                )
                tx = PaymentTransaction.objects.create(
                    transaction_uuid=generate_transaction_uuid(),
                    user=request.user,
                    gateway=payment_method,
                    amount=total_tx_amount,
                    status=PaymentTransaction.Status.INITIATED,
                    raw_response={ESEWA_BRIDGE_KEY: 'ready'} if payment_method == Order.PaymentMethod.ESEWA else {},
                )
                tx.orders.set(created_orders)

                if payment_method == Order.PaymentMethod.KHALTI:
                    base_url = get_public_base_url(request)
                    return_url = f"{base_url}{reverse('orders:khalti-callback')}"
                    customer_name = (
                        request.user.get_full_name() or request.user.username or 'Customer'
                    ).strip()
                    customer_info = {
                        'name': customer_name,
                        'email': request.user.email or '',
                        'phone': serializer.validated_data['delivery_phone'],
                    }
                    try:
                        khalti_data = initiate_khalti_payment(
                            tx,
                            return_url=return_url,
                            website_url=base_url,
                            customer_info=customer_info,
                        )
                        with transaction.atomic():
                            tx.pidx = khalti_data['pidx']
                            tx.raw_response = {KHALTI_SESSION_KEY: khalti_data[KHALTI_SESSION_KEY]}
                            tx.save(update_fields=['pidx', 'raw_response', 'updated_at'])
                    except PaymentConfigurationError as exc:
                        transaction.set_rollback(True)
                        gateway_error_response = Response(
                            {'detail': str(exc)},
                            status=status.HTTP_503_SERVICE_UNAVAILABLE,
                        )
                    except PaymentGatewayError as exc:
                        transaction.set_rollback(True)
                        gateway_error_response = Response(
                            {'detail': str(exc)},
                            status=status.HTTP_502_BAD_GATEWAY,
                        )
                    except IntegrityError as exc:
                        if not _is_khalti_identity_collision(exc):
                            raise
                        transaction.set_rollback(True)
                        gateway_error_response = Response(
                            {'detail': 'Khalti returned an identity already associated with another payment.'},
                            status=status.HTTP_502_BAD_GATEWAY,
                        )

        if gateway_error_response is not None:
            return gateway_error_response

        response_payload = {
            'message': f'{len(created_orders)} order(s) placed successfully.',
            'orders': OrderListSerializer(created_orders, many=True).data,
            'payment_method': payment_method,
            'payment_status': Order.PaymentStatus.PENDING,
        }

        if tx is not None:
            base_url = get_public_base_url(request)
            if payment_method == Order.PaymentMethod.ESEWA:
                bridge_path = reverse(
                    'orders:esewa-pay-bridge',
                    kwargs={'transaction_uuid': tx.transaction_uuid},
                )
                response_payload['payment'] = {
                    'transaction_uuid': tx.transaction_uuid,
                    'gateway': PaymentTransaction.Gateway.ESEWA,
                    'amount': format_esewa_amount(tx.amount),
                    'status': tx.status,
                    'payment_url': f'{base_url}{bridge_path}',
                }
            elif payment_method == Order.PaymentMethod.KHALTI and khalti_data is not None:
                response_payload['payment'] = {
                    'transaction_uuid': tx.transaction_uuid,
                    'gateway': PaymentTransaction.Gateway.KHALTI,
                    'amount': format_esewa_amount(tx.amount),
                    'status': tx.status,
                    'payment_url': None,
                }

        return Response(
            response_payload,
            status=status.HTTP_201_CREATED,
        )


class OrderViewSet(viewsets.ReadOnlyModelViewSet):
    """
    GET  /api/orders/                     — List scoped orders (?status=, ?shop=)
    GET  /api/orders/seller-orders/       — Seller's shop orders (?status=, ?shop=)
    GET  /api/orders/{id}/                — Order detail
    POST /api/orders/{id}/update_status/  — Seller status state-machine transition
    POST /api/orders/{id}/cancel/         — Customer cancels 'placed' order & restores stock
    """

    permission_classes = [permissions.IsAuthenticated]

    def _apply_filters(self, qs):
        status_param = self.request.query_params.get('status')
        if status_param:
            qs = qs.filter(status=status_param.strip())

        shop_param = self.request.query_params.get('shop')
        if shop_param and shop_param.strip().isdigit():
            qs = qs.filter(shop_id=int(shop_param.strip()))

        return qs.order_by('-placed_at', '-id')

    def get_queryset(self):
        user = self.request.user
        if not user.is_authenticated:
            return Order.objects.none()

        base_qs = Order.objects.select_related(
            'shop', 'customer', 'delivery_partner', 'delivery_partner__delivery_profile'
        ).prefetch_related('items')

        if self.action in ('update_status', 'cancel'):
            return base_qs.order_by('-placed_at', '-id')

        if getattr(user, 'role', '') == 'admin' or user.is_staff:
            return self._apply_filters(base_qs)

        if self.action == 'seller_orders' or user.is_seller:
            return self._apply_filters(base_qs.filter(shop__owner=user))

        if getattr(user, 'role', '') == 'delivery':
            return self._apply_filters(base_qs.filter(delivery_partner=user))

        return self._apply_filters(base_qs.filter(customer=user))

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return OrderDetailSerializer
        return OrderListSerializer

    @action(
        detail=False,
        methods=['get'],
        url_path='admin-summary',
        permission_classes=[permissions.IsAuthenticated, IsAdminUser],
    )
    def admin_summary(self, request):
        """GET /api/orders/admin-summary/ — Platform moderation and revenue summary."""
        User = get_user_model()
        today = timezone.localdate()

        user_stats = User.objects.aggregate(
            total=Count('id'),
            customers=Count('id', filter=Q(role=User.Role.CUSTOMER)),
            sellers=Count('id', filter=Q(role=User.Role.SELLER)),
            admins=Count('id', filter=Q(role=User.Role.ADMIN)),
            active=Count('id', filter=Q(is_active=True)),
        )

        shop_stats = Shop.objects.aggregate(
            total=Count('id'),
            verified=Count('id', filter=Q(is_verified=True)),
            pending_verification=Count('id', filter=Q(is_verified=False)),
            inactive=Count('id', filter=Q(is_active=False)),
        )

        festival_stats = Festival.objects.aggregate(
            total=Count('id'),
            upcoming=Count('id', filter=Q(date_start__gte=today)),
        )

        product_stats = Product.objects.aggregate(
            total=Count('id'),
            available=Count('id', filter=Q(is_available=True)),
            out_of_stock=Count('id', filter=Q(stock=0)),
        )

        order_agg = Order.objects.aggregate(
            total_orders=Count('id'),
            placed=Count('id', filter=Q(status=Order.Status.PLACED)),
            confirmed=Count('id', filter=Q(status=Order.Status.CONFIRMED)),
            packed=Count('id', filter=Q(status=Order.Status.PACKED)),
            out_for_delivery=Count('id', filter=Q(status=Order.Status.OUT_FOR_DELIVERY)),
            delivered=Count('id', filter=Q(status=Order.Status.DELIVERED)),
            cancelled=Count('id', filter=Q(status=Order.Status.CANCELLED)),
            delivered_revenue=Coalesce(
                Sum('total', filter=Q(status=Order.Status.DELIVERED)),
                Decimal('0.00'),
            ),
        )

        delivered_revenue = order_agg['delivered_revenue'] or Decimal('0.00')
        commission_5 = (delivered_revenue * Decimal('0.05')).quantize(Decimal('0.01'))
        commission_10 = (delivered_revenue * Decimal('0.10')).quantize(Decimal('0.01'))

        top_shops_qs = (
            Order.objects.filter(status=Order.Status.DELIVERED)
            .values('shop_id', 'shop__name', 'shop__city')
            .annotate(
                delivered_orders=Count('id'),
                delivered_revenue=Coalesce(Sum('total'), Decimal('0.00')),
            )
            .order_by('-delivered_revenue', '-delivered_orders', 'shop_id')[:5]
        )

        top_shops = [
            {
                'shop_id': row['shop_id'],
                'shop_name': row['shop__name'],
                'city': row['shop__city'],
                'delivered_orders': row['delivered_orders'],
                'delivered_revenue': f"{row['delivered_revenue']:.2f}",
            }
            for row in top_shops_qs
        ]

        pandit_profile_agg = PanditProfile.objects.aggregate(
            total_pandits=Count('id'),
            verified_pandits=Count('id', filter=Q(is_verified=True)),
        )
        pandit_booking_agg = PanditBooking.objects.aggregate(
            total_bookings=Count('id'),
            completed_bookings=Count('id', filter=Q(status=PanditBooking.Status.COMPLETED)),
            gross_booking_volume=Coalesce(
                Sum('quoted_fee', filter=Q(status=PanditBooking.Status.COMPLETED)),
                Decimal('0.00'),
            ),
            pandit_commission_earned=Coalesce(
                Sum(
                    'platform_commission_amount',
                    filter=Q(status=PanditBooking.Status.COMPLETED),
                ),
                Decimal('0.00'),
            ),
            total_pandit_payouts=Coalesce(
                Sum('pandit_payout_amount', filter=Q(status=PanditBooking.Status.COMPLETED)),
                Decimal('0.00'),
            ),
        )

        return Response({
            'users': user_stats,
            'shops': shop_stats,
            'festivals': festival_stats,
            'products': product_stats,
            'orders': {
                'total': order_agg['total_orders'],
                'by_status': {
                    'placed': order_agg['placed'],
                    'confirmed': order_agg['confirmed'],
                    'packed': order_agg['packed'],
                    'out_for_delivery': order_agg['out_for_delivery'],
                    'delivered': order_agg['delivered'],
                    'cancelled': order_agg['cancelled'],
                },
                'delivered_revenue': f'{delivered_revenue:.2f}',
                'estimated_commission_5pct': f'{commission_5:.2f}',
                'estimated_commission_10pct': f'{commission_10:.2f}',
            },
            'top_shops': top_shops,
            'pandit_mediation': {
                'total_pandits': pandit_profile_agg['total_pandits'],
                'verified_pandits': pandit_profile_agg['verified_pandits'],
                'total_bookings': pandit_booking_agg['total_bookings'],
                'completed_bookings': pandit_booking_agg['completed_bookings'],
                'gross_booking_volume': f"{pandit_booking_agg['gross_booking_volume']:.2f}",
                'pandit_commission_earned': f"{pandit_booking_agg['pandit_commission_earned']:.2f}",
                'total_pandit_payouts': f"{pandit_booking_agg['total_pandit_payouts']:.2f}",
            },
        })

    @action(
        detail=False,
        methods=['get'],
        url_path='seller-orders',
        permission_classes=[permissions.IsAuthenticated, IsSeller],
    )
    def seller_orders(self, request):
        """GET /api/orders/seller-orders/ — Orders for shops owned by the seller."""
        queryset = self.get_queryset()
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = OrderListSerializer(page, many=True, context={'request': request})
            return self.get_paginated_response(serializer.data)
        serializer = OrderListSerializer(queryset, many=True, context={'request': request})
        return Response(serializer.data)

    @action(
        detail=True,
        methods=['post'],
        permission_classes=[permissions.IsAuthenticated, IsSeller],
    )
    def update_status(self, request, pk=None):
        """
        POST /api/orders/{id}/update_status/
        Strict forward-only transition by the order's shop owner; restores stock if cancelled.
        """
        order_ref = self.get_object()
        if order_ref.shop.owner != request.user:
            return Response(
                {'detail': 'Only the shop owner can update order status.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        new_status = request.data.get('status')

        with transaction.atomic():
            order = (
                Order.objects.select_for_update()
                .select_related('shop', 'customer')
                .get(pk=order_ref.pk)
            )
            allowed_statuses = SELLER_ALLOWED_TRANSITIONS.get(order.status, [])

            if not new_status or new_status not in allowed_statuses:
                return Response(
                    {
                        'detail': f'Cannot transition order from "{order.status}" to "{new_status}".',
                        'allowed_transitions': allowed_statuses,
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            was_cancelled = order.status == Order.Status.CANCELLED
            order.status = new_status
            update_fields = ['status', 'updated_at']

            if new_status == Order.Status.CONFIRMED:
                order.confirmed_at = timezone.now()
                update_fields.append('confirmed_at')
            elif new_status == Order.Status.DELIVERED:
                order.delivered_at = timezone.now()
                order.payment_status = Order.PaymentStatus.PAID
                order.is_paid = True
                update_fields.extend(['delivered_at', 'payment_status', 'is_paid'])
            elif new_status == Order.Status.CANCELLED and not was_cancelled:
                restore_order_stock(order)

            order.save(update_fields=update_fields)
            event_meta = STATUS_EVENT_METADATA.get(new_status)
            if event_meta:
                event_type, title, desc = event_meta
                create_tracking_event(
                    order,
                    event_type,
                    title,
                    desc,
                    actor=request.user,
                )

        return Response(OrderDetailSerializer(order).data)

    @action(
        detail=True,
        methods=['post'],
        permission_classes=[permissions.IsAuthenticated],
    )
    def cancel(self, request, pk=None):
        """
        POST /api/orders/{id}/cancel/
        Customer cancels their own order only while status == 'placed'; restores stock.
        """
        order_ref = self.get_object()
        if order_ref.customer != request.user:
            return Response(
                {'detail': 'You can only cancel your own orders.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        with transaction.atomic():
            order = (
                Order.objects.select_for_update()
                .select_related('shop', 'customer')
                .get(pk=order_ref.pk)
            )
            if order.status != Order.Status.PLACED:
                return Response(
                    {
                        'detail': (
                            f'Cannot cancel order with status "{order.status}". '
                            'Only orders with status "placed" can be cancelled.'
                        ),
                        'allowed_transitions': [],
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            order.status = Order.Status.CANCELLED
            order.save(update_fields=['status', 'updated_at'])
            restore_order_stock(order)
            create_tracking_event(
                order,
                OrderTrackingEvent.EventType.CANCELLED,
                'Order Cancelled',
                'Order cancelled by customer before confirmation.',
                actor=request.user,
            )

        return Response(OrderDetailSerializer(order).data)


def _wallet_browser_result(title, message, code, *, tone='info'):
    html = _render_payment_html(title=title, heading=title, message=message, tone=tone)
    return HttpResponse(html, status=code, content_type='text/html')


def _verify_wallet_in_browser(tx, *, callback_amount_mismatch=False):
    try:
        _, observation = verify_wallet_payment(tx, callback_amount_mismatch=callback_amount_mismatch)
    except PaymentReconciliationRequired as exc:
        return _wallet_browser_result('Payment Received', str(exc), status.HTTP_409_CONFLICT)
    except PaymentConflict as exc:
        return _wallet_browser_result('Verification Conflict', str(exc), status.HTTP_409_CONFLICT, tone='error')
    except PaymentCallbackAmountMismatch:
        return _wallet_browser_result(
            'Verification Conflict', 'The reported eSewa amount did not match the order total. '
            'Return to Chaad Baad to verify before paying again.', status.HTTP_400_BAD_REQUEST, tone='error',
        )
    except (PaymentGatewayError, PaymentConfigurationError):
        return _wallet_browser_result(
            'Verification Pending', 'Return to Chaad Baad and tap Verify Payment before trying to pay again.',
            status.HTTP_502_BAD_GATEWAY,
        )

    if observation.amount is not None:
        return _wallet_browser_result(
            'Payment Successful', 'Payment Successful — You can return to Chaad Baad.',
            status.HTTP_200_OK, tone='success',
        )
    return _wallet_browser_result(
        'Payment Not Completed', 'Return to Chaad Baad and tap Verify Payment to check your payment status.',
        status.HTTP_200_OK,
    )


class EsewaPayBridgeView(APIView):
    """
    GET /api/orders/payments/esewa/pay/<transaction_uuid>/
    Returns an auto-submitting HTML POST form for eSewa ePay v2.
    """

    http_method_names = ['get', 'options']
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @method_decorator(never_cache)
    def get(self, request, transaction_uuid):
        with transaction.atomic():
            return self._claim_bridge(request, transaction_uuid)

    def _claim_bridge(self, request, transaction_uuid):
        try:
            tx = PaymentTransaction.objects.select_for_update().get(
                transaction_uuid=transaction_uuid,
                gateway=PaymentTransaction.Gateway.ESEWA,
            )
        except PaymentTransaction.DoesNotExist:
            html = _render_payment_html(
                title='Payment Not Found',
                heading='Payment Session Not Found',
                message='We could not locate this eSewa payment session.',
                tone='error',
            )
            return HttpResponse(html, status=status.HTTP_404_NOT_FOUND, content_type='text/html')

        if PaymentReconciliationReceipt.objects.filter(payment=tx).exists():
            return _wallet_browser_result(
                'Payment Session Unavailable',
                'Return to Chaad Baad to check this payment. Please do not pay again until you verify its status.',
                status.HTTP_409_CONFLICT,
            )

        if tx.status == PaymentTransaction.Status.COMPLETED and _recorded_completion(tx) is None:
            return _wallet_browser_result(
                'Verify Payment', 'Return to Chaad Baad to check this payment before trying to pay again.',
                status.HTTP_409_CONFLICT,
            )

        if tx.status == PaymentTransaction.Status.COMPLETED:
            html = _render_payment_html(
                title='Already Paid',
                heading='Payment Already Completed',
                message='Payment Successful — You can return to Chaad Baad.',
                tone='success',
                detail_line=f'Transaction: {tx.transaction_uuid}',
            )
            return HttpResponse(html, status=status.HTTP_200_OK, content_type='text/html')

        if tx.status == PaymentTransaction.Status.CANCELED:
            html = _render_payment_html(
                title='Payment Canceled',
                heading='Payment Session Canceled',
                message='This payment session has been canceled. You can return to Chaad Baad.',
                tone='error',
                detail_line=f'Transaction: {tx.transaction_uuid}',
            )
            return HttpResponse(html, status=status.HTTP_400_BAD_REQUEST, content_type='text/html')

        orders = list(_payment_orders(tx).select_for_update(of=('self',)))
        if _operational_field(tx, ESEWA_BRIDGE_KEY) != 'ready' or not _unpaid_wallet_allocation(tx, orders):
            return _wallet_browser_result(
                'Payment Session Unavailable',
                'Return to Chaad Baad to check your payment status before trying to pay again.',
                status.HTTP_409_CONFLICT,
            )

        base_url = get_public_base_url(request)
        success_url = f"{base_url}{reverse('orders:esewa-callback')}"
        failure_url = (
            f"{base_url}{reverse('orders:esewa-failure')}?transaction_uuid={tx.transaction_uuid}"
        )
        form_fields = build_esewa_form_fields(tx, success_url=success_url, failure_url=failure_url)
        tx.raw_response = {**tx.raw_response, ESEWA_BRIDGE_KEY: 'issued'}
        tx.save(update_fields=['raw_response', 'updated_at'])

        html = _render_payment_html(
            title='Redirecting to eSewa',
            heading='Connecting to eSewa…',
            message='Please wait while we redirect you securely to eSewa ePay.',
            tone='info',
            detail_line=f'Amount: Rs. {format_esewa_amount(tx.amount)} · Ref: {tx.transaction_uuid}',
            auto_submit_form={
                'action': settings.ESEWA_FORM_URL,
                'fields': form_fields,
            },
        )
        return HttpResponse(html, status=status.HTTP_200_OK, content_type='text/html')


class EsewaCallbackView(APIView):
    """
    GET /api/orders/payments/esewa/callback/?data=<base64_json>
    Validates eSewa callback HMAC signature AND verifies server-to-server status.
    """

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request):
        encoded_values = request.query_params.getlist('data')
        encoded_data = encoded_values[0] if len(encoded_values) == 1 else ''
        try:
            payload = decode_esewa_callback_data(encoded_data)
        except PaymentGatewayError as exc:
            html = _render_payment_html(
                title='Invalid Payment Data',
                heading='Could Not Verify Payment',
                message=str(exc),
                tone='error',
            )
            return HttpResponse(html, status=status.HTTP_400_BAD_REQUEST, content_type='text/html')

        if not verify_esewa_callback_signature(
            payload,
            expected_product_code=settings.ESEWA_PRODUCT_CODE,
        ):
            security_logger.warning('eSewa callback rejected: signature or product_code mismatch.')
            html = _render_payment_html(
                title='Signature Mismatch',
                heading='Payment Verification Failed',
                message='The eSewa payment signature could not be verified.',
                tone='error',
            )
            return HttpResponse(html, status=status.HTTP_400_BAD_REQUEST, content_type='text/html')

        tx_uuid = payload['transaction_uuid']
        try:
            tx = PaymentTransaction.objects.get(
                transaction_uuid=tx_uuid,
                gateway=PaymentTransaction.Gateway.ESEWA,
            )
        except PaymentTransaction.DoesNotExist:
            html = _render_payment_html(
                title='Transaction Not Found',
                heading='Payment Session Not Found',
                message='No matching eSewa transaction was found for this callback.',
                tone='error',
            )
            return HttpResponse(html, status=status.HTTP_404_NOT_FOUND, content_type='text/html')

        callback_amount_mismatch = not verify_esewa_callback_signature(
            payload,
            expected_amount=tx.amount,
            expected_product_code=settings.ESEWA_PRODUCT_CODE,
        )
        if callback_amount_mismatch:
            security_logger.warning('eSewa callback amount mismatch requires authoritative verification.')
        return _verify_wallet_in_browser(tx, callback_amount_mismatch=callback_amount_mismatch)


class EsewaFailureView(APIView):
    """
    GET /api/orders/payments/esewa/failure/
    Clean mobile-friendly HTML page when eSewa payment fails or is canceled by user.
    """

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request):
        tx_uuid = request.query_params.get('transaction_uuid', '').strip()
        html = _render_payment_html(
            title='Verify Payment',
            heading='Check Your eSewa Payment',
            message='Return to Chaad Baad and verify this payment before trying to pay again.',
            tone='error',
            detail_line=f'Transaction: {tx_uuid}' if tx_uuid else '',
        )
        return HttpResponse(html, status=status.HTTP_200_OK, content_type='text/html')


class KhaltiCallbackView(APIView):
    """
    GET /api/orders/payments/khalti/callback/?pidx=...&purchase_order_id=...
    Looks up payment server-to-server via Khalti KPG-2 and marks orders paid if Completed.
    """

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def get(self, request):
        pidx_values = request.query_params.getlist('pidx')
        order_values = request.query_params.getlist('purchase_order_id')
        if (
            len(pidx_values) != 1 or not valid_provider_identifier(pidx_values[0])
            or len(order_values) > 1
            or (order_values and not valid_provider_identifier(order_values[0], max_length=64))
        ):
            return _wallet_browser_result(
                'Invalid Payment Identity', 'The Khalti payment identifiers could not be verified.',
                status.HTTP_400_BAD_REQUEST, tone='error',
            )

        pidx = pidx_values[0]
        attempts = PaymentTransaction.objects.filter(gateway=PaymentTransaction.Gateway.KHALTI)
        try:
            if order_values:
                tx = attempts.get(transaction_uuid=order_values[0])
            else:
                tx = attempts.get(pidx=pidx)
        except PaymentTransaction.DoesNotExist:
            return _wallet_browser_result(
                'Payment Session Not Found', 'No matching Khalti payment session was found.',
                status.HTTP_404_NOT_FOUND, tone='error',
            )
        except PaymentTransaction.MultipleObjectsReturned:
            return _wallet_browser_result(
                'Verification Conflict', 'The Khalti payment could not be located unambiguously.',
                status.HTTP_409_CONFLICT, tone='error',
            )
        if tx.pidx != pidx:
            return _wallet_browser_result(
                'Invalid Payment Identity', 'The Khalti payment identifiers could not be verified.',
                status.HTTP_400_BAD_REQUEST, tone='error',
            )
        return _verify_wallet_in_browser(tx)


class PaymentVerifyView(APIView):
    """
    POST /api/orders/payments/<transaction_uuid>/verify/
    Authenticated owner endpoint performing server-to-server payment confirmation.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, transaction_uuid):
        try:
            tx = PaymentTransaction.objects.get(transaction_uuid=transaction_uuid)
        except PaymentTransaction.DoesNotExist:
            return Response(
                {'detail': 'Payment transaction not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        if tx.user_id != request.user.id:
            return Response(
                {'detail': 'You do not have permission to verify this payment.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            if PaymentReconciliationReceipt.objects.filter(payment=tx).exists():
                raise PaymentReconciliationRequired(RECONCILIATION_MESSAGE)
            if _recorded_completion(tx) is None:
                tx, _ = verify_wallet_payment(tx)
        except PaymentReconciliationRequired:
            return _payment_reconciliation_response()
        except PaymentConflict as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_409_CONFLICT)
        except PaymentConfigurationError:
            return Response({'detail': 'Payment gateway is unavailable.'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except PaymentGatewayError:
            return Response({'detail': 'Unable to verify payment right now.'}, status=status.HTTP_502_BAD_GATEWAY)

        orders = _payment_orders(tx).select_related('shop', 'customer').prefetch_related('items')

        return Response(
            {
                'transaction_uuid': tx.transaction_uuid,
                'gateway': tx.gateway,
                'amount': format_esewa_amount(tx.amount),
                'status': tx.status,
                'gateway_ref_id': tx.gateway_ref_id,
                'orders': OrderListSerializer(orders, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


def _verification_required_response():
    return Response(
        {'code': 'payment_verification_required', 'detail': 'Check your payment status before trying to pay again.'},
        status=status.HTTP_409_CONFLICT,
    )


def _resume_unavailable_response():
    return Response(
        {'detail': 'This payment cannot be reopened. Check its status before trying to pay again.'},
        status=status.HTTP_409_CONFLICT,
    )


def _resume_closed_state(tx):
    if PaymentReconciliationReceipt.objects.filter(payment=tx).exists():
        return _payment_reconciliation_response()
    if tx.status == PaymentTransaction.Status.COMPLETED:
        if _recorded_completion(tx):
            return Response({'status': PaymentTransaction.Status.COMPLETED})
        return _verification_required_response()
    return None


class PaymentResumeView(APIView):
    """Release an existing Khalti URL only after a fresh unpaid eligibility check."""

    permission_classes = [permissions.IsAuthenticated]

    @method_decorator(never_cache)
    def post(self, request, transaction_uuid):
        with transaction.atomic():
            try:
                attempt = PaymentTransaction.objects.select_for_update().get(transaction_uuid=transaction_uuid)
            except PaymentTransaction.DoesNotExist:
                return Response({'detail': 'Payment transaction not found.'}, status=status.HTTP_404_NOT_FOUND)
            if attempt.user_id != request.user.id:
                return Response({'detail': 'You do not have permission to resume this payment.'}, status=status.HTTP_403_FORBIDDEN)
            closed = _resume_closed_state(attempt)
            if closed is not None:
                return closed
            if attempt.gateway != PaymentTransaction.Gateway.KHALTI:
                return _resume_unavailable_response()
            orders = list(_payment_orders(attempt).select_for_update(of=('self',)))
            session = _operational_field(attempt, KHALTI_SESSION_KEY)
            checkout_binding = _order_bindings(orders)
            if not _unpaid_wallet_allocation(attempt, orders) or not khalti_session_url(session, attempt.pidx):
                return _resume_unavailable_response()

        upstream_error = None
        try:
            data = lookup_khalti_payment(attempt.pidx)
            observation = interpret_khalti_lookup(attempt.pidx, data)
        except PaymentConfigurationError:
            upstream_error = status.HTTP_503_SERVICE_UNAVAILABLE
        except PaymentGatewayError:
            upstream_error = status.HTTP_502_BAD_GATEWAY

        with transaction.atomic():
            current = PaymentTransaction.objects.select_for_update().filter(pk=attempt.pk).first()
            if current is None or _payment_binding(current) != _payment_binding(attempt):
                return _resume_unavailable_response()
            closed = _resume_closed_state(current)
            if closed is not None:
                return closed
            orders = list(_payment_orders(current).select_for_update(of=('self',)))
            if _order_bindings(orders) != checkout_binding:
                return _resume_unavailable_response()
            if upstream_error is not None:
                return Response({'detail': 'Unable to check payment status right now.'}, status=upstream_error)
            if observation.amount is not None:
                return _verification_required_response()

            current_session = _operational_field(current, KHALTI_SESSION_KEY)
            payment_url = khalti_session_url(current_session, current.pidx)
            if (
                not _unpaid_wallet_allocation(current, orders) or current_session != session
                or not payment_url or not khalti_lookup_allows_resume(data, current.amount)
            ):
                return _resume_unavailable_response()
            return Response({'status': 'resumable', 'payment_url': payment_url})


class PaymentCancelView(APIView):
    """
    POST /api/orders/payments/<transaction_uuid>/cancel/
    Authenticated owner cancels an unpaid payment session and restores stock atomically.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, transaction_uuid):
        try:
            tx = PaymentTransaction.objects.get(transaction_uuid=transaction_uuid)
        except PaymentTransaction.DoesNotExist:
            return Response(
                {'detail': 'Payment transaction not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        if tx.user_id != request.user.id:
            return Response(
                {'detail': 'You do not have permission to cancel this payment.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            tx, orders = cancel_payment_transaction(tx.id)
        except PaymentReconciliationRequired:
            return _payment_reconciliation_response()
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                'transaction_uuid': tx.transaction_uuid,
                'gateway': tx.gateway,
                'status': tx.status,
                'orders': OrderListSerializer(orders, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


def _is_admin_user(user):
    return getattr(user, 'role', '') == 'admin' or bool(user.is_staff)


def _get_or_create_rider_profile(user):
    profile, _ = DeliveryPartnerProfile.objects.get_or_create(
        user=user,
        defaults={
            'city': (user.city or 'Damak').strip() or 'Damak',
            'phone': user.phone_number or '',
        },
    )
    return profile


class DeliveryPartnerListView(APIView):
    """
    GET /api/orders/delivery-partners/?city=<city>
    List available delivery partners (Seller or Admin only).
    """

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        user = request.user
        if getattr(user, 'role', '') not in ('seller', 'admin') and not user.is_staff:
            return Response(
                {'detail': 'Only sellers and admins can view available delivery partners.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        qs = (
            DeliveryPartnerProfile.objects.select_related('user')
            .filter(
                user__role='delivery',
                user__is_active=True,
                is_available=True,
            )
            .annotate(
                active_deliveries_count=Count(
                    'user__assigned_deliveries',
                    filter=Q(
                        user__assigned_deliveries__status__in=[
                            Order.Status.PACKED,
                            Order.Status.OUT_FOR_DELIVERY,
                        ]
                    ),
                )
            )
        )

        city = (request.query_params.get('city') or '').strip()
        if city:
            qs = qs.filter(city__iexact=city)

        qs = qs.order_by('active_deliveries_count', 'user_id')
        return Response(DeliveryPartnerListSerializer(qs, many=True).data)


class AssignRiderView(APIView):
    """
    POST /api/orders/<id>/assign-rider/
    Assign an available rider (manual rider_id or auto_assign=true) to a packed delivery order.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        try:
            order_ref = Order.objects.select_related('shop').get(pk=pk)
        except Order.DoesNotExist:
            return Response(
                {'detail': 'Order not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        if order_ref.shop.owner_id != request.user.id and not _is_admin_user(request.user):
            return Response(
                {'detail': 'Only the shop owner or an admin can assign a delivery partner.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        rider_id = request.data.get('rider_id')
        auto_assign = bool(request.data.get('auto_assign'))

        with transaction.atomic():
            order = (
                Order.objects.select_for_update()
                .select_related('shop', 'customer')
                .get(pk=order_ref.pk)
            )

            if order.status != Order.Status.PACKED:
                return Response(
                    {'detail': 'Delivery partner can only be assigned when order status is packed.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if order.fulfillment_type != Order.FulfillmentType.DELIVERY:
                return Response(
                    {'detail': 'Shop pickup orders cannot be assigned to a delivery rider.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            base_riders = (
                DeliveryPartnerProfile.objects.select_related('user')
                .filter(
                    user__role='delivery',
                    user__is_active=True,
                    is_available=True,
                )
                .annotate(
                    active_deliveries_count=Count(
                        'user__assigned_deliveries',
                        filter=Q(
                            user__assigned_deliveries__status__in=[
                                Order.Status.PACKED,
                                Order.Status.OUT_FOR_DELIVERY,
                            ]
                        ),
                    )
                )
            )

            previous_rider_id = order.delivery_partner_id
            rider_profile = None
            should_assign = True
            if rider_id is not None and not auto_assign:
                try:
                    parsed_rider_id = int(rider_id)
                except (TypeError, ValueError):
                    return Response(
                        {'detail': 'Invalid rider_id.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if previous_rider_id is not None and parsed_rider_id == previous_rider_id:
                    should_assign = False
                else:
                    rider_profile = base_riders.filter(user_id=parsed_rider_id).first()
                    if rider_profile is None:
                        return Response(
                            {'detail': 'Selected delivery partner was not found or is unavailable.'},
                            status=status.HTTP_400_BAD_REQUEST,
                        )
            elif auto_assign:
                rider_profile = (
                    base_riders.filter(city__iexact=order.shop.city)
                    .order_by('active_deliveries_count', 'user_id')
                    .first()
                )
                if rider_profile is None:
                    rider_profile = base_riders.order_by(
                        'active_deliveries_count', 'user_id'
                    ).first()
                if rider_profile is None:
                    return Response(
                        {'detail': 'No available delivery partners found right now.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if previous_rider_id is not None and rider_profile.user_id == previous_rider_id:
                    should_assign = False
            else:
                return Response(
                    {'detail': 'Provide rider_id or set auto_assign=true.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if should_assign and rider_profile is not None:
                is_reassignment = previous_rider_id is not None
                now = timezone.now()
                otp = (order.delivery_otp or '').strip() or f'{secrets.randbelow(10000):04d}'
                order.delivery_partner = rider_profile.user
                order.assigned_at = now
                order.estimated_delivery_at = now + timedelta(minutes=45)
                order.delivery_otp = otp
                order.save(
                    update_fields=[
                        'delivery_partner',
                        'assigned_at',
                        'estimated_delivery_at',
                        'delivery_otp',
                        'updated_at',
                    ]
                )

                rider_name = (
                    rider_profile.user.get_full_name() or rider_profile.user.username
                ).strip()
                create_tracking_event(
                    order,
                    OrderTrackingEvent.EventType.RIDER_ASSIGNED,
                    'Delivery Rider Reassigned' if is_reassignment else 'Rider Assigned',
                    (
                        f'Delivery reassigned to {rider_name} ({rider_profile.vehicle_type}).'
                        if is_reassignment
                        else f'{rider_name} ({rider_profile.vehicle_type}) assigned to deliver this order.'
                    ),
                    actor=request.user,
                    latitude=rider_profile.current_lat,
                    longitude=rider_profile.current_lng,
                )

        order = (
            Order.objects.select_related(
                'shop',
                'customer',
                'delivery_partner',
                'delivery_partner__delivery_profile',
            )
            .prefetch_related('items')
            .get(pk=order_ref.pk)
        )
        payload = OrderDetailSerializer(order).data
        payload['delivery_partner'] = build_delivery_partner_summary(order)
        return Response(payload, status=status.HTTP_200_OK)


class RiderProfileView(APIView):
    """GET /api/orders/rider/profile/ — Authenticated delivery partner profile."""

    permission_classes = [permissions.IsAuthenticated, IsDeliveryPartner]

    def get(self, request):
        profile = _get_or_create_rider_profile(request.user)
        return Response(RiderProfileSerializer(profile).data)


class RiderAvailabilityView(APIView):
    """PATCH /api/orders/rider/availability/ — Update availability and coordinates."""

    permission_classes = [permissions.IsAuthenticated, IsDeliveryPartner]

    def patch(self, request):
        serializer = RiderAvailabilityUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        profile = _get_or_create_rider_profile(request.user)

        update_fields = ['updated_at']
        if 'is_available' in serializer.validated_data:
            profile.is_available = serializer.validated_data['is_available']
            update_fields.append('is_available')
        coords_updated = False
        if 'current_lat' in serializer.validated_data:
            profile.current_lat = serializer.validated_data['current_lat']
            update_fields.append('current_lat')
            coords_updated = True
        if 'current_lng' in serializer.validated_data:
            profile.current_lng = serializer.validated_data['current_lng']
            update_fields.append('current_lng')
            coords_updated = True
        if coords_updated:
            profile.last_location_updated_at = timezone.now()
            update_fields.append('last_location_updated_at')

        profile.save(update_fields=update_fields)
        return Response(RiderProfileSerializer(profile).data)


class RiderDeliveriesView(APIView):
    """GET /api/orders/rider/deliveries/ — Assigned deliveries for authenticated rider."""

    permission_classes = [permissions.IsAuthenticated, IsDeliveryPartner]

    def get(self, request):
        orders = (
            Order.objects.filter(delivery_partner=request.user)
            .select_related('shop', 'customer')
            .prefetch_related('items', 'tracking_events', 'tracking_events__actor')
            .annotate(
                active_priority=Case(
                    When(
                        status__in=[Order.Status.PACKED, Order.Status.OUT_FOR_DELIVERY],
                        then=0,
                    ),
                    default=1,
                    output_field=IntegerField(),
                )
            )
            .order_by('active_priority', '-assigned_at', '-id')
        )
        return Response(RiderOrderSerializer(orders, many=True).data)


class RiderPickupView(APIView):
    """POST /api/orders/<id>/rider-pickup/ — Assigned rider picks up packed order."""

    permission_classes = [permissions.IsAuthenticated, IsDeliveryPartner]

    def post(self, request, pk):
        with transaction.atomic():
            try:
                order = (
                    Order.objects.select_for_update()
                    .select_related('shop', 'customer')
                    .get(pk=pk)
                )
            except Order.DoesNotExist:
                return Response(
                    {'detail': 'Order not found.'},
                    status=status.HTTP_404_NOT_FOUND,
                )

            if order.delivery_partner_id != request.user.id:
                return Response(
                    {'detail': 'You are not assigned to this order.'},
                    status=status.HTTP_403_FORBIDDEN,
                )

            if order.status != Order.Status.PACKED:
                return Response(
                    {'detail': 'Only packed orders can be picked up for delivery.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            profile = getattr(request.user, 'delivery_profile', None)
            now = timezone.now()
            order.status = Order.Status.OUT_FOR_DELIVERY
            order.picked_up_at = now
            order.save(update_fields=['status', 'picked_up_at', 'updated_at'])

            rider_name = (request.user.get_full_name() or request.user.username).strip()
            create_tracking_event(
                order,
                OrderTrackingEvent.EventType.OUT_FOR_DELIVERY,
                'Out for Delivery',
                f'{rider_name} picked up the order from {order.shop.name}.',
                actor=request.user,
                latitude=profile.current_lat if profile else None,
                longitude=profile.current_lng if profile else None,
            )

        order = (
            Order.objects.select_related('shop', 'customer')
            .prefetch_related('items', 'tracking_events', 'tracking_events__actor')
            .get(pk=pk)
        )
        return Response(RiderOrderSerializer(order).data)


class RiderGPSView(APIView):
    """POST /api/orders/<id>/rider-gps/ — Store the rider's latest GPS fix."""

    permission_classes = [permissions.IsAuthenticated, IsDeliveryPartner]

    @transaction.atomic
    def post(self, request, pk):
        order = get_object_or_404(
            Order.objects.select_for_update(),
            pk=pk,
            delivery_partner=request.user,
        )
        if order.status != Order.Status.OUT_FOR_DELIVERY:
            return Response(
                {'detail': 'Location updates are only allowed while order is out for delivery.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = RiderGPSUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        profile = _get_or_create_rider_profile(request.user)
        profile.current_lat = serializer.validated_data['latitude']
        profile.current_lng = serializer.validated_data['longitude']
        profile.last_location_updated_at = timezone.now()
        profile.save(update_fields=[
            'current_lat', 'current_lng', 'last_location_updated_at', 'updated_at',
        ])

        return Response(RiderGPSUpdateSerializer({
            'latitude': profile.current_lat,
            'longitude': profile.current_lng,
            'last_location_updated_at': profile.last_location_updated_at,
        }).data)


class RiderLocationView(APIView):
    """POST /api/orders/<id>/rider-location/ — Log a delivery checkpoint."""

    permission_classes = [permissions.IsAuthenticated, IsDeliveryPartner]

    def post(self, request, pk):
        try:
            order = Order.objects.select_related('shop').get(pk=pk)
        except Order.DoesNotExist:
            return Response(
                {'detail': 'Order not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        if order.delivery_partner_id != request.user.id:
            return Response(
                {'detail': 'You are not assigned to this order.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        if order.status != Order.Status.OUT_FOR_DELIVERY:
            return Response(
                {'detail': 'Location updates are only allowed while order is out for delivery.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = RiderLocationUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        note = serializer.validated_data.get('note', '').strip()
        lat = serializer.validated_data.get('latitude')
        lng = serializer.validated_data.get('longitude')

        if lat is not None and lng is not None:
            profile = _get_or_create_rider_profile(request.user)
            profile.current_lat = lat
            profile.current_lng = lng
            profile.last_location_updated_at = timezone.now()
            profile.save(update_fields=['current_lat', 'current_lng', 'last_location_updated_at', 'updated_at'])

        event = create_tracking_event(
            order,
            OrderTrackingEvent.EventType.LOCATION_UPDATE,
            'Location Update',
            note or 'Rider shared a delivery checkpoint update.',
            actor=request.user,
            latitude=lat,
            longitude=lng,
        )
        return Response(OrderTrackingEventSerializer(event).data, status=status.HTTP_201_CREATED)


class RiderDeliverView(APIView):
    """POST /api/orders/<id>/rider-deliver/ — Complete delivery with 4-digit customer OTP."""

    permission_classes = [permissions.IsAuthenticated, IsDeliveryPartner]

    def post(self, request, pk):
        serializer = RiderDeliverSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        submitted_otp = serializer.validated_data['otp'].strip()
        cod_collected = bool(serializer.validated_data.get('cod_collected'))

        with transaction.atomic():
            try:
                order = (
                    Order.objects.select_for_update()
                    .select_related('shop', 'customer')
                    .get(pk=pk)
                )
            except Order.DoesNotExist:
                return Response(
                    {'detail': 'Order not found.'},
                    status=status.HTTP_404_NOT_FOUND,
                )

            if order.delivery_partner_id != request.user.id:
                return Response(
                    {'detail': 'You are not assigned to this order.'},
                    status=status.HTTP_403_FORBIDDEN,
                )

            if order.status != Order.Status.OUT_FOR_DELIVERY:
                return Response(
                    {'detail': 'Order must be out for delivery before completing handoff.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            expected_otp = (order.delivery_otp or '').strip()
            if not expected_otp or not hmac.compare_digest(submitted_otp, expected_otp):
                return Response(
                    {'detail': 'Invalid delivery OTP. Please ask the customer for their 4-digit code.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if (
                order.payment_method == Order.PaymentMethod.COD
                and not order.is_paid
                and not cod_collected
            ):
                return Response(
                    {'detail': 'Confirm Cash on Delivery collection before completing this order.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            profile = DeliveryPartnerProfile.objects.filter(user_id=request.user.id).first()
            now = timezone.now()
            order.status = Order.Status.DELIVERED
            order.delivered_at = now
            order.payment_status = Order.PaymentStatus.PAID
            order.is_paid = True
            order.save(
                update_fields=[
                    'status',
                    'delivered_at',
                    'payment_status',
                    'is_paid',
                    'updated_at',
                ]
            )

            rider_name = (request.user.get_full_name() or request.user.username).strip()
            create_tracking_event(
                order,
                OrderTrackingEvent.EventType.DELIVERED,
                'Delivered',
                f'Verified with 4-digit OTP and handed over by {rider_name}.',
                actor=request.user,
                latitude=profile.current_lat if profile else None,
                longitude=profile.current_lng if profile else None,
            )

        order = (
            Order.objects.select_related('shop', 'customer')
            .prefetch_related('items', 'tracking_events', 'tracking_events__actor')
            .get(pk=pk)
        )
        return Response(RiderOrderSerializer(order).data)


class OrderTrackingView(APIView):
    """
    GET /api/orders/<id>/tracking/
    Full tracking timeline, ETA, assigned rider info, and OTP (for customer/admin only).
    """

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        try:
            order = (
                Order.objects.select_related(
                    'shop',
                    'customer',
                    'delivery_partner',
                    'delivery_partner__delivery_profile',
                )
                .prefetch_related('tracking_events', 'tracking_events__actor')
                .get(pk=pk)
            )
        except Order.DoesNotExist:
            return Response(
                {'detail': 'Order not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        user = request.user
        is_authorized = (
            user.id in (order.customer_id, order.shop.owner_id, order.delivery_partner_id)
            or _is_admin_user(user)
        )
        if not is_authorized:
            return Response(
                {'detail': 'You do not have permission to track this order.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        can_view_otp = (order.customer_id == user.id) or _is_admin_user(user)
        return Response(
            {
                'order_id': order.id,
                'status': order.status,
                'fulfillment_type': order.fulfillment_type,
                'fulfillment_method': order.fulfillment_type,
                'payment_method': order.payment_method,
                'payment_status': order.payment_status,
                'is_paid': order.is_paid,
                'estimated_delivery_at': order.estimated_delivery_at,
                'assigned_at': order.assigned_at,
                'picked_up_at': order.picked_up_at,
                'delivered_at': order.delivered_at,
                'delivery_partner': build_delivery_partner_summary(
                    order, include_location=True
                ),
                'shop_location': build_shop_location(order.shop),
                'tracking_events': OrderTrackingEventSerializer(
                    order.tracking_events.all(), many=True
                ).data,
                'delivery_otp': (order.delivery_otp or None) if can_view_otp else None,
            }
        )
