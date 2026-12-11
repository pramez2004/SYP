"""Password reset challenges, shared attempt budgets, and fenced mail dispatch."""

import errno
import logging
import secrets
import smtplib
from dataclasses import dataclass, field
from datetime import timedelta
from uuid import UUID, uuid4

from django.conf import settings
from django.core.mail import EmailMultiAlternatives, get_connection
from django.db import transaction
from django.db.models import Exists, OuterRef
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from django.utils.html import escape

from .models import AuthRateBucket, PasswordResetChallenge, RecoveryIdentity
from .rate_limits import EPOCH, live_failures, pseudonym, timestamp_us
from .session_tokens import lock_user, matching_user

LOGGER = logging.getLogger(__name__)
SECURITY = logging.getLogger('security')
STATE = PasswordResetChallenge.DispatchState
PURPOSE = 'password_reset'
VALIDITY = timedelta(minutes=10)
RESEND_INTERVAL = timedelta(seconds=60)
ISSUE_WINDOW = timedelta(minutes=30)
FAILURE_WINDOW = timedelta(minutes=30)
RETRY_DELAY = timedelta(seconds=30)
RETENTION = timedelta(hours=24)
BATCH_SIZE = 25
DUMMY_VERIFIER = '0' * 64
ACKNOWLEDGEMENT = 'If the account is eligible, check your email for a code.'
INVALID_PROOF = 'Invalid or expired verification code.'
SMTP_BACKENDS = {
    'config.email_backend.SSLEmailBackend',
    'django.core.mail.backends.smtp.EmailBackend',
}
TEMPORARY_CONNECTION_ERRORS = {
    errno.ETIMEDOUT, errno.ECONNREFUSED, errno.ECONNRESET,
    errno.EHOSTUNREACH, errno.ENETUNREACH, errno.EAGAIN,
}


def recovery_available():
    secret = settings.OTP_VERIFIER_KEY
    if len(secret) < 32 or secret in {settings.SECRET_KEY, settings.SIMPLE_JWT['SIGNING_KEY']}:
        return False
    if settings.OTP_TEST_MAIL:
        return settings.EMAIL_BACKEND == 'django.core.mail.backends.locmem.EmailBackend'
    return (
        settings.EMAIL_BACKEND in SMTP_BACKENDS
        and bool(settings.EMAIL_HOST and settings.EMAIL_HOST_USER and settings.EMAIL_HOST_PASSWORD)
        and (settings.EMAIL_USE_TLS or settings.EMAIL_USE_SSL or settings.ISOLATED_DEMO)
    )


def identity_key(email):
    return pseudonym('recovery-identity', email.strip().lower())


def lock_identity(key, create=False):
    identities = RecoveryIdentity.objects.select_for_update()
    if create:
        identity, _ = identities.get_or_create(key=key, defaults={'touched_at': timezone.now()})
        return identity
    return identities.filter(key=key).first()


def current_locked_challenge(identity):
    return (
        PasswordResetChallenge.objects.select_for_update().filter(identity=identity, purpose=PURPOSE)
        .order_by('-issued_at', '-pk').first()
    )


def proof(challenge, code):
    message = ':'.join(map(str, (
        challenge.id, challenge.identity_id, challenge.user_id, challenge.revision, challenge.purpose, code,
    )))
    secret = settings.OTP_VERIFIER_KEY or settings.SECRET_KEY
    return salted_hmac('chaadbaad.auth.reset-verifier.v1', message, secret=secret, algorithm='sha256').hexdigest()


