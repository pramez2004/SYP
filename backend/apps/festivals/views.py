from django.db.models import Q
from django.utils import timezone
from rest_framework import filters, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.authentication.permissions import IsAdminUser

from .models import (
    LIFE_RITUAL_CATEGORY_LABELS,
    TRADITION_LABELS,
    Festival,
    LifeRitual,
    LifeRitualItem,
    LifeRitualStep,
    PujaItem,
    RitualStep,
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
)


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
    """

    queryset = Festival.objects.all()
    lookup_field = 'slug'
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name_en', 'name_ne']
    ordering_fields = ['date_start']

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

    queryset = RitualStep.objects.select_related('festival').all()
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

    queryset = PujaItem.objects.select_related('festival', 'product', 'product__shop').all()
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
