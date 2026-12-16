import re
from collections.abc import Mapping
from datetime import datetime, timezone
from decimal import Decimal
from uuid import uuid4

from rest_framework import serializers
from apps.authentication.models import DeliveryPartnerProfile, User
from apps.marketplace.serializers import ProductSerializer
from .models import Order, OrderItem, OrderTrackingEvent, CartItem, OrderRiderLocation
from .lifecycle import read_actions
from .cart import advance_cart, cart_revision, lock_cart_products, validate_personal_purchase
from .tracking import rider_tracking_context

NEPAL_MOBILE_REGEX = re.compile(r'^(96|97|98)\d{8}$')
SAMPLE_TIMESTAMP = re.compile(
    r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-5][0-9]:[0-5][0-9](?:\.[0-9]{1,6})?'
    r'(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])'
)

SHOP_CITY_COORDINATES = {
    'damak': (26.6586, 87.7000),
    'birtamod': (26.6435, 87.9896),
    'itahari': (26.6646, 87.2718),
}


def build_shop_location(shop):
    latitude, longitude = SHOP_CITY_COORDINATES.get(
        shop.city.strip().casefold(), (None, None)
    )
    return {'city': shop.city, 'latitude': latitude, 'longitude': longitude}


def _validate_cart_product_and_stock(product, quantity):
    """Validate that a product can be placed into a cart at the requested quantity."""
    if not product.shop.is_active or not product.shop.is_verified:
        raise serializers.ValidationError(
            f'Shop "{product.shop.name}" is currently inactive or not verified.'
        )
    if not product.is_available:
        raise serializers.ValidationError(
            f'Product "{product.name_en}" is currently unavailable.'
        )
    if quantity > product.stock:
        raise serializers.ValidationError(
            f'Insufficient stock for "{product.name_en}". Requested: {quantity}, available: {product.stock}.'
        )


def build_delivery_partner_summary(order, viewer=None):
    """Return assignment metadata and operational contact for active buyers or owning sellers."""
    if not order.delivery_partner_id:
        return None
    rider = order.delivery_partner
    profile = getattr(rider, 'delivery_profile', None)
    can_contact = (
        viewer and viewer.is_active and rider.is_active and rider.role == User.Role.DELIVERY
        and order.fulfillment_type == Order.FulfillmentType.DELIVERY and not order.delivered_at
        and order.status in {Order.Status.PACKED, Order.Status.OUT_FOR_DELIVERY}
        and (viewer.pk == order.customer_id or (viewer.role == User.Role.SELLER and viewer.pk == order.shop.owner_id))
    )
    return {
        'id': rider.id,
        'name': (rider.get_full_name() or rider.username).strip(),
        'phone': ((profile.phone if profile and profile.phone else rider.phone_number) or '') if can_contact else '',
        'vehicle_type': (
            profile.vehicle_type if profile else DeliveryPartnerProfile.VehicleType.MOTORBIKE
        ),
        'vehicle_number': profile.vehicle_number if profile else '',
    }


class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = ['id', 'product', 'product_name', 'unit_price', 'quantity', 'line_total']
        read_only_fields = ['product_name', 'unit_price', 'line_total']


class OrderTrackingEventSerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()
    title = serializers.CharField(source='public_title', read_only=True)
    description = serializers.CharField(source='public_description', read_only=True)

    class Meta:
        model = OrderTrackingEvent
        fields = [
            'id', 'event_type', 'title', 'description',
            'actor_name', 'checkpoint_code', 'created_at',
        ]

    def get_actor_name(self, obj):
        if not obj.actor:
            return ''
        viewer = getattr(self.context.get('request'), 'user', None)
        if viewer and viewer.role == User.Role.DELIVERY and obj.actor_id == obj.order.customer_id:
            return ''
        return (obj.actor.get_full_name() or obj.actor.username).strip()


