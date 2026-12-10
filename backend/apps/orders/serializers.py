import re
from decimal import Decimal
from uuid import uuid4

from rest_framework import serializers
from apps.authentication.models import DeliveryPartnerProfile
from apps.marketplace.serializers import ProductSerializer
from .models import Order, OrderItem, OrderTrackingEvent, CartItem
from .lifecycle import read_actions
from .cart import advance_cart, cart_revision, lock_cart_products

NEPAL_MOBILE_REGEX = re.compile(r'^(96|97|98)\d{8}$')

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


def build_delivery_partner_summary(order, include_location=False):
    """Return lightweight public rider info for an assigned order, or None."""
    if not order.delivery_partner_id:
        return None
    rider = order.delivery_partner
    profile = getattr(rider, 'delivery_profile', None)
    data = {
        'id': rider.id,
        'name': (rider.get_full_name() or rider.username).strip(),
        'phone': (profile.phone if profile and profile.phone else rider.phone_number) or '',
        'vehicle_type': (
            profile.vehicle_type if profile else DeliveryPartnerProfile.VehicleType.MOTORBIKE
        ),
        'vehicle_number': profile.vehicle_number if profile else '',
    }
    if include_location:
        if order.status in (Order.Status.DELIVERED, Order.Status.CANCELLED):
            # Historical orders keep their last recorded fix when the rider moves on.
            fix = next(
                (
                    event for event in reversed(order.tracking_events.all())
                    if event.latitude is not None and event.longitude is not None
                ),
                None,
            )
            latitude = fix.latitude if fix else None
            longitude = fix.longitude if fix else None
            updated_at = fix.created_at if fix else None
        else:
            latitude = profile.current_lat if profile else None
            longitude = profile.current_lng if profile else None
            updated_at = profile.last_location_updated_at if profile else None
        data.update({
            'city': profile.city if profile else (rider.city or ''),
            'current_lat': str(latitude) if latitude is not None else None,
            'current_lng': str(longitude) if longitude is not None else None,
            'last_location_updated_at': updated_at,
        })
    return data


class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = ['id', 'product', 'product_name', 'unit_price', 'quantity', 'line_total']
        read_only_fields = ['product_name', 'unit_price', 'line_total']


class OrderTrackingEventSerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()

    class Meta:
        model = OrderTrackingEvent
        fields = [
            'id', 'event_type', 'title', 'description',
            'actor_name', 'latitude', 'longitude', 'created_at',
        ]

    def get_actor_name(self, obj):
        if not obj.actor:
            return ''
        return (obj.actor.get_full_name() or obj.actor.username).strip()


class OrderActionsSerializer(serializers.ModelSerializer):
    allowed_actions = serializers.SerializerMethodField()
    action_hold = serializers.SerializerMethodField()

    def _actions(self, order):
        if not hasattr(self, '_action_cache'):
            self._action_cache = {}
        if order.pk not in self._action_cache:
            request = self.context.get('request')
            self._action_cache[order.pk] = read_actions(order, getattr(request, 'user', None))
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
        return build_delivery_partner_summary(obj)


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
        return build_delivery_partner_summary(obj)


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
            'current_lat', 'current_lng', 'last_location_updated_at',
            'active_deliveries_count',
        ]

    def get_full_name(self, obj):
        return (obj.user.get_full_name() or obj.user.username).strip()

    def get_active_deliveries_count(self, obj):
        return Order.objects.filter(
            delivery_partner=obj.user,
            status__in=[Order.Status.PACKED, Order.Status.OUT_FOR_DELIVERY],
        ).count()


class RiderAvailabilityUpdateSerializer(serializers.Serializer):
    is_available = serializers.BooleanField(required=False)
    current_lat = serializers.DecimalField(
        max_digits=9, decimal_places=6, required=False, allow_null=True
    )
    current_lng = serializers.DecimalField(
        max_digits=9, decimal_places=6, required=False, allow_null=True
    )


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
            'allowed_actions', 'action_hold',
        ]

    def get_customer_name(self, obj):
        return (obj.customer.get_full_name() or obj.customer.username).strip()

    def get_shop_location(self, obj):
        return build_shop_location(obj.shop)


class RiderLocationUpdateSerializer(serializers.Serializer):
    note = serializers.CharField(max_length=500, required=False, allow_blank=True, default='')
    latitude = serializers.DecimalField(
        max_digits=9, decimal_places=6, required=False, allow_null=True
    )
    longitude = serializers.DecimalField(
        max_digits=9, decimal_places=6, required=False, allow_null=True
    )


class RiderGPSUpdateSerializer(serializers.Serializer):
    latitude = serializers.DecimalField(
        max_digits=9, decimal_places=6, min_value=-90, max_value=90
    )
    longitude = serializers.DecimalField(
        max_digits=9, decimal_places=6, min_value=-180, max_value=180
    )
    last_location_updated_at = serializers.DateTimeField(read_only=True)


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
