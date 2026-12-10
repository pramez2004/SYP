from rest_framework import viewsets, permissions, filters, status
from rest_framework.decorators import action
from rest_framework.generics import get_object_or_404
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.exceptions import APIException, PermissionDenied
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.db.models import Count, Q

from .catalog_deletion import CatalogChanged, delete_catalog_rows
from .models import Category, Shop, Product
from .serializers import (
    CategorySerializer,
    ShopAdminSerializer,
    ShopListSerializer,
    ShopDetailSerializer,
    ShopCreateSerializer,
    ShopVerifySerializer,
    ProductSerializer,
    ProductCreateSerializer,
)
from apps.authentication.permissions import (
    IsSeller,
    IsShopOwner,
    IsVerifiedShopSeller,
    IsAdminUser,
)
from config.list_queries import StableOrderingFilter, filter_global_search, global_search_tokens


class LinkedHistoryConflict(APIException):
    status_code = 409
    default_detail = 'This record has linked order history. Deactivate it instead.'


class CatalogDeletionConflict(APIException):
    status_code = 409
    default_detail = 'The catalog changed during deletion. Review the current catalog before trying again.'


def delete_catalog_record(instance, owner_id):
    try:
        delete_catalog_rows(type(instance), [instance.pk], owner_id=owner_id)
    except CatalogChanged as exc:
        raise CatalogDeletionConflict() from exc
    except ProtectedError as exc:
        raise LinkedHistoryConflict() from exc
    except IntegrityError as exc:
        # PostgreSQL may see an order inserted after Django collected related records.
        if getattr(exc.__cause__, 'sqlstate', None) != '23503':
            raise
        raise LinkedHistoryConflict() from exc


def _parse_bool_param(value):
    if value is None:
        return None
    normalized = value.strip().lower()
    if normalized in ('true', '1', 'yes'):
        return True
    if normalized in ('false', '0', 'no'):
        return False
    return None


class CategoryViewSet(viewsets.ModelViewSet):
    """
    GET    /api/marketplace/categories/         — List categories (public)
    GET    /api/marketplace/categories/{slug}/  — Retrieve category (public)
    POST   /api/marketplace/categories/         — Create category (admin only)
    PATCH  /api/marketplace/categories/{slug}/  — Update category (admin only)
    DELETE /api/marketplace/categories/{slug}/  — Delete category (admin only)
    """

    serializer_class = CategorySerializer
    lookup_field = 'slug'
    filter_backends = [filters.SearchFilter, StableOrderingFilter]
    search_fields = ['name_en', 'name_ne', 'slug']
    ordering_fields = ['order', 'name_en']

    def get_queryset(self):
        return Category.objects.annotate(
            product_count=Count(
                'products',
                filter=Q(
                    products__is_available=True,
                    products__shop__is_active=True,
                    products__shop__is_verified=True,
                ),
            )
        ).order_by('order', 'name_en', 'pk')

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [permissions.AllowAny()]
        return [permissions.IsAuthenticated(), IsAdminUser()]


