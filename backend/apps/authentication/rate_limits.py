"""PostgreSQL-backed fixed windows and shared rolling-attempt calculations."""

from datetime import UTC, datetime, timedelta
from ipaddress import IPv6Network, ip_address
from math import ceil

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework.exceptions import Throttled
from rest_framework.throttling import BaseThrottle

from .models import AuthRateBucket

SOURCE_LIMITS = {
    'login': (30, timedelta(minutes=1)),
    'register': (10, timedelta(hours=1)),
    'otp_request': (30, timedelta(hours=1)),
    'otp_verify': (30, timedelta(minutes=1)),
}
LOGIN_LIMIT = 10
LOGIN_WINDOW = timedelta(minutes=15)
EPOCH = datetime(1970, 1, 1, tzinfo=UTC)


def timestamp_us(value):
    return (value - EPOCH) // timedelta(microseconds=1)


def live_failures(history, now, window):
    cutoff = timestamp_us(now - window)
    return [timestamp for timestamp in history if timestamp > cutoff]


def retry_seconds(deadline, now):
    return max(1, ceil((deadline - now).total_seconds()))


def direct_peer(request):
    raw = request.META.get('REMOTE_ADDR', '')
    try:
        peer = ip_address(raw)
    except ValueError:
        return 'unknown'
    if peer.version == 6:
        if peer.ipv4_mapped:
            return str(peer.ipv4_mapped)
        return str(IPv6Network((int(peer), 64), strict=False))
    return str(peer)


def pseudonym(scope, value):
    return salted_hmac(f'chaadbaad.auth.{scope}', value, secret=settings.SECRET_KEY, algorithm='sha256').hexdigest()


def lock_rate_bucket(scope, key):
    # The unique constraint serializes first use. Only an existing row is the lock.
    now = timezone.now()
    bucket, _ = AuthRateBucket.objects.select_for_update().get_or_create(
        scope=scope, key=key, defaults={'window_start': now, 'touched_at': now},
    )
    return bucket


def admit_source(scope, peer):
    ceiling, window = SOURCE_LIMITS[scope]
    with transaction.atomic():
        bucket = lock_rate_bucket(scope, pseudonym(f'source.{scope}', peer))
        now = timezone.now()
        if now >= bucket.window_start + window:
            bucket.window_start = now
            bucket.count = 0
        if bucket.count >= ceiling:
            return retry_seconds(bucket.window_start + window, now)
        bucket.count += 1
        bucket.touched_at = now
        bucket.save(update_fields=['window_start', 'count', 'touched_at'])
    return None


class AuthSourceThrottle(BaseThrottle):
    def allow_request(self, request, view):
        seconds = admit_source(view.throttle_scope, direct_peer(request))
        if seconds is not None:
            raise Throttled(wait=seconds)
        return True
