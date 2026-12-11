from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.validators import UniqueValidator
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from django.db import IntegrityError, transaction
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password

from .session_tokens import login_pair, matching_user

User = get_user_model()


class ChaadBaadTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Accept username or email and return a uniform authentication failure."""

    def validate(self, attrs):
        pair = login_pair(attrs[self.username_field], attrs['password'])
        if pair is None:
            raise AuthenticationFailed({
                'detail': 'The username, email or password is incorrect.',
                'code': 'invalid_credentials',
            })
        return pair


class RegisterSerializer(serializers.ModelSerializer):
    """Serializer for user registration."""

    email = serializers.EmailField(
        required=True,
        validators=[
            UniqueValidator(
                queryset=User.objects.all(),
                message='A user with that email already exists.',
                lookup='iexact',
            )
        ],
    )
    username = serializers.CharField(
        max_length=150, validators=[
            *User._meta.get_field('username').validators,
            UniqueValidator(queryset=User.objects.all(), lookup='iexact'),
        ],
    )
    password = serializers.CharField(write_only=True, validators=[validate_password])
    password2 = serializers.CharField(write_only=True, label='Confirm Password')
    role = serializers.ChoiceField(
        choices=[User.Role.CUSTOMER, User.Role.SELLER],
        default=User.Role.CUSTOMER,
    )

    class Meta:
        model = User
        fields = [
            'username', 'email', 'password', 'password2',
            'first_name', 'last_name', 'phone_number',
            'role', 'city', 'preferred_language',
        ]

    def validate_role(self, value):
        if value not in [User.Role.CUSTOMER, User.Role.SELLER]:
            raise serializers.ValidationError('Only customer and seller roles are allowed for registration.')
        return value

    def validate(self, attrs):
        if attrs['password'] != attrs['password2']:
            raise serializers.ValidationError({'password2': 'Passwords do not match.'})
        return attrs

    def create(self, validated_data):
        validated_data.pop('password2')
        password = validated_data.pop('password')
        validated_data['email'] = validated_data['email'].lower()
        user = User(**validated_data)
        user.set_password(password)
        try:
            with transaction.atomic():
                user.save()
        except IntegrityError:
            for field in ('username', 'email'):
                if matching_user(getattr(user, field), (field,)):
                    raise serializers.ValidationError({field: 'A user with this value already exists.'})
            raise
        return user


class UserProfileSerializer(serializers.ModelSerializer):
    """Serializer for viewing and updating user profile."""

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'phone_number', 'avatar', 'role', 'city', 'address',
            'preferred_language', 'created_at',
        ]
        read_only_fields = ['id', 'username', 'email', 'role', 'created_at']

    def validate(self, attrs):
        if self.instance is not None and 'email' in self.initial_data:
            email = self.initial_data['email']
            if not isinstance(email, str) or email.strip().lower() != self.instance.email.strip().lower():
                raise serializers.ValidationError({'email': 'Contact support to change your recovery email.'})
        return attrs

    def update(self, instance, validated_data):
        for field, value in validated_data.items():
            setattr(instance, field, value)
        if validated_data:
            instance.save(update_fields=[*validated_data, 'updated_at'])
            instance.refresh_from_db()
        return instance


class ChangePasswordSerializer(serializers.Serializer):
    """Serializer for changing password while authenticated."""

    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, validators=[validate_password])
    new_password2 = serializers.CharField(write_only=True, label='Confirm New Password')

    def validate_old_password(self, value):
        user = self.context['user']
        if not user.check_password(value):
            raise serializers.ValidationError('Current password is incorrect.')
        return value

    def validate(self, attrs):
        if attrs['new_password'] != attrs['new_password2']:
            raise serializers.ValidationError({'new_password2': 'New passwords do not match.'})
        return attrs

    def save(self):
        user = self.context['user']
        user.set_password(self.validated_data['new_password'])
        user.save(update_fields=['password', 'updated_at'])
        return user


class PasswordResetRequestSerializer(serializers.Serializer):
    """Serializer for requesting a password reset email."""

    email = serializers.EmailField()


class RecoveryCodeField(serializers.RegexField):
    def to_internal_value(self, data):
        if not isinstance(data, str):
            self.fail('invalid')
        return super().to_internal_value(data)


class PasswordResetConfirmSerializer(serializers.Serializer):
    """Serializer for confirming a password reset using email and 6-digit OTP."""

    email = serializers.EmailField()
    challenge_id = serializers.UUIDField()
    otp = RecoveryCodeField(
        regex=r'\A[0-9]{6}\Z',
        trim_whitespace=False,
        error_messages={'invalid': 'Enter a valid 6-digit verification code.'},
    )
    new_password = serializers.CharField(write_only=True, validators=[validate_password])
    new_password2 = serializers.CharField(write_only=True, label='Confirm New Password')

    def validate_email(self, value):
        return value.strip().lower()

    def validate(self, attrs):
        if attrs['new_password'] != attrs['new_password2']:
            raise serializers.ValidationError({'new_password2': 'New passwords do not match.'})
        return attrs


class UserPublicSerializer(serializers.ModelSerializer):
    """Minimal user info for public display (e.g. shop owner)."""

    full_name = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'full_name', 'avatar', 'city']

    def get_full_name(self, obj):
        return obj.get_full_name() or obj.username


class AdminUserSerializer(serializers.ModelSerializer):
    """Admin view of a user. Admins may change only role and is_active."""

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'phone_number', 'city', 'role', 'is_active', 'date_joined',
        ]
        read_only_fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'phone_number', 'city', 'date_joined',
        ]

    def validate(self, attrs):
        request = self.context.get('request')
        if self.instance and request and self.instance.pk == request.user.pk:
            if 'role' in attrs or 'is_active' in attrs:
                raise serializers.ValidationError(
                    'Admins cannot change their own role or active status.'
                )
        return attrs

    def update(self, instance, validated_data):
        for field, value in validated_data.items():
            setattr(instance, field, value)
        if validated_data:
            instance.save(update_fields=[*validated_data, 'updated_at'])
            instance.refresh_from_db()
        return instance
