from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    AssignRiderView,
    CartViewSet,
    CheckoutAbandonView,
    CheckoutInitializeView,
    CheckoutIntentView,
    DeliveryPartnerListView,
    EsewaCallbackView,
    EsewaFailureView,
    EsewaPayBridgeView,
    KhaltiCallbackView,
    OrderTrackingView,
    OrderViewSet,
    PaymentCancelView,
    PaymentResumeView,
    PaymentVerifyView,
    RiderAvailabilityView,
    RiderDeliverView,
    RiderDeliveriesView,
    RiderGPSView,
    RiderLocationView,
    RiderPickupView,
    RiderProfileView,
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
    path('checkout-intents/<str:key>/', CheckoutIntentView.as_view(), name='checkout-intent'),
    path('checkout-intents/<str:key>/abandon/', CheckoutAbandonView.as_view(), name='checkout-abandon'),
    path('checkout-intents/<str:key>/initialize/', CheckoutInitializeView.as_view(), name='checkout-initialize'),
    path(
        'delivery-partners/',
        DeliveryPartnerListView.as_view(),
        name='delivery-partner-list',
    ),
    path(
        'rider/profile/',
        RiderProfileView.as_view(),
        name='rider-profile',
    ),
    path(
        'rider/availability/',
        RiderAvailabilityView.as_view(),
        name='rider-availability',
    ),
    path(
        'rider/deliveries/',
        RiderDeliveriesView.as_view(),
        name='rider-deliveries',
    ),
    path(
        '<int:pk>/assign-rider/',
        AssignRiderView.as_view(),
        name='order-assign-rider',
    ),
    path(
        '<int:pk>/rider-pickup/',
        RiderPickupView.as_view(),
        name='order-rider-pickup',
    ),
    path(
        '<int:pk>/rider-gps/',
        RiderGPSView.as_view(),
        name='order-rider-gps',
    ),
    path(
        '<int:pk>/rider-location/',
        RiderLocationView.as_view(),
        name='order-rider-location',
    ),
    path(
        '<int:pk>/rider-deliver/',
        RiderDeliverView.as_view(),
        name='order-rider-deliver',
    ),
    path(
        '<int:pk>/tracking/',
        OrderTrackingView.as_view(),
        name='order-tracking',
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
    path(
        'payments/<str:transaction_uuid>/resume/',
        PaymentResumeView.as_view(),
        name='payment-resume',
    ),
    path('', include(router.urls)),
]