class OrderActionsSerializer(serializers.ModelSerializer):
    allowed_actions = serializers.SerializerMethodField()
    action_hold = serializers.SerializerMethodField()

    @property
    def viewer(self):
        return getattr(self.context.get('request'), 'user', None)

    def to_representation(self, order):
        data = super().to_representation(order)
        viewer = self.viewer
        if viewer and viewer.role == User.Role.DELIVERY and viewer.pk != order.customer_id:
            operational = (
                viewer.is_active and order.delivery_partner_id == viewer.pk
                and order.delivery_partner.is_active and order.delivery_partner.role == User.Role.DELIVERY
                and order.fulfillment_type == Order.FulfillmentType.DELIVERY and not order.delivered_at
                and order.status in {Order.Status.PACKED, Order.Status.OUT_FOR_DELIVERY}
            )
            if not operational:
                for field in (
                    'customer_name', 'recipient_name', 'delivery_province', 'delivery_city', 'delivery_area',
                    'delivery_landmark', 'delivery_address', 'delivery_phone', 'address_label', 'customer_note',
                ):
                    data.pop(field, None)
        return data

    def _actions(self, order):
        if not hasattr(self, '_action_cache'):
            self._action_cache = {}
        if order.pk not in self._action_cache:
            self._action_cache[order.pk] = read_actions(order, self.viewer)
        return self._action_cache[order.pk]

    def get_allowed_actions(self, order):
        return self._actions(order)[0]

    def get_action_hold(self, order):
        return self._actions(order)[1]


class OrderListSerializer(OrderActionsSerializer):
    item_count = serializers.IntegerField(source='items.count', read_only=True)
    shop_name = serializers.CharField(source='shop.name', read_only=True)
    delivery_partner_summary = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'id', 'status', 'shop_name', 'total', 'item_count',
            'payment_method', 'payment_status', 'is_paid', 'placed_at',
            'recipient_name', 'delivery_province', 'delivery_city',
            'delivery_area', 'delivery_landmark', 'delivery_address',
            'delivery_phone', 'address_label', 'fulfillment_type',
            'delivery_partner_summary',
            'allowed_actions', 'action_hold',
        ]

    def get_delivery_partner_summary(self, obj):
        return build_delivery_partner_summary(obj, self.viewer)


class OrderDetailSerializer(OrderActionsSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    shop_name = serializers.CharField(source='shop.name', read_only=True)
    customer_name = serializers.CharField(source='customer.get_full_name', read_only=True)
    delivery_partner_summary = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'id', 'status', 'customer_name',
            'shop', 'shop_name',
            'recipient_name', 'delivery_province',
            'delivery_city', 'delivery_area', 'delivery_landmark',
            'delivery_address', 'delivery_phone',
            'address_label', 'fulfillment_type',
            'subtotal', 'delivery_fee', 'total',
            'payment_method', 'payment_status', 'is_paid',
            'customer_note', 'items',
            'delivery_partner_summary',
            'placed_at', 'confirmed_at', 'assigned_at',
            'picked_up_at', 'estimated_delivery_at', 'delivered_at',
            'allowed_actions', 'action_hold',
        ]

    def get_delivery_partner_summary(self, obj):
        return build_delivery_partner_summary(obj, self.viewer)


class DeliveryPartnerListSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(source='user.id', read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)
    full_name = serializers.SerializerMethodField()
    active_deliveries_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = DeliveryPartnerProfile
        fields = [
            'id', 'username', 'full_name', 'city', 'phone',
            'vehicle_type', 'vehicle_number', 'is_available',
            'active_deliveries_count',
        ]

    def get_full_name(self, obj):
        return (obj.user.get_full_name() or obj.user.username).strip()


class RiderProfileSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(source='user.id', read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)
    full_name = serializers.SerializerMethodField()
    active_deliveries_count = serializers.SerializerMethodField()

    class Meta:
        model = DeliveryPartnerProfile
        fields = [
            'id', 'username', 'full_name', 'city', 'phone',
            'vehicle_type', 'vehicle_number', 'is_available',
            'active_deliveries_count',
        ]

    def get_full_name(self, obj):
        return (obj.user.get_full_name() or obj.user.username).strip()

    def get_active_deliveries_count(self, obj):
        return Order.objects.filter(
            delivery_partner=obj.user,
            status__in=[Order.Status.PACKED, Order.Status.OUT_FOR_DELIVERY],
        ).count()


class TrackingPayloadSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if isinstance(data, Mapping) and set(data).difference(self.fields):
            raise serializers.ValidationError({'non_field_errors': ['The request contains unsupported fields.']})
        return super().to_internal_value(data)


class RiderAvailabilityUpdateSerializer(TrackingPayloadSerializer):
    is_available = serializers.BooleanField()


