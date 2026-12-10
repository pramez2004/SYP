from django.contrib import admin, messages
from django.db import transaction

from .booking_lifecycle import _lock_profile, _lock_users, can_place_review_hold, place_review_hold
from .models import BookingMessage, PanditBooking, PanditProfile, PanditReview


class BookingHistoryAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(PanditProfile)
class PanditProfileAdmin(admin.ModelAdmin):
    list_display = (
        'display_name',
        'tradition',
        'city',
        'years_experience',
        'consultation_fee',
        'ceremony_base_fee',
        'is_verified',
        'is_available',
        'average_rating',
        'total_reviews',
    )
    list_filter = ('tradition', 'city', 'is_verified', 'is_available')
    search_fields = ('display_name', 'display_name_ne', 'qualification', 'user__username')

    def get_readonly_fields(self, request, obj=None):
        return ('user',) if obj else ()

    def has_delete_permission(self, request, obj=None):
        return False

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        _lock_users(obj.user_id)
        if not change:
            return super().save_model(request, obj, form, change)
        _lock_profile(obj.pk)
        changed = set(form.changed_data) & {field.name for field in obj._meta.concrete_fields}
        if changed:
            obj.save(update_fields=[*sorted(changed), 'updated_at'])


class LegacyPaymentPreferenceFilter(admin.SimpleListFilter):
    title = 'legacy payment preference (unverified)'
    parameter_name = 'legacy_payment_preference'

    def lookups(self, request, model_admin):
        return PanditBooking.PaymentMethod.choices

    def queryset(self, request, queryset):
        if self.value() in PanditBooking.PaymentMethod.values:
            return queryset.filter(scheduled_start_at__isnull=True, payment_method=self.value())
        return queryset


class LegacyPaidClaimFilter(admin.SimpleListFilter):
    title = 'legacy paid claim (unverified)'
    parameter_name = 'legacy_paid_claim'

    def lookups(self, request, model_admin):
        return [('recorded', 'Recorded claim'), ('absent', 'No recorded claim')]

    def queryset(self, request, queryset):
        if self.value() in ('recorded', 'absent'):
            return queryset.filter(scheduled_start_at__isnull=True, is_paid=self.value() == 'recorded')
        return queryset


@admin.register(PanditBooking)
class PanditBookingAdmin(BookingHistoryAdmin):
    list_display = (
        'booking_code',
        'customer',
        'pandit',
        'booking_type',
        'service_mode',
        'status',
        'quoted_fee',
        'estimated_platform_commission',
        'estimated_pandit_entitlement',
        'legacy_paid_claim',
        'preferred_date_ad',
        'review_required_at',
    )
    list_filter = ('status', 'booking_type', 'service_mode', LegacyPaymentPreferenceFilter, LegacyPaidClaimFilter, 'city')
    search_fields = ('booking_code', 'customer__username', 'pandit__display_name')
    exclude = ('platform_commission_amount', 'pandit_payout_amount', 'is_paid', 'payment_method', 'advance_amount')
    readonly_fields = (
        'estimated_platform_commission', 'estimated_pandit_entitlement', 'legacy_paid_claim',
        'legacy_payment_preference', 'legacy_advance_estimate', 'verified_collections', 'actual_payouts',
    )
    actions = ['flag_for_review']

    @admin.display(description='Estimated platform commission', ordering='platform_commission_amount')
    def estimated_platform_commission(self, obj):
        return obj.platform_commission_amount

    @admin.display(description='Estimated Pandit entitlement', ordering='pandit_payout_amount')
    def estimated_pandit_entitlement(self, obj):
        return obj.pandit_payout_amount

    @admin.display(description='Legacy paid claim (unverified)')
    def legacy_paid_claim(self, obj):
        if obj.scheduled_start_at is not None:
            return 'Unavailable'
        return 'Recorded claim' if obj.is_paid else 'No recorded claim'

    @admin.display(description='Legacy payment preference (unverified)')
    def legacy_payment_preference(self, obj):
        if obj.scheduled_start_at is None:
            return obj.get_payment_method_display()
        return 'Unavailable'

    @admin.display(description='Legacy advance estimate (unverified)')
    def legacy_advance_estimate(self, obj):
        if obj.scheduled_start_at is None:
            return obj.advance_amount
        return 'Unavailable'

    @admin.display(description='Verified collections')
    def verified_collections(self, obj):
        return 'Unavailable'

    @admin.display(description='Actual payouts')
    def actual_payouts(self, obj):
        return 'Unavailable'

    def has_review_hold_permission(self, request):
        return self.has_view_permission(request) and can_place_review_hold(request.user)

    @admin.action(description='Flag for unresolved payment or booking review', permissions=['review_hold'])
    def flag_for_review(self, request, queryset):
        for booking_id in queryset.order_by('pk').values_list('pk', flat=True):
            place_review_hold(
                request.user.pk, booking_id,
                lambda booking: self.log_change(request, booking, 'Placed an unresolved booking review hold.'),
            )
        self.message_user(request, 'Selected bookings are flagged for review.', level=messages.SUCCESS)


@admin.register(BookingMessage)
class BookingMessageAdmin(BookingHistoryAdmin):
    list_display = ('booking', 'sender', 'created_at')
    search_fields = ('booking__booking_code', 'sender__username', 'message')


@admin.register(PanditReview)
class PanditReviewAdmin(BookingHistoryAdmin):
    list_display = ('booking', 'pandit', 'customer', 'rating', 'created_at')
    list_filter = ('rating',)
