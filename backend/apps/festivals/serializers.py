from decimal import Decimal, DecimalException
from typing import TypedDict

from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import APIException, PermissionDenied

from apps.authentication.models import User
from apps.marketplace.models import Product
from apps.pandits.models import PanditBooking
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

from .readiness import (
    MAX_PACKAGE_QUANTITY,
    MAX_PRODUCT_ID,
    booking_matches,
    occurrence,
    package_quantities,
    positive_integer,
    project_readiness,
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


class ReadinessConflict(APIException):
    status_code = 409

    def __init__(self, code, message):
        super().__init__({'code': code, 'detail': message})


def check_readiness_version(plan, expected):
    if expected is not None and expected != (plan.readiness_version if plan else 1):
        raise ReadinessConflict('readiness_version_changed', 'Refresh the saved plan before trying again.')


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
    is_package_ordered = serializers.SerializerMethodField()
    pandit_booking_id = serializers.SerializerMethodField()
    ceremony_booking_id = serializers.IntegerField(
        required=False, allow_null=True, min_value=1, max_value=MAX_PRODUCT_ID,
    )
    ceremony_booking_state = serializers.SerializerMethodField()
    supplies_state = serializers.ChoiceField(choices=('pending', 'ready', 'not_required'), required=False)
    readiness_version = serializers.IntegerField(required=False, min_value=1, max_value=MAX_PRODUCT_ID)
    completed_steps = serializers.SerializerMethodField()
    applicable_steps = serializers.SerializerMethodField()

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
            'ceremony_booking_id',
            'ceremony_booking_state',
            'ceremony_lead_not_required',
            'supplies_state',
            'readiness_version',
            'completed_steps',
            'applicable_steps',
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
        return self._projection(obj)['days_remaining']

    def get_is_today(self, obj):
        return self.get_days_remaining(obj) == 0

    def get_is_past(self, obj):
        return self.get_days_remaining(obj) < 0

    def _projection(self, obj):
        if hasattr(self, '_projected_object') and self._projected_object is obj:
            return self._projected_readiness
        self._projected_object = obj
        self._projected_readiness = project_readiness(obj, self.context.get('observed_at'))
        return self._projected_readiness

    def get_milestones(self, obj):
        return self._projection(obj)['milestones']

    def get_readiness_percent(self, obj):
        return self._projection(obj)['readiness_percent']

    def get_completed_steps(self, obj):
        return self._projection(obj)['completed_steps']

    def get_applicable_steps(self, obj):
        return self._projection(obj)['applicable_steps']

    def get_is_package_ordered(self, obj):
        return False

    def get_pandit_booking_id(self, obj):
        return self._projection(obj)['ceremony_booking_id']

    def get_ceremony_booking_state(self, obj):
        return self._projection(obj)['ceremony_booking_state']

    def to_representation(self, obj):
        data = super().to_representation(obj)
        readiness = self._projection(obj)
        data['supplies_state'] = readiness['supplies_state']
        data['ceremony_booking_id'] = readiness['ceremony_booking_id']
        return data

    def get_planned_total_amount(self, obj):
        total = Decimal('0.00')
        for entry in obj.planned_items or []:
            if not isinstance(entry, dict):
                continue
            try:
                if entry.get('line_total') is not None:
                    amount = Decimal(str(entry['line_total']))
                elif entry.get('unit_price') is not None and entry.get('quantity') is not None:
                    unit_price = Decimal(str(entry['unit_price']))
                    if not unit_price.is_finite() or not 0 <= unit_price <= 100_000_000:
                        continue
                    amount = unit_price * int(entry['quantity'])
                else:
                    continue
                if amount.is_finite() and 0 <= amount <= 100_000_000:
                    total += amount
            except (DecimalException, TypeError, ValueError):
                continue
        return str(total.quantize(Decimal('0.01')))

    def validate_planned_items(self, value):
        try:
            package_quantities(value, strict=True)
            return [
                {
                    **entry,
                    'product_id': positive_integer(entry['product_id'], MAX_PRODUCT_ID),
                    'quantity': positive_integer(entry['quantity'], MAX_PACKAGE_QUANTITY),
                }
                for entry in value
            ]
        except (KeyError, ValueError):
            raise serializers.ValidationError(
                'Use at most 100 package lines with a positive product ID and quantities of 1–100000 per product.'
            ) from None

    def validate(self, attrs):
        plan = self.instance
        festival = attrs.get('festival', getattr(plan, 'festival', None))
        life_ritual = attrs.get('life_ritual', getattr(plan, 'life_ritual', None))
        custom_title = attrs.get('custom_title', getattr(plan, 'custom_title', ''))
        if not festival and not life_ritual and not (custom_title and custom_title.strip()):
            raise serializers.ValidationError(
                'Provide a festival, life_ritual, or custom_title to track a celebration.'
            )

        target_date_ad = attrs.get('target_date_ad', getattr(plan, 'target_date_ad', None))
        target_date_bs = attrs.get('target_date_bs', getattr(plan, 'target_date_bs', ''))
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

        if plan and festival and festival.pk != plan.festival_id:
            if TrackedCelebration.objects.filter(user_id=plan.user_id, festival=festival).exists():
                raise ReadinessConflict('festival_already_tracked', 'Open the existing saved plan for this festival.')

        current = occurrence(
            festival.pk if festival else None, life_ritual.pk if life_ritual else None,
            custom_title, target_date_ad,
        )
        self._validate_preparation(attrs, current)
        return attrs

    def _validate_preparation(self, attrs, current):
        plan = self.instance
        version = attrs.pop('readiness_version', None)
        check_readiness_version(plan, version)
        supplies = attrs.get('supplies_state')
        lead_required_change = 'ceremony_lead_not_required' in attrs
        lead_not_required = attrs.get('ceremony_lead_not_required', getattr(plan, 'ceremony_lead_not_required', False))
        manual = attrs.get('priest_arranged')
        final = attrs.get('final_check_done')
        booking_change = 'ceremony_booking_id' in attrs
        booking_id = attrs.get('ceremony_booking_id')
        if lead_not_required and (manual or booking_id):
            raise serializers.ValidationError(
                {'ceremony_lead_not_required': 'An excluded step cannot be arranged or linked.'}
            )

        new_action = supplies is not None or lead_required_change or booking_change
        protected_toggle = bool(plan and (
            (manual is not None and plan.lead_requires_version and (manual or plan.priest_arranged))
            or (final is not None and plan.final_requires_version and (final or plan.final_check_done))
        ))
        if plan and version is None and (new_action or protected_toggle):
            raise ReadinessConflict('readiness_version_required', 'Refresh the saved plan before confirming preparation.')

        if plan:
            self._handle_scope_change(
                attrs, current, supplies, lead_not_required, manual, final, booking_id, version,
            )
        if version is not None:
            if manual is not None:
                attrs['lead_requires_version'] = True
            if final is not None:
                attrs['final_requires_version'] = True
        if lead_not_required:
            attrs['priest_arranged'] = False
            # Keep an existing appointment independent from milestone applicability.
        if (manual is True or lead_required_change or booking_change) and 'ceremony_lead_review_required' not in attrs:
            attrs['ceremony_lead_review_required'] = False
        if final is True and 'final_review_required' not in attrs:
            attrs['final_review_required'] = False

        if booking_id is not None:
            self._validate_booking(booking_id, current)

    def _handle_scope_change(self, attrs, current, supplies, lead_not_required, manual, final, booking_id, version):
        plan = self.instance
        previous = occurrence(plan.festival_id, plan.life_ritual_id, plan.custom_title, plan.target_date_ad)
        event_changed = previous != current
        supplies_changed = event_changed or (
            attrs.get('tier', plan.tier) != plan.tier
            or package_quantities(attrs.get('planned_items', plan.planned_items)) != package_quantities(plan.planned_items)
        )
        applicability_changed = (
            lead_not_required != plan.ceremony_lead_not_required
            or (supplies is not None and (supplies == 'not_required') != (plan.supplies_state == 'not_required'))
        )
        final_basis_changed = supplies_changed or applicability_changed
        protected_lead = event_changed and (
            plan.ceremony_booking_id or plan.ceremony_lead_not_required
            or (plan.priest_arranged and plan.lead_requires_version)
        )
        protected_supplies = supplies_changed and plan.supplies_state in ('ready', 'not_required')
        protected_final = final_basis_changed and plan.final_check_done and plan.final_requires_version
        if version is None and (protected_lead or protected_supplies or protected_final):
            raise ReadinessConflict('readiness_version_required', 'Refresh the saved plan before changing preparation.')

        if (event_changed and (manual or booking_id)) or (supplies_changed and supplies == 'ready') or (
            final_basis_changed and final
        ):
            raise ReadinessConflict('preparation_scope_changed', 'Save the changed plan before confirming preparation.')
        if event_changed or lead_not_required != plan.ceremony_lead_not_required:
            attrs['lead_requires_version'] = True
        if event_changed:
            if plan.priest_arranged or plan.ceremony_booking_id or plan.ceremony_lead_not_required:
                attrs['ceremony_lead_review_required'] = True
            attrs['priest_arranged'] = False
            attrs['ceremony_booking_id'] = None
            if 'ceremony_lead_not_required' not in attrs:
                attrs['ceremony_lead_not_required'] = False
        if supplies_changed and supplies is None and plan.supplies_state in ('ready', 'not_required'):
            attrs['supplies_state'] = 'review_required'
        if final_basis_changed:
            attrs['final_requires_version'] = True
            if plan.final_check_done:
                attrs['final_check_done'] = False
                attrs['final_review_required'] = True

    def _validate_booking(self, booking_id, current):
        user = self.context['request'].user
        if user.role != User.Role.CUSTOMER:
            raise PermissionDenied('Only customers can link ceremony bookings.')
        booking = PanditBooking.objects.select_for_update().filter(pk=booking_id, customer=user).first()
        if booking is None or not booking_matches(booking, user.pk, current):
            raise serializers.ValidationError({'ceremony_booking_id': 'Choose a compatible ceremony booking you own.'})
        if TrackedCelebration.objects.filter(ceremony_booking_id=booking_id).exclude(pk=getattr(self.instance, 'pk', None)).exists():
            raise ReadinessConflict('ceremony_booking_already_linked', 'This ceremony booking is linked to another plan.')

    def update(self, instance, validated_data):
        changes = {key: value for key, value in validated_data.items() if getattr(instance, key) != value}
        if not changes:
            return instance
        for key, value in changes.items():
            setattr(instance, key, value)
        instance.readiness_version += 1
        instance.save(update_fields=[*changes, 'readiness_version', 'updated_at'])
        return instance
