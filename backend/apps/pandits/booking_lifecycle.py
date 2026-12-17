"""Scheduling and history rules shared by the Pandit booking entry points."""

from datetime import datetime, timedelta
from hashlib import sha256
from json import dumps
from zoneinfo import ZoneInfo

from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.db.models import Count, F, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from apps.authentication.models import User

from .models import BookingMessage, PanditBooking, PanditProfile, PanditReview

NEPAL = ZoneInfo('Asia/Kathmandu')
HOLD_DURATION = timedelta(hours=24)
Status = PanditBooking.Status
ACTION_ROLES = {
    'propose': (User.Role.PANDIT,),
    'confirm': (User.Role.CUSTOMER,),
    'complete': (User.Role.PANDIT,),
    'acknowledge': (User.Role.CUSTOMER,),
    'cancel': (User.Role.CUSTOMER, User.Role.PANDIT),
    'decline': (User.Role.PANDIT,),
}


class BookingConflict(APIException):
    status_code = 409

    def __init__(self, code, message):
        super().__init__({'code': code, 'detail': message})


def nepal_interval(day, start, end):
    """Convert exact Nepal-local times independently of the device or BS calendar."""
    start_at = datetime.combine(day, start, tzinfo=NEPAL)
    end_at = datetime.combine(day, end, tzinfo=NEPAL)
    if start_at >= end_at:
        raise ValidationError({'end_time': 'End time must follow start time on the same date.'})
    return start_at, end_at


def _active_hold(now):
    return Q(status=Status.CONSULTED, hold_expires_at__gt=now) | Q(
        status=Status.CONSULTED, review_required_at__lt=F('hold_expires_at'),
    )


def _expired_requests(now):
    return Q(
        status=Status.REQUESTED, scheduled_start_at__lte=now,
        is_paid=False, review_required_at__isnull=True,
    )


def booking_history_filter(now):
    """Match terminal dashboard rows, including canonical consultation expiry."""
    return _expired_requests(now) | Q(status__in=(Status.COMPLETED, Status.CANCELLED, Status.DECLINED)) | (
        Q(status=Status.CONSULTED, scheduled_start_at__isnull=False) & ~_active_hold(now)
    )


def _legacy_protection():
    return Q(scheduled_start_at__isnull=True) & (
        Q(status__in=[Status.CONSULTED, Status.CONFIRMED])
        | Q(status=Status.REQUESTED) & (Q(is_paid=True) | Q(review_required_at__isnull=False))
    )


def overlapping_reservations(bookings, start_at, end_at, now):
    """Return exact overlaps and bounded local days for unresolved legacy reservations."""
    local_day = start_at.astimezone(NEPAL).date()
    canonical = (
        Q(scheduled_start_at__lt=end_at, scheduled_end_at__gt=start_at)
        & (Q(status=Status.CONFIRMED) | _active_hold(now))
    )
    legacy = _legacy_protection() & (
        Q(preferred_date_ad=local_day)
        | Q(confirmed_date_ad=local_day)
        | Q(preferred_date_ad__isnull=True, confirmed_date_ad__isnull=True)
    )
    return bookings.filter(canonical | legacy)


def requires_review(booking):
    if booking.review_required_at is not None:
        return True
    return booking.scheduled_start_at is None and (
        booking.is_paid or booking.status in (Status.CONSULTED, Status.CONFIRMED)
    )


def lifecycle_state(booking, now):
    if booking.scheduled_start_at is None:
        return booking.status
    if (
        booking.status == Status.REQUESTED and booking.scheduled_start_at <= now
        and not booking.is_paid and not requires_review(booking)
    ):
        return 'expired'
    if booking.status == Status.CONSULTED:
        if booking.hold_expires_at <= now and (
            booking.review_required_at is None or booking.review_required_at >= booking.hold_expires_at
        ):
            return 'expired'
        return 'accepted'
    if booking.status == Status.CONFIRMED and booking.service_declared_at is not None:
        return 'awaiting_acknowledgement'
    return booking.status


def _party_role(booking, pandit, actor):
    if not actor.is_active:
        return None
    if actor.role == User.Role.CUSTOMER and booking.customer_id == actor.pk:
        return User.Role.CUSTOMER
    if actor.role == User.Role.PANDIT and pandit.user_id == actor.pk:
        return User.Role.PANDIT
    return None


