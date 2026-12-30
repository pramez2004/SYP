from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    FestivalViewSet,
    ImportReviewedPackageView,
    PackageReviewView,
    StopTrackingView,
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
    path(
        'tracked/<int:pk>/package-review/', PackageReviewView.as_view(),
        name='tracked-celebration-package-review',
    ),
    path(
        'tracked/<int:pk>/import-reviewed-package/', ImportReviewedPackageView.as_view(),
        name='tracked-celebration-import-reviewed-package',
    ),
    path(
        'tracked/<int:pk>/stop-tracking/', StopTrackingView.as_view(),
        name='tracked-celebration-stop-tracking',
    ),
    path('', include(router.urls)),
]
