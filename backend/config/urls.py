"""
URL configuration for Chaad Baad (चाडबाड) backend.
"""

from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularSwaggerView,
    SpectacularRedocView,
)
from apps.authentication.permissions import IsAdminUser
from apps.authentication.views import LoginView
from apps.festivals.views import (
    LifeRitualItemViewSet,
    LifeRitualStepViewSet,
    PujaItemViewSet,
    RitualStepViewSet,
)
from rest_framework import permissions as drf_permissions
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.response import Response
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import (
    TokenRefreshView,
)


@api_view(['GET'])
@permission_classes([drf_permissions.AllowAny])
@throttle_classes([])
def health_check(request):
    """Public service health check endpoint."""
    return Response({'status': 'ok', 'service': 'chaad-baad-api'})


festivals_extra_router = DefaultRouter()
festivals_extra_router.register('festival-rituals', RitualStepViewSet, basename='festival-ritual')
festivals_extra_router.register('festival-items', PujaItemViewSet, basename='festival-item')
festivals_extra_router.register('ritual-steps', LifeRitualStepViewSet, basename='ritual-step')
festivals_extra_router.register('ritual-items', LifeRitualItemViewSet, basename='ritual-item')

schema_permission_classes = (
    [drf_permissions.AllowAny] if settings.DEBUG else [IsAdminUser]
)

urlpatterns = [
    # Admin
    path('admin/', admin.site.urls),

    # Health check
    path('api/health/', health_check, name='health-check'),

    # JWT Authentication
    path('api/token/', LoginView.as_view(), name='token_obtain_pair'),
    path('api/token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),

    # App API endpoints
    path('api/auth/', include('apps.authentication.urls')),
    path('api/festivals/', include('apps.festivals.urls')),
    path('api/rituals/', include('apps.festivals.ritual_urls')),
    path('api/marketplace/', include('apps.marketplace.urls')),
    path('api/orders/', include('apps.orders.urls')),
    path('api/ai/', include('apps.ai_assistant.urls')),
    path('api/pandits/', include('apps.pandits.urls')),
    path('api/', include(festivals_extra_router.urls)),

    # API Documentation (admin-only when DEBUG=False)
    path(
        'api/schema/',
        SpectacularAPIView.as_view(permission_classes=schema_permission_classes),
        name='schema',
    ),
    path(
        'api/docs/',
        SpectacularSwaggerView.as_view(
            url_name='schema',
            permission_classes=schema_permission_classes,
        ),
        name='swagger-ui',
    ),
    path(
        'api/redoc/',
        SpectacularRedocView.as_view(
            url_name='schema',
            permission_classes=schema_permission_classes,
        ),
        name='redoc',
    ),
]

# Serve media files in development
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