def issue_challenge(email):
    email = email.strip().lower()
    key = identity_key(email)
    user_pk = matching_user(email, ('email',))
    with transaction.atomic():
        user = lock_user(user_pk)
        identity = lock_identity(key, create=True)
        current = current_locked_challenge(identity)
        now = timezone.now()
        issue_count = identity.issue_count
        window_start = identity.issue_window_start
        if window_start is None or now >= window_start + ISSUE_WINDOW:
            window_start = now
            issue_count = 0
        failures = live_failures(identity.failure_times, now, FAILURE_WINDOW)
        next_issue_at = current.next_issue_at if current else now
        if issue_count >= 5:
            next_issue_at = max(next_issue_at, window_start + ISSUE_WINDOW)
        if len(failures) >= 10:
            next_issue_at = max(next_issue_at, EPOCH + timedelta(microseconds=failures[0]) + FAILURE_WINDOW)
        if current is not None and now < next_issue_at:
            return public_challenge(current, next_issue_at)

        if current is not None and current.active:
            current.active = False
            current.dispatch_state = STATE.CANCELLED
            current.save(update_fields=['active', 'dispatch_state'])
        real = user is not None and user.is_active and user.email.strip().lower() == email and recovery_available()
        new = PasswordResetChallenge.objects.create(
            identity=identity, user=user if real else None, revision=user.auth_revision if real else None,
            issued_at=now, expires_at=now + VALIDITY, next_issue_at=now + RESEND_INTERVAL,
            dispatch_state=STATE.PENDING if real else STATE.DECOY,
        )
        identity.issue_count = issue_count + 1
        identity.issue_window_start = window_start
        identity.failure_times = failures
        identity.touched_at = now
        identity.save(update_fields=['issue_count', 'issue_window_start', 'failure_times', 'touched_at'])
        return public_challenge(new, max(
            new.next_issue_at,
            window_start + ISSUE_WINDOW if identity.issue_count >= 5 else new.next_issue_at,
        ))


def public_challenge(challenge, resend_after):
    return {
        'detail': ACKNOWLEDGEMENT,
        'challenge_id': str(challenge.pk),
        'expires_at': challenge.expires_at.isoformat(),
        'resend_after': resend_after.isoformat(),
    }


def confirm_challenge(email, challenge_id, code, new_password):
    email = email.strip().lower()
    key = identity_key(email)
    user_pk = matching_user(email, ('email',))
    with transaction.atomic():
        user = lock_user(user_pk)
        identity = lock_identity(key)
        challenge = current_locked_challenge(identity) if identity is not None else None
        now = timezone.now()
        if (challenge is None or challenge.pk != challenge_id or challenge.consumed_at is not None
                or challenge.expires_at <= now or challenge.failures >= 5):
            return False
        failures = live_failures(identity.failure_times, now, FAILURE_WINDOW)
        if len(failures) >= 10:
            return False
        can_verify = (
            challenge.active and user is not None and user.pk == challenge.user_id and user.is_active
            and user.email.strip().lower() == email and user.auth_revision == challenge.revision
            and recovery_available() and challenge.dispatch_state in {STATE.SENDING, STATE.SENT, STATE.UNCERTAIN}
            and bool(challenge.verifier)
        )
        matches = constant_time_compare(proof(challenge, code), challenge.verifier if can_verify else DUMMY_VERIFIER)
        if can_verify and matches:
            challenge.active = False
            challenge.consumed_at = now
            challenge.save(update_fields=['active', 'consumed_at'])
            user.set_password(new_password)
            user.save(update_fields=['password', 'updated_at'])
            return True

        failures.append(timestamp_us(now))
        identity.failure_times = failures
        identity.touched_at = now
        identity.save(update_fields=['failure_times', 'touched_at'])
        challenge.failures += 1
        if challenge.failures == 5:
            challenge.active = False
            SECURITY.warning('OTP lockout triggered.')
        challenge.save(update_fields=['active', 'failures'])
        return False


@dataclass(frozen=True)
class ClaimedDelivery:
    challenge_id: UUID
    fence: UUID
    user_id: int
    recipient: str = field(repr=False)
    username: str = field(repr=False)
    code: str = field(repr=False)


def lock_delivery_challenge(challenge_id, user_id):
    user = lock_user(user_id)
    challenge = PasswordResetChallenge.objects.select_for_update().filter(pk=challenge_id).first()
    return user, challenge


def eligible_delivery(user, challenge, now):
    return (
        user is not None and user.is_active and challenge is not None
        and challenge.user_id == user.pk and challenge.active and challenge.consumed_at is None
        and challenge.revision == user.auth_revision and challenge.expires_at > now
        and challenge.identity.key == identity_key(user.email)
    )


