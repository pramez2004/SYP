from decimal import Decimal
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.authentication.permissions import IsAdminUser, IsSeller
from apps.festivals.models import Festival
from apps.marketplace.models import Product, Shop
from .models import Order, OrderItem, CartItem
from .serializers import (
    OrderListSerializer,
    OrderDetailSerializer,
    CartItemSerializer,
    CartItemCreateSerializer,
    CartItemUpdateSerializer,
    CheckoutSerializer,
)


SELLER_ALLOWED_TRANSITIONS = {
    Order.Status.PLACED: [Order.Status.CONFIRMED, Order.Status.CANCELLED],
    Order.Status.CONFIRMED: [Order.Status.PACKED, Order.Status.CANCELLED],
    Order.Status.PACKED: [Order.Status.OUT_FOR_DELIVERY],
    Order.Status.OUT_FOR_DELIVERY: [Order.Status.DELIVERED],
    Order.Status.DELIVERED: [],
    Order.Status.CANCELLED: [],
}


def restore_order_stock(order):
    """
    Lock referenced products inside an active transaction (ordered by id to
    prevent deadlocks) and restore stock for every line item.
    """
    items = list(order.items.all())
    product_ids = sorted({item.product_id for item in items if item.product_id})
    if not product_ids:
        return

    locked_products = {
        p.id: p
        for p in Product.objects.select_for_update()
        .filter(id__in=product_ids)
        .order_by('id')
    }
    for item in items:
        product = locked_products.get(item.product_id)
        if product is not None:
            product.stock += item.quantity
            product.save(update_fields=['stock'])


