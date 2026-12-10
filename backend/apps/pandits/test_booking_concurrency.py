from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Event, local
from time import monotonic
from unittest import skipUnless
from unittest.mock import patch
from uuid import uuid4

from django.db import connection
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.models import User
from apps.orders.test_payment_settlement_concurrency import TIMEOUT, _new_db_session

from . import booking_lifecycle as lifecycle
from .models import BookingMessage, PanditBooking, PanditProfile


@skipUnless(connection.vendor == 'postgresql', 'Requires independent PostgreSQL row locks')
class BookingPostgresTests(TransactionTestCase):
    def setUp(self):
        self.customer = self.user('booking-customer')
        self.other_customer = self.user('booking-other-customer')
        self.pandit = self.user('booking-pandit', User.Role.PANDIT)
        self.other_pandit = self.user('booking-other-pandit', User.Role.PANDIT)
        self.operator = User.objects.create_superuser(
            username='booking-operator', email='booking-operator@example.invalid',
        )
        self.profile = self.profile_for(self.pandit)
        self.other_profile = self.profile_for(self.other_pandit)
        self.day = timezone.localdate() + timedelta(days=4)

    def user(self, name, role=User.Role.CUSTOMER):
        return User.objects.create_user(username=name, email=f'{name}@example.invalid', role=role, city='Damak')

    def profile_for(self, user):
        return PanditProfile.objects.create(user=user, display_name=user.username, city='Damak', is_verified=True)

    def request(self, actor, route, pk=None, data=None, **headers):
        client = APIClient()
        client.force_authenticate(actor)
        return client.post(
            reverse(f'pandits:{route}', args=[] if pk is None else [pk]), data or {}, format='json', **headers,
        )

    def appointment(self, buyer=None, profile=None, start='09:00', end='10:00'):
        response = self.request(
            buyer or self.customer, 'booking-list-create',
            data={
                'pandit': (profile or self.profile).pk,
                'preferred_date_ad': self.day.isoformat(), 'start_time': start, 'end_time': end,
            },
            HTTP_IDEMPOTENCY_KEY=str(uuid4()),
        )
        self.assertEqual(response.status_code, 201, response.data)
        return PanditBooking.objects.get(pk=response.data['id'])

    def act(self, booking, actor, action, data=None):
        return self.request(actor, f'booking-{action}', booking.pk, data)

    def accept(self, booking, actor=None):
        return self.act(booking, actor or self.pandit, 'propose')

    def confirmed(self):
        booking = self.appointment()
        self.assertEqual(self.accept(booking).status_code, 200)
        self.assertEqual(self.act(booking, self.customer, 'confirm').status_code, 200)
        booking.refresh_from_db()
        return booking

    def toggle_off(self):
        client = APIClient()
        client.force_authenticate(self.pandit)
        return client.patch(reverse('pandits:pandit-my-profile'), {'is_available': False}, format='json')

    def race(self, first, second, *, pause_at='_lock_profile', before_release=None, expect_wait=True):
        holding, contender_started, release = Event(), Event(), Event()
        worker = local()
        pids = {}
        original = getattr(lifecycle, pause_at)

        def pause(*args, **kwargs):
            result = original(*args, **kwargs)
            if getattr(worker, 'first', False) and not holding.is_set():
                holding.set()
                if not release.wait(TIMEOUT):
                    raise RuntimeError('Timed out while pausing an application operation.')
            return result

        def invoke(pid, callback, is_first):
            worker.first = is_first
            pids[is_first] = pid
            if not is_first:
                contender_started.set()
            return callback()

        with patch.object(lifecycle, pause_at, pause), ThreadPoolExecutor(max_workers=2) as pool:
            left = pool.submit(_new_db_session, lambda pid: invoke(pid, first, True))
            try:
                self.assertTrue(holding.wait(TIMEOUT))
                right = pool.submit(_new_db_session, lambda pid: invoke(pid, second, False))
                self.assertTrue(contender_started.wait(TIMEOUT))
                self.assertNotEqual(pids[True], pids[False])
                if expect_wait:
                    limit = monotonic() + TIMEOUT
                    while monotonic() < limit:
                        with connection.cursor() as cursor:
                            cursor.execute('SELECT pg_blocking_pids(%s)', [pids[False]])
                            if pids[True] in cursor.fetchone()[0]:
                                break
                        Event().wait(0.02)
                    else:
                        self.fail('The contender did not wait on the first application operation.')
                else:
                    right.result(TIMEOUT)
                if before_release:
                    before_release()
            finally:
                release.set()
            return left.result(TIMEOUT), right.result(TIMEOUT)

    def assert_conflict(self, response, code):
        self.assertEqual(response.status_code, 409, response.data)
        self.assertEqual(response.data['code'], code)

    def test_overlap_loser_retains_requested_status_in_both_orders(self):
        for reverse_order in (False, True):
            with self.subTest(reverse_order=reverse_order):
                first = self.appointment()
                second = self.appointment(self.other_customer, start='09:30', end='10:30')
                if reverse_order:
                    first, second = second, first
                winner, loser = self.race(lambda: self.accept(first), lambda: self.accept(second))
                self.assertEqual(winner.data['lifecycle_state'], 'accepted')
                self.assert_conflict(loser, 'booking_overlap')
                second.refresh_from_db()
                self.assertEqual(second.status, PanditBooking.Status.REQUESTED)
                self.assertIsNone(second.accepted_at)
                PanditBooking.objects.filter(pk__in=[first.pk, second.pk]).delete()

    def test_adjacent_reservations_both_commit(self):
        first = self.appointment()
        second = self.appointment(self.other_customer, start='10:00', end='11:00')
        left, right = self.race(lambda: self.accept(first), lambda: self.accept(second))
        self.assertEqual((left.status_code, right.status_code), (200, 200))
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(first.scheduled_end_at, second.scheduled_start_at)
        self.assertIsNotNone(first.accepted_at)
        self.assertIsNotNone(second.accepted_at)

    def test_independent_pandits_commit_without_waiting(self):
        first = self.appointment()
        second = self.appointment(self.other_customer, profile=self.other_profile)
        left, right = self.race(
            lambda: self.accept(first), lambda: self.accept(second, self.other_pandit), expect_wait=False,
        )
        self.assertEqual((left.status_code, right.status_code), (200, 200))

    def test_availability_toggle_first_blocks_acceptance(self):
        booking = self.appointment()
        toggled, accepted = self.race(self.toggle_off, lambda: self.accept(booking))
        self.assertEqual(toggled.status_code, 200)
        self.assert_conflict(accepted, 'booking_transition_unavailable')
        booking.refresh_from_db()
        self.assertEqual(booking.status, PanditBooking.Status.REQUESTED)

    def test_acceptance_first_keeps_reservation_when_availability_switches_off(self):
        booking = self.appointment()
        accepted, toggled = self.race(lambda: self.accept(booking), self.toggle_off)
        self.assertEqual((accepted.status_code, toggled.status_code), (200, 200))
        booking.refresh_from_db()
        self.profile.refresh_from_db()
        self.assertFalse(self.profile.is_available)
        self.assertIsNotNone(booking.hold_expires_at)
        self.assertEqual(self.act(booking, self.customer, 'confirm').status_code, 200)

    def test_waiting_confirmation_evaluates_expiry_after_acquiring_locks(self):
        booking, competing = self.appointment(), self.appointment(self.other_customer)
        self.assertEqual(self.accept(booking).status_code, 200)
        booking.refresh_from_db()
        clock = [booking.hold_expires_at - timedelta(microseconds=1)]
        with patch.object(lifecycle.timezone, 'now', side_effect=lambda: clock[0]):
            accepted, confirmation = self.race(
                lambda: self.accept(competing),
                lambda: self.act(booking, self.customer, 'confirm'),
                before_release=lambda: clock.__setitem__(0, booking.hold_expires_at),
            )
        self.assertEqual(accepted.data['lifecycle_state'], 'accepted')
        self.assert_conflict(confirmation, 'booking_hold_expired')
        booking.refresh_from_db()
        self.assertIsNone(booking.customer_confirmed_at)

    def test_confirmation_first_keeps_slot_past_deadline(self):
        booking, competing = self.appointment(), self.appointment(self.other_customer)
        self.assertEqual(self.accept(booking).status_code, 200)
        booking.refresh_from_db()
        clock = [booking.hold_expires_at - timedelta(microseconds=1)]
        with patch.object(lifecycle.timezone, 'now', side_effect=lambda: clock[0]):
            confirmation, accepted = self.race(
                lambda: self.act(booking, self.customer, 'confirm'),
                lambda: self.accept(competing),
                pause_at='_save_transition',
                before_release=lambda: clock.__setitem__(0, booking.hold_expires_at),
            )
        self.assertEqual(confirmation.status_code, 200)
        self.assert_conflict(accepted, 'booking_overlap')
        booking.refresh_from_db()
        self.assertEqual(booking.status, PanditBooking.Status.CONFIRMED)
        self.assertLess(booking.customer_confirmed_at, booking.hold_expires_at)

    def test_cancellation_before_confirmation_releases_and_disallows_confirmation(self):
        booking = self.appointment()
        self.assertEqual(self.accept(booking).status_code, 200)
        cancelled, confirmed = self.race(
            lambda: self.act(booking, self.pandit, 'cancel'),
            lambda: self.act(booking, self.customer, 'confirm'),
        )
        self.assertEqual(cancelled.status_code, 200)
        self.assert_conflict(confirmed, 'booking_transition_unavailable')
        booking.refresh_from_db()
        self.assertIsNone(booking.customer_confirmed_at)
        self.assertEqual(self.accept(self.appointment()).status_code, 200)

    def test_confirmation_before_cancellation_preserves_confirmation_evidence(self):
        booking = self.appointment()
        self.assertEqual(self.accept(booking).status_code, 200)
        confirmed, cancelled = self.race(
            lambda: self.act(booking, self.customer, 'confirm'),
            lambda: self.act(booking, self.pandit, 'cancel'),
        )
        self.assertEqual((confirmed.status_code, cancelled.status_code), (200, 200))
        booking.refresh_from_db()
        self.assertEqual(booking.status, PanditBooking.Status.CANCELLED)
        self.assertIsNotNone(booking.customer_confirmed_at)
        self.assertFalse(booking.is_paid)
        self.assertEqual(self.accept(self.appointment()).status_code, 200)

    def test_duplicate_declaration_and_acknowledgement_are_passive(self):
        booking = self.confirmed()
        with patch.object(lifecycle.timezone, 'now', return_value=booking.scheduled_end_at):
            first, second = self.race(
                lambda: self.act(booking, self.pandit, 'complete'),
                lambda: self.act(booking, self.pandit, 'complete'),
            )
            self.assertEqual((first.status_code, second.status_code), (200, 200))
            self.assertEqual(first.data['service_declared_at'], second.data['service_declared_at'])
            self.assertIsNone(second.data['completed_at'])
            self.assertEqual(second.data['lifecycle_state'], 'awaiting_acknowledgement')
            summary = lifecycle.booking_value_summary(PanditBooking.objects.all())
            self.assertEqual(summary['completed_booking_value'], '0.00')
            self.assertIsNone(summary['verified_collections'])
            first, second = self.race(
                lambda: self.act(booking, self.customer, 'acknowledge'),
                lambda: self.act(booking, self.customer, 'acknowledge'),
            )
        self.assertEqual((first.status_code, second.status_code), (200, 200))
        self.assertEqual(first.data['completed_at'], second.data['completed_at'])
        self.assertIsNone(second.data['actual_payouts'])
        booking.refresh_from_db()
        self.assertFalse(booking.is_paid)

    def test_hold_and_release_are_serialized_in_both_orders(self):
        for hold_first in (True, False):
            with self.subTest(hold_first=hold_first):
                booking = self.appointment()
                self.assertEqual(self.accept(booking).status_code, 200)

                def place_hold():
                    lifecycle.place_review_hold(self.operator.pk, booking.pk, lambda _: None)

                def cancel():
                    return self.act(booking, self.customer, 'cancel')

                if hold_first:
                    _, cancelled = self.race(place_hold, cancel)
                    self.assert_conflict(cancelled, 'booking_review_required')
                    self.assert_conflict(self.accept(self.appointment()), 'booking_overlap')
                else:
                    cancelled, _ = self.race(cancel, place_hold)
                    self.assertEqual(cancelled.status_code, 200)
                    self.assertEqual(self.accept(self.appointment()).status_code, 200)
                booking.refresh_from_db()
                self.assertIsNotNone(booking.review_required_at)
                self.assertEqual(booking.status, PanditBooking.Status.CONSULTED if hold_first else PanditBooking.Status.CANCELLED)
                PanditBooking.objects.all().delete()

    def test_failed_note_and_review_audit_roll_back_booking_and_price(self):
        booking = self.appointment()
        start_at, fee = booking.scheduled_start_at, booking.quoted_fee

        def fail(*_args, **_kwargs):
            raise RuntimeError('Synthetic post-save failure')

        with patch.object(BookingMessage.objects, 'create', side_effect=fail):
            with self.assertRaisesMessage(RuntimeError, 'Synthetic post-save failure'):
                self.act(booking, self.pandit, 'propose', {'message': 'Audit note', 'quoted_fee': '9000.00'})
        booking.refresh_from_db()
        self.assertIsNone(booking.accepted_at)
        self.assertIsNone(booking.hold_expires_at)
        self.assertEqual(booking.status, PanditBooking.Status.REQUESTED)
        self.assertEqual(booking.quoted_fee, fee)
        self.assertEqual(booking.scheduled_start_at, start_at)
        self.assertFalse(BookingMessage.objects.filter(booking=booking).exists())
        self.assertEqual(self.accept(booking).status_code, 200)
        with self.assertRaisesMessage(RuntimeError, 'Synthetic post-save failure'):
            lifecycle.place_review_hold(self.operator.pk, booking.pk, fail)
        booking.refresh_from_db()
        self.assertIsNone(booking.review_required_at)
        self.assertEqual(self.act(booking, self.customer, 'cancel').status_code, 200)
