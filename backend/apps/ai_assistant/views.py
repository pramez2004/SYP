from django.shortcuts import get_object_or_404
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.authentication.permissions import IsSeller
from apps.festivals.models import Festival, LifeRitual
from apps.marketplace.models import Product

from .planner import generate_celebration_packages
from .rag import (
    answer_festival_chat,
    fuzzy_search,
    generate_seller_listing,
    get_product_recommendations,
    get_seller_demand_alerts,
    scan_handwritten_list,
)
from .serializers import (
    AICelebrationPackagesInputSerializer,
    AIChatInputSerializer,
    AIScanListInputSerializer,
    AISellerHelperInputSerializer,
)


class AIChatView(APIView):
    """POST /api/ai/chat/ — Grounded RAG festival & puja kit assistant."""

    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'ai_chat'

    def post(self, request):
        serializer = AIChatInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user_name = (request.user.first_name or request.user.username or '').strip()
        result = answer_festival_chat(
            message=serializer.validated_data['message'],
            city=serializer.validated_data.get('city', ''),
            festival_slug=serializer.validated_data.get('festival_slug', ''),
            budget=serializer.validated_data.get('budget'),
            language=serializer.validated_data.get('language', 'en'),
            user_name=user_name,
            history=serializer.validated_data.get('history', []),
            request=request,
        )
        return Response(result, status=status.HTTP_200_OK)


class AISellerHelperView(APIView):
    """POST /api/ai/seller-helper/ — Bilingual product listing generator for sellers."""

    permission_classes = [IsSeller]
    throttle_scope = 'ai'

    def post(self, request):
        serializer = AISellerHelperInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = generate_seller_listing(
            name_en=serializer.validated_data['name_en'],
            notes=serializer.validated_data.get('notes', ''),
        )
        return Response(result, status=status.HTTP_200_OK)


class AIRecommendationsView(APIView):
    """GET /api/ai/recommendations/?product_id=<id> — Complementary single-shop recommendations."""

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        raw_id = request.query_params.get('product_id')
        if not raw_id:
            return Response(
                {'detail': 'Query parameter "product_id" is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            product_id = int(raw_id)
        except (TypeError, ValueError):
            return Response(
                {'detail': 'Query parameter "product_id" must be an integer.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        product = get_object_or_404(
            Product.objects.select_related('shop', 'category'),
            id=product_id,
        )
        recs = get_product_recommendations(product, limit=5, request=request)
        return Response(
            {'product_id': product.id, 'recommendations': recs},
            status=status.HTTP_200_OK,
        )


class AISearchView(APIView):
    """GET /api/ai/search/?q=<query>&city=<city> — Offline fuzzy bilingual search."""

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        query = request.query_params.get('q', '')
        city = request.query_params.get('city', '')
        result = fuzzy_search(query=query, city=city, request=request)
        return Response(result, status=status.HTTP_200_OK)


class AISellerDemandView(APIView):
    """GET /api/ai/seller-demand/ — 45-day upcoming festival restock & demand alerts."""

    permission_classes = [IsSeller]

    def get(self, request):
        result = get_seller_demand_alerts(request.user)
        return Response(result, status=status.HTTP_200_OK)


class AIScanListView(APIView):
    """POST /api/ai/scan-list/ — Multimodal vision scan of handwritten puja lists."""

    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = 'ai_vision'

    def post(self, request):
        serializer = AIScanListInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = scan_handwritten_list(
            image_base64=serializer.validated_data['image_base64'],
            mime_type=serializer.validated_data.get('mime_type', 'image/jpeg'),
            city=serializer.validated_data.get('city', ''),
            request=request,
        )
        return Response(result, status=status.HTTP_200_OK)


class AICelebrationPackagesView(APIView):
    """POST /api/ai/celebration-packages/ — Generate 3 guest/space-scaled smart puja packages."""

    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = AICelebrationPackagesInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        festival = None
        if data.get('festival_id'):
            festival = get_object_or_404(Festival, id=data['festival_id'])
        elif data.get('festival_slug'):
            festival = get_object_or_404(Festival, slug=data['festival_slug'].strip())

        life_ritual = None
        if data.get('life_ritual_id'):
            life_ritual = get_object_or_404(LifeRitual, id=data['life_ritual_id'])
        elif data.get('life_ritual_slug'):
            life_ritual = get_object_or_404(LifeRitual, slug=data['life_ritual_slug'].strip())

        result = generate_celebration_packages(
            festival=festival,
            life_ritual=life_ritual,
            guest_count=data.get('guest_count', 8),
            space_size=data.get('space_size', 'full_home'),
            city=data.get('city', ''),
            budget_npr=data.get('budget_npr'),
            language=data.get('language', 'en'),
            request=request,
        )
        return Response(result, status=status.HTTP_200_OK)
