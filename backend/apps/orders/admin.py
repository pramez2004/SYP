from django.contrib import admin
from .models import Order, OrderItem, OrderTrackingEvent, CartItem, PaymentTransaction


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    readonly_fields = ('product_name', 'unit_price', 'quantity', 'line_total')


class OrderTrackingEventInline(admin.TabularInline):
    model = OrderTrackingEvent
    extra = 0
    readonly_fields = ('event_type', 'title', 'description', 'actor', 'latitude', 'longitude', 'created_at')


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = (
        'id', 'customer', 'shop', 'delivery_partner', 'status', 'total',
        'payment_method', 'payment_status', 'is_paid', 'placed_at',
    )
    list_filter = ('status', 'payment_method', 'payment_status', 'is_paid', 'delivery_city')
    search_fields = ('customer__username', 'shop__name', 'delivery_partner__username')
    readonly_fields = (
        'placed_at', 'confirmed_at', 'assigned_at',
        'picked_up_at', 'estimated_delivery_at', 'delivered_at',
    )
    inlines = [OrderItemInline, OrderTrackingEventInline]


@admin.register(OrderTrackingEvent)
class OrderTrackingEventAdmin(admin.ModelAdmin):
    list_display = ('id', 'order', 'event_type', 'title', 'actor', 'created_at')
    list_filter = ('event_type', 'created_at')
    search_fields = ('order__id', 'title', 'description', 'actor__username')
    readonly_fields = ('created_at',)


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
