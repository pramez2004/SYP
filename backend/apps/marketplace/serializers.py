from decimal import Decimal
from rest_framework import serializers
from .models import Category, Shop, Product
from apps.authentication.serializers import UserPublicSerializer


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ['id', 'slug', 'name_en', 'name_ne', 'icon', 'image', 'order', 'product_count']


class ShopListSerializer(serializers.ModelSerializer):
    owner_name = serializers.CharField(source='owner.get_full_name', read_only=True)
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Shop
        fields = [
            'id', 'name', 'city', 'logo', 'is_verified', 'is_active',
            'rating', 'total_reviews', 'owner_name', 'product_count',
        ]


class ShopDetailSerializer(serializers.ModelSerializer):
    owner = UserPublicSerializer(read_only=True)
    products = serializers.SerializerMethodField()

    class Meta:
        model = Shop
        fields = [
            'id', 'name', 'description', 'phone', 'city', 'address',
            'logo', 'banner', 'is_verified', 'is_active',
            'rating', 'total_reviews', 'owner', 'products',
            'created_at',
        ]

    def get_products(self, obj):
        request = self.context.get('request')
        is_owner = (
            request is not None
            and request.user.is_authenticated
            and request.user == obj.owner
        )
        qs = obj.products.select_related('shop', 'category')
        if not is_owner:
            qs = qs.filter(is_available=True)
        return ProductSerializer(qs[:20], many=True, context=self.context).data


class ShopCreateSerializer(serializers.ModelSerializer):
    """For sellers to create and update their shop (never self-verifying)."""

    is_active = serializers.BooleanField(required=False, default=True)

    class Meta:
        model = Shop
        fields = [
            'id', 'name', 'description', 'phone', 'city', 'address',
            'logo', 'banner', 'is_active', 'is_verified', 'created_at',
        ]
        read_only_fields = ['id', 'is_verified', 'created_at']


class ShopVerifySerializer(serializers.Serializer):
    """Admin payload for verifying/unverifying or activating/deactivating a shop."""

    is_verified = serializers.BooleanField(required=False, allow_null=True, default=None)
    is_active = serializers.BooleanField(required=False, allow_null=True, default=None)

    def validate(self, attrs):
        if attrs.get('is_verified') is None and attrs.get('is_active') is None:
            raise serializers.ValidationError('Provide is_verified and/or is_active.')
        return attrs


class ShopAdminSerializer(serializers.ModelSerializer):
    """Admin moderation serializer exposing owner identity, verification, and status flags."""

    owner_username = serializers.CharField(source='owner.username', read_only=True)
    owner_email = serializers.EmailField(source='owner.email', read_only=True)
    owner_name = serializers.CharField(source='owner.get_full_name', read_only=True)
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Shop
        fields = [
            'id', 'name', 'description', 'phone', 'city', 'address',
            'is_verified', 'is_active', 'rating', 'total_reviews',
            'owner', 'owner_username', 'owner_email', 'owner_name',
            'product_count', 'created_at',
        ]


class ProductSerializer(serializers.ModelSerializer):
    shop_name = serializers.CharField(source='shop.name', read_only=True)
    shop_city = serializers.CharField(source='shop.city', read_only=True)
    category_name = serializers.CharField(source='category.name_en', read_only=True, default=None)
    effective_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    in_stock = serializers.BooleanField(read_only=True)

    class Meta:
        model = Product
        fields = [
            'id', 'name_en', 'name_ne', 'description_en', 'description_ne',
            'price', 'discount_price', 'effective_price', 'unit',
            'image', 'stock', 'is_available', 'in_stock',
            'shop', 'shop_name', 'shop_city',
            'category', 'category_name',
            'created_at',
        ]


class ProductCreateSerializer(serializers.ModelSerializer):
    """For verified sellers to create/update their products."""

    shop = serializers.PrimaryKeyRelatedField(queryset=Shop.objects.all(), required=False)

    class Meta:
        model = Product
        fields = [
            'id', 'shop', 'name_en', 'name_ne', 'description_en', 'description_ne',
            'price', 'discount_price', 'unit', 'image', 'stock',
            'is_available', 'category',
        ]

    def validate_price(self, value):
        if value <= Decimal('0'):
            raise serializers.ValidationError('Price must be greater than 0.')
        return value

    def validate_stock(self, value):
        if value < 0:
            raise serializers.ValidationError('Stock cannot be negative.')
        return value

    def validate(self, attrs):
        price = attrs.get('price', getattr(self.instance, 'price', None))
        discount_price = attrs.get('discount_price', getattr(self.instance, 'discount_price', None))
        if discount_price is not None:
            if discount_price <= Decimal('0'):
                raise serializers.ValidationError({'discount_price': 'Discount price must be greater than 0.'})
            if price is not None and discount_price >= price:
                raise serializers.ValidationError({'discount_price': 'Discount price must be less than price.'})
        return attrs
