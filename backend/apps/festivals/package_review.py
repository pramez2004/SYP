"""Short-lived, authenticated limits for an explicit Planner Cart action."""

import json
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core import signing
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework.exceptions import APIException, ParseError, ValidationError
from rest_framework.parsers import JSONParser

from apps.orders.cart import cart_items, cart_revision, lock_cart_products, revision_identity
from apps.orders.models import CartState

from .models import TrackedCelebration
from .readiness import MAX_PRODUCT_ID, package_quantities, positive_integer
from .serializers import ReadinessConflict, check_readiness_version


REVIEW_SALT = 'festivals.package-review.v1'
LIFETIME = timedelta(minutes=5)


class PreconditionRequired(APIException):
    status_code = 428

    def __init__(self, code='review_required'):
        super().__init__({'code': code, 'detail': 'A current review is required.'})


def invalid_request():
    return ValidationError({'code': 'invalid_request', 'detail': 'Check the supplied review fields.'})


class ReviewParser(JSONParser):
    """DRF normally accepts the last value of a repeated JSON key."""

    def parse(self, stream, media_type=None, parser_context=None):
        def unique(pairs):
            result = dict(pairs)
            if len(result) != len(pairs):
                raise ValueError
            return result

        try:
            return json.load(stream, object_pairs_hook=unique)
        except (ValueError, RecursionError):
            raise ParseError({'code': 'invalid_request', 'detail': 'Supply one valid review object.'}) from None


def review_fields(body, *, importing):
    required = {'readiness_version', 'cart_revision'}
    if importing:
        required.add('review_proof')
    if not isinstance(body, dict) or body.keys() - required:
        raise invalid_request()
    if required - body.keys():
        raise PreconditionRequired()
    try:
        version = positive_integer(body['readiness_version'], MAX_PRODUCT_ID)
        revision_identity(body['cart_revision'])
    except (ValidationError, ValueError):
        raise invalid_request() from None
    proof = body.get('review_proof')
    if importing and (not isinstance(proof, str) or not proof.isascii() or not 1 <= len(proof) <= 8192):
        raise invalid_request()
    return version, body['cart_revision'], proof


def locked_cart(user):
    # Cart GET initializes state. Never initialize it during a rejected mutation.
    cart = CartState.objects.select_for_update().filter(customer=user).first()
    if cart is None:
        raise ReadinessConflict('cart_changed', 'Refresh the Cart before reviewing the package.')
    return cart


def _commitment(purpose, values):
    # A signed payload is readable. Keep seller IDs and unpublished metadata out of it.
    return salted_hmac(
        f'{REVIEW_SALT}.{purpose}', json.dumps(values, separators=(',', ':')), algorithm='sha256',
    ).hexdigest()


def _line(product, pid, target, previous, sellers):
    available = bool(
        product and product.is_available and product.shop.is_active and product.shop.is_verified
        and product.shop.owner_id in sellers
    )
    covered = min(product.stock, target) if available else 0
    line = {
        'product_id': pid, 'requested_quantity': target, 'previous_quantity': previous,
        'available': available, 'covered_quantity': covered, 'added_quantity': max(0, covered - previous),
    }
    if available:
        # A display reference distinguishes namesakes without revealing the account ID.
        # Only the full authoritative relationship below is used for validation.
        code = _commitment('display', [product.shop_id, product.shop.owner_id])[:12].upper()
        line.update(
            merchant_reference=f'{code[:4]}-{code[4:8]}-{code[8:]}',
            name=product.name_en, name_ne=product.name_ne, shop_id=product.shop_id,
            shop_name=product.shop.name, shop_city=product.shop.city,
        )
    return line


