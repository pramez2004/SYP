from datetime import time
from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from apps.festivals.models import Festival, LifeRitual

from .booking_lifecycle import allowed_actions, discoverable_pandits, lifecycle_state, nepal_interval, requires_review
from .models import BookingMessage, PanditBooking, PanditProfile, PanditReview


class SpecialtyRitualSerializer(serializers.ModelSerializer):
    """Lightweight LifeRitual summary embedded on Pandit profiles and bookings."""

    class Meta:
        model = LifeRitual
        fields = ['id', 'slug', 'name_en', 'name_ne', 'category', 'tradition']


class FestivalRefSerializer(serializers.ModelSerializer):
    """Lightweight Festival summary embedded on Pandit bookings when linked."""

    class Meta:
        model = Festival
        fields = ['id', 'slug', 'name_en', 'name_ne', 'tradition', 'date_start']


class PanditReviewSerializer(serializers.ModelSerializer):
    customer_name = serializers.SerializerMethodField()

    class Meta:
        model = PanditReview
        fields = ['id', 'booking', 'customer', 'customer_name', 'rating', 'comment', 'created_at']

    def get_customer_name(self, obj):
        return obj.customer.get_full_name() or obj.customer.username


class PanditSummarySerializer(serializers.ModelSerializer):
    """Compact Pandit card embedded inside bookings."""

    class Meta:
        model = PanditProfile
        fields = [
            'id',
            'display_name',
            'display_name_ne',
            'tradition',
            'city',
            'phone',
            'qualification',
            'average_rating',
            'total_reviews',
            'is_verified',
        ]


class PanditListSerializer(serializers.ModelSerializer):
    specialties = SpecialtyRitualSerializer(many=True, read_only=True)
    distance_km = serializers.SerializerMethodField()
    match_reason = serializers.SerializerMethodField()

    class Meta:
        model = PanditProfile
        fields = [
            'id',
            'display_name',
            'display_name_ne',
            'tradition',
            'city',
            'address',
            'service_areas',
            'latitude',
            'longitude',
            'phone',
            'years_experience',
            'qualification',
            'languages',
            'bio_en',
            'bio_ne',
            'specialties',
            'consultation_fee',
            'ceremony_base_fee',
            'is_verified',
            'is_available',
            'average_rating',
            'total_reviews',
            'distance_km',
            'match_reason',
        ]

    def get_distance_km(self, obj):
        return getattr(obj, '_distance_km', None)

    def get_match_reason(self, obj):
        return getattr(obj, '_match_reason', '')


class PanditDetailSerializer(PanditListSerializer):
    reviews = PanditReviewSerializer(many=True, read_only=True)

    class Meta(PanditListSerializer.Meta):
        fields = [*PanditListSerializer.Meta.fields, 'reviews', 'created_at', 'updated_at']


class PanditProfileUpdateSerializer(serializers.ModelSerializer):
    """Fields editable by a Pandit via PATCH /api/pandits/my-profile/."""

    class Meta:
        model = PanditProfile
        fields = [
            'is_available',
            'consultation_fee',
            'ceremony_base_fee',
            'phone',
            'address',
            'bio_en',
            'bio_ne',
            'service_areas',
            'languages',
            'latitude',
            'longitude',
        ]

    def validate_consultation_fee(self, value):
        if value <= Decimal('0'):
            raise serializers.ValidationError('Consultation fee must be greater than 0.')
        return value

    def validate_ceremony_base_fee(self, value):
        if value <= Decimal('0'):
            raise serializers.ValidationError('Ceremony base fee must be greater than 0.')
        return value


class BookingMessageSerializer(serializers.ModelSerializer):
    sender_name = serializers.SerializerMethodField()
    sender_role = serializers.CharField(source='sender.role', read_only=True)

    class Meta:
        model = BookingMessage
        fields = ['id', 'booking', 'sender', 'sender_name', 'sender_role', 'message', 'created_at']

    def get_sender_name(self, obj):
        if obj.sender.role == 'pandit' and hasattr(obj.sender, 'pandit_profile'):
            return obj.sender.pandit_profile.display_name
        return obj.sender.get_full_name() or obj.sender.username


class PanditBookingCustomerSummarySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    username = serializers.CharField()
    full_name = serializers.CharField(source='get_full_name')
    phone_number = serializers.CharField()
    city = serializers.CharField()


class PanditBookingListSerializer(serializers.ModelSerializer):
    pandit_summary = PanditSummarySerializer(source='pandit', read_only=True)
    customer_summary = PanditBookingCustomerSummarySerializer(source='customer', read_only=True)
    life_ritual_summary = SpecialtyRitualSerializer(source='life_ritual', read_only=True)
    festival_summary = FestivalRefSerializer(source='festival', read_only=True)
    has_review = serializers.SerializerMethodField()
    lifecycle_state = serializers.SerializerMethodField()
    allowed_actions = serializers.SerializerMethodField()
    review_required = serializers.SerializerMethodField()
    financial_status = serializers.SerializerMethodField()
    agreed_service_fee = serializers.SerializerMethodField()
    estimated_platform_commission = serializers.DecimalField(
        source='platform_commission_amount', max_digits=10, decimal_places=2, read_only=True,
    )
    estimated_pandit_entitlement = serializers.DecimalField(
        source='pandit_payout_amount', max_digits=10, decimal_places=2, read_only=True,
    )
    advance_amount = serializers.SerializerMethodField(method_name='get_unavailable')
    payment_method = serializers.SerializerMethodField()
    is_paid = serializers.SerializerMethodField(method_name='get_unavailable')
    pandit_payout_amount = serializers.SerializerMethodField(method_name='get_unavailable')
    verified_collections = serializers.SerializerMethodField(method_name='get_unavailable')
    actual_payouts = serializers.SerializerMethodField(method_name='get_unavailable')

    class Meta:
        model = PanditBooking
        fields = [
            'id',
            'booking_code',
            'status',
            'lifecycle_state',
            'allowed_actions',
            'review_required',
            'financial_status',
            'booking_type',
            'service_mode',
            'preferred_date_ad',
            'preferred_date_bs',
            'time_slot',
            'confirmed_date_ad',
            'confirmed_sait_note',
            'city',
            'address',
            'customer_phone',
            'custom_ritual_name',
            'notes',
            'quoted_fee',
            'agreed_service_fee',
            'estimated_platform_commission',
            'estimated_pandit_entitlement',
            'verified_collections',
            'actual_payouts',
            'platform_commission_rate',
            'platform_commission_amount',
            'pandit_payout_amount',
            'advance_amount',
            'payment_method',
            'is_paid',
            'has_review',
            'pandit',
            'pandit_summary',
            'customer',
            'customer_summary',
            'life_ritual',
            'life_ritual_summary',
            'festival',
            'festival_summary',
            'created_at',
            'updated_at',
            'completed_at',
            'scheduled_start_at',
            'scheduled_end_at',
            'accepted_at',
            'hold_expires_at',
            'customer_confirmed_at',
            'service_declared_at',
        ]

    def get_has_review(self, obj):
        return hasattr(obj, 'review')

    def get_lifecycle_state(self, obj):
        return lifecycle_state(obj, self.context.get('now') or timezone.now())

    def get_allowed_actions(self, obj):
        request = self.context.get('request')
        return allowed_actions(
            obj, obj.pandit, request.user if request else None,
            self.context.get('now') or timezone.now(), pandit_owner=obj.pandit.user,
        )

    def get_review_required(self, obj):
        return requires_review(obj)

    def get_financial_status(self, obj):
        if obj.scheduled_start_at is None and obj.is_paid:
            return 'unverified_legacy'
        return 'unavailable'

    def get_agreed_service_fee(self, obj):
        if obj.customer_confirmed_at is not None:
            return f'{obj.quoted_fee:.2f}'
        return None

    def get_unavailable(self, obj):
        return None

    def get_payment_method(self, obj):
        return 'unavailable'


