from decimal import Decimal
from typing import TypedDict

from django.utils import timezone
from rest_framework import serializers

from apps.marketplace.models import Product
from .models import (
    LIFE_RITUAL_CATEGORY_LABELS,
    TRADITION_LABELS,
    Festival,
    LifeRitual,
    LifeRitualItem,
    LifeRitualStep,
    PujaItem,
    RitualStep,
    TrackedCelebration,
)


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


def _is_public_product(product):
    return bool(
        product
        and product.is_available
        and product.shop
        and product.shop.is_active
        and product.shop.is_verified
    )


class PublicLinkedProductMixin(serializers.ModelSerializer):
    """Shared linked-product masking rules for PujaItem and LifeRitualItem serializers."""

    product = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.all(), required=False, allow_null=True
    )
    product_name = serializers.SerializerMethodField()
    product_name_ne = serializers.SerializerMethodField()
    product_price = serializers.SerializerMethodField()
    shop_name = serializers.SerializerMethodField()

    def get_product_name(self, obj):
        if _is_public_product(obj.product):
            return obj.product.name_en
        return None

    def get_product_name_ne(self, obj):
        if _is_public_product(obj.product):
            return obj.product.name_ne or obj.product.name_en
        return None

    def get_product_price(self, obj):
        if _is_public_product(obj.product):
            return str(obj.product.effective_price)
        return None

    def get_shop_name(self, obj):
        if _is_public_product(obj.product):
            return obj.product.shop.name
        return None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not _is_public_product(instance.product):
            data['product'] = None
            data['product_name'] = None
            data['product_name_ne'] = None
            data['product_price'] = None
            data['shop_name'] = None
        return data

    def validate_quantity(self, value):
        if not value or not value.strip():
            raise serializers.ValidationError('Quantity cannot be empty.')
        return value.strip()


class PujaItemSerializer(PublicLinkedProductMixin):
    class Meta:
        model = PujaItem
        fields = [
            'id',
            'festival',
            'name_en',
            'name_ne',
            'quantity',
            'is_essential',
            'product',
            'product_name',
            'product_name_ne',
            'product_price',
            'shop_name',
        ]


class FestivalDateLabel(TypedDict):
    en: str
    ne: str


