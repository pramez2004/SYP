from django.contrib import admin
from django.core.exceptions import PermissionDenied
from django.db import transaction
from .catalog_deletion import OrderedCatalogDeletionAdmin
from .models import Category, Shop, Product


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ('name_en', 'name_ne', 'slug', 'order')
    search_fields = ('name_en', 'name_ne', 'slug')
    prepopulated_fields = {'slug': ('name_en',)}


@admin.register(Shop)
class ShopAdmin(OrderedCatalogDeletionAdmin, admin.ModelAdmin):
    list_display = ('name', 'owner', 'city', 'is_verified', 'is_active', 'rating')
    list_filter = ('city', 'is_verified', 'is_active')
    list_editable = ('is_verified', 'is_active')
    search_fields = ('name', 'owner__username', 'city')
    fields = (
        'owner', 'name', 'description', 'phone', 'city', 'address',
        'logo', 'banner', 'is_verified', 'is_active', 'rating', 'total_reviews',
    )

    def get_readonly_fields(self, request, obj=None):
        if obj is not None and obj.orders.exists():
            return ('owner',)
        return ()

    @transaction.atomic
    def changelist_view(self, request, extra_context=None):
        return super().changelist_view(request, extra_context)

    def _get_list_editable_queryset(self, request, prefix):
        rows = super()._get_list_editable_queryset(request, prefix)
        # A posted formset can save rows in request order. Lock the batch before any writes.
        list(rows.order_by('pk').select_for_update(of=('self',), no_key=True))
        return rows

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        if change:
            current = Shop.objects.select_for_update(no_key=True).get(pk=obj.pk)
            if 'owner' not in form.changed_data:
                obj.owner_id = current.owner_id
            elif obj.owner_id != current.owner_id and current.orders.exists():
                raise PermissionDenied('A shop with linked order history cannot change owners.')
        super().save_model(request, obj, form, change)


@admin.register(Product)
class ProductAdmin(OrderedCatalogDeletionAdmin, admin.ModelAdmin):
    list_display = ('name_en', 'shop', 'category', 'price', 'discount_price', 'stock', 'is_available')
    list_filter = ('category', 'shop__city', 'is_available')
    search_fields = ('name_en', 'name_ne', 'shop__name')

    def get_readonly_fields(self, request, obj=None):
        if obj is not None and obj.order_items.exists():
            return ('shop',)
        return ()

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        if not change:
            super().save_model(request, obj, form, change)
            return
        current = Product.objects.select_for_update().get(pk=obj.pk)
        if 'shop' not in form.changed_data:
            obj.shop_id = current.shop_id
        elif obj.shop_id != current.shop_id and current.order_items.exists():
            raise PermissionDenied('A product with linked order history cannot change shops.')
        if 'stock' not in form.changed_data:
            obj.stock = current.stock
        super().save_model(request, obj, form, change)
