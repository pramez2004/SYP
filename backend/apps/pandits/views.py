from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Q, Sum
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.authentication.permissions import IsCustomer, IsPandit
from apps.festivals.models import LifeRitual

from .models import BookingMessage, PanditBooking, PanditProfile, PanditReview
from .serializers import (
    BookingConfirmSerializer,
    BookingDeclineSerializer,
    BookingMessageCreateSerializer,
    BookingMessageSerializer,
    BookingProposeSerializer,
    PanditBookingCreateSerializer,
    PanditBookingDetailSerializer,
    PanditBookingListSerializer,
    PanditDetailSerializer,
    PanditListSerializer,
    PanditProfileUpdateSerializer,
    PanditReviewCreateSerializer,
    PanditReviewSerializer,
)
from .services import rank_pandits


def _parse_float_param(value):
    if value is None or str(value).strip() == '':
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _parse_bool_param(value):
    if value is None:
        return None
    normalized = str(value).strip().lower()
    if normalized in ('true', '1', 'yes'):
        return True
    if normalized in ('false', '0', 'no'):
        return False
    return None


def _resolve_ritual(ritual_param):
    if not ritual_param or not str(ritual_param).strip():
        return None
    val = str(ritual_param).strip()
    if val.isdigit():
        return LifeRitual.objects.filter(id=int(val)).first()
    return LifeRitual.objects.filter(slug=val).first()


def _base_booking_queryset():
    return PanditBooking.objects.select_related(
        'customer',
        'pandit',
        'pandit__user',
        'life_ritual',
        'festival',
    ).prefetch_related(
        'messages__sender',
        'messages__sender__pandit_profile',
    )


def _get_accessible_booking_or_403(user, pk, allow_admin=True):
    booking = get_object_or_404(_base_booking_queryset(), pk=pk)
    is_customer = booking.customer_id == user.id
    is_assigned_pandit = booking.pandit.user_id == user.id
    is_admin = allow_admin and getattr(user, 'role', None) == 'admin'
    if not (is_customer or is_assigned_pandit or is_admin):
        raise PermissionDenied('You do not have permission to access this booking.')
    return booking


class PanditListView(APIView):
    """
    GET /api/pandits/
    Public directory of verified Pandits with city, tradition, ritual, availability,
    search, and optional lat/lng nearest-first Haversine ranking.
    """

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        params = request.query_params
        qs = PanditProfile.objects.filter(is_verified=True).prefetch_related('specialties')

        tradition = params.get('tradition')
        if tradition and tradition.strip():
            qs = qs.filter(tradition__iexact=tradition.strip())

        available = _parse_bool_param(params.get('available'))
        if available is not None:
            qs = qs.filter(is_available=available)

        search = params.get('search')
        if search and search.strip():
            q = search.strip()
            qs = qs.filter(
                Q(display_name__icontains=q)
                | Q(display_name_ne__icontains=q)
                | Q(qualification__icontains=q)
                | Q(city__icontains=q)
                | Q(bio_en__icontains=q)
            )

        ritual_param = params.get('ritual_id')
        ritual = _resolve_ritual(ritual_param)
        if ritual_param and ritual_param.strip():
            if ritual is None:
                return Response([])
            qs = qs.filter(specialties=ritual).distinct()

        city = params.get('city')
        city_lower = city.strip().lower() if city and city.strip() else None

        pandits = list(qs)
        if city_lower:
            pandits = [
                p
                for p in pandits
                if (p.city or '').strip().lower() == city_lower
                or city_lower in [str(a).strip().lower() for a in (p.service_areas or [])]
            ]

        lat = _parse_float_param(params.get('lat'))
        lng = _parse_float_param(params.get('lng'))
        ranked = rank_pandits(
            pandits,
            city=city,
            tradition=tradition,
            ritual=ritual,
            lat=lat,
            lng=lng,
        )
        serializer = PanditListSerializer(ranked, many=True)
        return Response(serializer.data)