def discoverable_pandits():
    return PanditProfile.objects.filter(
        Q(consultation_fee__gt=0) | Q(ceremony_base_fee__gt=0),
        user__is_active=True, user__role=User.Role.PANDIT, is_verified=True, is_available=True,
    )


def _pandit_open(pandit, owner):
    return owner.is_active and owner.role == User.Role.PANDIT and pandit.is_verified and pandit.is_available


def interval_available(pandit, start_at, end_at):
    now = timezone.now()
    return (
        start_at > now
        and _pandit_open(pandit, pandit.user)
        and not overlapping_reservations(pandit.bookings.all(), start_at, end_at, now).exists()
    )


def allowed_actions(booking, pandit, actor, now, *, pandit_owner):
    """Describe actions for this viewer. Every write repeats the rules under the guard."""
    if actor is None or booking.scheduled_start_at is None or requires_review(booking):
        return []
    role = _party_role(booking, pandit, actor)
    if role is None:
        return []

    state = lifecycle_state(booking, now)
    before_start = now < booking.scheduled_start_at
    actions = []
    if before_start and state in (Status.REQUESTED, 'accepted', Status.CONFIRMED):
        actions.append('cancel')
    if before_start and state == Status.REQUESTED and role == User.Role.PANDIT:
        actions.append('decline')
        if _pandit_open(pandit, pandit_owner):
            actions.append('propose')
    if state == 'accepted' and role == User.Role.CUSTOMER:
        actions.append('confirm')
    if state == Status.CONFIRMED and now >= booking.scheduled_end_at and role == User.Role.PANDIT:
        actions.append('complete')
    if state == 'awaiting_acknowledgement' and role == User.Role.CUSTOMER:
        actions.append('acknowledge')
    return actions


def _lock_users(*user_ids):
    users = User.objects.select_for_update(no_key=True).filter(pk__in=user_ids).order_by('pk')
    return {user.pk: user for user in users}


def _lock_profile(profile_id):
    return get_object_or_404(PanditProfile.objects.select_for_update(no_key=True), pk=profile_id)


def _lock_booking(actor_id, booking_id):
    # Read immutable ownership first and never acquire a joined-row lock.
    target = get_object_or_404(
        PanditBooking.objects.values('customer_id', 'pandit_id', 'pandit__user_id'), pk=booking_id,
    )
    owner_id = target['pandit__user_id']
    users = _lock_users(actor_id, owner_id, target['customer_id'])
    actor = users.get(actor_id)
    if actor is None or not actor.is_active:
        raise PermissionDenied()
    pandit = _lock_profile(target['pandit_id'])
    booking = get_object_or_404(PanditBooking.objects.select_for_update(no_key=True), pk=booking_id)
    return actor, pandit, users[owner_id], booking


def _save_transition(booking, **changes):
    for field, value in changes.items():
        setattr(booking, field, value)
    booking.save(update_fields=[*changes, 'updated_at'])


