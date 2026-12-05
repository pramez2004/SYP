from django.urls import path

from .views import (
    AICelebrationPackagesView,
    AIChatView,
    AIRecommendationsView,
    AIScanListView,
    AISearchView,
    AISellerDemandView,
    AISellerHelperView,
)

app_name = 'ai_assistant'

urlpatterns = [
    path('chat/', AIChatView.as_view(), name='ai-chat'),
    path('celebration-packages/', AICelebrationPackagesView.as_view(), name='ai-celebration-packages'),
    path('seller-helper/', AISellerHelperView.as_view(), name='ai-seller-helper'),
    path('recommendations/', AIRecommendationsView.as_view(), name='ai-recommendations'),
    path('search/', AISearchView.as_view(), name='ai-search'),
    path('seller-demand/', AISellerDemandView.as_view(), name='ai-seller-demand'),
    path('scan-list/', AIScanListView.as_view(), name='ai-scan-list'),
]