class RiderOrderSerializer(OrderActionsSerializer):
    """Order payload for assigned riders (strictly omits delivery_otp)."""

    items = OrderItemSerializer(many=True, read_only=True)
    tracking_events = OrderTrackingEventSerializer(many=True, read_only=True)
    shop_name = serializers.CharField(source='shop.name', read_only=True)
    shop_city = serializers.CharField(source='shop.city', read_only=True)
    shop_location = serializers.SerializerMethodField()
    shop_address = serializers.CharField(source='shop.address', read_only=True)
    shop_phone = serializers.CharField(source='shop.phone', read_only=True)
    customer_name = serializers.SerializerMethodField()
    tracking_context = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'id', 'status', 'shop', 'shop_name', 'shop_city',
            'shop_location', 'shop_address', 'shop_phone', 'customer_name',
            'recipient_name', 'delivery_province', 'delivery_city',
            'delivery_area', 'delivery_landmark', 'delivery_address',
            'delivery_phone', 'address_label', 'fulfillment_type',
            'customer_note', 'items', 'subtotal', 'delivery_fee',
            'total', 'payment_method', 'payment_status', 'is_paid',
            'tracking_events', 'placed_at', 'assigned_at',
            'picked_up_at', 'estimated_delivery_at', 'delivered_at',
            'allowed_actions', 'action_hold', 'tracking_context',
        ]

    def get_customer_name(self, obj):
        return (obj.customer.get_full_name() or obj.customer.username).strip()

    def get_shop_location(self, obj):
        return build_shop_location(obj.shop)

    def get_tracking_context(self, obj):
        if obj.status == Order.Status.OUT_FOR_DELIVERY and self.viewer:
            return rider_tracking_context(obj.pk, self.viewer.pk)
        return None


class RiderLocationUpdateSerializer(TrackingPayloadSerializer):
    tracking_context = serializers.RegexField(r'\A[A-Za-z0-9_-]{43}\Z', trim_whitespace=False, max_length=43)
    checkpoint_code = serializers.ChoiceField(
        choices=OrderTrackingEvent.Checkpoint.choices,
        error_messages={'invalid_choice': 'Unsupported delivery checkpoint.'},
    )


class RiderGPSUpdateSerializer(TrackingPayloadSerializer):
    tracking_context = serializers.RegexField(r'\A[A-Za-z0-9_-]{43}\Z', trim_whitespace=False, max_length=43)
    latitude = serializers.DecimalField(
        max_digits=9, decimal_places=6, min_value=-90, max_value=90
    )
    longitude = serializers.DecimalField(
        max_digits=9, decimal_places=6, min_value=-180, max_value=180
    )
    sampled_at = serializers.CharField(max_length=64, trim_whitespace=False)
    source = serializers.ChoiceField(
        choices=OrderRiderLocation.Source.choices,
        error_messages={'invalid_choice': 'Unsupported sample source.'},
    )

    def validate_sampled_at(self, value):
        try:
            if SAMPLE_TIMESTAMP.fullmatch(value):
                return datetime.fromisoformat(value).astimezone(timezone.utc)
        except (OverflowError, ValueError):
            pass
        raise serializers.ValidationError('A valid sample timestamp with a timezone is required.')


class PickupCompletionSerializer(serializers.Serializer):
    cod_collected = serializers.BooleanField(required=False, default=False)


class RiderDeliverSerializer(PickupCompletionSerializer):
    otp = serializers.RegexField(r'\A[0-9]{4}\Z', min_length=4, max_length=4, trim_whitespace=False)


class CartItemSerializer(serializers.ModelSerializer):
    product_detail = ProductSerializer(source='product', read_only=True)
    line_total = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)

    class Meta:
        model = CartItem
        fields = ['id', 'product', 'quantity', 'line_total', 'product_detail', 'added_at']


def serialize_cart(cart, items, request):
    return {
        'items': CartItemSerializer(items, many=True, context={'request': request}).data,
        'item_count': len(items),
        'cart_total': str(sum((item.line_total for item in items), Decimal('0.00'))),
        'cart_revision': cart_revision(cart, items),
        'checkout_key': str(uuid4()),
    }


class CartItemCreateSerializer(serializers.ModelSerializer):
    quantity = serializers.IntegerField(min_value=1, default=1)

    class Meta:
        model = CartItem
        fields = ['product', 'quantity']

    def validate_quantity(self, value):
        if value < 1:
            raise serializers.ValidationError('Quantity must be at least 1.')
        return value

    def validate(self, attrs):
        product_id = attrs['product'].pk
        product = lock_cart_products([product_id]).get(product_id)
        if product is None:
            raise serializers.ValidationError({'product': 'This product is no longer available.'})
        validate_personal_purchase(product.shop, self.context['cart'].customer_id)
        _validate_cart_product_and_stock(product, attrs['quantity'])
        attrs['product'] = product
        return attrs

    def create(self, validated_data):
        cart = self.context['cart']
        product = validated_data['product']
        quantity = validated_data['quantity']

        cart_item, created = CartItem.objects.get_or_create(
            user_id=cart.customer_id,
            product=product,
            defaults={'quantity': quantity},
        )
        changed = cart_item.quantity != quantity
        if changed:
            cart_item.quantity = quantity
            cart_item.save(update_fields=['quantity'])
        if created or changed:
            advance_cart(cart)
        return cart_item


class CartItemUpdateSerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=1)

    def validate_quantity(self, value):
        if value < 1:
            raise serializers.ValidationError('Quantity must be at least 1.')
        return value

    def validate(self, attrs):
        cart_item = self.context['cart_item']
        validate_personal_purchase(cart_item.product.shop, cart_item.user_id)
        _validate_cart_product_and_stock(cart_item.product, attrs['quantity'])
        return attrs


class CheckoutRevisionSerializer(serializers.Serializer):
    cart_revision = serializers.CharField(max_length=141, trim_whitespace=False)


class CheckoutSerializer(CheckoutRevisionSerializer):
    """Serializer for placing order(s) from the current cart via COD, eSewa, or Khalti."""

    recipient_name = serializers.CharField(
        max_length=120, required=False, allow_blank=True, default=''
    )
    delivery_province = serializers.CharField(
        max_length=80, required=False, allow_blank=True, default='Koshi Province'
    )
    delivery_city = serializers.CharField(max_length=100)
    delivery_area = serializers.CharField(
        max_length=120, required=False, allow_blank=True, default=''
    )
    delivery_landmark = serializers.CharField(
        max_length=160, required=False, allow_blank=True, default=''
    )
    delivery_address = serializers.CharField(required=False, allow_blank=True, default='')
    delivery_phone = serializers.CharField(max_length=25)
    address_label = serializers.ChoiceField(
        choices=Order.AddressLabel.choices,
        required=False,
        default=Order.AddressLabel.HOME,
    )
    fulfillment_type = serializers.ChoiceField(
        choices=Order.FulfillmentType.choices,
        required=False,
        default=Order.FulfillmentType.DELIVERY,
    )
    payment_method = serializers.ChoiceField(
        choices=Order.PaymentMethod.choices,
        required=False,
        default=Order.PaymentMethod.COD,
    )
    customer_note = serializers.CharField(required=False, allow_blank=True, default='')

    def validate_delivery_city(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Delivery city is required.')
        return cleaned

    def validate_delivery_phone(self, value):
        cleaned = re.sub(r'[\s-]+', '', value.strip())
        if not cleaned:
            raise serializers.ValidationError('Delivery phone is required.')
        if cleaned.startswith('+977'):
            cleaned = cleaned[4:]
        elif cleaned.startswith('977') and len(cleaned) == 13:
            cleaned = cleaned[3:]
        if not NEPAL_MOBILE_REGEX.match(cleaned):
            raise serializers.ValidationError(
                'Enter a valid 10-digit Nepali mobile number starting with 98, 97, or 96.'
            )
        return cleaned

    def validate(self, attrs):
        fulfillment_type = attrs.get('fulfillment_type', Order.FulfillmentType.DELIVERY)
        recipient_name = (attrs.get('recipient_name') or '').strip()
        attrs['recipient_name'] = recipient_name
        attrs['delivery_province'] = (
            attrs.get('delivery_province') or 'Koshi Province'
        ).strip() or 'Koshi Province'
        attrs['delivery_area'] = (attrs.get('delivery_area') or '').strip()
        attrs['delivery_landmark'] = (attrs.get('delivery_landmark') or '').strip()

        raw_addr = (attrs.get('delivery_address') or '').strip()
        if fulfillment_type == Order.FulfillmentType.PICKUP:
            if not recipient_name:
                raise serializers.ValidationError(
                    {'recipient_name': 'Full name is required for shop pickup.'}
                )
            if not raw_addr:
                raw_addr = 'Shop Pickup'
            attrs['delivery_address'] = raw_addr
        else:
            if not raw_addr:
                raise serializers.ValidationError(
                    {'delivery_address': 'Delivery address is required.'}
                )
            if len(re.sub(r'\s+', '', raw_addr)) < 5:
                raise serializers.ValidationError(
                    {
                        'delivery_address': (
                            'Delivery address must contain at least 5 non-whitespace characters.'
                        )
                    }
                )
            attrs['delivery_address'] = raw_addr

        return attrs
