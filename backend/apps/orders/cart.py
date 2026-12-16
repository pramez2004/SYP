"""Cart identity and ordering shared by checkout and every cart writer."""

import hashlib
import json
import re
from uuid import UUID, uuid4

from django.db import transaction
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import BasePermission

from apps.authentication.models import User

from apps.marketplace.models import Product, Shop
from .models import CartItem, CartState


BUYER_ROLES = {User.Role.CUSTOMER, User.Role.SELLER, User.Role.DELIVERY, User.Role.PANDIT}


class IsBuyer(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return user.is_authenticated and user.is_active and user.role in BUYER_ROLES


def validate_personal_purchase(shop, buyer_id):
    if shop.owner_id == buyer_id:
        raise ValidationError({'detail': 'You cannot purchase from your own shop.'})


UUID4 = r'[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
REVISION_PATTERN = rf'\Av1\.({UUID4})\.({UUID4})\.[0-9a-f]{{64}}\Z'


def lock_cart(customer_id):
    """The unique customer FK arbitrates creation, including the first write for an old cart."""
    if not transaction.get_connection().in_atomic_block:
        raise RuntimeError('Cart writes require an atomic transaction.')
    cart, _ = CartState.objects.get_or_create(customer_id=customer_id)
    return CartState.objects.select_for_update().get(pk=cart.pk)


def advance_cart(cart):
    cart.generation = uuid4()
    cart.save(update_fields=['generation'])


def cart_items(customer_id):
    return CartItem.objects.filter(user_id=customer_id).select_related('product__shop', 'product__category')


def lock_cart_products(product_ids):
    """Lock existing products, then their shops, before physical cart writes."""
    products = Product.objects.select_for_update(of=('self',)).filter(pk__in=product_ids).order_by('pk')
    by_id = {product.pk: product for product in products}
    shop_ids = {product.shop_id for product in by_id.values()}
    shops = Shop.objects.select_for_update(no_key=True).filter(pk__in=shop_ids).order_by('pk')
    shops_by_id = {shop.pk: shop for shop in shops}
    for product in by_id.values():
        product.shop = shops_by_id[product.shop_id]
    return by_id


def canonical_digest(value):
    encoded = json.dumps(value, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode('utf-8')
    return hashlib.sha256(encoded).hexdigest()


def cart_revision(cart, items):
    lines = []
    for item in sorted(items, key=lambda line: line.pk):
        product = item.product
        shop = product.shop
        lines.append((item.pk, product.pk, item.quantity, shop.pk, shop.owner_id,
                      shop.city.strip().lower(), format(product.effective_price, '.2f')))
    fingerprint = canonical_digest(['cart-v1', str(cart.public_id), str(cart.generation), lines])
    return f'v1.{cart.public_id}.{cart.generation}.{fingerprint}'


def revision_identity(value):
    match = re.fullmatch(REVISION_PATTERN, value) if isinstance(value, str) else None
    if not match:
        raise ValidationError({'cart_revision': 'A valid reviewed cart revision is required.'})
    return UUID(match[1]), UUID(match[2])


def checkout_key(value):
    if not isinstance(value, str) or not re.fullmatch(UUID4, value):
        raise ValidationError({'checkout_key': 'A canonical UUIDv4 idempotency key is required.'})
    return UUID(value)
