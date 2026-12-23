import logging
import re
from datetime import date

from django.db import DatabaseError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import filters, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.authentication.permissions import IsAdminUser
from apps.orders.cart import IsBuyer, advance_cart, cart_items, lock_cart, lock_cart_products
from apps.orders.models import CartItem
from apps.orders.serializers import serialize_cart
from config.list_queries import StableOrderingFilter, filter_global_search, global_search_tokens

from .models import (
    BS_MONTHS,
    LIFE_RITUAL_CATEGORY_LABELS,
    TRADITION_LABELS,
    Festival,
    LifeRitual,
    LifeRitualItem,
    LifeRitualStep,
    PujaItem,
    RitualStep,
    TrackedCelebration,
)
from .serializers import (
    FestivalDetailSerializer,
    FestivalListSerializer,
    LifeRitualDetailSerializer,
    LifeRitualItemSerializer,
    LifeRitualListSerializer,
    LifeRitualStepSerializer,
    PujaItemSerializer,
    RitualStepSerializer,
    TrackedCelebrationSerializer,
)


_ASCII_BS_DIGITS = str.maketrans('०१२३४५६७८९', '0123456789')
_BS_RANGE = Q(bs_end_year__gt=0, bs_end_month__gt=0, bs_end_day__gt=0)
_CALENDAR_RESULT_LIMIT = 256
logger = logging.getLogger(__name__)


def _calendar_boundary(params, field):
    if field not in params:
        raise ValidationError({'field': field, 'code': 'missing', 'detail': 'A date is required.'})
    raw = params[field]
    try:
        if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', raw):
            raise ValueError
        value = date.fromisoformat(raw)
    except ValueError:
        raise ValidationError({
            'field': field, 'code': 'invalid_date', 'detail': 'Use a valid YYYY-MM-DD date.',
        }) from None
    if not 1900 <= value.year <= 2100:
        raise ValidationError({
            'field': field, 'code': 'unsupported_year', 'detail': 'Choose a year from 1900 to 2100.',
        })
    return value


def _calendar_range_params(params):
    # DRF negotiates the renderer before dispatch. Reject all unrelated list filters.
    for field, values in params.lists():
        if field not in ('from', 'through', 'tradition', 'format'):
            raise ValidationError({
                'field': 'query', 'code': 'unknown_parameter', 'detail': 'Unsupported query parameter.',
            })
        if len(values) != 1:
            raise ValidationError({
                'field': field, 'code': 'repeated', 'detail': 'Supply this parameter only once.',
            })

    first = _calendar_boundary(params, 'from')
    last = _calendar_boundary(params, 'through')
    if last < first:
        raise ValidationError({
            'field': 'through', 'code': 'reversed_range', 'detail': 'End cannot precede start.',
        })
    if (last - first).days >= 42:
        raise ValidationError({
            'field': 'through', 'code': 'range_too_long', 'detail': 'Choose at most 42 days.',
        })

    tradition = params.get('tradition')
    if tradition is not None:
        if len(tradition) > 20 or tradition.strip().lower() not in TRADITION_LABELS:
            raise ValidationError({
                'field': 'tradition', 'code': 'invalid_tradition', 'detail': 'Choose a supported tradition.',
            })
        tradition = tradition.strip().lower()
    return first, last, tradition


def _festival_search_labels_and_dates(token):
    """Match the localized labels and date parts shown by FestivalListSerializer."""
    label_keys = [
        key for key, labels in TRADITION_LABELS.items()
        if any(token in label.lower() for label in labels)
    ]
    months = [
        number for number, labels in BS_MONTHS.items()
        if any(token in label.lower() for label in labels)
    ]
    if token == '–':
        return Q(date_end__isnull=False) | _BS_RANGE
    condition = (
        Q(tradition__in=label_keys)
        | Q(date_start__icontains=token)
        | Q(date_end__icontains=token)
        | Q(bs_month__in=months)
        | (_BS_RANGE & Q(bs_end_month__in=months))
    )
    if all(character in '0123456789' for character in token) or all(
        character in '०१२३४५६७८९' for character in token
    ):
        digits = token.translate(_ASCII_BS_DIGITS)
        condition |= (
            Q(bs_year__icontains=digits)
            | Q(bs_day__icontains=digits)
            | (_BS_RANGE & (Q(bs_end_year__icontains=digits) | Q(bs_end_day__icontains=digits)))
        )
    return condition