class PanditBookingDetailSerializer(PanditBookingListSerializer):
    can_rebook = serializers.SerializerMethodField()
    messages = BookingMessageSerializer(many=True, read_only=True)
    review = PanditReviewSerializer(read_only=True)

    def get_can_rebook(self, obj):
        request = self.context.get('request')
        return bool(
            request and request.user.role == 'customer' and request.user.pk == obj.customer_id
            and not requires_review(obj) and self.get_lifecycle_state(obj) == 'expired'
            and discoverable_pandits().filter(pk=obj.pandit_id).exists()
        )

    class Meta(PanditBookingListSerializer.Meta):
        fields = [*PanditBookingListSerializer.Meta.fields, 'messages', 'review', 'can_rebook']


class StrictBookingInput:
    """Reject deprecated payment flags and other unsupported write fields."""

    def to_internal_value(self, data):
        if hasattr(data, 'keys'):
            unknown = set(data.keys()) - set(self.fields)
            if unknown:
                raise serializers.ValidationError({field: 'Unsupported field.' for field in sorted(unknown)})
        return super().to_internal_value(data)


class AppointmentIntervalSerializer(serializers.Serializer):
    preferred_date_ad = serializers.DateField()
    start_time = serializers.RegexField(r'\A(?:[01][0-9]|2[0-3]):[0-5][0-9]\Z', trim_whitespace=False)
    end_time = serializers.RegexField(r'\A(?:[01][0-9]|2[0-3]):[0-5][0-9]\Z', trim_whitespace=False)

    def validate(self, attrs):
        start, end = nepal_interval(
            attrs['preferred_date_ad'],
            time.fromisoformat(attrs.pop('start_time')),
            time.fromisoformat(attrs.pop('end_time')),
        )
        return {**attrs, 'scheduled_start_at': start, 'scheduled_end_at': end}


class PanditBookingCreateSerializer(StrictBookingInput, AppointmentIntervalSerializer, serializers.ModelSerializer):
    """Customer input for creating a mediated Pandit consultation or ceremony booking."""

    city = serializers.CharField(required=False, allow_blank=True, max_length=100, default='')
    customer_phone = serializers.CharField(required=False, allow_blank=True, max_length=20, default='')
    booking_type = serializers.ChoiceField(
        choices=PanditBooking.BookingType.choices, default=PanditBooking.BookingType.CEREMONY,
    )

    class Meta:
        model = PanditBooking
        fields = [
            'pandit',
            'life_ritual',
            'festival',
            'custom_ritual_name',
            'booking_type',
            'service_mode',
            'preferred_date_ad',
            'start_time',
            'end_time',
            'preferred_date_bs',
            'time_slot',
            'city',
            'address',
            'customer_phone',
            'notes',
        ]

class BookingMessageCreateSerializer(serializers.Serializer):
    message = serializers.CharField(min_length=1, max_length=2000, trim_whitespace=True)


class BookingProposeSerializer(StrictBookingInput, serializers.Serializer):
    confirmed_sait_note = serializers.CharField(max_length=255, required=False, allow_blank=True)
    quoted_fee = serializers.DecimalField(max_digits=10, decimal_places=2, required=False)
    message = serializers.CharField(max_length=2000, required=False, allow_blank=True)

    def validate_quoted_fee(self, value):
        if value <= Decimal('0'):
            raise serializers.ValidationError('Quoted fee must be greater than 0.')
        return value


class BookingSchedulingActionSerializer(StrictBookingInput, serializers.Serializer):
    """Schedule-only actions accept an empty body."""


class BookingDeclineSerializer(StrictBookingInput, serializers.Serializer):
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True)


class PanditReviewCreateSerializer(serializers.Serializer):
    rating = serializers.IntegerField(min_value=1, max_value=5)
    comment = serializers.CharField(max_length=1500, required=False, allow_blank=True)
