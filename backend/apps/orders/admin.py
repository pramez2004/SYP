from django.contrib import admin
from django.core.exceptions import PermissionDenied
from .models import (
    CartItem,
    Order,
    OrderItem,
    OrderTrackingEvent,
    PaymentReconciliationReceipt,
    PaymentTransaction,
)
from .payments import KHALTI_SESSION_KEY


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
        'picked_up_at', 'estimated_delivery_at', 'delivered_at', 'payment_method',
    )
    inlines = [OrderItemInline, OrderTrackingEventInline]

    def has_change_permission(self, request, obj=None):
        if obj is not None and self._is_wallet_order(obj):
            return False
        return super().has_change_permission(request, obj)

    def has_delete_permission(self, request, obj=None):
        if obj is not None and self._is_wallet_order(obj):
            return False
        return super().has_delete_permission(request, obj)

    def delete_queryset(self, request, queryset):
        # Django evaluates bulk deletion permissions at the model level.
        if queryset.exclude(payment_method=Order.PaymentMethod.COD).exists() or queryset.filter(
            payment_transactions__isnull=False,
        ).exists():
            raise PermissionDenied
        super().delete_queryset(request, queryset)

    @staticmethod
    def _is_wallet_order(order):
        return order.payment_method != Order.PaymentMethod.COD or order.payment_transactions.exists()


@admin.register(OrderTrackingEvent)
class OrderTrackingEventAdmin(admin.ModelAdmin):
    list_display = ('id', 'order', 'event_type', 'title', 'actor', 'created_at')
    list_filter = ('event_type', 'created_at')
    search_fields = ('order__id', 'title', 'description', 'actor__username')
    readonly_fields = ('created_at',)


class ReadOnlyPaymentAdmin(admin.ModelAdmin):
    def has_view_permission(self, request, obj=None):
        return request.user.has_perm(f'{self.opts.app_label}.view_{self.opts.model_name}')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(PaymentTransaction)
class PaymentTransactionAdmin(ReadOnlyPaymentAdmin):
    list_display = (
        'id', 'transaction_uuid', 'user', 'gateway',
        'amount', 'status', 'gateway_ref_id', 'pidx', 'created_at',
    )
    list_filter = ('gateway', 'status', 'created_at')
    search_fields = ('transaction_uuid', 'gateway_ref_id', 'pidx', 'user__username')

    def get_exclude(self, request, obj=None):
        excluded = super().get_exclude(request, obj)
        if obj and isinstance(obj.raw_response, dict) and KHALTI_SESSION_KEY in obj.raw_response:
            return (*(excluded or ()), 'raw_response')
        return excluded


@admin.register(PaymentReconciliationReceipt)
class PaymentReconciliationReceiptAdmin(ReadOnlyPaymentAdmin):
    list_display = (
        'payment', 'gateway', 'provider_reference', 'expected_amount', 'received_amount',
        'currency', 'reason', 'status', 'verified_at',
    )
    list_filter = ('status', 'gateway', 'reason', 'verified_at')
    search_fields = ('payment__transaction_uuid', 'provider_reference', 'provider_payment_id')
    list_select_related = ('payment',)


@admin.register(CartItem)
class CartItemAdmin(admin.ModelAdmin):
    list_display = ('user', 'product', 'quantity', 'added_at')
    list_filter = ('added_at',)
    search_fields = ('user__username', 'product__name_en')
