from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    CartViewSet,
    EsewaCallbackView,
    EsewaFailureView,
    EsewaPayBridgeView,
    KhaltiCallbackView,
    OrderViewSet,
    PaymentCancelView,
    PaymentVerifyView,
)

app_name = 'orders'

router = DefaultRouter()
router.register('cart', CartViewSet, basename='cart')
router.register('', OrderViewSet, basename='order')

urlpatterns = [
    path(
        'checkout/',
        CartViewSet.as_view({'post': 'checkout'}),
        name='checkout-alias',
    ),
    path(
        'payments/esewa/pay/<str:transaction_uuid>/',
        EsewaPayBridgeView.as_view(),
        name='esewa-pay-bridge',
    ),
    path(
        'payments/esewa/callback/',
        EsewaCallbackView.as_view(),
        name='esewa-callback',
    ),
    path(
        'payments/esewa/failure/',
        EsewaFailureView.as_view(),
        name='esewa-failure',
    ),
    path(
        'payments/khalti/callback/',
        KhaltiCallbackView.as_view(),
        name='khalti-callback',
    ),
    path(
        'payments/<str:transaction_uuid>/verify/',
        PaymentVerifyView.as_view(),
        name='payment-verify',
    ),
    path(
        'payments/<str:transaction_uuid>/cancel/',
        PaymentCancelView.as_view(),
        name='payment-cancel',
    ),
    path('', include(router.urls)),
]
