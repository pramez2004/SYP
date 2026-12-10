import logging
import secrets
from datetime import timedelta

from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken
from rest_framework_simplejwt.exceptions import TokenError
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password, make_password
from django.core.mail import send_mail
from django.conf import settings
from django.utils import timezone
from django.utils.html import escape

from .models import PasswordResetOTP

from .serializers import (
    ChaadBaadTokenObtainPairSerializer,
    RegisterSerializer, UserProfileSerializer, ChangePasswordSerializer,
    PasswordResetRequestSerializer, PasswordResetConfirmSerializer,
    AdminUserSerializer,
)
from .permissions import IsAdminUser, IsCustomer, IsSeller, ROLE_PERMISSIONS

User = get_user_model()
logger = logging.getLogger(__name__)
security_logger = logging.getLogger('security')

OTP_RESEND_COOLDOWN_SECONDS = 60


def _client_ip(request):
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if forwarded:
        return forwarded.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR', 'unknown')


class LoginView(TokenObtainPairView):
    """
    POST /api/token/
    Obtain JWT access and refresh token pair via username or email with rate limiting.
    """

    serializer_class = ChaadBaadTokenObtainPairSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'login'

    def post(self, request, *args, **kwargs):
        try:
            response = super().post(request, *args, **kwargs)
        except Exception as exc:
            identifier = str(request.data.get('username') or request.data.get('email') or '').strip()[:80]
            security_logger.warning(
                'Failed login attempt for identifier=%s ip=%s reason=%s',
                identifier or '<empty>',
                _client_ip(request),
                exc.__class__.__name__,
            )
            raise
        if response.status_code == status.HTTP_401_UNAUTHORIZED:
            identifier = str(request.data.get('username') or request.data.get('email') or '').strip()[:80]
            security_logger.warning(
                'Failed login attempt for identifier=%s ip=%s status=401',
                identifier or '<empty>',
                _client_ip(request),
            )
        return response


ThrottledTokenObtainPairView = LoginView


class RegisterView(generics.CreateAPIView):
    """
    POST /api/auth/register/
    Register a new customer or seller account.
    """

    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'register'

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            {
                'message': 'Account created successfully.',
                'user': UserProfileSerializer(user).data,
            },
            status=status.HTTP_201_CREATED,
        )


class ProfileView(generics.RetrieveUpdateAPIView):
    """
    GET  /api/auth/profile/ — View own profile.
    PATCH /api/auth/profile/ — Update own profile.
    """

    serializer_class = UserProfileSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        return self.request.user


