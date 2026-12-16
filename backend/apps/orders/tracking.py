"""Current order-specific location and its transaction authorization boundary."""

from datetime import timedelta

from django.core.signing import Signer
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from rest_framework.exceptions import APIException, NotFound, ValidationError

from apps.authentication.models import LocationAccessRevision, User
from .cart import BUYER_ROLES
from .lifecycle import OrderConflict, delivery_handoff_eligible, lock_checkout, lock_reservations, payment_holds
from .models import Order, OrderRiderLocation


LOCATION_WINDOW = timedelta(seconds=30)
MAX_FUTURE_SKEW = timedelta(seconds=5)


class TrackingConflict(APIException):
    status_code = 409
    default_code = 'tracking_unavailable'
    default_detail = {'code': 'tracking_unavailable', 'detail': 'Tracking is unavailable for this delivery.'}


def clear_order_location(order):
    """Delete only the current sample while the order is locked by the caller."""
    OrderRiderLocation.objects.filter(order=order).delete()


def _eligible_accounts(checkout):
    order = checkout.order
    if (
        order.tracking_assignment is None
        or order.delivery_partner_id is None
        or order.fulfillment_type != Order.FulfillmentType.DELIVERY
        or order.status != Order.Status.OUT_FOR_DELIVERY
        or order.delivered_at
        or payment_holds(order, checkout.attempts, checkout.linked_orders)[0]
    ):
        return None
    try:
        lock_reservations([order])
    except OrderConflict:
        return None

    ids = [order.customer_id, order.delivery_partner_id]
    users = {
        user.pk: user for user in User.objects.select_for_update(no_key=True).filter(pk__in=ids).order_by('pk')
    }
    customer = users[order.customer_id]
    rider = users[order.delivery_partner_id]
    order.delivery_partner = rider
    if not customer.is_active or customer.role not in BUYER_ROLES or not delivery_handoff_eligible(order, rider):
        return None

    revisions = {revision.user_id: revision for revision in LocationAccessRevision.objects.filter(user_id__in=ids)}
    return revisions.get(customer.pk), revisions.get(rider.pk)


def _generation(revision):
    return revision.generation if revision else 0


def _context(order, revisions):
    customer, rider = map(_generation, revisions)
    value = f'{order.pk}:{order.delivery_partner_id}:{order.tracking_assignment}:{customer}:{rider}'
    return Signer(salt='orders.rider-tracking.v1').signature(value)


def _matches_assignment(sample, order, revisions):
    return (
        sample.assignment == order.tracking_assignment
        and (sample.customer_revision, sample.rider_revision) == tuple(map(_generation, revisions))
    )


def _expires_at(sampled_at, received_at):
    return min(sampled_at, received_at) + LOCATION_WINDOW


def _rider_checkout(order_id, rider_id):
    # Scope first so foreign identifiers cannot acquire order or payment locks.
    if not Order.objects.filter(pk=order_id, delivery_partner_id=rider_id).exists():
        raise NotFound('Order not found.')
    checkout = lock_checkout(order_id)
    if checkout.order.delivery_partner_id != rider_id:
        raise NotFound('Order not found.')
    return checkout


@transaction.atomic
def rider_tracking_context(order_id, rider_id):
    try:
        checkout = _rider_checkout(order_id, rider_id)
        revisions = _eligible_accounts(checkout)
    except (NotFound, OrderConflict):
        return None
    return _context(checkout.order, revisions) if revisions is not None else None


def authorize_rider_update(order_id, rider_id, context):
    """Revalidate the current relationship while the caller holds the write transaction open."""
    checkout = _rider_checkout(order_id, rider_id)
    revisions = _eligible_accounts(checkout)
    if revisions is None or not constant_time_compare(context, _context(checkout.order, revisions)):
        raise TrackingConflict()
    return checkout.order, revisions


@transaction.atomic
def store_rider_sample(order_id, rider_id, *, tracking_context, latitude, longitude, sampled_at, source):
    order, revisions = authorize_rider_update(order_id, rider_id, tracking_context)
    sample = OrderRiderLocation.objects.filter(order=order).first()
    now = timezone.now()
    earliest = max([order.picked_up_at, *(revision.changed_at for revision in revisions if revision)])
    if sampled_at < earliest or sampled_at > now + MAX_FUTURE_SKEW or _expires_at(sampled_at, now) <= now:
        raise ValidationError({'sampled_at': 'Sample time is outside the allowed tracking window.'})
    if sample and _matches_assignment(sample, order, revisions) and sampled_at <= sample.sampled_at:
        raise TrackingConflict()

    sample = sample or OrderRiderLocation(order=order)
    sample.assignment = order.tracking_assignment
    sample.customer_revision, sample.rider_revision = map(_generation, revisions)
    sample.latitude = latitude
    sample.longitude = longitude
    sample.sampled_at = sampled_at
    sample.received_at = now
    sample.source = source
    sample.save()
    return now


def metadata_tracking_state(order):
    if order.status in {Order.Status.DELIVERED, Order.Status.CANCELLED} or order.delivered_at:
        return 'ended'
    return 'inactive'


@transaction.atomic
def read_customer_location(order_id, customer_id):
    if not Order.objects.filter(pk=order_id, customer_id=customer_id).exists():
        raise NotFound('Order not found.')
    checkout = lock_checkout(order_id)
    order = checkout.order
    if order.customer_id != customer_id:
        raise NotFound('Order not found.')
    revisions = _eligible_accounts(checkout)
    if revisions is None:
        return order, metadata_tracking_state(order), None, timezone.now()

    sample = OrderRiderLocation.objects.filter(order=order).first()
    now = timezone.now()
    if not sample or not _matches_assignment(sample, order, revisions):
        return order, 'unavailable', None, now

    expires_at = _expires_at(sample.sampled_at, sample.received_at)
    if expires_at <= now:
        return order, 'stale', None, now

    return order, 'live', {
        'latitude': str(sample.latitude),
        'longitude': str(sample.longitude),
        'sampled_at': sample.sampled_at.isoformat(),
        'received_at': sample.received_at.isoformat(),
        'expires_at': expires_at.isoformat(),
        'source': sample.source,
    }, now