@transaction.atomic
def create_booking(actor_id, request_key, attrs):
    selected_profile = attrs['pandit']
    users = _lock_users(actor_id, selected_profile.user_id)
    actor = users.get(actor_id)
    if actor is None or not actor.is_active or actor.role != User.Role.CUSTOMER:
        raise PermissionDenied()

    normalized = {key: value.pk if hasattr(value, 'pk') else value for key, value in attrs.items()}
    fingerprint = sha256(
        dumps(normalized, cls=DjangoJSONEncoder, sort_keys=True, separators=(',', ':')).encode('utf-8')
    ).hexdigest()
    existing = PanditBooking.objects.filter(customer_id=actor_id, request_key=request_key).first()
    if existing is not None:
        if existing.request_fingerprint != fingerprint:
            raise BookingConflict('booking_key_conflict', 'This request key is already used for another request.')
        return existing, False

    pandit = _lock_profile(selected_profile.pk)
    if not _pandit_open(pandit, users[pandit.user_id]):
        raise ValidationError({'pandit': 'This Pandit is currently unavailable for new appointments.'})
    if attrs['scheduled_start_at'] <= timezone.now():
        raise ValidationError({'start_time': 'Appointment start must be in the future.'})

    defaults = {
        'city': (attrs.get('city') or actor.city or '').strip(),
        'customer_phone': (attrs.get('customer_phone') or actor.phone_number or '').strip(),
    }
    if not defaults['city']:
        raise ValidationError({'city': 'City is required for booking mediation.'})
    if attrs.get('service_mode', PanditBooking.ServiceMode.HOME_VISIT) == PanditBooking.ServiceMode.HOME_VISIT:
        defaults['address'] = (attrs.get('address') or actor.address or '').strip()
        if len(defaults['address']) > PanditBooking._meta.get_field('address').max_length:
            raise ValidationError({'address': 'Ensure this address has at most 255 characters.'})
    fee = (
        pandit.consultation_fee
        if attrs['booking_type'] == PanditBooking.BookingType.CONSULTATION
        else pandit.ceremony_base_fee
    )
    if fee <= 0:
        raise ValidationError({'pandit': 'This Pandit’s service fee is unavailable.'})
    return PanditBooking.objects.create(
        **{**attrs, **defaults, 'pandit': pandit},
        customer=actor,
        quoted_fee=fee,
        request_key=request_key,
        request_fingerprint=fingerprint,
    ), True


def _assert_available(booking, now):
    conflicting = overlapping_reservations(
        PanditBooking.objects.filter(pandit_id=booking.pandit_id).exclude(pk=booking.pk),
        booking.scheduled_start_at,
        booking.scheduled_end_at,
        now,
    )
    if conflicting.exists():
        raise BookingConflict('booking_overlap', 'The requested interval is no longer available.')


def _accept(booking, actor, data, now):
    _assert_available(booking, now)
    if 'quoted_fee' in data:
        booking.quoted_fee = data['quoted_fee']
        booking.recalculate_ledger()
    _save_transition(
        booking,
        status=Status.CONSULTED,
        accepted_at=now,
        hold_expires_at=min(now + HOLD_DURATION, booking.scheduled_start_at),
        confirmed_date_ad=booking.preferred_date_ad,
        confirmed_sait_note=data.get('confirmed_sait_note', ''),
        quoted_fee=booking.quoted_fee,
        platform_commission_amount=booking.platform_commission_amount,
        pandit_payout_amount=booking.pandit_payout_amount,
    )
    if data.get('message'):
        BookingMessage.objects.create(booking=booking, sender=actor, message=data['message'])


def _is_replay(booking, action, data):
    if action == 'propose' and booking.accepted_at is not None:
        if (
            data.get('quoted_fee', booking.quoted_fee) != booking.quoted_fee
            or data.get('confirmed_sait_note', booking.confirmed_sait_note) != booking.confirmed_sait_note
        ):
            raise BookingConflict('booking_terms_fixed', 'The accepted appointment terms cannot be changed.')
        return True
    if action == 'confirm':
        return booking.customer_confirmed_at is not None
    if action == 'complete':
        return booking.service_declared_at is not None
    if action == 'acknowledge':
        return booking.completed_at is not None
    return (action == 'cancel' and booking.status == Status.CANCELLED) or (
        action == 'decline' and booking.status == Status.DECLINED
    )


@transaction.atomic
def transition_booking(actor_id, booking_id, action, data):
    actor, pandit, owner, booking = _lock_booking(actor_id, booking_id)
    if _party_role(booking, pandit, actor) not in ACTION_ROLES[action]:
        raise PermissionDenied('This booking action is unavailable for this account.')
    now = timezone.now()
    if booking.scheduled_start_at is None or requires_review(booking):
        raise BookingConflict('booking_review_required', 'Contact support to review this booking.')
    if _is_replay(booking, action, data):
        return booking
    if action not in allowed_actions(booking, pandit, actor, now, pandit_owner=owner):
        if lifecycle_state(booking, now) == 'expired':
            if booking.status == Status.REQUESTED:
                raise BookingConflict('booking_request_expired', 'The requested start time has passed.')
            raise BookingConflict('booking_hold_expired', 'The confirmation hold has expired.')
        raise BookingConflict('booking_transition_unavailable', 'This action is unavailable at the current booking stage.')

    if action == 'propose':
        _accept(booking, actor, data, now)
    elif action == 'confirm':
        _save_transition(booking, status=Status.CONFIRMED, customer_confirmed_at=now)
    elif action == 'complete':
        _save_transition(booking, service_declared_at=now)
    elif action == 'acknowledge':
        _save_transition(booking, status=Status.COMPLETED, completed_at=now)
    elif action == 'cancel':
        _save_transition(booking, status=Status.CANCELLED)
    elif action == 'decline':
        _save_transition(booking, status=Status.DECLINED)
        if data.get('reason'):
            BookingMessage.objects.create(booking=booking, sender=actor, message=data['reason'])
    return booking