class RecommendedPanditsView(APIView):
    """
    GET /api/pandits/recommended/
    Returns top 5 verified, available Pandits ranked by specialty ritual match,
    local city/Haversine proximity, tradition match, and verified rating.
    """

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        params = request.query_params
        ritual = _resolve_ritual(params.get('ritual_id'))
        city = params.get('city')
        tradition = params.get('tradition')
        lat = _parse_float_param(params.get('lat'))
        lng = _parse_float_param(params.get('lng'))

        pandits = list(
            PanditProfile.objects.filter(is_verified=True, is_available=True)
            .prefetch_related('specialties')
        )
        ranked = rank_pandits(
            pandits,
            city=city,
            tradition=tradition,
            ritual=ritual,
            lat=lat,
            lng=lng,
        )[:5]
        serializer = PanditListSerializer(ranked, many=True)
        return Response(serializer.data)


class PanditDetailView(APIView):
    """GET /api/pandits/<id>/ — Public detail view for a verified Pandit."""

    permission_classes = [permissions.AllowAny]

    def get(self, request, pk):
        pandit = get_object_or_404(
            PanditProfile.objects.filter(is_verified=True)
            .prefetch_related('specialties', 'reviews__customer'),
            pk=pk,
        )
        return Response(PanditDetailSerializer(pandit).data)


class MyPanditProfileView(APIView):
    """
    GET / PATCH /api/pandits/my-profile/
    Allows an authenticated Pandit to manage availability & fees and inspect earnings.
    """

    permission_classes = [permissions.IsAuthenticated, IsPandit]

    def _build_payload(self, profile: PanditProfile):
        agg = profile.bookings.aggregate(
            total_bookings=Count('id'),
            pending_bookings=Count(
                'id',
                filter=Q(status__in=[PanditBooking.Status.REQUESTED, PanditBooking.Status.CONSULTED]),
            ),
            confirmed_bookings=Count('id', filter=Q(status=PanditBooking.Status.CONFIRMED)),
            completed_bookings=Count('id', filter=Q(status=PanditBooking.Status.COMPLETED)),
            gross_booking_volume=Coalesce(
                Sum('quoted_fee', filter=Q(status=PanditBooking.Status.COMPLETED)),
                Decimal('0.00'),
            ),
            total_payout=Coalesce(
                Sum('pandit_payout_amount', filter=Q(status=PanditBooking.Status.COMPLETED)),
                Decimal('0.00'),
            ),
            platform_commission_total=Coalesce(
                Sum('platform_commission_amount', filter=Q(status=PanditBooking.Status.COMPLETED)),
                Decimal('0.00'),
            ),
        )
        data = PanditDetailSerializer(profile).data
        data['earnings_summary'] = {
            'total_bookings': agg['total_bookings'],
            'pending_bookings': agg['pending_bookings'],
            'confirmed_bookings': agg['confirmed_bookings'],
            'completed_bookings': agg['completed_bookings'],
            'gross_booking_volume': f"{agg['gross_booking_volume']:.2f}",
            'total_payout': f"{agg['total_payout']:.2f}",
            'platform_commission_total': f"{agg['platform_commission_total']:.2f}",
        }
        return data

    def get(self, request):
        profile = get_object_or_404(
            PanditProfile.objects.prefetch_related('specialties', 'reviews__customer'),
            user=request.user,
        )
        return Response(self._build_payload(profile))

    def patch(self, request):
        profile = get_object_or_404(
            PanditProfile.objects.prefetch_related('specialties', 'reviews__customer'),
            user=request.user,
        )
        serializer = PanditProfileUpdateSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(self._build_payload(profile))


