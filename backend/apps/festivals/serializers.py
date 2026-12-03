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


class FestivalDateMixin:
    def get_date_ad(self, obj):
        return obj.format_ad_date()

    def get_date_bs(self, obj):
        return obj.format_bs_date()

    def get_days_until(self, obj):
        today = timezone.localdate()
        return (obj.date_start - today).days

    def get_tradition_label_en(self, obj):
        return TRADITION_LABELS.get(obj.tradition, (obj.tradition, obj.tradition))[0]

    def get_tradition_label_ne(self, obj):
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
