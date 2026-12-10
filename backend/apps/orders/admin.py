from django.contrib import admin
from django.db.models import Exists, OuterRef, Q
from .models import (
    CartItem,
    Order,
    OrderItem,
    OrderTrackingEvent,
    PaymentReconciliationReceipt,
    PaymentTransaction,
)
from .payments import KHALTI_SESSION_KEY


class ReadOnlyOrderAdmin(admin.ModelAdmin):
    def has_view_permission(self, request, obj=None):
        return request.user.has_perm(f'{self.opts.app_label}.view_{self.opts.model_name}')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    can_delete = False
    readonly_fields = ('product', 'product_name', 'unit_price', 'quantity', 'line_total', 'reservation_state')

    def has_add_permission(self, request, obj=None):
        return False


class OrderTrackingEventInline(admin.TabularInline):
    model = OrderTrackingEvent
    extra = 0
    can_delete = False
    readonly_fields = ('event_type', 'title', 'description', 'actor', 'latitude', 'longitude', 'created_at')

    def has_add_permission(self, request, obj=None):
        return False


class ReservationReviewFilter(admin.SimpleListFilter):
    title = 'reservation history'
    parameter_name = 'reservation_review'

    def lookups(self, request, model_admin):
        return (('required', 'Unproven reservation'),)

    def queryset(self, request, queryset):
        if self.value() == 'required':
            lines = OrderItem.objects.filter(order_id=OuterRef('pk'))
            return queryset.filter(
                Q(~Exists(lines)) | Q(Exists(lines.filter(reservation_state__isnull=True)))
            )
        return queryset


@admin.register(Order)
class OrderAdmin(ReadOnlyOrderAdmin):
    exclude = ('delivery_otp',)
    list_display = (
        'id', 'customer', 'shop', 'delivery_partner', 'status', 'total',
        'payment_method', 'payment_status', 'is_paid', 'placed_at',
    )
    list_filter = ('status', 'payment_method', 'payment_status', 'is_paid', 'delivery_city', ReservationReviewFilter)
    search_fields = ('customer__username', 'shop__name', 'delivery_partner__username')
    inlines = [OrderItemInline, OrderTrackingEventInline]


@admin.register(OrderTrackingEvent)
class OrderTrackingEventAdmin(ReadOnlyOrderAdmin):
    list_display = ('id', 'order', 'event_type', 'title', 'actor', 'created_at')
    list_filter = ('event_type', 'created_at')
    search_fields = ('order__id', 'title', 'description', 'actor__username')


@admin.register(PaymentTransaction)
class PaymentTransactionAdmin(ReadOnlyOrderAdmin):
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
class PaymentReconciliationReceiptAdmin(ReadOnlyOrderAdmin):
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
