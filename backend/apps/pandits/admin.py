from django.contrib import admin

from .models import BookingMessage, PanditBooking, PanditProfile, PanditReview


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


@admin.register(PanditBooking)
class PanditBookingAdmin(admin.ModelAdmin):
    list_display = (
        'booking_code',
        'customer',
        'pandit',
        'booking_type',
        'service_mode',
        'status',
        'quoted_fee',
        'platform_commission_amount',
        'pandit_payout_amount',
        'is_paid',
        'preferred_date_ad',
    )
    list_filter = ('status', 'booking_type', 'service_mode', 'payment_method', 'is_paid', 'city')
    search_fields = ('booking_code', 'customer__username', 'pandit__display_name')


@admin.register(BookingMessage)
class BookingMessageAdmin(admin.ModelAdmin):
    list_display = ('booking', 'sender', 'created_at')
    search_fields = ('booking__booking_code', 'sender__username', 'message')


@admin.register(PanditReview)
class PanditReviewAdmin(admin.ModelAdmin):
    list_display = ('booking', 'pandit', 'customer', 'rating', 'created_at')
    list_filter = ('rating',)
