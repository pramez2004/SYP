from django.contrib import admin
from .models import Order, OrderItem, CartItem, PaymentTransaction


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = ('product_name', 'unit_price', 'quantity', 'line_total')


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = (
        'id', 'customer', 'shop', 'status', 'total',
        'payment_method', 'payment_status', 'is_paid', 'placed_at',
    )
    list_filter = ('status', 'payment_method', 'payment_status', 'is_paid', 'delivery_city')
    search_fields = ('customer__username', 'shop__name')
    readonly_fields = ('placed_at', 'confirmed_at', 'delivered_at')
    inlines = [OrderItemInline]


@admin.register(PaymentTransaction)
class PaymentTransactionAdmin(admin.ModelAdmin):
    list_display = (
        'id', 'transaction_uuid', 'user', 'gateway',
        'amount', 'status', 'gateway_ref_id', 'pidx', 'created_at',
    )
    list_filter = ('gateway', 'status', 'created_at')
    search_fields = ('transaction_uuid', 'gateway_ref_id', 'pidx', 'user__username')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(CartItem)
class CartItemAdmin(admin.ModelAdmin):
    list_display = ('user', 'product', 'quantity', 'added_at')
    list_filter = ('added_at',)
    search_fields = ('user__username', 'product__name_en')
