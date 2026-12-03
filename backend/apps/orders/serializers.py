from rest_framework import serializers
from .models import Order, OrderItem, CartItem
from apps.marketplace.serializers import ProductSerializer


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


class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = ['id', 'product', 'product_name', 'unit_price', 'quantity', 'line_total']
        read_only_fields = ['product_name', 'unit_price', 'line_total']


class OrderListSerializer(serializers.ModelSerializer):
    item_count = serializers.IntegerField(source='items.count', read_only=True)
    shop_name = serializers.CharField(source='shop.name', read_only=True)

    class Meta:
        model = Order
        fields = [
            'id', 'status', 'shop_name', 'total', 'item_count',
            'payment_method', 'is_paid', 'placed_at',
        ]


class OrderDetailSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    shop_name = serializers.CharField(source='shop.name', read_only=True)
    customer_name = serializers.CharField(source='customer.get_full_name', read_only=True)

    class Meta:
        model = Order
        fields = [
            'id', 'status', 'customer_name',
            'shop', 'shop_name',
            'delivery_city', 'delivery_address', 'delivery_phone',
            'subtotal', 'delivery_fee', 'total',
            'payment_method', 'is_paid',
            'customer_note', 'items',
            'placed_at', 'confirmed_at', 'delivered_at',
        ]


class CartItemSerializer(serializers.ModelSerializer):
    product_detail = ProductSerializer(source='product', read_only=True)
    line_total = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)

    class Meta:
        model = CartItem
        fields = ['id', 'product', 'quantity', 'line_total', 'product_detail', 'added_at']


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
        product = attrs.get('product') or getattr(self.instance, 'product', None)
        quantity = attrs.get('quantity', getattr(self.instance, 'quantity', 1))
        if product is not None:
            _validate_cart_product_and_stock(product, quantity)
        return attrs

    def create(self, validated_data):
        user = self.context['request'].user
        product = validated_data['product']
        quantity = validated_data['quantity']

        cart_item, _ = CartItem.objects.update_or_create(
            user=user,
            product=product,
            defaults={'quantity': quantity},
        )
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


class CheckoutSerializer(serializers.Serializer):
    """Serializer for placing Cash-on-Delivery order(s) from the current cart."""

    delivery_city = serializers.CharField(max_length=100)
    delivery_address = serializers.CharField()
    delivery_phone = serializers.CharField(max_length=15)
    customer_note = serializers.CharField(required=False, allow_blank=True, default='')

    def validate_delivery_city(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Delivery city is required.')
        return cleaned

    def validate_delivery_address(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Delivery address is required.')
        return cleaned

    def validate_delivery_phone(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Delivery phone is required.')
        return cleaned
