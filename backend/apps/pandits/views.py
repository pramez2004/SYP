from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.fields import UUIDField
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.authentication.permissions import IsCustomer, IsPandit
from apps.festivals.models import LifeRitual
from config.list_queries import OptionalPageNumberPagination, global_search_tokens

from .booking_lifecycle import (
    booking_history_filter,
    booking_value_summary,
    create_booking,
    create_booking_message,
    create_booking_review,
    interval_available,
    transition_booking,
    update_profile_intake,
)
from .models import PanditBooking, PanditProfile
from .serializers import (
    AppointmentIntervalSerializer,
    BookingDeclineSerializer,
    BookingMessageCreateSerializer,
    BookingMessageSerializer,
    BookingProposeSerializer,
    BookingSchedulingActionSerializer,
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


def _matches_global_search(pandit, tokens):
    fields = (
        pandit.display_name, pandit.display_name_ne, pandit.tradition, pandit.city,
        pandit.qualification, *(pandit.service_areas or ()), 'pandit priest पण्डित पुरोहित',
        *(name for specialty in pandit.specialties.all() for name in (specialty.name_en, specialty.name_ne)),
    )
    combined = ' '.join(str(field) for field in fields if field).lower()
    return all(token in combined for token in tokens)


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
    is_customer = user.role == 'customer' and booking.customer_id == user.id
    is_assigned_pandit = user.role == 'pandit' and booking.pandit.user_id == user.id
    is_admin = allow_admin and getattr(user, 'role', None) == 'admin'
    if not user.is_active or not (is_customer or is_assigned_pandit or is_admin):
        raise PermissionDenied('You do not have permission to access this booking.')
    return booking


def _booking_response(request, booking_id, response_status=200):
    booking = _base_booking_queryset().get(pk=booking_id)
    return Response(
        PanditBookingDetailSerializer(
            booking, context={'request': request, 'now': timezone.now()},
        ).data,
        status=response_status,
    )


class PanditListView(APIView):
    """
    GET /api/pandits/
    Public directory of verified Pandits with city, tradition, ritual, availability,
    search, and optional lat/lng nearest-first Haversine ranking.
    """

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        params = request.query_params
        paginator = OptionalPageNumberPagination()
        tokens = global_search_tokens(request)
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
                return paginator.list_response(request, [], PanditListSerializer)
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
        if tokens:
            pandits = [pandit for pandit in pandits if _matches_global_search(pandit, tokens)]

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
        return paginator.list_response(request, ranked, PanditListSerializer)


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
            PanditProfile.objects.filter(is_verified=True).select_related('user')
            .prefetch_related('specialties', 'reviews__customer'),
            pk=pk,
        )
        payload = PanditDetailSerializer(pandit).data
        interval_fields = ('preferred_date_ad', 'start_time', 'end_time')
        if any(field in request.query_params for field in interval_fields):
            if not (request.user.is_authenticated and request.user.is_active and request.user.role == 'customer'):
                raise PermissionDenied('Only customers can check appointment availability.')
            interval = AppointmentIntervalSerializer(data=request.query_params)
            interval.is_valid(raise_exception=True)
            payload['interval_available'] = interval_available(
                pandit, interval.validated_data['scheduled_start_at'], interval.validated_data['scheduled_end_at'],
            )
        return Response(payload)