def claim_delivery(challenge_id, user_id):
    with transaction.atomic():
        user, challenge = lock_delivery_challenge(challenge_id, user_id)
        now = timezone.now()
        if challenge is None or challenge.dispatch_state != STATE.PENDING:
            return None
        if not eligible_delivery(user, challenge, now) or not recovery_available():
            challenge.dispatch_state = STATE.EXPIRED if challenge.expires_at <= now else STATE.FAILED
            challenge.save(update_fields=['dispatch_state'])
            return None

        older = list(PasswordResetChallenge.objects.filter(
            user_id=user.pk, purpose=PURPOSE, expires_at__gt=now,
        ).exclude(pk=challenge.pk).exclude(verifier='').order_by('-issued_at')[:10])
        # Do not repeat a still-relevant prior code, even if the new handle is public.
        for _ in range(len(older) + 1):
            code = f'{secrets.randbelow(1_000_000):06d}'
            if not any(constant_time_compare(proof(previous, code), previous.verifier) for previous in older):
                break
        else:
            challenge.dispatch_state = STATE.FAILED
            challenge.save(update_fields=['dispatch_state'])
            return None

        challenge.claim = uuid4()
        challenge.verifier = proof(challenge, code)
        challenge.dispatch_state = STATE.SENDING
        challenge.delivery_attempts = 1
        challenge.save(update_fields=['claim', 'verifier', 'dispatch_state', 'delivery_attempts'])
        return ClaimedDelivery(challenge.pk, challenge.claim, user.pk, user.email, user.username, code)


def live_claim(user, challenge, delivery, now):
    return (
        eligible_delivery(user, challenge, now) and challenge.claim == delivery.fence
        and user.email == delivery.recipient and recovery_available()
    )


def can_submit(delivery):
    with transaction.atomic():
        user, challenge = lock_delivery_challenge(delivery.challenge_id, delivery.user_id)
        return live_claim(user, challenge, delivery, timezone.now()) and challenge.dispatch_state == STATE.SENDING


def record_delivery(delivery, state):
    with transaction.atomic():
        user, challenge = lock_delivery_challenge(delivery.challenge_id, delivery.user_id)
        now = timezone.now()
        if (challenge is None or challenge.claim != delivery.fence or not challenge.active
                or challenge.dispatch_state not in {STATE.SENDING, STATE.RETRY_WAIT}):
            return False
        if not live_claim(user, challenge, delivery, now):
            state = STATE.EXPIRED if challenge.expires_at <= now else STATE.CANCELLED
        challenge.dispatch_state = state
        challenge.save(update_fields=['dispatch_state'])
        return True


def schedule_retry(delivery):
    with transaction.atomic():
        user, challenge = lock_delivery_challenge(delivery.challenge_id, delivery.user_id)
        now = timezone.now()
        if (not live_claim(user, challenge, delivery, now) or challenge.dispatch_state != STATE.SENDING
                or challenge.delivery_attempts != 1 or now + RETRY_DELAY >= challenge.expires_at):
            return False
        challenge.retry_at = now + RETRY_DELAY
        challenge.dispatch_state = STATE.RETRY_WAIT
        challenge.save(update_fields=['retry_at', 'dispatch_state'])
        return True


def reserve_retry(delivery):
    with transaction.atomic():
        user, challenge = lock_delivery_challenge(delivery.challenge_id, delivery.user_id)
        now = timezone.now()
        if (not live_claim(user, challenge, delivery, now) or challenge.dispatch_state != STATE.RETRY_WAIT
                or challenge.delivery_attempts != 1 or challenge.retry_at is None or now < challenge.retry_at):
            return False
        challenge.delivery_attempts = 2
        challenge.dispatch_state = STATE.SENDING
        challenge.save(update_fields=['delivery_attempts', 'dispatch_state'])
        return True


def delivery_message(delivery, connection):
    text = (
        f'Username: {delivery.username}\n\nVerification Code: {delivery.code}\n\n'
        'This code expires 10 minutes after the request. If you did not request a password reset, '
        'you can ignore this message.'
    )
    message = EmailMultiAlternatives(
        'Chaad Baad - Password Reset Code', text, settings.DEFAULT_FROM_EMAIL,
        [delivery.recipient], connection=connection,
    )
    message.attach_alternative(f'<p>{escape(text).replace(chr(10), "<br>")}</p>', 'text/html')
    return message


def temporary_connection_failure(error):
    if isinstance(error, smtplib.SMTPConnectError):
        return 400 <= error.smtp_code < 500
    if isinstance(error, TimeoutError):
        return True
    return isinstance(error, OSError) and error.errno in TEMPORARY_CONNECTION_ERRORS


