from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import LifeRitualViewSet

app_name = 'rituals'

router = DefaultRouter()
router.register('', LifeRitualViewSet, basename='ritual')

urlpatterns = [
    path('', include(router.urls)),
]
