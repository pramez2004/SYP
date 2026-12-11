from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import generics, permissions, status
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .permissions import IsAdminUser, IsCustomer, IsSeller, ROLE_PERMISSIONS
from .rate_limits import AuthSourceThrottle
from .recovery import INVALID_PROOF, confirm_challenge, issue_challenge
from .serializers import (
    AdminUserSerializer,
    ChaadBaadTokenObtainPairSerializer,
    ChangePasswordSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RegisterSerializer,
    UserProfileSerializer,
)
from .session_tokens import AccountRefreshSerializer, lock_accounts, lock_user, owned_refresh, require_current_user

User = get_user_model()


class LoginView(TokenObtainPairView):
    serializer_class = ChaadBaadTokenObtainPairSerializer
    throttle_classes = [AuthSourceThrottle]
    throttle_scope = 'login'


ThrottledTokenObtainPairView = LoginView


class AccountRefreshView(TokenRefreshView):
    serializer_class = AccountRefreshSerializer


class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthSourceThrottle]
    throttle_scope = 'register'

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            {'message': 'Account created successfully.', 'user': UserProfileSerializer(user).data},
            status=status.HTTP_201_CREATED,
        )


class ProfileView(generics.RetrieveUpdateAPIView):
    serializer_class = UserProfileSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        return self.request.user

    def update(self, request, *args, **kwargs):
        with transaction.atomic():
            user = lock_user(request.user.pk)
            require_current_user(request, user)
            serializer = self.get_serializer(user, data=request.data, partial=kwargs.get('partial', False))
            serializer.is_valid(raise_exception=True)
            self.perform_update(serializer)
            return Response(serializer.data)


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        refresh = request.data.get('refresh')
        if not refresh:
            return Response({'detail': 'Refresh token is required.'}, status=400)
        if not isinstance(refresh, str):
            return Response({'detail': 'Token is invalid or already blacklisted.'}, status=400)
        with transaction.atomic():
            user = lock_user(request.user.pk)
            require_current_user(request, user)
            try:
                owned_refresh(refresh, user).blacklist()
            except TokenError:
                return Response({'detail': 'Token is invalid or already blacklisted.'}, status=400)
        return Response({'message': 'Successfully logged out.'})


class ChangePasswordView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        with transaction.atomic():
            user = lock_user(request.user.pk)
            require_current_user(request, user)
            serializer = ChangePasswordSerializer(data=request.data, context={'user': user})
            serializer.is_valid(raise_exception=True)
            serializer.save()
        return Response({'message': 'Password changed successfully.'})


class PasswordResetRequestView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthSourceThrottle]
    throttle_scope = 'otp_request'

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(issue_challenge(serializer.validated_data['email']), headers={'Cache-Control': 'no-store'})


class PasswordResetConfirmView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthSourceThrottle]
    throttle_scope = 'otp_verify'

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        if not confirm_challenge(values['email'], values['challenge_id'], values['otp'], values['new_password']):
            return Response({'detail': INVALID_PROOF}, status=400)
        return Response({
            'detail': 'Password has been reset successfully.',
            'message': 'Password has been reset successfully.',
        })


# ---------------------------------------------------------------------------
# Role-based access control
# ---------------------------------------------------------------------------

class MyPermissionsView(APIView):
    """GET /api/auth/permissions/ - the logged-in user's role and permissions."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response({
            'role': request.user.role,
            'permissions': ROLE_PERMISSIONS.get(request.user.role, []),
        })


class UserListView(generics.ListAPIView):
    """GET /api/auth/users/ - list all users (admin only)."""

    queryset = User.objects.all().order_by('id')
    serializer_class = AdminUserSerializer
    permission_classes = [IsAdminUser]


class UserDetailView(generics.RetrieveUpdateAPIView):
    """
    GET   /api/auth/users/{id}/ - view a user (admin only)
    PATCH /api/auth/users/{id}/ - change role or activate/deactivate (admin only)
    """

    queryset = User.objects.all()
    serializer_class = AdminUserSerializer
    permission_classes = [IsAdminUser]
    http_method_names = ['get', 'patch', 'head', 'options']

    def update(self, request, *args, **kwargs):
        target_id = self.get_object().pk
        with transaction.atomic():
            users = lock_accounts([request.user.pk, target_id])
            actor = users.get(request.user.pk)
            require_current_user(request, actor)
            if actor.role != User.Role.ADMIN:
                raise PermissionDenied('Only admins can perform this action.')
            target = users.get(target_id)
            if target is None:
                raise NotFound()
            serializer = self.get_serializer(target, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            self.perform_update(serializer)
            return Response(serializer.data)


class _AreaView(APIView):
    """Demo endpoint used to prove role checks work (returns 403 for other roles)."""

    area = ''

    def get(self, request):
        return Response({'message': f'Welcome to the {self.area} area.', 'role': request.user.role})


class CustomerAreaView(_AreaView):
    permission_classes = [IsCustomer]
    area = 'customer'


class SellerAreaView(_AreaView):
    permission_classes = [IsSeller]
    area = 'seller'


class AdminAreaView(_AreaView):
    permission_classes = [IsAdminUser]
    area = 'admin'
