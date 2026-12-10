from django.contrib import admin
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone
from .models import (
    CartItem,
    Order,
    OrderItem,
    OrderTrackingEvent,
    PaymentReconciliationReceipt,
    PaymentTransaction,
)


class ReadOnlyOrderAdmin(admin.ModelAdmin):
    private_lookup_fields = ()

    def lookup_allowed(self, lookup, value, request=None):
        if lookup.partition('__')[0] in self.private_lookup_fields:
            return False
        return super().lookup_allowed(lookup, value, request)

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


class OrderTrackingEventDisplay:
    @admin.display(description='Title')
    def safe_title(self, obj):
        return obj.public_title

    @admin.display(description='Description')
    def safe_description(self, obj):
        return obj.public_description


class OrderTrackingEventInline(OrderTrackingEventDisplay, admin.TabularInline):
    model = OrderTrackingEvent
    extra = 0
    can_delete = False
    fields = ('event_type', 'safe_title', 'safe_description', 'actor', 'created_at')
    readonly_fields = fields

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
    exclude = ('delivery_otp', 'tracking_assignment')
    private_lookup_fields = (*exclude, 'orderriderlocation')
    list_display = (
        'id', 'customer', 'shop', 'delivery_partner', 'status', 'total',
        'payment_method', 'payment_status', 'is_paid', 'placed_at',
    )
    list_filter = ('status', 'payment_method', 'payment_status', 'is_paid', 'delivery_city', ReservationReviewFilter)
    search_fields = ('customer__username', 'shop__name', 'delivery_partner__username')
    inlines = [OrderItemInline, OrderTrackingEventInline]


@admin.register(OrderTrackingEvent)
class OrderTrackingEventAdmin(OrderTrackingEventDisplay, ReadOnlyOrderAdmin):
    private_lookup_fields = ('latitude', 'longitude', 'title', 'description')
    list_display = ('id', 'order', 'event_type', 'safe_title', 'actor', 'created_at')
    list_filter = ('event_type', 'created_at')
    search_fields = ('order__id', 'actor__username')
    fields = ('order', 'event_type', 'safe_title', 'safe_description', 'actor', 'created_at')
    readonly_fields = fields


class InitiationReviewFilter(admin.SimpleListFilter):
    title = 'payment setup review'
    parameter_name = 'initiation_review'

    def lookups(self, request, model_admin):
        return (('required', 'Uncertain initiation'),)

    def queryset(self, request, queryset):
        if self.value() == 'required':
            cutoff = timezone.now() - PaymentTransaction.INITIATION_REVIEW_AFTER
            return queryset.filter(
                Q(initiation_state=PaymentTransaction.InitiationState.UNCERTAIN)
                | Q(initiation_state=PaymentTransaction.InitiationState.DISPATCHING, initiation_claimed_at__lte=cutoff),
            )
        return queryset


@admin.register(PaymentTransaction)
class PaymentTransactionAdmin(ReadOnlyOrderAdmin):
    list_display = (
        'id', 'transaction_uuid', 'purchase_key', 'user', 'gateway',
        'amount', 'status', 'initiation_review_state', 'initiation_claimed_at', 'created_at',
    )
    list_filter = ('gateway', 'status', InitiationReviewFilter, 'created_at')
    search_fields = ('transaction_uuid', 'checkout__key', 'user__username')
    list_select_related = ('checkout', 'user')
    fields = (
        'id', 'purchase_key', 'transaction_uuid', 'gateway', 'amount', 'status', 'created_at',
        'initiation_state', 'initiation_review_state', 'initiation_claimed_at', 'initiation_outcome_at',
        'initiation_review_reason',
        'reservation_summary',
    )
    readonly_fields = fields

    @admin.display(description='Checkout key')
    def purchase_key(self, obj):
        return obj.checkout.key if obj.checkout_id else None

    @admin.display(description='Current payment setup state')
    def initiation_review_state(self, obj):
        state = obj.current_initiation_state
        return PaymentTransaction.InitiationState(state).label if state is not None else None

    @admin.display(description='Payment setup review reason')
    def initiation_review_reason(self, obj):
        if obj.initiation_outcome:
            return obj.get_initiation_outcome_display()
        if obj.current_initiation_state == PaymentTransaction.InitiationState.UNCERTAIN:
            return 'No acknowledgement was recorded before the review threshold.'
        return None

    @admin.display(description='Reservations')
    def reservation_summary(self, obj):
        lines = OrderItem.objects.filter(order__payment_transactions=obj).order_by('order_id', 'pk')
        return '; '.join(f'Order {line.order_id}, product {line.product_id}: {line.quantity} {line.reservation_state or "unproven"}'
                         for line in lines)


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
class CartItemAdmin(ReadOnlyOrderAdmin):
    list_display = ('user', 'product', 'quantity', 'added_at')
    list_filter = ('added_at',)
    search_fields = ('user__username', 'product__name_en')