class ShopViewSet(viewsets.ModelViewSet):
    """
    GET    /api/marketplace/shops/              — List verified & active shops (public)
    GET    /api/marketplace/shops/{id}/         — Shop detail with public products (public)
    POST   /api/marketplace/shops/              — Create shop (seller only, is_verified=False)
    GET    /api/marketplace/shops/my-shop/      — List seller's own shops (including unverified)
    GET    /api/marketplace/shops/my-shops/     — Alias for my-shop
    GET    /api/marketplace/shops/admin-list/   — Admin moderation queue (all shops, pending first)
    PATCH  /api/marketplace/shops/{id}/         — Update own shop (seller/owner only)
    DELETE /api/marketplace/shops/{id}/         — Delete own shop (seller/owner only)
    PATCH  /api/marketplace/shops/{id}/verify/  — Verify/activate shop (admin only)
    """

    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filter_backends = [filters.SearchFilter, StableOrderingFilter]
    search_fields = ['name', 'city']
    ordering_fields = ['created_at', 'rating', 'name', 'is_verified']

    def get_queryset(self):
        public_product_count = Count(
            'products',
            filter=Q(products__is_available=True),
        )
        if self.action == 'admin_list':
            qs = Shop.objects.select_related('owner').annotate(
                product_count=Count('products')
            )
            params = self.request.query_params
            is_verified = _parse_bool_param(params.get('is_verified'))
            if is_verified is not None:
                qs = qs.filter(is_verified=is_verified)

            is_active = _parse_bool_param(params.get('is_active'))
            if is_active is not None:
                qs = qs.filter(is_active=is_active)

            city = params.get('city')
            if city:
                qs = qs.filter(city__iexact=city.strip())

            return qs.order_by('is_verified', '-created_at', '-id')

        if self.action in ('list', 'retrieve'):
            qs = Shop.objects.filter(
                is_active=True,
                is_verified=True,
            ).select_related('owner').annotate(product_count=public_product_count)
            city = self.request.query_params.get('city')
            if city:
                qs = qs.filter(city__iexact=city.strip())
            if self.action == 'list':
                qs = filter_global_search(qs, global_search_tokens(self.request), ('name', 'description', 'city'))
            return qs.order_by('-rating', '-created_at', 'id')

        return Shop.objects.select_related('owner').annotate(
            product_count=Count('products')
        ).order_by('-created_at', 'id')

    def get_serializer_class(self):
        if self.action == 'admin_list':
            return ShopAdminSerializer
        if self.action == 'verify':
            return ShopVerifySerializer
        if self.action in ('create', 'update', 'partial_update'):
            return ShopCreateSerializer
        if self.action in ('retrieve', 'my_shop', 'my_shops'):
            return ShopDetailSerializer
        return ShopListSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [permissions.AllowAny()]
        if self.action in ('create', 'my_shop', 'my_shops'):
            return [permissions.IsAuthenticated(), IsSeller()]
        if self.action in ('verify', 'admin_list'):
            return [permissions.IsAuthenticated(), IsAdminUser()]
        if self.action in ('update', 'partial_update', 'destroy'):
            return [permissions.IsAuthenticated(), IsSeller(), IsShopOwner()]
        return [permissions.IsAuthenticated()]

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user, is_verified=False)

    @transaction.atomic
    def perform_update(self, serializer):
        current = get_object_or_404(Shop.objects.select_for_update(no_key=True), pk=serializer.instance.pk)
        self.check_object_permissions(self.request, current)
        serializer.instance = current
        # Never allow sellers to verify their own shop via PATCH/PUT.
        serializer.save(is_verified=current.is_verified)

    def perform_destroy(self, instance):
        delete_catalog_record(instance, self.request.user.pk)

    @action(
        detail=False,
        methods=['get'],
        url_path='my-shop',
        permission_classes=[permissions.IsAuthenticated, IsSeller],
    )
    def my_shop(self, request):
        """Return all shops owned by the authenticated seller, regardless of verification."""
        shops = (
            Shop.objects.filter(owner=request.user)
            .select_related('owner')
            .annotate(product_count=Count('products'))
            .prefetch_related('products__category', 'products__shop')
        )
        serializer = ShopDetailSerializer(shops, many=True, context={'request': request})
        return Response(serializer.data)

    @action(
        detail=False,
        methods=['get'],
        url_path='my-shops',
        permission_classes=[permissions.IsAuthenticated, IsSeller],
    )
    def my_shops(self, request):
        """Alias for my-shop/."""
        return self.my_shop(request)

    @action(
        detail=False,
        methods=['get'],
        url_path='admin-list',
        permission_classes=[permissions.IsAuthenticated, IsAdminUser],
    )
    def admin_list(self, request):
        """Admin moderation queue returning all shops with pending verification first."""
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = ShopAdminSerializer(page, many=True, context={'request': request})
            return self.get_paginated_response(serializer.data)
        serializer = ShopAdminSerializer(queryset, many=True, context={'request': request})
        return Response(serializer.data)

    @action(
        detail=True,
        methods=['patch'],
        url_path='verify',
        permission_classes=[permissions.IsAuthenticated, IsAdminUser],
    )
    def verify(self, request, pk=None):
        """Admin endpoint to verify/unverify or activate/deactivate a shop."""
        shop = self.get_object()
        serializer = ShopVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        update_fields = []
        if 'is_verified' in request.data and serializer.validated_data.get('is_verified') is not None:
            shop.is_verified = serializer.validated_data['is_verified']
            update_fields.append('is_verified')
        if 'is_active' in request.data and serializer.validated_data.get('is_active') is not None:
            shop.is_active = serializer.validated_data['is_active']
            update_fields.append('is_active')

        shop.save(update_fields=update_fields)
        return Response(ShopDetailSerializer(shop, context={'request': request}).data)


