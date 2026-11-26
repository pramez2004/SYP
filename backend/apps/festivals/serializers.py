from django.utils import timezone
from rest_framework import serializers

from .models import Festival, PujaItem, RitualStep


class RitualStepSerializer(serializers.ModelSerializer):
    class Meta:
        model = RitualStep
        fields = [
            'id',
            'festival',
            'order',
            'title_en',
            'title_ne',
            'description_en',
            'description_ne',
            'image',
        ]


class PujaItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = PujaItem
        fields = [
            'id',
            'festival',
            'name_en',
            'name_ne',
            'quantity',
            'is_essential',
        ]

    def validate_quantity(self, value):
        if not value or not value.strip():
            raise serializers.ValidationError('Quantity cannot be empty.')
        return value.strip()


class FestivalDateMixin:
    def get_date_ad(self, obj):
        return obj.format_ad_date()

    def get_date_bs(self, obj):
        return obj.format_bs_date()

    def get_days_until(self, obj):
        today = timezone.now().date()
        return (obj.date_start - today).days

    def validate(self, attrs):
        date_start = attrs.get('date_start', getattr(self.instance, 'date_start', None))
        date_end = attrs.get('date_end', getattr(self.instance, 'date_end', None))
        if date_end and date_start and date_end < date_start:
            raise serializers.ValidationError(
                {'date_end': 'End date must be on or after start date.'}
            )

        bs_end_year = attrs.get('bs_end_year', getattr(self.instance, 'bs_end_year', None))
        bs_end_month = attrs.get('bs_end_month', getattr(self.instance, 'bs_end_month', None))
        bs_end_day = attrs.get('bs_end_day', getattr(self.instance, 'bs_end_day', None))
        bs_end_parts = [bs_end_year, bs_end_month, bs_end_day]
        if any(p is not None for p in bs_end_parts) and not all(p is not None for p in bs_end_parts):
            raise serializers.ValidationError(
                'bs_end_year, bs_end_month, and bs_end_day must all be provided together.'
            )

        return attrs


class FestivalListSerializer(FestivalDateMixin, serializers.ModelSerializer):
    """Lightweight serializer for festival lists."""

    date_ad = serializers.SerializerMethodField()
    date_bs = serializers.SerializerMethodField()
    days_until = serializers.SerializerMethodField()

    class Meta:
        model = Festival
        fields = [
            'id',
            'slug',
            'name_en',
            'name_ne',
            'date_start',
            'date_end',
            'bs_year',
            'bs_month',
            'bs_day',
            'bs_end_year',
            'bs_end_month',
            'bs_end_day',
            'date_ad',
            'date_bs',
            'image',
            'is_national_holiday',
            'is_featured',
            'days_until',
        ]


class FestivalDetailSerializer(FestivalDateMixin, serializers.ModelSerializer):
    """Full festival detail with rituals and puja checklist (also used for admin writes)."""

    date_ad = serializers.SerializerMethodField()
    date_bs = serializers.SerializerMethodField()
    days_until = serializers.SerializerMethodField()
    ritual_steps = RitualStepSerializer(many=True, read_only=True)
    puja_items = PujaItemSerializer(many=True, read_only=True)

    class Meta:
        model = Festival
        fields = [
            'id',
            'slug',
            'name_en',
            'name_ne',
            'description_en',
            'description_ne',
            'significance_en',
            'significance_ne',
            'date_start',
            'date_end',
            'bs_year',
            'bs_month',
            'bs_day',
            'bs_end_year',
            'bs_end_month',
            'bs_end_day',
            'date_ad',
            'date_bs',
            'days_until',
            'image',
            'banner',
            'is_national_holiday',
            'is_featured',
            'ritual_steps',
            'puja_items',
            'created_at',
            'updated_at',
        ]
