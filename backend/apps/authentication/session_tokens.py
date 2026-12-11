"""Account-revision authentication and serialized SimpleJWT refresh mutation."""

from functools import lru_cache

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import CommandError
from django.contrib.auth.hashers import check_password, make_password
from django.db import IntegrityError, transaction
from django.db.models import Value
from django.db.models.functions import Lower
from django.utils import timezone
from rest_framework import exceptions, serializers
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from .rate_limits import LOGIN_LIMIT, LOGIN_WINDOW, lock_rate_bucket, pseudonym

REVISION_CLAIM = 'auth_rev'


def matching_user(identifier, fields=('username', 'email')):
    users = get_user_model().objects
    for field in fields:
        matches = list(users.alias(normalized=Lower(field)).filter(
            normalized=Lower(Value(identifier)),
        ).values_list('pk', flat=True)[:2])
        if matches:
            return matches[0] if len(matches) == 1 else None
    return None


def lock_user(pk):
    return get_user_model().objects.select_for_update(no_key=True).filter(pk=pk).first()


def lock_accounts(user_ids):
    users = get_user_model().objects.select_for_update(no_key=True).filter(pk__in=user_ids).order_by('pk')
    return {user.pk: user for user in users}


def revision_matches(user, token):
    revision = token.get(REVISION_CLAIM)
    return type(revision) is int and revision == user.auth_revision


def require_current_user(request, user):
    if (user is None or not user.is_active
            or request.user.auth_revision != user.auth_revision
            or (request.auth is not None and not revision_matches(user, request.auth))):
        raise exceptions.AuthenticationFailed('Sign in again.')


class AccountRevisionAuthentication(JWTAuthentication):
    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if not revision_matches(user, validated_token):
            raise exceptions.AuthenticationFailed('Sign in again.')
        return user


def revoke_refresh_tokens(user_id, *, using):
    tokens = OutstandingToken.objects.using(using).select_for_update().filter(user_id=user_id).order_by('pk')
    for token in tokens:
        BlacklistedToken.objects.using(using).get_or_create(token_id=token.pk)


def issue_pair(user):
    refresh = RefreshToken.for_user(user)
    refresh[REVISION_CLAIM] = user.auth_revision
    encoded_refresh = str(refresh)
    OutstandingToken.objects.filter(jti=refresh[api_settings.JTI_CLAIM]).update(token=encoded_refresh)
    return {'refresh': encoded_refresh, 'access': str(refresh.access_token)}


@lru_cache(maxsize=1)
def dummy_password_hash():
    return make_password('chaadbaad-invalid-login-dummy')


def login_pair(identifier, password):
    identifier = identifier.strip()
    found_pk = matching_user(identifier)
    with transaction.atomic():
        user = lock_user(found_pk)
        if user is not None and matching_user(identifier) != user.pk:
            user = None
        bucket_key = str(user.pk) if user else pseudonym('unresolved-login', identifier.casefold())
        bucket = lock_rate_bucket('login_identity', pseudonym('login-identity', bucket_key))
        now = timezone.now()
        if now >= bucket.window_start + LOGIN_WINDOW:
            bucket.window_start = now
            bucket.count = 0
        eligible = bucket.count < LOGIN_LIMIT
        if user and user.is_active and eligible:
            matches = user.check_password(password)
        else:
            check_password(password, dummy_password_hash())
            matches = False
        if matches:
            bucket.delete()
            return issue_pair(user)
        if eligible:
            bucket.count += 1
            bucket.touched_at = now
            bucket.save(update_fields=['window_start', 'count', 'touched_at'])
    return None


def owned_refresh(encoded, user):
    token = RefreshToken(encoded)
    if str(token.get(api_settings.USER_ID_CLAIM)) != str(getattr(user, api_settings.USER_ID_FIELD)):
        raise TokenError('Invalid refresh token.')
    if not user.is_active or not revision_matches(user, token):
        raise TokenError('Invalid refresh token.')
    return token


class AccountRefreshSerializer(serializers.Serializer):
    refresh = serializers.CharField(trim_whitespace=False, write_only=True)

    def validate(self, attrs):
        try:
            preliminary = RefreshToken(attrs['refresh'])
            user_key = preliminary.get(api_settings.USER_ID_CLAIM)
            with transaction.atomic():
                user = get_user_model().objects.select_for_update(no_key=True).filter(
                    **{api_settings.USER_ID_FIELD: user_key},
                ).first()
                if user is None:
                    raise TokenError('Invalid refresh token.')
                token = owned_refresh(attrs['refresh'], user)
                token.blacklist()
                return issue_pair(user)
        except (TokenError, ValueError, TypeError, OverflowError) as exc:
            raise InvalidToken('Invalid refresh token.') from exc


def demo_seed_password():
    if not settings.ISOLATED_DEMO or not settings.DEMO_SEED_PASSWORD:
        raise CommandError('Provide a synthetic seed password in an explicitly isolated demonstration configuration.')
    return settings.DEMO_SEED_PASSWORD


def seed_demo_account(username, defaults, password):
    users = get_user_model().objects
    email = defaults['email'].strip().lower()
    with transaction.atomic():
        username_match = matching_user(username.strip().lower(), ('username',))
        email_match = matching_user(email, ('email',))
        if username_match is None and email_match is None:
            try:
                with transaction.atomic():
                    return users.create_user(username=username, password=password, **defaults), True
            except IntegrityError as exc:
                raise CommandError('A synthetic demo identity conflicts with an existing account.') from exc
        user = lock_user(username_match) if username_match is not None and username_match == email_match else None
        if (user is None or not user.is_active or user.role != defaults['role']
                or user.username != username or user.email != email or not user.check_password(password)):
            raise CommandError('A synthetic demo identity conflicts with an existing account.')
        return user, False