class PackageReview:
    """Lock the target set under the Cart lock, then validate the locked plan."""

    @staticmethod
    def _targets(plan, version):
        check_readiness_version(plan, version)
        try:
            targets = package_quantities(plan.planned_items, strict=True)
        except ValueError:
            raise invalid_request() from None
        if not targets:
            raise invalid_request()

        return targets

    def __init__(self, plan, cart, version, revision):
        targets = self._targets(plan, version)
        rows = cart_items(plan.user_id)
        # One sorted union, never another product lock after the first shop lock.
        self.products = lock_cart_products(set(rows.values_list('product_id', flat=True)) | targets.keys())
        owner_ids = {
            self.products[pid].shop.owner_id for pid in targets if pid in self.products
        } - {plan.user_id}
        user = get_user_model()
        # User.save takes the same lock for suspension and role changes.
        sellers = set(
            user.objects.select_for_update(no_key=True).filter(
                pk__in=owner_ids, is_active=True, role=user.Role.SELLER,
            ).order_by('pk').values_list('pk', flat=True)
        )
        # A seller may also be a buyer. Festival edits lock user before plan.
        # Holding a plan while waiting for products could close a cycle through
        # another buyer's product and seller locks. Recheck our initial read last.
        plan = get_object_or_404(
            TrackedCelebration.objects.select_for_update(), pk=plan.pk, user_id=plan.user_id,
        )
        if list(self._targets(plan, version).items()) != list(targets.items()):
            raise ReadinessConflict('readiness_version_changed', 'Review the saved package again.')
        current = list(rows.order_by('pk'))
        self.revision = cart_revision(cart, current)
        self.items = {item.product_id: item for item in current}
        self.lines = [
            _line(self.products.get(pid), pid, target, self.items[pid].quantity if pid in self.items else 0, sellers)
            for pid, target in targets.items()
        ]
        self.plan = plan
        self.expected = revision
        self.scope = _commitment('scope', [plan.user_id, plan.pk, version, revision, list(targets.items())])
        self.merchants = _commitment('merchants', [
            [pid, self.products[pid].shop_id, self.products[pid].shop.owner_id] if pid in self.products else [pid]
            for pid in targets
        ])
        self.offers = _commitment('offers', [
            [line.get(key) for key in ('available', 'name', 'name_ne', 'shop_name', 'shop_city', 'merchant_reference')]
            for line in self.lines
        ])
        self.coverage = [line['covered_quantity'] for line in self.lines]

    def _check_cart(self):
        if self.expected != self.revision:
            raise ReadinessConflict('cart_changed', 'Review the current Cart.')

    def issue(self):
        self._check_cart()
        return {
            'tracked_celebration_id': self.plan.pk,
            'readiness_version': self.plan.readiness_version,
            'cart_revision': self.revision,
            'lines': self.lines,
            'expires_at': timezone.now() + LIFETIME,
            'review_proof': signing.dumps(
                [self.scope, self.merchants, self.offers, self.coverage], salt=REVIEW_SALT,
            ),
        }

    def verify(self, proof):
        # Check age after lock waits. A proof authorizes ceilings, never a durable single use.
        invalid = ReadinessConflict('review_invalid', 'Review this saved package again.')
        try:
            scope, merchants, offers, ceilings = signing.loads(proof, salt=REVIEW_SALT, max_age=LIFETIME)
        except signing.SignatureExpired:
            raise ReadinessConflict('review_expired', 'Review this saved package again.') from None
        except signing.BadSignature:
            raise invalid from None
        if not constant_time_compare(scope, self.scope):
            raise invalid
        if not constant_time_compare(merchants, self.merchants):
            raise ReadinessConflict('merchant_changed', 'Review the current shops before adding items.')
        if not constant_time_compare(offers, self.offers):
            raise ReadinessConflict('offer_changed', 'Review current product availability and details.')
        self._check_cart()
        # Every successful positive review must retire this Cart revision. If
        # stock fell so far that nothing would be added, ask for a zero review
        # instead of leaving an accepted positive ceiling usable after restock.
        expected_add = any(limit > line['previous_quantity'] for limit, line in zip(ceilings, self.lines, strict=True))
        lost_all = expected_add and not any(line['added_quantity'] for line in self.lines)
        if lost_all or any(now > limit for now, limit in zip(self.coverage, ceilings, strict=True)):
            raise ReadinessConflict('quantity_changed', 'Review the updated quantities.')