class FestivalDateMixin:
    def get_date_ad(self, obj) -> str:
        return obj.format_ad_date()

    def get_date_bs(self, obj) -> FestivalDateLabel:
        return obj.format_bs_date()

    def get_days_until(self, obj) -> int:
        today = self.context.get('calendar_today') or timezone.localdate()
        return (obj.date_start - today).days

    def get_tradition_label_en(self, obj) -> str:
        return TRADITION_LABELS.get(obj.tradition, (obj.tradition, obj.tradition))[0]

    def get_tradition_label_ne(self, obj) -> str:
        return TRADITION_LABELS.get(obj.tradition, (obj.tradition, obj.tradition))[1]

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
    tradition_label_en = serializers.SerializerMethodField()
    tradition_label_ne = serializers.SerializerMethodField()

    class Meta:
        model = Festival
        fields = [
            'id',
            'slug',
            'name_en',
            'name_ne',
            'tradition',
            'tradition_label_en',
            'tradition_label_ne',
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
    tradition_label_en = serializers.SerializerMethodField()
    tradition_label_ne = serializers.SerializerMethodField()
    ritual_steps = RitualStepSerializer(many=True, read_only=True)
    puja_items = PujaItemSerializer(many=True, read_only=True)

    class Meta:
        model = Festival
        fields = [
            'id',
            'slug',
            'name_en',
            'name_ne',
            'tradition',
            'tradition_label_en',
            'tradition_label_ne',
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


class LifeRitualStepSerializer(serializers.ModelSerializer):
    class Meta:
        model = LifeRitualStep
        fields = [
            'id',
            'ritual',
            'order',
            'title_en',
            'title_ne',
            'description_en',
            'description_ne',
        ]


class LifeRitualItemSerializer(PublicLinkedProductMixin):
    class Meta:
        model = LifeRitualItem
        fields = [
            'id',
            'ritual',
            'name_en',
            'name_ne',
            'quantity',
            'is_essential',
            'product',
            'product_name',
            'product_name_ne',
            'product_price',
            'shop_name',
        ]


class LifeRitualLabelsMixin:
    def get_category_label_en(self, obj):
        return LIFE_RITUAL_CATEGORY_LABELS.get(obj.category, (obj.category, obj.category))[0]

    def get_category_label_ne(self, obj):
        return LIFE_RITUAL_CATEGORY_LABELS.get(obj.category, (obj.category, obj.category))[1]

    def get_tradition_label_en(self, obj):
        return TRADITION_LABELS.get(obj.tradition, (obj.tradition, obj.tradition))[0]

    def get_tradition_label_ne(self, obj):
        return TRADITION_LABELS.get(obj.tradition, (obj.tradition, obj.tradition))[1]


class LifeRitualListSerializer(LifeRitualLabelsMixin, serializers.ModelSerializer):
    """Lightweight serializer for occasion-based life rituals list."""

    category_label_en = serializers.SerializerMethodField()
    category_label_ne = serializers.SerializerMethodField()
    tradition_label_en = serializers.SerializerMethodField()
    tradition_label_ne = serializers.SerializerMethodField()

    class Meta:
        model = LifeRitual
        fields = [
            'id',
            'slug',
            'name_en',
            'name_ne',
            'category',
            'category_label_en',
            'category_label_ne',
            'tradition',
            'tradition_label_en',
            'tradition_label_ne',
            'timing_note_en',
            'timing_note_ne',
            'needs_pandit',
            'is_featured',
        ]


class LifeRitualDetailSerializer(LifeRitualLabelsMixin, serializers.ModelSerializer):
    """Full bilingual detail serializer for LifeRitual (also used for admin writes)."""

    category_label_en = serializers.SerializerMethodField()
    category_label_ne = serializers.SerializerMethodField()
    tradition_label_en = serializers.SerializerMethodField()
    tradition_label_ne = serializers.SerializerMethodField()
    steps = LifeRitualStepSerializer(many=True, read_only=True)
    items = LifeRitualItemSerializer(many=True, read_only=True)

    class Meta:
        model = LifeRitual
        fields = [
            'id',
            'slug',
            'name_en',
            'name_ne',
            'category',
            'category_label_en',
            'category_label_ne',
            'tradition',
            'tradition_label_en',
            'tradition_label_ne',
            'timing_note_en',
            'timing_note_ne',
            'description_en',
            'description_ne',
            'significance_en',
            'significance_ne',
            'needs_pandit',
            'is_featured',
            'steps',
            'items',
            'created_at',
            'updated_at',
        ]


class TrackedCelebrationSerializer(serializers.ModelSerializer):
    """Serializer for TrackedCelebration with dynamic Asia/Kathmandu countdown & milestones."""

    festival = serializers.PrimaryKeyRelatedField(
        queryset=Festival.objects.all(),
        required=False,
        allow_null=True,
    )
    life_ritual = serializers.PrimaryKeyRelatedField(
        queryset=LifeRitual.objects.all(),
        required=False,
        allow_null=True,
    )
    target_date_ad = serializers.DateField(required=False, allow_null=True)
    guest_count = serializers.IntegerField(min_value=1, max_value=500, default=8)
    planned_items = serializers.JSONField(required=False, default=list)

    title_en = serializers.CharField(read_only=True)
    title_ne = serializers.CharField(read_only=True)
    festival_slug = serializers.CharField(source='festival.slug', read_only=True, default=None)
    festival_name_en = serializers.CharField(source='festival.name_en', read_only=True, default=None)
    festival_name_ne = serializers.CharField(source='festival.name_ne', read_only=True, default=None)
    life_ritual_slug = serializers.CharField(source='life_ritual.slug', read_only=True, default=None)
    life_ritual_name_en = serializers.CharField(source='life_ritual.name_en', read_only=True, default=None)
    life_ritual_name_ne = serializers.CharField(source='life_ritual.name_ne', read_only=True, default=None)
    days_remaining = serializers.SerializerMethodField()
    is_today = serializers.SerializerMethodField()
    is_past = serializers.SerializerMethodField()
    readiness_percent = serializers.SerializerMethodField()
    milestones = serializers.SerializerMethodField()
    planned_total_amount = serializers.SerializerMethodField()

    class Meta:
        model = TrackedCelebration
        fields = [
            'id',
            'festival',
            'festival_slug',
            'festival_name_en',
            'festival_name_ne',
            'life_ritual',
            'life_ritual_slug',
            'life_ritual_name_en',
            'life_ritual_name_ne',
            'custom_title',
            'title_en',
            'title_ne',
            'target_date_ad',
            'target_date_bs',
            'days_remaining',
            'is_today',
            'is_past',
            'guest_count',
            'space_size',
            'tier',
            'city',
            'budget_npr',
            'planned_items',
            'planned_total_amount',
            'is_package_ordered',
            'pandit_booking_id',
            'priest_arranged',
            'final_check_done',
            'notes',
            'readiness_percent',
            'milestones',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'title_en',
            'title_ne',
            'festival_slug',
            'festival_name_en',
            'festival_name_ne',
            'life_ritual_slug',
            'life_ritual_name_en',
            'life_ritual_name_ne',
            'days_remaining',
            'is_today',
            'is_past',
            'planned_total_amount',
            'readiness_percent',
            'milestones',
            'created_at',
            'updated_at',
        ]

    def get_days_remaining(self, obj):
        return obj.days_remaining

    def get_is_today(self, obj):
        return obj.days_remaining == 0

    def get_is_past(self, obj):
        return obj.days_remaining < 0

    def _get_milestones_tuple(self, obj):
        cached = getattr(obj, '_cached_milestones_tuple', None)
        if cached is None:
            cached = obj.get_milestones_and_readiness()
            obj._cached_milestones_tuple = cached
        return cached

    def get_milestones(self, obj):
        return self._get_milestones_tuple(obj)[0]

    def get_readiness_percent(self, obj):
        return self._get_milestones_tuple(obj)[1]

    def get_planned_total_amount(self, obj):
        total = Decimal('0.00')
        for entry in obj.planned_items or []:
            if not isinstance(entry, dict):
                continue
            try:
                if entry.get('line_total') is not None:
                    total += Decimal(str(entry['line_total']))
                elif entry.get('unit_price') is not None and entry.get('quantity') is not None:
                    total += Decimal(str(entry['unit_price'])) * int(entry['quantity'])
            except Exception:
                continue
        return str(total.quantize(Decimal('0.01')))

    def validate_planned_items(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError('planned_items must be a list of package items.')
        cleaned = []
        for idx, entry in enumerate(value):
            if not isinstance(entry, dict):
                raise serializers.ValidationError(
                    f'planned_items[{idx}] must be an object.'
                )
            raw_pid = entry.get('product_id')
            raw_qty = entry.get('quantity')
            try:
                pid = int(raw_pid)
                qty = int(raw_qty)
            except (TypeError, ValueError):
                raise serializers.ValidationError(
                    f'planned_items[{idx}] must include valid integer product_id and quantity.'
                )
            if pid <= 0 or qty <= 0:
                raise serializers.ValidationError(
                    f'planned_items[{idx}] product_id and quantity must be positive integers.'
                )
            normalized = dict(entry)
            normalized['product_id'] = pid
            normalized['quantity'] = qty
            cleaned.append(normalized)
        return cleaned

    def validate(self, attrs):
        festival = attrs.get('festival', getattr(self.instance, 'festival', None))
        life_ritual = attrs.get('life_ritual', getattr(self.instance, 'life_ritual', None))
        custom_title = attrs.get('custom_title', getattr(self.instance, 'custom_title', ''))
        if not festival and not life_ritual and not (custom_title and custom_title.strip()):
            raise serializers.ValidationError(
                'Provide a festival, life_ritual, or custom_title to track a celebration.'
            )

        target_date_ad = attrs.get('target_date_ad', getattr(self.instance, 'target_date_ad', None))
        target_date_bs = attrs.get('target_date_bs', getattr(self.instance, 'target_date_bs', ''))

        if festival is not None:
            if target_date_ad is None:
                target_date_ad = festival.date_start
                attrs['target_date_ad'] = target_date_ad
            if not target_date_bs:
                bs_info = festival.format_bs_date()
                if isinstance(bs_info, dict) and bs_info.get('en'):
                    attrs['target_date_bs'] = bs_info['en'][:50]

        if target_date_ad is None:
            raise serializers.ValidationError(
                {'target_date_ad': 'target_date_ad is required when no festival is linked.'}
            )
        return attrs