def can_place_review_hold(actor):
    return bool(
        actor.is_active
        and actor.is_staff
        and actor.role == User.Role.ADMIN
        and actor.has_perm('pandits.place_booking_review_hold')
    )


@transaction.atomic
def place_review_hold(actor_id, booking_id, on_change):
    actor, _, _, booking = _lock_booking(actor_id, booking_id)
    if not can_place_review_hold(actor):
        raise PermissionDenied()
    if booking.review_required_at is None:
        _save_transition(booking, review_required_at=timezone.now())
        on_change(booking)


@transaction.atomic
def update_profile_intake(actor_id, serializer):
    users = _lock_users(actor_id)
    actor = users.get(actor_id)
    if actor is None or not actor.is_active or actor.role != User.Role.PANDIT:
        raise PermissionDenied()
    profile = get_object_or_404(PanditProfile, user_id=actor_id)
    serializer.instance = _lock_profile(profile.pk)
    return serializer.save()


@transaction.atomic
def create_booking_message(actor_id, booking_id, message):
    actor, pandit, _, booking = _lock_booking(actor_id, booking_id)
    if _party_role(booking, pandit, actor) is None:
        raise PermissionDenied('You do not have permission to access this booking.')
    return BookingMessage.objects.create(booking=booking, sender=actor, message=message)


@transaction.atomic
def create_booking_review(actor_id, booking_id, data):
    actor, pandit, _, booking = _lock_booking(actor_id, booking_id)
    if _party_role(booking, pandit, actor) != User.Role.CUSTOMER:
        raise PermissionDenied('Only the booking customer can submit a review.')
    if booking.status != Status.COMPLETED:
        raise ValidationError('Reviews can only be submitted after the booking is completed.')
    if hasattr(booking, 'review'):
        raise ValidationError('A review has already been submitted for this booking.')
    return PanditReview.objects.create(booking=booking, customer=actor, pandit=pandit, **data)


def booking_value_summary(bookings):
    """Scheduling and contractual totals. Collection and disbursement are unavailable."""
    canonical = Q(scheduled_start_at__isnull=False)
    agreed = canonical & Q(customer_confirmed_at__isnull=False, status__in=[Status.CONFIRMED, Status.COMPLETED])
    completed = canonical & Q(status=Status.COMPLETED)
    now = timezone.now()
    totals = bookings.aggregate(
        total_bookings=Count('id'),
        pending_bookings=Count(
            'id', filter=canonical & ((Q(status=Status.REQUESTED) & ~_expired_requests(now)) | _active_hold(now)),
        ),
        confirmed_bookings=Count('id', filter=canonical & Q(status=Status.CONFIRMED)),
        completed_bookings=Count('id', filter=completed),
        legacy_completed_bookings=Count('id', filter=Q(scheduled_start_at__isnull=True, status=Status.COMPLETED)),
        agreed_service_fees=Sum('quoted_fee', filter=agreed),
        completed_booking_value=Sum('quoted_fee', filter=completed),
        estimated_platform_commission=Sum('platform_commission_amount', filter=agreed),
        estimated_pandit_entitlement=Sum('pandit_payout_amount', filter=agreed),
    )
    for field in (
        'agreed_service_fees', 'completed_booking_value', 'estimated_platform_commission',
        'estimated_pandit_entitlement',
    ):
        totals[field] = f"{totals[field] or 0:.2f}"
    return {**totals, 'verified_collections': None, 'actual_payouts': None}