class PanditBookingListCreateView(APIView):
    """
    GET  /api/pandits/bookings/ — Role-scoped list (customer, assigned pandit, or admin)
    POST /api/pandits/bookings/ — Customer submits mediated consultation/ceremony booking
    """

    def get_permissions(self):
        if self.request.method == 'POST':
            return [permissions.IsAuthenticated(), IsCustomer()]
        return [permissions.IsAuthenticated()]

    def get(self, request):
        qs = _base_booking_queryset()
        user = request.user
        role = getattr(user, 'role', None)

        if role == 'admin':
            pass
        elif role == 'pandit':
            qs = qs.filter(pandit__user=user)
        else:
            qs = qs.filter(customer=user)

        status_param = request.query_params.get('status')
        if status_param and status_param.strip():
            qs = qs.filter(status=status_param.strip())

        return Response(PanditBookingListSerializer(qs, many=True).data)

    def post(self, request):
        serializer = PanditBookingCreateSerializer(
            data=request.data,
            context={'request': request},
        )
        serializer.is_valid(raise_exception=True)
        booking = serializer.save(
            customer=request.user,
            status=PanditBooking.Status.REQUESTED,
        )
        booking = _base_booking_queryset().get(pk=booking.pk)
        return Response(
            PanditBookingDetailSerializer(booking).data,
            status=status.HTTP_201_CREATED,
        )


class PanditBookingDetailView(APIView):
    """GET /api/pandits/bookings/<id>/ — Booking detail with thread messages & review."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        booking = _get_accessible_booking_or_403(request.user, pk, allow_admin=True)
        return Response(PanditBookingDetailSerializer(booking).data)


class BookingMessageCreateView(APIView):
    """POST /api/pandits/bookings/<id>/messages/ — Append mediated consultation message."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        booking = _get_accessible_booking_or_403(request.user, pk, allow_admin=False)
        serializer = BookingMessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        msg = BookingMessage.objects.create(
            booking=booking,
            sender=request.user,
            message=serializer.validated_data['message'],
        )
        return Response(BookingMessageSerializer(msg).data, status=status.HTTP_201_CREATED)