class FestivalViewSet(viewsets.ModelViewSet):
    """
    Public read endpoints + Admin-only CRUD for Nepali festivals.

    GET  /api/festivals/                    — List all festivals
    POST /api/festivals/                    — Create festival (admin)
    GET  /api/festivals/{slug}/             — Festival detail with rituals & checklist
    PUT/PATCH/DELETE /api/festivals/{slug}/ — Update/delete festival (admin)
    GET  /api/festivals/{slug}/rituals/     — Ordered ritual steps
    GET  /api/festivals/{slug}/checklist/   — Puja items split into essential & optional
    GET  /api/festivals/upcoming/           — Upcoming festivals
    GET  /api/festivals/today/              — Today's festival(s)
    GET  /api/festivals/calendar/           — Calendar view (?year=YYYY&month=M)
    GET  /api/festivals/calendar/range/     — Inclusive overlaps (?from=YYYY-MM-DD&through=YYYY-MM-DD)
    """

    queryset = Festival.objects.all()
    lookup_field = 'slug'
    filter_backends = [filters.SearchFilter, StableOrderingFilter]
    search_fields = ['name_en', 'name_ne']
    ordering_fields = ['date_start']
    ordering = ['date_start', 'pk']

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAdminUser()]
        return [permissions.AllowAny()]

    def get_serializer_class(self):
        if self.action in ['retrieve', 'create', 'update', 'partial_update']:
            return FestivalDetailSerializer
        return FestivalListSerializer

    def _apply_tradition_filter(self, qs):
        raw_tradition = self.request.query_params.get('tradition')
        if raw_tradition is None or raw_tradition.strip() == '':
            return qs
        tradition = raw_tradition.strip().lower()
        if tradition not in TRADITION_LABELS:
            valid = ', '.join(TRADITION_LABELS.keys())
            raise ValidationError(
                {'detail': f"Invalid tradition '{raw_tradition}'. Valid choices: {valid}."}
            )
        return qs.filter(tradition=tradition)

    def get_queryset(self):
        qs = super().get_queryset()
        if self.action == 'list':
            qs = self._apply_tradition_filter(qs)
            qs = filter_global_search(
                qs, global_search_tokens(self.request), ('name_en', 'name_ne', 'tradition'),
                extra_condition=_festival_search_labels_and_dates,
            )
        for param in ('is_national_holiday', 'is_featured'):
            raw = self.request.query_params.get(param)
            if raw is not None:
                val = raw.strip().lower()
                if val in ('true', '1', 'yes'):
                    qs = qs.filter(**{param: True})
                elif val in ('false', '0', 'no'):
                    qs = qs.filter(**{param: False})
        return qs

    @action(detail=False, methods=['get'], permission_classes=[permissions.AllowAny])
    def upcoming(self, request):
        """Return festivals with date_start >= today (Asia/Kathmandu), limited to 10."""
        today = timezone.localdate()
        festivals = self._apply_tradition_filter(
            Festival.objects.filter(date_start__gte=today)
        )[:10]
        serializer = FestivalListSerializer(festivals, many=True, context={'request': request})
        return Response(serializer.data)

    @action(detail=False, methods=['get'], permission_classes=[permissions.AllowAny])
    def today(self, request):
        """Return festival(s) happening today (Asia/Kathmandu)."""
        today = timezone.localdate()
        festivals = Festival.objects.filter(
            Q(date_start=today) | Q(date_start__lte=today, date_end__gte=today)
        )
        serializer = FestivalListSerializer(festivals, many=True, context={'request': request})
        return Response(serializer.data)

    @action(detail=False, methods=['get'], permission_classes=[permissions.AllowAny])
    def calendar(self, request):
        """Return festivals for calendar display (validates optional year, month, and tradition)."""
        raw_year = request.query_params.get('year')
        if raw_year is None or raw_year == '':
            year = timezone.localdate().year
        else:
            try:
                year = int(raw_year)
            except (ValueError, TypeError):
                return Response(
                    {'detail': 'Invalid year parameter. Must be an integer between 1900 and 2100.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if year < 1900 or year > 2100:
                return Response(
                    {'detail': 'Year out of range. Must be between 1900 and 2100.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        festivals = self._apply_tradition_filter(Festival.objects.filter(date_start__year=year))

        raw_month = request.query_params.get('month')
        if raw_month is not None and raw_month != '':
            try:
                month = int(raw_month)
            except (ValueError, TypeError):
                return Response(
                    {'detail': 'Invalid month parameter. Must be an integer between 1 and 12.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if month < 1 or month > 12:
                return Response(
                    {'detail': 'Month out of range. Must be between 1 and 12.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            festivals = festivals.filter(date_start__month=month)

        serializer = FestivalListSerializer(festivals, many=True, context={'request': request})
        return Response(serializer.data)

    @extend_schema(
        parameters=[
            OpenApiParameter('from', date, required=True),
            OpenApiParameter('through', date, required=True),
            OpenApiParameter('tradition', str, enum=list(TRADITION_LABELS)),
        ],
        responses={
            200: FestivalListSerializer(many=True),
            400: OpenApiResponse(description='Invalid query. Returns field, code and detail.'),
            422: OpenApiResponse(description='Over 256 results. No partial data returned.'),
            500: OpenApiResponse(description='Complete calendar data unavailable.'),
        },
    )
    @action(detail=False, methods=['get'], url_path='calendar/range', pagination_class=None, filter_backends=[])
    def calendar_range(self, request, format=None):
        """Return overlapping festivals by start then ID, including both endpoints.

        Supply each parameter once. Use ASCII YYYY-MM-DD (1900–2100), 1–42 dates.
        Optional tradition is trimmed and lowercased (20 characters before trimming).
        No other filters are accepted. DRF format negotiation applies.
        """
        first, last, tradition = _calendar_range_params(request.query_params)
        # Visible starts include single days and expose reversed legacy rows.
        # Earlier starts must have an explicit end reaching the first visible day.
        matches = Festival.objects.filter(
            Q(date_start__gte=first) | Q(date_end__gte=first), date_start__lte=last,
        ).defer('description_en', 'description_ne', 'significance_en', 'significance_ne', 'banner')
        if tradition:
            matches = matches.filter(tradition=tradition)

        try:
            rows = list(matches.order_by('date_start', 'pk')[:_CALENDAR_RESULT_LIMIT + 1])
            if len(rows) > _CALENDAR_RESULT_LIMIT:
                return Response({
                    'code': 'result_limit_exceeded',
                    'detail': 'More than 256 festivals match. Narrow the dates or select a tradition.',
                }, status=status.HTTP_422_UNPROCESSABLE_ENTITY)
            if any(row.date_end and row.date_end < row.date_start for row in rows):
                raise ValueError('Reversed festival dates')
            data = FestivalListSerializer(
                rows, many=True, context={'request': request, 'calendar_today': timezone.localdate()},
            ).data
        except (DatabaseError, ValueError, KeyError, TypeError, OverflowError) as exc:
            # Never expose stored values or return a misleading subset.
            logger.error('Calendar range read failed (%s)', type(exc).__name__)
            return Response({
                'code': 'calendar_data_unavailable', 'detail': 'Complete calendar data unavailable.',
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        return Response(data)

    @action(detail=True, methods=['get'], permission_classes=[permissions.AllowAny])
    def rituals(self, request, slug=None):
        """Return ordered ritual steps for this festival."""
        festival = self.get_object()
        steps = festival.ritual_steps.order_by('order')
        serializer = RitualStepSerializer(steps, many=True, context={'request': request})
        return Response(serializer.data)

    @action(detail=True, methods=['get'], permission_classes=[permissions.AllowAny])
    def checklist(self, request, slug=None):
        """Return puja checklist split into essential and optional items."""
        festival = self.get_object()
        items = festival.puja_items.select_related('product', 'product__shop').all()
        essential = PujaItemSerializer(
            items.filter(is_essential=True), many=True, context={'request': request}
        ).data
        optional = PujaItemSerializer(
            items.filter(is_essential=False), many=True, context={'request': request}
        ).data
        return Response({'essential': essential, 'optional': optional})


class RitualStepViewSet(viewsets.ModelViewSet):
    """CRUD for ritual steps (public read, admin write)."""

    queryset = RitualStep.objects.select_related('festival').order_by('festival', 'order', 'pk')
    serializer_class = RitualStepSerializer

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAdminUser()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        qs = super().get_queryset()
        festival = self.request.query_params.get('festival')
        if festival:
            if festival.isdigit():
                qs = qs.filter(festival_id=int(festival))
            else:
                qs = qs.filter(festival__slug=festival)
        return qs


class LifeRitualViewSet(viewsets.ModelViewSet):
    """
    Public read + Admin-only CRUD for occasion-based Traditional Nepali Life Rituals.

    GET  /api/rituals/                     — Filterable list (?category=, ?tradition=, ?needs_pandit=, ?search=)
    POST /api/rituals/                     — Create life ritual (admin)
    GET  /api/rituals/{slug}/              — Full bilingual detail with steps & masked product items
    PUT/PATCH/DELETE /api/rituals/{slug}/  — Update/delete life ritual (admin)
    GET  /api/rituals/{slug}/checklist/    — Checklist split into essential & optional items
    """

    queryset = LifeRitual.objects.all()
    lookup_field = 'slug'
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name_en', 'name_ne', 'timing_note_en', 'timing_note_ne']
    ordering_fields = ['is_featured', 'name_en', 'created_at']

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAdminUser()]
        return [permissions.AllowAny()]

    def get_serializer_class(self):
        if self.action in ['retrieve', 'create', 'update', 'partial_update']:
            return LifeRitualDetailSerializer
        return LifeRitualListSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        if self.action == 'retrieve':
            qs = qs.prefetch_related('steps', 'items__product__shop')

        if self.action == 'list':
            raw_category = self.request.query_params.get('category')
            if raw_category is not None and raw_category.strip() != '':
                cat = raw_category.strip().lower()
                if cat not in LIFE_RITUAL_CATEGORY_LABELS:
                    valid = ', '.join(LIFE_RITUAL_CATEGORY_LABELS.keys())
                    raise ValidationError(
                        {'detail': f"Invalid category '{raw_category}'. Valid choices: {valid}."}
                    )
                qs = qs.filter(category=cat)

            raw_tradition = self.request.query_params.get('tradition')
            if raw_tradition is not None and raw_tradition.strip() != '':
                trad = raw_tradition.strip().lower()
                if trad not in TRADITION_LABELS:
                    valid = ', '.join(TRADITION_LABELS.keys())
                    raise ValidationError(
                        {'detail': f"Invalid tradition '{raw_tradition}'. Valid choices: {valid}."}
                    )
                qs = qs.filter(tradition=trad)

            for bool_param in ('needs_pandit', 'is_featured'):
                raw_val = self.request.query_params.get(bool_param)
                if raw_val is not None and raw_val.strip() != '':
                    val = raw_val.strip().lower()
                    if val in ('true', '1', 'yes'):
                        qs = qs.filter(**{bool_param: True})
                    elif val in ('false', '0', 'no'):
                        qs = qs.filter(**{bool_param: False})
        return qs

    @action(detail=True, methods=['get'], permission_classes=[permissions.AllowAny])
    def checklist(self, request, slug=None):
        """Return life-ritual checklist split into essential and optional items."""
        ritual = self.get_object()
        items = ritual.items.select_related('product', 'product__shop').all()
        essential = LifeRitualItemSerializer(
            items.filter(is_essential=True), many=True, context={'request': request}
        ).data
        optional = LifeRitualItemSerializer(
            items.filter(is_essential=False), many=True, context={'request': request}
        ).data
        return Response({'essential': essential, 'optional': optional})


class LifeRitualStepViewSet(viewsets.ModelViewSet):
    """CRUD for life-ritual steps (public read, admin write)."""

    queryset = LifeRitualStep.objects.select_related('ritual').all()
    serializer_class = LifeRitualStepSerializer

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAdminUser()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        qs = super().get_queryset()
        ritual = self.request.query_params.get('ritual')
        if ritual:
            if ritual.isdigit():
                qs = qs.filter(ritual_id=int(ritual))
            else:
                qs = qs.filter(ritual__slug=ritual)
        return qs


class LifeRitualItemViewSet(viewsets.ModelViewSet):
    """CRUD for life-ritual checklist items (public read, admin write)."""

    queryset = LifeRitualItem.objects.select_related('ritual', 'product', 'product__shop').all()
    serializer_class = LifeRitualItemSerializer

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAdminUser()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        qs = super().get_queryset()
        ritual = self.request.query_params.get('ritual')
        if ritual:
            if ritual.isdigit():
                qs = qs.filter(ritual_id=int(ritual))
            else:
                qs = qs.filter(ritual__slug=ritual)
        return qs


class PujaItemViewSet(viewsets.ModelViewSet):
    """CRUD for puja checklist items (public read, admin write)."""

    queryset = PujaItem.objects.select_related('festival', 'product', 'product__shop').order_by(
        '-is_essential', 'name_en', 'pk',
    )
    serializer_class = PujaItemSerializer

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAdminUser()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        qs = super().get_queryset()
        festival = self.request.query_params.get('festival')
        if festival:
            if festival.isdigit():
                qs = qs.filter(festival_id=int(festival))
            else:
                qs = qs.filter(festival__slug=festival)
        return qs


class LifeRitualViewSet(viewsets.ModelViewSet):
    """
    Public read + Admin-only CRUD for occasion-based Traditional Nepali Life Rituals.

    GET  /api/rituals/                     — Filterable list (?category=, ?tradition=, ?needs_pandit=, ?search=)
    POST /api/rituals/                     — Create life ritual (admin)
    GET  /api/rituals/{slug}/              — Full bilingual detail with steps & masked product items
    PUT/PATCH/DELETE /api/rituals/{slug}/  — Update/delete life ritual (admin)
    GET  /api/rituals/{slug}/checklist/    — Checklist split into essential & optional items
    """

    queryset = LifeRitual.objects.all()
    lookup_field = 'slug'
    filter_backends = [filters.SearchFilter, StableOrderingFilter]
    search_fields = ['name_en', 'name_ne', 'timing_note_en', 'timing_note_ne']
    ordering_fields = ['is_featured', 'name_en', 'created_at']
    ordering = ['-is_featured', 'name_en', 'pk']

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAdminUser()]
        return [permissions.AllowAny()]

    def get_serializer_class(self):
        if self.action in ['retrieve', 'create', 'update', 'partial_update']:
            return LifeRitualDetailSerializer
        return LifeRitualListSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        if self.action == 'retrieve':
            qs = qs.prefetch_related('steps', 'items__product__shop')

        if self.action == 'list':
            qs = filter_global_search(qs, global_search_tokens(self.request), (
                'name_en', 'name_ne', 'category', 'tradition', 'timing_note_en', 'timing_note_ne',
            ))
            raw_category = self.request.query_params.get('category')
            if raw_category is not None and raw_category.strip() != '':
                cat = raw_category.strip().lower()
                if cat not in LIFE_RITUAL_CATEGORY_LABELS:
                    valid = ', '.join(LIFE_RITUAL_CATEGORY_LABELS.keys())
                    raise ValidationError(
                        {'detail': f"Invalid category '{raw_category}'. Valid choices: {valid}."}
                    )
                qs = qs.filter(category=cat)

            raw_tradition = self.request.query_params.get('tradition')
            if raw_tradition is not None and raw_tradition.strip() != '':
                trad = raw_tradition.strip().lower()
                if trad not in TRADITION_LABELS:
                    valid = ', '.join(TRADITION_LABELS.keys())
                    raise ValidationError(
                        {'detail': f"Invalid tradition '{raw_tradition}'. Valid choices: {valid}."}
                    )
                qs = qs.filter(tradition=trad)

            for bool_param in ('needs_pandit', 'is_featured'):
                raw_val = self.request.query_params.get(bool_param)
                if raw_val is not None and raw_val.strip() != '':
                    val = raw_val.strip().lower()
                    if val in ('true', '1', 'yes'):
                        qs = qs.filter(**{bool_param: True})
                    elif val in ('false', '0', 'no'):
                        qs = qs.filter(**{bool_param: False})
        return qs

    @action(detail=True, methods=['get'], permission_classes=[permissions.AllowAny])
    def checklist(self, request, slug=None):
        """Return life-ritual checklist split into essential and optional items."""
        ritual = self.get_object()
        items = ritual.items.select_related('product', 'product__shop').all()
        essential = LifeRitualItemSerializer(
            items.filter(is_essential=True), many=True, context={'request': request}
        ).data
        optional = LifeRitualItemSerializer(
            items.filter(is_essential=False), many=True, context={'request': request}
        ).data
        return Response({'essential': essential, 'optional': optional})


class LifeRitualStepViewSet(viewsets.ModelViewSet):
    """CRUD for life-ritual steps (public read, admin write)."""

    queryset = LifeRitualStep.objects.select_related('ritual').order_by('ritual', 'order', 'pk')
    serializer_class = LifeRitualStepSerializer

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAdminUser()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        qs = super().get_queryset()
        ritual = self.request.query_params.get('ritual')
        if ritual:
            if ritual.isdigit():
                qs = qs.filter(ritual_id=int(ritual))
            else:
                qs = qs.filter(ritual__slug=ritual)
        return qs


class LifeRitualItemViewSet(viewsets.ModelViewSet):
    """CRUD for life-ritual checklist items (public read, admin write)."""

    queryset = LifeRitualItem.objects.select_related('ritual', 'product', 'product__shop').order_by(
        '-is_essential', 'name_en', 'pk',
    )
    serializer_class = LifeRitualItemSerializer

    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAdminUser()]
        return [permissions.AllowAny()]

    def get_queryset(self):
        qs = super().get_queryset()
        ritual = self.request.query_params.get('ritual')
        if ritual:
            if ritual.isdigit():
                qs = qs.filter(ritual_id=int(ritual))
            else:
                qs = qs.filter(ritual__slug=ritual)
        return qs



class TrackedCelebrationListCreateView(APIView):
    """
    GET  /api/festivals/tracked/ — List user's tracked celebrations (upcoming first, then past).
    POST /api/festivals/tracked/ — Track a new celebration (or upsert if festival already tracked).
    """

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        today = timezone.localdate()
        base_qs = TrackedCelebration.objects.filter(user=request.user).select_related(
            'festival', 'life_ritual'
        )
        upcoming = list(base_qs.filter(target_date_ad__gte=today).order_by('target_date_ad', 'id'))
        past = list(base_qs.filter(target_date_ad__lt=today).order_by('-target_date_ad', '-id'))
        serializer = TrackedCelebrationSerializer(
            upcoming + past, many=True, context={'request': request}
        )
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = TrackedCelebrationSerializer(
            data=request.data, context={'request': request}
        )
        serializer.is_valid(raise_exception=True)
        validated = serializer.validated_data
        festival = validated.get('festival')

        if festival is not None:
            existing = TrackedCelebration.objects.filter(
                user=request.user,
                festival=festival,
            ).first()
            if existing is not None:
                update_serializer = TrackedCelebrationSerializer(
                    existing,
                    data=request.data,
                    partial=True,
                    context={'request': request},
                )
                update_serializer.is_valid(raise_exception=True)
                instance = update_serializer.save()
                return Response(
                    TrackedCelebrationSerializer(instance, context={'request': request}).data,
                    status=status.HTTP_200_OK,
                )

        instance = TrackedCelebration.objects.create(user=request.user, **validated)
        return Response(
            TrackedCelebrationSerializer(instance, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )


class TrackedCelebrationDetailView(APIView):
    """GET / PATCH / DELETE /api/festivals/tracked/<id>/ — Owner-isolated tracked celebration."""

    permission_classes = [permissions.IsAuthenticated]

    def _get_object(self, request, pk):
        return get_object_or_404(
            TrackedCelebration.objects.select_related('festival', 'life_ritual'),
            pk=pk,
            user=request.user,
        )

    def get(self, request, pk):
        celebration = self._get_object(request, pk)
        return Response(
            TrackedCelebrationSerializer(celebration, context={'request': request}).data,
            status=status.HTTP_200_OK,
        )

    def patch(self, request, pk):
        celebration = self._get_object(request, pk)
        serializer = TrackedCelebrationSerializer(
            celebration,
            data=request.data,
            partial=True,
            context={'request': request},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(
            TrackedCelebrationSerializer(celebration, context={'request': request}).data,
            status=status.HTTP_200_OK,
        )

    def delete(self, request, pk):
        celebration = self._get_object(request, pk)
        celebration.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class TrackedCelebrationAddPackageToCartView(APIView):
    """
    POST /api/festivals/tracked/<id>/add-package-to-cart/
    Atomically adds all active verified planned_items (respecting calculated quantities
    and available stock) into the authenticated user's Cart.
    """

    permission_classes = [IsBuyer]

    def post(self, request, pk):
        celebration = get_object_or_404(TrackedCelebration, pk=pk, user=request.user)
        raw_items = request.data.get('items') if isinstance(request.data, dict) else None
        items_to_add = raw_items if isinstance(raw_items, list) and raw_items else (
            celebration.planned_items or []
        )
        if not items_to_add:
            return Response(
                {'detail': 'No planned package items are saved for this celebration yet.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        parsed_entries = []
        for entry in items_to_add:
            if not isinstance(entry, dict):
                continue
            try:
                pid = int(entry.get('product_id'))
                qty = int(entry.get('quantity', 1))
            except (TypeError, ValueError):
                continue
            if pid > 0 and qty > 0:
                parsed_entries.append({
                    'product_id': pid,
                    'quantity': qty,
                    'name': entry.get('name', ''),
                })

        if not parsed_entries:
            return Response(
                {'detail': 'Planned items do not contain any valid product entries.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        product_ids = sorted({e['product_id'] for e in parsed_entries})
        added_count = 0
        total_units_added = 0
        skipped_items = []

        with transaction.atomic():
            cart = lock_cart(request.user.pk)
            locked_products = lock_cart_products(product_ids)

            for entry in parsed_entries:
                pid = entry['product_id']
                requested_qty = entry['quantity']
                product = locked_products.get(pid)

                if product is None:
                    skipped_items.append({
                        'product_id': pid,
                        'name': entry['name'] or f'Product #{pid}',
                        'reason': 'Product no longer exists.',
                    })
                    continue

                if (
                    not product.is_available
                    or not product.shop
                    or product.shop.owner_id == request.user.pk
                    or not product.shop.is_active
                    or not product.shop.is_verified
                ):
                    skipped_items.append({
                        'product_id': pid,
                        'name': product.name_en,
                        'reason': 'Product or shop is currently unavailable.',
                    })
                    continue

                if product.stock <= 0:
                    skipped_items.append({
                        'product_id': pid,
                        'name': product.name_en,
                        'reason': 'Out of stock.',
                    })
                    continue

                existing_cart = CartItem.objects.filter(
                    user=request.user, product=product
                ).first()
                if existing_cart is not None:
                    target_qty = min(existing_cart.quantity + requested_qty, product.stock)
                    units_added_now = max(0, target_qty - existing_cart.quantity)
                    if units_added_now <= 0:
                        skipped_items.append({
                            'product_id': pid,
                            'name': product.name_en,
                            'reason': f'Cart already holds maximum available stock ({product.stock}).',
                        })
                        continue
                    existing_cart.quantity = target_qty
                    existing_cart.save(update_fields=['quantity'])
                    added_count += 1
                    total_units_added += units_added_now
                else:
                    capped_qty = min(requested_qty, product.stock)
                    CartItem.objects.create(
                        user=request.user,
                        product=product,
                        quantity=capped_qty,
                    )
                    added_count += 1
                    total_units_added += capped_qty

            if added_count:
                advance_cart(cart)
                TrackedCelebration.objects.filter(pk=celebration.pk, is_package_ordered=False).update(
                    is_package_ordered=True, updated_at=timezone.now(),
                )
            cart_payload = serialize_cart(cart, list(cart_items(request.user.pk).order_by('-added_at', 'pk')), request)

        return Response(
            {
                'tracked_celebration_id': celebration.id,
                'added_count': added_count,
                'total_units_added': total_units_added,
                'skipped_items': skipped_items,
                'cart': cart_payload,
            },
            status=status.HTTP_200_OK,
        )