class LogoutView(APIView):
    """
    POST /api/auth/logout/
    Blacklists the refresh token so it can no longer be used.
    The client should also discard the access token locally.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        refresh_token = request.data.get('refresh')
        if not refresh_token:
            return Response(
                {'detail': 'Refresh token is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            token = RefreshToken(refresh_token)
            token.blacklist()
        except TokenError:
            return Response(
                {'detail': 'Token is invalid or already blacklisted.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {'message': 'Successfully logged out.'},
            status=status.HTTP_200_OK,
        )


def blacklist_user_tokens(user):
    """Blacklist all outstanding refresh tokens for the given user."""
    tokens = OutstandingToken.objects.filter(user=user)
    for token in tokens:
        BlacklistedToken.objects.get_or_create(token=token)


class ChangePasswordView(APIView):
    """
    POST /api/auth/change-password/
    Allows an authenticated user to change their password.
    Requires old_password, new_password, and new_password2.
    """

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        blacklist_user_tokens(request.user)
        return Response(
            {'message': 'Password changed successfully.'},
            status=status.HTTP_200_OK,
        )


class PasswordResetRequestView(APIView):
    """
    POST /api/auth/password-reset/
    Generate a cryptographic 6-digit OTP and email it to the user.
    Always returns 200 OK for unknown emails to prevent user enumeration attacks,
    and enforces a 60-second resend cooldown per existing user.
    """

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'otp_request'

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email'].strip().lower()

        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if user:
            cooldown_cutoff = timezone.now() - timedelta(seconds=OTP_RESEND_COOLDOWN_SECONDS)
            if PasswordResetOTP.objects.filter(
                user=user,
                is_used=False,
                created_at__gt=cooldown_cutoff,
            ).exists():
                security_logger.warning(
                    'Password reset OTP cooldown hit for user_id=%s ip=%s',
                    user.pk,
                    _client_ip(request),
                )
                return Response(
                    {
                        'detail': (
                            f'Please wait {OTP_RESEND_COOLDOWN_SECONDS} seconds '
                            'before requesting a new verification code.'
                        )
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )

            PasswordResetOTP.objects.filter(user=user, is_used=False).update(is_used=True)
            otp = f'{secrets.randbelow(1_000_000):06d}'
            PasswordResetOTP.objects.create(
                user=user,
                code_hash=make_password(otp),
                expires_at=timezone.now() + timedelta(minutes=10),
            )

            subject = 'Chaad Baad - Password Reset Code'
            greeting_name = user.get_full_name() or user.username
            message = (
                f"Namaste {greeting_name},\n\n"
                f"We received a request to reset the password for your Chaad Baad account.\n\n"
                f"Username: {user.username}\n"
                f"Verification Code: {otp}\n\n"
                f"Enter this 6-digit code in the Chaad Baad app to set a new password.\n"
                f"This code expires in 10 minutes.\n\n"
                f"If you did not request this reset, you can safely ignore this email.\n"
            )
            safe_greeting = escape(greeting_name)
            safe_username = escape(user.username)
            html_message = (
                "<div style=\"font-family: Arial, sans-serif; color: #18181B; max-width: 520px; margin: 0 auto;\">"
                f"<p>Namaste {safe_greeting},</p>"
                "<p>We received a request to reset the password for your Chaad Baad account.</p>"
                f"<p><strong>Username:</strong> {safe_username}</p>"
                "<div style=\"background: #F8EBEB; border: 1px solid #9B1C1C; border-radius: 8px; padding: 16px; text-align: center; margin: 16px 0;\">"
                "<div style=\"font-size: 12px; color: #7A1515; text-transform: uppercase; letter-spacing: 1px;\">Verification Code</div>"
                f"<div style=\"font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #9B1C1C; margin-top: 6px;\">{otp}</div>"
                "</div>"
                "<p>Enter this 6-digit code in the Chaad Baad app to set a new password. This code expires in <strong>10 minutes</strong>.</p>"
                "<p style=\"color: #52525B; font-size: 13px;\">If you did not request this reset, you can safely ignore this email.</p>"
                "</div>"
            )
            try:
                send_mail(
                    subject=subject,
                    message=message,
                    from_email=settings.DEFAULT_FROM_EMAIL,
                    recipient_list=[user.email],
                    html_message=html_message,
                    fail_silently=False,
                )
            except Exception:
                logger.exception('Failed to send password reset OTP email for user_id=%s', user.pk)

        return Response(
            {'detail': 'If an account exists with that email, a 6-digit verification code has been sent.'},
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    """
    POST /api/auth/password-reset/confirm/
    Verify 6-digit email OTP, set new password, and revoke existing refresh tokens.
    """

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'otp_verify'

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data['email']
        otp = serializer.validated_data['otp']
        new_password = serializer.validated_data['new_password']

        user = User.objects.filter(email__iexact=email, is_active=True).first()
        record = (
            PasswordResetOTP.objects.filter(
                user=user,
                is_used=False,
                expires_at__gt=timezone.now(),
            )
            .order_by('-created_at')
            .first()
            if user
            else None
        )

        if user is None or record is None:
            return Response(
                {'detail': 'Invalid or expired verification code.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if record.attempts >= 5:
            record.is_used = True
            record.save(update_fields=['is_used'])
            security_logger.warning(
                'Password reset OTP lockout triggered for user_id=%s ip=%s',
                user.pk,
                _client_ip(request),
            )
            return Response(
                {'detail': 'Too many failed attempts. Please request a new code.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not check_password(otp, record.code_hash):
            record.attempts += 1
            if record.attempts >= 5:
                record.is_used = True
                record.save(update_fields=['attempts', 'is_used'])
                security_logger.warning(
                    'Password reset OTP lockout triggered for user_id=%s ip=%s',
                    user.pk,
                    _client_ip(request),
                )
                return Response(
                    {'detail': 'Too many failed attempts. Please request a new code.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            record.save(update_fields=['attempts'])
            return Response(
                {'detail': 'Invalid or expired verification code.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(new_password)
        user.save(update_fields=['password', 'updated_at'])
        record.is_used = True
        record.save(update_fields=['is_used'])
        blacklist_user_tokens(user)

        return Response(
            {
                'detail': 'Password has been reset successfully.',
                'message': 'Password has been reset successfully.',
            },
            status=status.HTTP_200_OK,
        )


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