class CartViewSet(viewsets.GenericViewSet):
    """
    GET    /api/orders/cart/           — View cart items & computed totals
    POST   /api/orders/cart/           — Add / update cart item quantity
    PATCH  /api/orders/cart/{id}/      — Update cart item quantity
    DELETE /api/orders/cart/{id}/      — Remove item from cart
    DELETE /api/orders/cart/clear/     — Clear entire cart
    POST   /api/orders/cart/checkout/  — Atomic Cash-on-Delivery checkout
    """

    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return (
            CartItem.objects.filter(user=self.request.user)
            .select_related('product', 'product__shop', 'product__category')
            .order_by('-added_at', 'id')
        )

    def list(self, request):
        """GET — list all cart items with computed line totals and cart total."""
        items = list(self.get_queryset())
        serializer = CartItemSerializer(items, many=True, context={'request': request})
        cart_total = sum((item.line_total for item in items), Decimal('0.00'))

        return Response({
            'items': serializer.data,
            'item_count': len(items),
            'cart_total': str(cart_total),
        })

    def create(self, request):
        """POST — add or update a cart item after stock and availability validation."""
        serializer = CartItemCreateSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        cart_item = serializer.save()
        return Response(
            CartItemSerializer(cart_item, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )

    def partial_update(self, request, pk=None):
        """PATCH — update quantity of an existing cart item owned by request.user."""
        try:
            cart_item = CartItem.objects.select_related('product', 'product__shop').get(
                pk=pk,
                user=request.user,
            )
        except CartItem.DoesNotExist:
            return Response(
                {'detail': 'Cart item not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = CartItemUpdateSerializer(
            data=request.data,
            context={'request': request, 'cart_item': cart_item},
        )
        serializer.is_valid(raise_exception=True)
        cart_item.quantity = serializer.validated_data['quantity']
        cart_item.save(update_fields=['quantity'])
        return Response(CartItemSerializer(cart_item, context={'request': request}).data)

    def update(self, request, pk=None):
        """PUT — update quantity of an existing cart item owned by request.user."""
        return self.partial_update(request, pk=pk)

    def destroy(self, request, pk=None):
        """DELETE — remove a specific cart item owned by request.user."""
        try:
            item = CartItem.objects.get(pk=pk, user=request.user)
            item.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except CartItem.DoesNotExist:
            return Response(
                {'detail': 'Cart item not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

    @action(detail=False, methods=['delete'])
    def clear(self, request):
        """DELETE /api/orders/cart/clear/ — Empty the current user's cart."""
        CartItem.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=False, methods=['post'])
    def checkout(self, request):
        """
        POST /api/orders/cart/checkout/
        Convert cart items into per-shop COD order(s) inside an atomic transaction.
        Locks products ordered by ID, re-validates stock/availability/shop status/city,
        deducts stock, snapshots line items, and clears the cart.
        """
        serializer = CheckoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        delivery_city = serializer.validated_data['delivery_city']
        fulfillment_type = serializer.validated_data.get(
            'fulfillment_type', Order.FulfillmentType.DELIVERY
        )

        with transaction.atomic():
            cart_items = list(
                CartItem.objects.filter(user=request.user)
                .select_related('product', 'product__shop')
                .order_by('product_id', 'id')
            )
            if not cart_items:
                return Response(
                    {'detail': 'Your cart is empty.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            product_ids = sorted({item.product_id for item in cart_items})
            locked_products = {
                p.id: p
                for p in Product.objects.select_for_update()
                .select_related('shop')
                .filter(id__in=product_ids)
                .order_by('id')
            }

            for item in cart_items:
                product = locked_products.get(item.product_id)
                if not product:
                    return Response(
                        {'detail': f'Product "{item.product.name_en}" is no longer available.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                shop = product.shop
                if not shop.is_active or not shop.is_verified:
                    return Response(
                        {'detail': f'Shop "{shop.name}" is currently inactive or not verified.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if (
                    fulfillment_type == Order.FulfillmentType.DELIVERY
                    and delivery_city.lower() != shop.city.strip().lower()
                ):
                    return Response(
                        {
                            'detail': (
                                f'Delivery city "{delivery_city}" does not match '
                                f'shop city "{shop.city}" for shop "{shop.name}" '
                                f'(product "{product.name_en}").'
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if not product.is_available:
                    return Response(
                        {'detail': f'Product "{product.name_en}" is currently unavailable.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if item.quantity > product.stock:
                    return Response(
                        {
                            'detail': (
                                f'Insufficient stock for "{product.name_en}". '
                                f'Requested: {item.quantity}, available: {product.stock}.'
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            shops = {}
            for item in cart_items:
                product = locked_products[item.product_id]
                shop = product.shop
                if shop.id not in shops:
                    shops[shop.id] = {'shop': shop, 'items': []}
                shops[shop.id]['items'].append((item, product))

            created_orders = []
            for shop_data in shops.values():
                shop = shop_data['shop']
                items_with_products = shop_data['items']

                subtotal = sum(
                    (product.effective_price * item.quantity for item, product in items_with_products),
                    Decimal('0.00'),
                )
                delivery_fee = Decimal('0.00')
                total = subtotal + delivery_fee

                order = Order.objects.create(
                    customer=request.user,
                    shop=shop,
                    status=Order.Status.PLACED,
                    recipient_name=serializer.validated_data.get('recipient_name', ''),
                    delivery_province=serializer.validated_data.get(
                        'delivery_province', 'Koshi Province'
                    ),
                    delivery_city=delivery_city,
                    delivery_area=serializer.validated_data.get('delivery_area', ''),
                    delivery_landmark=serializer.validated_data.get('delivery_landmark', ''),
                    delivery_address=serializer.validated_data['delivery_address'],
                    delivery_phone=serializer.validated_data['delivery_phone'],
                    address_label=serializer.validated_data.get(
                        'address_label', Order.AddressLabel.HOME
                    ),
                    fulfillment_type=fulfillment_type,
                    customer_note=serializer.validated_data.get('customer_note', ''),
                    subtotal=subtotal,
                    delivery_fee=delivery_fee,
                    total=total,
                    payment_method='cod',
                    is_paid=False,
                )

                for item, product in items_with_products:
                    OrderItem.objects.create(
                        order=order,
                        product=product,
                        product_name=product.name_en,
                        unit_price=product.effective_price,
                        quantity=item.quantity,
                        line_total=product.effective_price * item.quantity,
                    )
                    product.stock -= item.quantity
                    product.save(update_fields=['stock'])

                created_orders.append(order)

            CartItem.objects.filter(user=request.user).delete()

        return Response(
            {
                'message': f'{len(created_orders)} order(s) placed successfully.',
                'orders': OrderListSerializer(created_orders, many=True).data,
            },
            status=status.HTTP_201_CREATED,
        )


class OrderViewSet(viewsets.ReadOnlyModelViewSet):
    """
    GET  /api/orders/                     — List scoped orders (?status=, ?shop=)
    GET  /api/orders/seller-orders/       — Seller's shop orders (?status=, ?shop=)
    GET  /api/orders/{id}/                — Order detail
    POST /api/orders/{id}/update_status/  — Seller status state-machine transition
    POST /api/orders/{id}/cancel/         — Customer cancels 'placed' order & restores stock
    """

    permission_classes = [permissions.IsAuthenticated]

    def _apply_filters(self, qs):
        status_param = self.request.query_params.get('status')
        if status_param:
            qs = qs.filter(status=status_param.strip())

        shop_param = self.request.query_params.get('shop')
        if shop_param and shop_param.strip().isdigit():
            qs = qs.filter(shop_id=int(shop_param.strip()))

        return qs.order_by('-placed_at', '-id')

    def get_queryset(self):
        user = self.request.user
        if not user.is_authenticated:
            return Order.objects.none()

        base_qs = Order.objects.select_related('shop', 'customer').prefetch_related('items')

        if self.action in ('update_status', 'cancel'):
            return base_qs.order_by('-placed_at', '-id')

        if getattr(user, 'role', '') == 'admin' or user.is_staff:
            return self._apply_filters(base_qs)

        if self.action == 'seller_orders' or user.is_seller:
            return self._apply_filters(base_qs.filter(shop__owner=user))

        return self._apply_filters(base_qs.filter(customer=user))

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return OrderDetailSerializer
        return OrderListSerializer

    @action(
        detail=False,
        methods=['get'],
        url_path='admin-summary',
        permission_classes=[permissions.IsAuthenticated, IsAdminUser],
    )
    def admin_summary(self, request):
        """GET /api/orders/admin-summary/ — Platform moderation and revenue summary."""
        User = get_user_model()
        today = timezone.localdate()

        user_stats = User.objects.aggregate(
            total=Count('id'),
            customers=Count('id', filter=Q(role=User.Role.CUSTOMER)),
            sellers=Count('id', filter=Q(role=User.Role.SELLER)),
            admins=Count('id', filter=Q(role=User.Role.ADMIN)),
            active=Count('id', filter=Q(is_active=True)),
        )

        shop_stats = Shop.objects.aggregate(
            total=Count('id'),
            verified=Count('id', filter=Q(is_verified=True)),
            pending_verification=Count('id', filter=Q(is_verified=False)),
            inactive=Count('id', filter=Q(is_active=False)),
        )

        festival_stats = Festival.objects.aggregate(
            total=Count('id'),
            upcoming=Count('id', filter=Q(date_start__gte=today)),
        )

        product_stats = Product.objects.aggregate(
            total=Count('id'),
            available=Count('id', filter=Q(is_available=True)),
            out_of_stock=Count('id', filter=Q(stock=0)),
        )

        order_agg = Order.objects.aggregate(
            total_orders=Count('id'),
            placed=Count('id', filter=Q(status=Order.Status.PLACED)),
            confirmed=Count('id', filter=Q(status=Order.Status.CONFIRMED)),
            packed=Count('id', filter=Q(status=Order.Status.PACKED)),
            out_for_delivery=Count('id', filter=Q(status=Order.Status.OUT_FOR_DELIVERY)),
            delivered=Count('id', filter=Q(status=Order.Status.DELIVERED)),
            cancelled=Count('id', filter=Q(status=Order.Status.CANCELLED)),
            delivered_revenue=Coalesce(
                Sum('total', filter=Q(status=Order.Status.DELIVERED)),
                Decimal('0.00'),
            ),
        )

        delivered_revenue = order_agg['delivered_revenue'] or Decimal('0.00')
        commission_5 = (delivered_revenue * Decimal('0.05')).quantize(Decimal('0.01'))
        commission_10 = (delivered_revenue * Decimal('0.10')).quantize(Decimal('0.01'))

        top_shops_qs = (
            Order.objects.filter(status=Order.Status.DELIVERED)
            .values('shop_id', 'shop__name', 'shop__city')
            .annotate(
                delivered_orders=Count('id'),
                delivered_revenue=Coalesce(Sum('total'), Decimal('0.00')),
            )
            .order_by('-delivered_revenue', '-delivered_orders', 'shop_id')[:5]
        )

        top_shops = [
            {
                'shop_id': row['shop_id'],
                'shop_name': row['shop__name'],
                'city': row['shop__city'],
                'delivered_orders': row['delivered_orders'],
                'delivered_revenue': f"{row['delivered_revenue']:.2f}",
            }
            for row in top_shops_qs
        ]

        return Response({
            'users': user_stats,
            'shops': shop_stats,
            'festivals': festival_stats,
            'products': product_stats,
            'orders': {
                'total': order_agg['total_orders'],
                'by_status': {
                    'placed': order_agg['placed'],
                    'confirmed': order_agg['confirmed'],
                    'packed': order_agg['packed'],
                    'out_for_delivery': order_agg['out_for_delivery'],
                    'delivered': order_agg['delivered'],
                    'cancelled': order_agg['cancelled'],
                },
                'delivered_revenue': f'{delivered_revenue:.2f}',
                'estimated_commission_5pct': f'{commission_5:.2f}',
                'estimated_commission_10pct': f'{commission_10:.2f}',
            },
            'top_shops': top_shops,
        })

    @action(
        detail=False,
        methods=['get'],
        url_path='seller-orders',
        permission_classes=[permissions.IsAuthenticated, IsSeller],
    )
    def seller_orders(self, request):
        """GET /api/orders/seller-orders/ — Orders for shops owned by the seller."""
        queryset = self.get_queryset()
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = OrderListSerializer(page, many=True, context={'request': request})
            return self.get_paginated_response(serializer.data)
        serializer = OrderListSerializer(queryset, many=True, context={'request': request})
        return Response(serializer.data)

    @action(
        detail=True,
        methods=['post'],
        permission_classes=[permissions.IsAuthenticated, IsSeller],
    )
    def update_status(self, request, pk=None):
        """
        POST /api/orders/{id}/update_status/
        Strict forward-only transition by the order's shop owner; restores stock if cancelled.
        """
        order_ref = self.get_object()
        if order_ref.shop.owner != request.user:
            return Response(
                {'detail': 'Only the shop owner can update order status.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        new_status = request.data.get('status')

        with transaction.atomic():
            order = (
                Order.objects.select_for_update()
                .select_related('shop', 'customer')
                .get(pk=order_ref.pk)
            )
            allowed_statuses = SELLER_ALLOWED_TRANSITIONS.get(order.status, [])

            if not new_status or new_status not in allowed_statuses:
                return Response(
                    {
                        'detail': f'Cannot transition order from "{order.status}" to "{new_status}".',
                        'allowed_transitions': allowed_statuses,
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            was_cancelled = order.status == Order.Status.CANCELLED
            order.status = new_status
            update_fields = ['status', 'updated_at']

            if new_status == Order.Status.CONFIRMED:
                order.confirmed_at = timezone.now()
                update_fields.append('confirmed_at')
            elif new_status == Order.Status.DELIVERED:
                order.delivered_at = timezone.now()
                order.is_paid = True
                update_fields.extend(['delivered_at', 'is_paid'])
            elif new_status == Order.Status.CANCELLED and not was_cancelled:
                restore_order_stock(order)

            order.save(update_fields=update_fields)

        return Response(OrderDetailSerializer(order).data)

    @action(
        detail=True,
        methods=['post'],
        permission_classes=[permissions.IsAuthenticated],
    )
    def cancel(self, request, pk=None):
        """
        POST /api/orders/{id}/cancel/
        Customer cancels their own order only while status == 'placed'; restores stock.
        """
        order_ref = self.get_object()
        if order_ref.customer != request.user:
            return Response(
                {'detail': 'You can only cancel your own orders.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        with transaction.atomic():
            order = (
                Order.objects.select_for_update()
                .select_related('shop', 'customer')
                .get(pk=order_ref.pk)
            )
            if order.status != Order.Status.PLACED:
                return Response(
                    {
                        'detail': (
                            f'Cannot cancel order with status "{order.status}". '
                            'Only orders with status "placed" can be cancelled.'
                        ),
                        'allowed_transitions': [],
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            order.status = Order.Status.CANCELLED
            order.save(update_fields=['status', 'updated_at'])
            restore_order_stock(order)

        return Response(OrderDetailSerializer(order).data)
