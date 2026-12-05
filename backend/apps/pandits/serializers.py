from decimal import Decimal
from django.utils import timezone
from rest_framework import serializers

from apps.festivals.models import Festival, LifeRitual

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

    class Meta:
        model = PanditBooking
        fields = [
            'id',
            'booking_code',
            'status',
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
        ]

    def get_has_review(self, obj):
        return hasattr(obj, 'review')


class PanditBookingDetailSerializer(PanditBookingListSerializer):
    messages = BookingMessageSerializer(many=True, read_only=True)
    review = PanditReviewSerializer(read_only=True)

    class Meta(PanditBookingListSerializer.Meta):
        fields = [*PanditBookingListSerializer.Meta.fields, 'messages', 'review']


class PanditBookingCreateSerializer(serializers.ModelSerializer):
    """Customer input for creating a mediated Pandit consultation or ceremony booking."""

    city = serializers.CharField(required=False, allow_blank=True)
    customer_phone = serializers.CharField(required=False, allow_blank=True)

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
            'preferred_date_bs',
            'time_slot',
            'city',
            'address',
            'customer_phone',
            'notes',
            'payment_method',
        ]

    def validate_pandit(self, value):
        if not value.is_verified:
            raise serializers.ValidationError('You can only book verified Pandits.')
        return value

    def validate_preferred_date_ad(self, value):
        if value < timezone.localdate():
            raise serializers.ValidationError('Preferred date cannot be in the past.')
        return value

    def validate(self, attrs):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        city = (attrs.get('city') or '').strip()
        if not city and user is not None:
            city = (user.city or '').strip()
        if not city:
            raise serializers.ValidationError({'city': 'City is required for booking mediation.'})
        attrs['city'] = city

        phone = (attrs.get('customer_phone') or '').strip()
        if not phone and user is not None:
            phone = (user.phone_number or '').strip()
        attrs['customer_phone'] = phone

        if (
            attrs.get('service_mode', PanditBooking.ServiceMode.HOME_VISIT)
            == PanditBooking.ServiceMode.HOME_VISIT
            and not (attrs.get('address') or '').strip()
            and user is not None
            and (user.address or '').strip()
        ):
            attrs['address'] = user.address.strip()

        return attrs


class BookingMessageCreateSerializer(serializers.Serializer):
    message = serializers.CharField(min_length=1, max_length=2000, trim_whitespace=True)


class BookingProposeSerializer(serializers.Serializer):
    confirmed_date_ad = serializers.DateField(required=False, allow_null=True)
    confirmed_sait_note = serializers.CharField(max_length=255, required=False, allow_blank=True)
    quoted_fee = serializers.DecimalField(max_digits=10, decimal_places=2, required=False)
    message = serializers.CharField(max_length=2000, required=False, allow_blank=True)

    def validate_quoted_fee(self, value):
        if value <= Decimal('0'):
            raise serializers.ValidationError('Quoted fee must be greater than 0.')
        return value


class BookingConfirmSerializer(serializers.Serializer):
    payment_method = serializers.ChoiceField(
        choices=PanditBooking.PaymentMethod.choices,
        default=PanditBooking.PaymentMethod.COD,
    )


class BookingDeclineSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True)


class PanditReviewCreateSerializer(serializers.Serializer):
    rating = serializers.IntegerField(min_value=1, max_value=5)
    comment = serializers.CharField(max_length=1500, required=False, allow_blank=True)
