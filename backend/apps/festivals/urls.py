from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    FestivalViewSet,
    TrackedCelebrationAddPackageToCartView,
    TrackedCelebrationDetailView,
    TrackedCelebrationListCreateView,
)

app_name = 'festivals'

router = DefaultRouter()
router.register('', FestivalViewSet, basename='festival')

urlpatterns = [
    # Must appear before FestivalViewSet catch-all <slug> router
    path('tracked/', TrackedCelebrationListCreateView.as_view(), name='tracked-celebration-list-create'),
    path('tracked/<int:pk>/', TrackedCelebrationDetailView.as_view(), name='tracked-celebration-detail'),
    path(
        'tracked/<int:pk>/add-package-to-cart/',
        TrackedCelebrationAddPackageToCartView.as_view(),
        name='tracked-celebration-add-package-to-cart',
    ),
    path('', include(router.urls)),
]
