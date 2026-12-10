from django.urls import path

from .views import (
    BookingMessageCreateView,
    MyPanditProfileView,
    PanditBookingAcknowledgeView,
    PanditBookingCancelView,
    PanditBookingCompleteView,
    PanditBookingConfirmView,
    PanditBookingDeclineView,
    PanditBookingDetailView,
    PanditBookingListCreateView,
    PanditBookingProposeView,
    PanditBookingReviewView,
    PanditDetailView,
    PanditListView,
    RecommendedPanditsView,
)

app_name = 'pandits'

urlpatterns = [
    path('', PanditListView.as_view(), name='pandit-list'),
    path('recommended/', RecommendedPanditsView.as_view(), name='pandit-recommended'),
    path('my-profile/', MyPanditProfileView.as_view(), name='pandit-my-profile'),
    path('bookings/', PanditBookingListCreateView.as_view(), name='booking-list-create'),
    path('bookings/<int:pk>/', PanditBookingDetailView.as_view(), name='booking-detail'),
    path('bookings/<int:pk>/messages/', BookingMessageCreateView.as_view(), name='booking-messages'),
    path('bookings/<int:pk>/propose/', PanditBookingProposeView.as_view(), name='booking-propose'),
    path('bookings/<int:pk>/confirm/', PanditBookingConfirmView.as_view(), name='booking-confirm'),
    path('bookings/<int:pk>/complete/', PanditBookingCompleteView.as_view(), name='booking-complete'),
    path('bookings/<int:pk>/acknowledge/', PanditBookingAcknowledgeView.as_view(), name='booking-acknowledge'),
    path('bookings/<int:pk>/cancel/', PanditBookingCancelView.as_view(), name='booking-cancel'),
    path('bookings/<int:pk>/decline/', PanditBookingDeclineView.as_view(), name='booking-decline'),
    path('bookings/<int:pk>/review/', PanditBookingReviewView.as_view(), name='booking-review'),
    path('<int:pk>/', PanditDetailView.as_view(), name='pandit-detail'),
]