class MyPanditProfileView(APIView):
    """
    GET / PATCH /api/pandits/my-profile/
    Allows an authenticated Pandit to manage availability & fees and inspect earnings.
    """

    permission_classes = [permissions.IsAuthenticated, IsPandit]

    def _build_payload(self, profile: PanditProfile):
        payload = PanditDetailSerializer(profile).data
        payload['earnings_summary'] = booking_value_summary(profile.bookings)
        return payload

    def get(self, request):
        profile = get_object_or_404(
            PanditProfile.objects.prefetch_related('specialties', 'reviews__customer'),
            user=request.user,
        )
        return Response(self._build_payload(profile))

    def patch(self, request):
        serializer = PanditProfileUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        return Response(self._build_payload(update_profile_intake(request.user.pk, serializer)))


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
        qs = _base_booking_queryset().prefetch_related(None).select_related('review')
        user = request.user
        if not user.is_active:
            raise PermissionDenied()
        role = getattr(user, 'role', None)

        if role == 'admin':
            pass
        elif role == 'pandit':
            qs = qs.filter(pandit__user=user)
        elif role == 'customer':
            qs = qs.filter(customer=user)
        else:
            qs = qs.none()

        status_param = request.query_params.get('status')
        if status_param and status_param.strip():
            qs = qs.filter(status=status_param.strip())

        now = timezone.now()
        group = request.query_params.get('group', '').strip()
        if group == 'active':
            qs = qs.exclude(booking_history_filter(now))
        elif group == 'history':
            qs = qs.filter(booking_history_filter(now))
        elif group:
            raise ValidationError({'group': 'Use active or history.'})

        return OptionalPageNumberPagination().list_response(
            request, qs, PanditBookingListSerializer, now=now,
        )

    def post(self, request):
        raw_key = request.headers.get('Idempotency-Key')
        if not raw_key:
            raise ValidationError({'Idempotency-Key': 'A UUID request key is required.'})
        try:
            request_key = UUIDField().run_validation(raw_key)
        except ValidationError as exc:
            raise ValidationError({'Idempotency-Key': exc.detail}) from exc
        serializer = PanditBookingCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        booking, created = create_booking(request.user.pk, request_key, serializer.validated_data)
        return _booking_response(request, booking.pk, status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class PanditBookingDetailView(APIView):
    """GET /api/pandits/bookings/<id>/ — Booking detail with thread messages & review."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        booking = _get_accessible_booking_or_403(request.user, pk, allow_admin=True)
        return Response(PanditBookingDetailSerializer(
            booking, context={'request': request, 'now': timezone.now()},
        ).data)


class BookingMessageCreateView(APIView):
    """POST /api/pandits/bookings/<id>/messages/ — Append mediated consultation message."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        serializer = BookingMessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        msg = create_booking_message(request.user.pk, pk, serializer.validated_data['message'])
        return Response(BookingMessageSerializer(msg).data, status=status.HTTP_201_CREATED)


class PanditBookingActionView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    action_serializer = BookingSchedulingActionSerializer

    def post(self, request, pk):
        serializer = self.action_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        booking = transition_booking(request.user.pk, pk, self.booking_action, serializer.validated_data)
        return _booking_response(request, booking.pk)


class PanditBookingProposeView(PanditBookingActionView):
    """Assigned Pandit accepts the requested interval and may propose the final quote."""
    booking_action = 'propose'
    action_serializer = BookingProposeSerializer


class PanditBookingConfirmView(PanditBookingActionView):
    """Customer confirms a live temporary reservation and its agreed service fee."""
    booking_action = 'confirm'


class PanditBookingCompleteView(PanditBookingActionView):
    """Assigned Pandit declares performance after the scheduled end."""
    booking_action = 'complete'


class PanditBookingAcknowledgeView(PanditBookingActionView):
    """Customer acknowledges the assigned Pandit's service declaration."""
    booking_action = 'acknowledge'


class PanditBookingCancelView(PanditBookingActionView):
    """Eligible participants cancel before the appointment starts."""
    booking_action = 'cancel'


class PanditBookingDeclineView(PanditBookingActionView):
    """Assigned Pandit declines a pending request."""
    booking_action = 'decline'
    action_serializer = BookingDeclineSerializer


class PanditBookingReviewView(APIView):
    """
    POST /api/pandits/bookings/<id>/review/
    Customer submits a verified 1-5 star review after completion.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        serializer = PanditReviewCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        review = create_booking_review(request.user.pk, pk, serializer.validated_data)
        return Response(PanditReviewSerializer(review).data, status=status.HTTP_201_CREATED)
