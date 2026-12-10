"""Order catalog cascade locks before Django's collector writes dependent cart rows."""

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.db.models import Q
from django.db.models.deletion import ProtectedError

from apps.orders.cart import lock_cart
from apps.orders.models import CartItem
from .models import Product, Shop


class CatalogChanged(Exception):
    """The deletion target changed while the operation waited for its locks."""


class OrderedCatalogDeletionAdmin:
    def get_deleted_objects(self, objs, request):
        deleted, counts, permissions, protected = super().get_deleted_objects(objs, request)
        # Preserve the original cascade permission even though direct CartItem admin writes are disabled.
        if request.user.has_perm('orders.delete_cartitem'):
            permissions.discard(CartItem._meta.verbose_name)
        return deleted, counts, permissions, protected

    def delete_model(self, request, obj):
        self._delete_catalog([obj.pk])

    def delete_queryset(self, request, queryset):
        self._delete_catalog(queryset.values_list('pk', flat=True))

    def _delete_catalog(self, ids):
        try:
            delete_catalog_rows(self.model, ids)
        except CatalogChanged as exc:
            raise PermissionDenied('The records changed during deletion. Review them before trying again.') from exc
        except ProtectedError as exc:
            raise PermissionDenied('This record has linked purchase history. Deactivate it instead.') from exc


@transaction.atomic
def delete_catalog_rows(model, target_ids, *, owner_id=None):
    ids = sorted(set(target_ids))
    user_model = get_user_model()
    user_ids = ids if model is user_model else []
    for user_id in user_ids:
        if not user_model.objects.filter(pk=user_id).exists():
            raise CatalogChanged()
        lock_cart(user_id)

    owned_shops = Shop.objects.filter(owner_id__in=user_ids)
    shop_ids = ids if model is Shop else list(owned_shops.values_list('pk', flat=True))
    managed_products = Product.objects.filter(Q(shop_id__in=shop_ids) | Q(pk__in=ids if model is Product else []))
    catalog_product_ids = set(managed_products.values_list('pk', flat=True))
    cart_product_ids = set(CartItem.objects.filter(user_id__in=user_ids).values_list('product_id', flat=True))

    products = list(
        Product.objects.select_for_update(of=('self',)).filter(pk__in=catalog_product_ids | cart_product_ids).order_by('pk'),
    )
    product_shop_ids = {product.shop_id for product in products} if model is Product else set()
    shops = list(Shop.objects.select_for_update(of=('self',)).filter(pk__in=set(shop_ids) | product_shop_ids).order_by('pk'))
    if user_ids:
        list(user_model.objects.select_for_update(of=('self',)).filter(pk__in=user_ids).order_by('pk'))
        if set(owned_shops.values_list('pk', flat=True)) != set(shop_ids):
            raise CatalogChanged()
    if set(managed_products.values_list('pk', flat=True)) != catalog_product_ids:
        raise CatalogChanged()

    queryset = model.objects.filter(pk__in=ids)
    if queryset.count() != len(ids):
        raise CatalogChanged()
    if owner_id is not None and any(shop.owner_id != owner_id for shop in shops):
        raise PermissionDenied('Only the current shop owner can delete this catalog record.')
    queryset.delete()