class ProductViewSet(viewsets.ModelViewSet):
    """
    GET    /api/marketplace/products/              — List public products
    GET    /api/marketplace/products/{id}/         — Product detail (public)
    POST   /api/marketplace/products/              — Create product (verified active shop seller only)
    GET    /api/marketplace/products/my-products/  — List seller's own products
    PATCH  /api/marketplace/products/{id}/         — Update product (shop owner only)
    DELETE /api/marketplace/products/{id}/         — Delete product (shop owner only)
    """

    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filter_backends = [filters.SearchFilter, StableOrderingFilter]
    search_fields = ['name_en', 'name_ne', 'description_en', 'description_ne']
    ordering_fields = ['price', 'created_at', 'name_en']
    ordering = ['-created_at', 'pk']

    def _apply_filters(self, qs):
        params = self.request.query_params

        city = params.get('city')
        if city:
            qs = qs.filter(shop__city__iexact=city.strip())

        category = params.get('category')
        if category:
            cat_val = category.strip()
            if cat_val.isdigit():
                qs = qs.filter(category_id=int(cat_val))
            else:
                qs = qs.filter(category__slug=cat_val)

        shop_param = params.get('shop')
        if shop_param and shop_param.strip().isdigit():
            qs = qs.filter(shop_id=int(shop_param.strip()))

        in_stock = _parse_bool_param(params.get('in_stock'))
        if in_stock is True:
            qs = qs.filter(stock__gt=0)
        elif in_stock is False:
            qs = qs.filter(stock=0)

        return qs

    def get_queryset(self):
        qs = Product.objects.select_related('shop', 'category', 'shop__owner')

        if self.action in ('list', 'retrieve'):
            qs = qs.filter(
                is_available=True,
                shop__is_active=True,
                shop__is_verified=True,
            )
            if self.action == 'list':
                qs = filter_global_search(qs, global_search_tokens(self.request), (
                    'name_en', 'name_ne', 'description_en', 'description_ne',
                    'short_description', 'short_description_ne',
                    'category__name_en', 'shop__name', 'shop__city',
                ))
            return self._apply_filters(qs)

        if self.action == 'my_products':
            qs = qs.filter(shop__owner=self.request.user)
            is_available = _parse_bool_param(self.request.query_params.get('is_available'))
            if is_available is not None:
                qs = qs.filter(is_available=is_available)
            return self._apply_filters(qs)

        return qs

    def get_serializer_class(self):
        if self.action in ('create', 'update', 'partial_update'):
            return ProductCreateSerializer
        return ProductSerializer

    def get_permissions(self):
        if self.action in ('list', 'retrieve'):
            return [permissions.AllowAny()]
        if self.action == 'create':
            return [permissions.IsAuthenticated(), IsSeller(), IsVerifiedShopSeller()]
        if self.action == 'my_products':
            return [permissions.IsAuthenticated(), IsSeller()]
        if self.action in ('update', 'partial_update', 'destroy'):
            return [permissions.IsAuthenticated(), IsSeller(), IsShopOwner()]
        return [permissions.IsAuthenticated()]

    def perform_create(self, serializer):
        requested_shop = serializer.validated_data.get('shop')
        if requested_shop is not None:
            if requested_shop.owner != self.request.user:
                raise PermissionDenied('You can only add products to your own shop.')
            if not (requested_shop.is_verified and requested_shop.is_active):
                raise PermissionDenied('Your shop must be verified and active before adding products.')
            shop = requested_shop
        else:
            shop = Shop.objects.filter(
                owner=self.request.user,
                is_verified=True,
                is_active=True,
            ).first()
            if not shop:
                raise PermissionDenied('You must have a verified and active shop to create products.')

        serializer.save(shop=shop)

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        return super().update(request, *args, **kwargs)

    def get_object(self):
        if self.action in {'update', 'partial_update'}:
            instance = get_object_or_404(
                self.filter_queryset(self.get_queryset()).select_for_update(of=('self',)),
                **{self.lookup_field: self.kwargs[self.lookup_url_kwarg or self.lookup_field]},
            )
            self.check_object_permissions(self.request, instance)
            return instance
        return super().get_object()

    def perform_update(self, serializer):
        requested_shop = serializer.validated_data.get('shop')
        if requested_shop is not None and requested_shop.owner != self.request.user:
            raise PermissionDenied('You cannot move a product to a shop you do not own.')
        if requested_shop is not None and not (requested_shop.is_verified and requested_shop.is_active):
            raise PermissionDenied('Target shop must be verified and active.')
        if (
            requested_shop is not None and requested_shop.pk != serializer.instance.shop_id
            and serializer.instance.order_items.exists()
        ):
            raise LinkedHistoryConflict()
        serializer.save()

    def perform_destroy(self, instance):
        delete_catalog_record(instance, self.request.user.pk)

    @action(
        detail=False,
        methods=['get'],
        url_path='my-products',
        permission_classes=[permissions.IsAuthenticated, IsSeller],
    )
    def my_products(self, request):
        """Return all products belonging to the authenticated seller (including unavailable)."""
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = ProductSerializer(page, many=True, context={'request': request})
            return self.get_paginated_response(serializer.data)
        serializer = ProductSerializer(queryset, many=True, context={'request': request})
        return Response(serializer.data)
