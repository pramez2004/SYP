"""Commit and retire purchase identities under the shared cart guard."""

from decimal import Decimal

from django.db import transaction
from rest_framework.exceptions import APIException, ValidationError

from .cart import advance_cart, canonical_digest, cart_items, cart_revision, lock_cart, lock_cart_products, revision_identity
from .cart import validate_personal_purchase
from .models import CartItem, Checkout, Order, OrderItem, OrderTrackingEvent, PaymentTransaction
from .payments import PaymentConfigurationError, PaymentGatewayError, generate_transaction_uuid, validate_khalti_initiation


ESEWA_BRIDGE_KEY = 'esewa_bridge'


class CheckoutConflict(APIException):
    status_code = 409

    def __init__(self, code, detail, **fields):
        super().__init__({'code': code, 'detail': detail, **fields})


class CheckoutGatewayUnavailable(APIException):
    status_code = 503
    default_detail = 'The payment gateway is unavailable.'


def cart_changed():
    return CheckoutConflict('cart_changed', 'Review the current cart before trying again.')


def checkout_abandoned():
    return CheckoutConflict('checkout_abandoned', 'This checkout intent has been retired.')


def _consumed_checkout(cart, generation):
    return cart.checkouts.filter(source_generation=generation, disposition=Checkout.Disposition.COMMITTED).first()


def _checkout_quote(items, fields):
    shops = {}
    for item in items:
        product = item.product
        shop = product.shop
        validate_personal_purchase(shop, item.user_id)
        if not shop.is_active or not shop.is_verified:
            raise ValidationError({'detail': f'Shop "{shop.name}" is currently inactive or not verified.'})
        if (
            fields['fulfillment_type'] == Order.FulfillmentType.DELIVERY
            and fields['delivery_city'].lower() != shop.city.strip().lower()
        ):
            raise ValidationError({'detail': (
                f'Delivery city "{fields["delivery_city"]}" does not match '
                f'shop city "{shop.city}" for shop "{shop.name}" (product "{product.name_en}").'
            )})
        if not product.is_available:
            raise ValidationError({'detail': f'Product "{product.name_en}" is currently unavailable.'})
        if product.effective_price <= 0:
            raise ValidationError({'detail': f'Product "{product.name_en}" has an invalid price.'})
        if item.quantity <= 0 or item.quantity > product.stock:
            raise ValidationError({'detail': (
                f'Insufficient stock for "{product.name_en}". '
                f'Requested: {item.quantity}, available: {product.stock}.'
            )})
        shops.setdefault(shop.pk, []).append(item)
    return shops


def _reserve_orders(checkout, actor, shops, subtotals, fields):
    orders = []
    for shop_id, lines in shops.items():
        order = Order.objects.create(
            checkout=checkout, customer=actor, shop_id=shop_id,
            subtotal=subtotals[shop_id], total=subtotals[shop_id], **fields,
        )
        for item in lines:
            product = item.product
            OrderItem.objects.create(
                order=order, product=product, product_name=product.name_en,
                unit_price=product.effective_price, quantity=item.quantity, line_total=item.line_total,
                reservation_state=OrderItem.ReservationState.RESERVED,
            )
            product.stock -= item.quantity
            product.save(update_fields=['stock'])
        OrderTrackingEvent.objects.create(
            order=order, event_type=OrderTrackingEvent.EventType.PLACED, title='Order Placed',
            description=f'Order placed at {lines[0].product.shop.name} ({order.payment_method.upper()}).',
            actor=actor,
        )
        orders.append(order)
    return orders


@transaction.atomic
def submit_checkout(actor, key, revision, fields):
    cart_id, generation = revision_identity(revision)
    cart = lock_cart(actor.pk)
    if cart.public_id != cart_id:
        raise cart_changed()

    fingerprint = canonical_digest(['checkout-v1', actor.pk, revision, fields])
    original = cart.checkouts.filter(key=key).first()
    if original is not None:
        if original.disposition == Checkout.Disposition.ABANDONED:
            raise checkout_abandoned()
        if original.fingerprint_version != 1 or original.fingerprint != fingerprint:
            raise CheckoutConflict('checkout_key_conflict', 'The key belongs to a different checkout request.')
        return original, False

    prior = _consumed_checkout(cart, generation)
    if prior:
        raise CheckoutConflict(
            'cart_already_consumed', 'This cart generation has already been checked out.', checkout_key=str(prior.key),
        )
    if generation != cart.generation:
        raise cart_changed()

    cart_rows = cart_items(actor.pk).order_by('pk')
    products = lock_cart_products(list(cart_rows.values_list('product_id', flat=True)))
    items = list(cart_rows)
    for item in items:
        if item.product_id not in products:
            raise cart_changed()
        item.product = products[item.product_id]
    if revision != cart_revision(cart, items):
        raise cart_changed()
    if not items:
        raise ValidationError({'detail': 'Your cart is empty.'})

    shops = _checkout_quote(items, fields)
    subtotals = {shop_id: sum(item.line_total for item in lines) for shop_id, lines in shops.items()}
    total = sum(subtotals.values(), Decimal('0.00'))
    method = fields['payment_method']
    maximum = Decimal('99999999.99')
    if any(amount > maximum for amount in subtotals.values()) or (method != Order.PaymentMethod.COD and total > maximum):
        raise ValidationError({'detail': 'The checkout amount exceeds the supported range.'})
    if method == Order.PaymentMethod.KHALTI:
        try:
            validate_khalti_initiation(total)
        except PaymentConfigurationError:
            raise CheckoutGatewayUnavailable() from None
        except PaymentGatewayError as exc:
            raise ValidationError({'detail': str(exc)}) from None

    checkout = cart.checkouts.create(
        key=key, source_generation=generation, source_revision=revision, disposition=Checkout.Disposition.COMMITTED,
        fingerprint_version=1, fingerprint=fingerprint,
    )
    orders = _reserve_orders(checkout, actor, shops, subtotals, fields)
    _, deleted = CartItem.objects.filter(user=actor, pk__in=[item.pk for item in items]).delete()
    if deleted.get(CartItem._meta.label, 0) != len(items):
        raise cart_changed()
    advance_cart(cart)

    if method != Order.PaymentMethod.COD:
        tx = PaymentTransaction.objects.create(
            checkout=checkout, transaction_uuid=generate_transaction_uuid(), user=actor, gateway=method, amount=total,
            initiation_state=PaymentTransaction.InitiationState.NOT_STARTED if method == Order.PaymentMethod.KHALTI else None,
            raw_response={ESEWA_BRIDGE_KEY: 'ready'} if method == Order.PaymentMethod.ESEWA else {},
        )
        tx.orders.add(*orders)
    return checkout, True


@transaction.atomic
def abandon_checkout(actor, key, revision):
    cart_id, generation = revision_identity(revision)
    cart = lock_cart(actor.pk)
    if cart.public_id != cart_id:
        raise cart_changed()

    original = cart.checkouts.filter(key=key).first()
    if original is not None:
        return original
    prior = _consumed_checkout(cart, generation)
    if prior:
        return prior

    retired = cart.checkouts.create(
        key=key, source_generation=generation, source_revision=revision, disposition=Checkout.Disposition.ABANDONED,
    )
    if generation == cart.generation:
        advance_cart(cart)
    return retired