class PanditBookingProposeView(APIView):
    """
    POST /api/pandits/bookings/<id>/propose/
    Assigned Pandit proposes/confirms Sait date, note, and fee during consultation.
    """

    permission_classes = [permissions.IsAuthenticated, IsPandit]

    def post(self, request, pk):
        booking = get_object_or_404(_base_booking_queryset(), pk=pk)
        if booking.pandit.user_id != request.user.id:
            return Response(
                {'detail': 'Only the assigned Pandit can propose Sait and fee.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        if booking.status not in (
            PanditBooking.Status.REQUESTED,
            PanditBooking.Status.CONSULTED,
        ):
            return Response(
                {'detail': f'Cannot propose Sait/fee when booking status is "{booking.status}".'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = BookingProposeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        with transaction.atomic():
            if 'confirmed_date_ad' in data:
                booking.confirmed_date_ad = data['confirmed_date_ad']
            elif booking.confirmed_date_ad is None:
                booking.confirmed_date_ad = booking.preferred_date_ad

            if 'confirmed_sait_note' in data:
                booking.confirmed_sait_note = data['confirmed_sait_note'].strip()

            if 'quoted_fee' in data:
                booking.quoted_fee = data['quoted_fee']

            booking.status = PanditBooking.Status.CONSULTED
            booking.save()

            note_text = (data.get('message') or '').strip()
            if note_text:
                BookingMessage.objects.create(
                    booking=booking,
                    sender=request.user,
                    message=note_text,
                )

        booking = _base_booking_queryset().get(pk=booking.pk)
        return Response(PanditBookingDetailSerializer(booking).data)


class PanditBookingConfirmView(APIView):
    """
    POST /api/pandits/bookings/<id>/confirm/
    Customer locks booking with chosen payment method (`cod | esewa | khalti`).
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        booking = get_object_or_404(_base_booking_queryset(), pk=pk)
        if booking.customer_id != request.user.id:
            return Response(
                {'detail': 'Only the booking customer can confirm this booking.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        if booking.status not in (
            PanditBooking.Status.REQUESTED,
            PanditBooking.Status.CONSULTED,
        ):
            return Response(
                {'detail': f'Cannot confirm booking with status "{booking.status}".'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = BookingConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        booking.payment_method = serializer.validated_data['payment_method']
        if booking.confirmed_date_ad is None:
            booking.confirmed_date_ad = booking.preferred_date_ad
        booking.status = PanditBooking.Status.CONFIRMED
        booking.save()

        booking = _base_booking_queryset().get(pk=booking.pk)
        return Response(PanditBookingDetailSerializer(booking).data)


class PanditBookingCompleteView(APIView):
    """
    POST /api/pandits/bookings/<id>/complete/
    Marks a confirmed booking completed, records completed_at, and sets is_paid=True.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        booking = _get_accessible_booking_or_403(request.user, pk, allow_admin=False)
        if booking.status != PanditBooking.Status.CONFIRMED:
            return Response(
                {'detail': 'Only confirmed bookings can be marked completed.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        booking.status = PanditBooking.Status.COMPLETED
        booking.completed_at = timezone.now()
        booking.is_paid = True
        booking.save()

        booking = _base_booking_queryset().get(pk=booking.pk)
        return Response(PanditBookingDetailSerializer(booking).data)


class PanditBookingCancelView(APIView):
    """POST /api/pandits/bookings/<id>/cancel/ — Customer cancels non-completed booking."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        booking = get_object_or_404(_base_booking_queryset(), pk=pk)
        if booking.customer_id != request.user.id:
            return Response(
                {'detail': 'Only the booking customer can cancel this booking.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        if booking.status in (
            PanditBooking.Status.COMPLETED,
            PanditBooking.Status.CANCELLED,
            PanditBooking.Status.DECLINED,
        ):
            return Response(
                {'detail': f'Cannot cancel booking with status "{booking.status}".'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        booking.status = PanditBooking.Status.CANCELLED
        booking.save()

        booking = _base_booking_queryset().get(pk=booking.pk)
        return Response(PanditBookingDetailSerializer(booking).data)


class PanditBookingDeclineView(APIView):
    """POST /api/pandits/bookings/<id>/decline/ — Assigned Pandit declines non-completed booking."""

    permission_classes = [permissions.IsAuthenticated, IsPandit]

    def post(self, request, pk):
        booking = get_object_or_404(_base_booking_queryset(), pk=pk)
        if booking.pandit.user_id != request.user.id:
            return Response(
                {'detail': 'Only the assigned Pandit can decline this booking.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        if booking.status in (
            PanditBooking.Status.COMPLETED,
            PanditBooking.Status.CANCELLED,
            PanditBooking.Status.DECLINED,
        ):
            return Response(
                {'detail': f'Cannot decline booking with status "{booking.status}".'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = BookingDeclineSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reason = (serializer.validated_data.get('reason') or '').strip()

        with transaction.atomic():
            booking.status = PanditBooking.Status.DECLINED
            booking.save()
            if reason:
                BookingMessage.objects.create(
                    booking=booking,
                    sender=request.user,
                    message=reason,
                )

        booking = _base_booking_queryset().get(pk=booking.pk)
        return Response(PanditBookingDetailSerializer(booking).data)


class PanditBookingReviewView(APIView):
    """
    POST /api/pandits/bookings/<id>/review/
    Customer submits a verified 1-5 star review after completion.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        booking = get_object_or_404(_base_booking_queryset(), pk=pk)
        if booking.customer_id != request.user.id:
            return Response(
                {'detail': 'Only the booking customer can submit a review.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        if booking.status != PanditBooking.Status.COMPLETED:
            return Response(
                {'detail': 'Reviews can only be submitted after the booking is completed.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if hasattr(booking, 'review'):
            return Response(
                {'detail': 'A review has already been submitted for this booking.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = PanditReviewCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        review = PanditReview.objects.create(
            booking=booking,
            customer=request.user,
            pandit=booking.pandit,
            rating=serializer.validated_data['rating'],
            comment=(serializer.validated_data.get('comment') or '').strip(),
        )
        return Response(PanditReviewSerializer(review).data, status=status.HTTP_201_CREATED)