def delivery_attempt(delivery):
    if not can_submit(delivery):
        return STATE.CANCELLED
    connection = None
    try:
        connection = get_connection(fail_silently=False)
        try:
            connection.open()
        except Exception as error:
            if temporary_connection_failure(error):
                return STATE.RETRY_WAIT
            if isinstance(error, smtplib.SMTPResponseException) and 500 <= error.smtp_code < 600:
                return STATE.FAILED
            return STATE.UNCERTAIN

        # Connection/TLS/auth can wait. Recheck the claim after setup, before submitting.
        if not can_submit(delivery):
            return STATE.CANCELLED
        try:
            return STATE.SENT if delivery_message(delivery, connection).send() == 1 else STATE.FAILED
        except (smtplib.SMTPRecipientsRefused, smtplib.SMTPSenderRefused):
            return STATE.FAILED
        except Exception:
            return STATE.UNCERTAIN
    except Exception:
        return STATE.UNCERTAIN
    finally:
        if connection is not None:
            try:
                connection.close()
            except Exception:
                LOGGER.warning('Password reset mail connection could not close cleanly.')


def dispatch_claim(delivery, stop):
    result = delivery_attempt(delivery)
    if result == STATE.RETRY_WAIT:
        result = STATE.FAILED
        if schedule_retry(delivery) and not stop.wait(RETRY_DELAY.total_seconds()) and reserve_retry(delivery):
            result = delivery_attempt(delivery)
            if result == STATE.RETRY_WAIT:
                result = STATE.FAILED
    record_delivery(delivery, result)
    if result in {STATE.FAILED, STATE.UNCERTAIN}:
        LOGGER.warning('Password reset delivery concluded with state %s.', result)


def dispatch_batch(stop):
    now = timezone.now()
    pending = list(PasswordResetChallenge.objects.filter(
        dispatch_state=STATE.PENDING, user__isnull=False, active=True, expires_at__gt=now,
    ).order_by('issued_at', 'pk').values_list('pk', 'user_id')[:BATCH_SIZE])
    count = 0
    for challenge_id, user_id in pending:
        if stop.is_set():
            break
        delivery = claim_delivery(challenge_id, user_id)
        if delivery is not None:
            dispatch_claim(delivery, stop)
            count += 1
    return count


def advance_expired_claims():
    with transaction.atomic():
        expired = list(PasswordResetChallenge.objects.select_for_update(skip_locked=True).filter(
            expires_at__lte=timezone.now(), dispatch_state__in=(STATE.PENDING, STATE.SENDING, STATE.RETRY_WAIT),
        ).order_by('expires_at', 'pk')[:BATCH_SIZE])
        for challenge in expired:
            if challenge.dispatch_state == STATE.SENDING:
                challenge.dispatch_state = STATE.UNCERTAIN
            elif challenge.dispatch_state == STATE.RETRY_WAIT:
                challenge.dispatch_state = STATE.FAILED
            else:
                challenge.dispatch_state = STATE.EXPIRED
        PasswordResetChallenge.objects.bulk_update(expired, ['dispatch_state'])


def delete_batch(query):
    with transaction.atomic():
        keys = list(query.select_for_update(skip_locked=True).order_by('pk').values_list('pk', flat=True)[:BATCH_SIZE])
        query.model.objects.filter(pk__in=keys).delete()


def maintain_dispatch():
    advance_expired_claims()
    now = timezone.now()
    cutoff = now - RETENTION
    with transaction.atomic():
        keys = list(PasswordResetChallenge.objects.select_for_update(skip_locked=True).filter(
            expires_at__lte=now,
        ).exclude(verifier='').order_by('pk').values_list('pk', flat=True)[:BATCH_SIZE])
        PasswordResetChallenge.objects.filter(pk__in=keys).update(verifier='')
    delete_batch(PasswordResetChallenge.objects.filter(expires_at__lte=cutoff))
    delete_batch(RecoveryIdentity.objects.filter(touched_at__lte=cutoff).filter(
        ~Exists(PasswordResetChallenge.objects.filter(identity_id=OuterRef('pk'))),
    ))
    delete_batch(AuthRateBucket.objects.filter(touched_at__lte=cutoff))
