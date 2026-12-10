from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Event, local
from time import monotonic
from unittest import skipUnless
from unittest.mock import patch

from django.db import connection
from django.db.migrations.exceptions import IrreversibleError
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.recorder import MigrationRecorder
from django.test import TransactionTestCase
from django.utils import timezone

from apps.authentication.models import DeliveryPartnerProfile, LocationAccessRevision
from . import tracking, views
from .models import Order, OrderRiderLocation
from .test_payment_settlement_concurrency import ORDERS_CHECKOUT, TIMEOUT, _new_db_session
from .test_rider_tracking import TrackingFixtures


@skipUnless(connection.vendor == 'postgresql', 'Requires independent PostgreSQL row locks')
class RiderTrackingConcurrencyTests(TrackingFixtures, TransactionTestCase):
    def race(self, first, second, model, method, *, should_block=True):
        """Pause the first application operation while its database locks are still held."""
        holding, started, release = Event(), Event(), Event()
        context = local()
        pids = {}
        original = getattr(model, method)

        def hold_after_operation(*args, **kwargs):
            result = original(*args, **kwargs)
            if getattr(context, 'first', False) and not holding.is_set():
                holding.set()
                if not release.wait(TIMEOUT):
                    raise TimeoutError('Timed out releasing the first application operation.')
            return result

        def run(pid, callback, is_first):
            context.first = is_first
            pids[is_first] = pid
            if not is_first:
                started.set()
            return callback()

        with patch.object(model, method, hold_after_operation), ThreadPoolExecutor(max_workers=2) as pool:
            left = pool.submit(_new_db_session, lambda pid: run(pid, first, True))
            try:
                self.assertTrue(holding.wait(TIMEOUT))
                right = pool.submit(_new_db_session, lambda pid: run(pid, second, False))
                self.assertTrue(started.wait(TIMEOUT))
                self.assertNotEqual(pids[True], pids[False])
                if should_block:
                    deadline = monotonic() + TIMEOUT
                    while monotonic() < deadline:
                        with connection.cursor() as cursor:
                            cursor.execute('SELECT pg_blocking_pids(%s)', [pids[False]])
                            if pids[True] in cursor.fetchone()[0]:
                                break
                        Event().wait(0.02)
                    else:
                        self.fail('The independent contender did not wait on the first application operation.')
                else:
                    self.assertIsNotNone(right.result(TIMEOUT))
            finally:
                release.set()
            return left.result(TIMEOUT), right.result(TIMEOUT)

    def test_sample_then_completion_clears_sample_without_affecting_second_delivery(self):
        order, context = self.in_transit()
        other, other_context = self.in_transit(order=self.order(buyer=self.other_buyer))
        self.assertEqual(self.sample(other, other_context, latitude=20).status_code, 200)
        first, second = self.race(
            lambda: self.sample(order, context), lambda: self.complete(order), OrderRiderLocation, 'save',
        )
        self.assertEqual((first.status_code, second.status_code), (200, 200))
        self.assertEqual(self.track(order).data['tracking_state'], 'ended')
        self.assertFalse(OrderRiderLocation.objects.filter(order=order).exists())
        self.assertEqual(self.track(other, self.other_buyer).data['location']['latitude'], '20.000000')

    def test_completion_first_rejects_waiting_sample_and_read(self):
        for read in (False, True):
            with self.subTest(read=read):
                order, context = self.in_transit()
                self.assertEqual(self.sample(order, context).status_code, 200)
                contender = (lambda: self.track(order)) if read else (lambda: self.sample(order, context))
                first, second = self.race(lambda: self.complete(order), contender, Order, 'save')
                self.assertEqual(first.status_code, 200)
                self.assertEqual(second.status_code, 200 if read else 409)
                self.assertNotIn('location', second.data)
                if read:
                    self.assertEqual(second.data['status'], 'delivered')
                    self.assertEqual(second.data['tracking_state'], 'ended')
                self.assertFalse(OrderRiderLocation.objects.filter(order=order).exists())

    def test_read_authorized_before_completion_is_coherent(self):
        order, context = self.in_transit()
        self.assertEqual(self.sample(order, context).status_code, 200)
        read, complete = self.race(
            lambda: self.track(order), lambda: self.complete(order), views, 'read_customer_location',
        )
        self.assertEqual((read.status_code, complete.status_code), (200, 200))
        self.assertEqual(read.data['status'], 'out_for_delivery')
        self.assertEqual(read.data['tracking_state'], 'live')
        self.assertEqual(self.track(order).data['tracking_state'], 'ended')

    def test_cancellation_first_denies_unassigned_update_without_object_lock(self):
        order = self.order(stage=Order.Status.PLACED)
        cancelled, denied = self.race(
            lambda: self.request(self.buyer, 'post', 'orders:order-cancel', order),
            lambda: self.sample(order, 'A' * 43), Order, 'save', should_block=False,
        )
        self.assertEqual((cancelled.status_code, denied.status_code), (200, 404))
        self.assertEqual(self.track(order).data['tracking_state'], 'ended')
        self.assertFalse(OrderRiderLocation.objects.filter(order=order).exists())

    def test_active_order_sample_does_not_enable_cancellation(self):
        order, context = self.in_transit()
        first, second = self.race(
            lambda: self.sample(order, context),
            lambda: self.request(self.buyer, 'post', 'orders:order-cancel', order),
            OrderRiderLocation, 'save',
        )
        self.assertEqual((first.status_code, second.status_code), (200, 400))
        self.assertEqual(self.track(order).data['tracking_state'], 'live')

    def test_packed_reassignment_revokes_waiting_write_and_old_generation(self):
        order = self.order()
        self.assertEqual(self.assign(order, self.rider).status_code, 200)
        order.refresh_from_db()
        old_assignment = order.tracking_assignment
        # Packed jobs never issue a context. Use the old generation to exercise the replay guard.
        obsolete = tracking._context(order, (None, None))
        reassigned, denied = self.race(
            lambda: self.assign(order, self.replacement), lambda: self.sample(order, obsolete), Order, 'save',
        )
        self.assertEqual((reassigned.status_code, denied.status_code), (200, 404))
        self.assertEqual(self.assign(order, self.rider).status_code, 200)
        order.refresh_from_db()
        self.assertNotEqual(order.tracking_assignment, old_assignment)
        pickup = self.pickup(order, self.rider)
        self.assertEqual(pickup.status_code, 200)
        self.assertEqual(self.sample(order, obsolete).status_code, 409)
        self.assertEqual(self.sample(order, pickup.data['tracking_context']).status_code, 200)

    def test_pickup_and_reassignment_both_observe_the_locked_order(self):
        for pickup_first in (False, True):
            with self.subTest(pickup_first=pickup_first):
                order = self.order()
                self.assertEqual(self.assign(order, self.rider).status_code, 200)
                pickup = lambda: self.pickup(order, self.rider)
                reassign = lambda: self.assign(order, self.replacement)
                first, second = self.race(
                    pickup if pickup_first else reassign, reassign if pickup_first else pickup, Order, 'save',
                )
                self.assertEqual(first.status_code, 200)
                self.assertEqual(second.status_code, 400 if pickup_first else 403)
                order.refresh_from_db()
                self.assertEqual(order.delivery_partner_id, self.rider.pk if pickup_first else self.replacement.pk)
                self.assertFalse(OrderRiderLocation.objects.filter(order=order).exists())

    def test_concurrent_samples_respect_capture_order_in_both_request_orders(self):
        for newer_first in (False, True):
            with self.subTest(newer_first=newer_first):
                order, context = self.in_transit()
                old = order.picked_up_at
                new = old + timedelta(microseconds=1)

                def submit(capture):
                    return self.sample(order, context, sampled_at=capture.isoformat())

                first, second = self.race(
                    lambda: submit(new if newer_first else old), lambda: submit(old if newer_first else new),
                    OrderRiderLocation, 'save',
                )
                self.assertEqual((first.status_code, second.status_code), (200, 409 if newer_first else 200))
                self.assertEqual(OrderRiderLocation.objects.get(order=order).sampled_at, new)

    def test_deactivation_and_role_change_win_against_waiting_operations(self):
        for rider_revocation in (False, True):
            with self.subTest(rider_revocation=rider_revocation):
                order, context = self.in_transit()
                self.assertEqual(self.sample(order, context).status_code, 200)
                if rider_revocation:
                    changed = self.rider
                    revoke = {'is_active': False}
                    restore = {'is_active': True}
                    contender = lambda: self.sample(order, context)
                else:
                    changed = self.buyer
                    revoke = {'role': 'pandit'}
                    restore = {'role': 'customer'}
                    contender = lambda: self.track(order)
                first, second = self.race(
                    lambda: self.set_account(changed, **revoke), contender,
                    LocationAccessRevision, 'save',
                )
                self.assertEqual((first.status_code, second.status_code), (200, 409 if rider_revocation else 200))
                self.assertNotIn('location', second.data)
                self.assertEqual(self.set_account(changed, **restore).status_code, 200)
                self.assertNotIn('location', self.track(order).data)
                self.assertEqual(self.sample(order, context).status_code, 409)

    def test_active_buyer_read_wins_then_deactivation_revokes(self):
        order, context = self.in_transit()
        self.assertEqual(self.sample(order, context).status_code, 200)
        read, change = self.race(
            lambda: self.track(order), lambda: self.set_account(self.buyer, is_active=False),
            views, 'read_customer_location',
        )
        self.assertEqual((read.status_code, change.status_code), (200, 200))
        self.assertEqual(read.data['tracking_state'], 'live')
        denied = self.track(order)
        self.assertEqual(denied.status_code, 403)
        self.assertNotIn('location', denied.data)

    def test_clear_rolls_back_with_failed_handoff(self):
        order, context = self.in_transit()
        self.assertEqual(self.sample(order, context).status_code, 200)
        previous_sample = OrderRiderLocation.objects.values().get(order=order)
        with patch.object(views, 'create_tracking_event', side_effect=RuntimeError('Synthetic handoff failure.')):
            with self.assertRaisesRegex(RuntimeError, 'Synthetic handoff failure'):
                self.complete(order)
        order.refresh_from_db()
        self.assertEqual(order.status, 'out_for_delivery')
        self.assertEqual(order.items.get().reservation_state, 'reserved')
        self.assertFalse(order.is_paid)
        self.assertEqual(OrderRiderLocation.objects.values().get(order=order), previous_sample)
        self.assertEqual(self.track(order).data['tracking_state'], 'live')


AUTH_PREVIOUS = ('authentication', '0004_alter_user_role')
AUTH_TRACKING = ('authentication', '0005_location_access_revision')
ORDERS_TRACKING = ('orders', '0008_order_rider_location')


@skipUnless(connection.vendor == 'postgresql', 'Verifies PostgreSQL migration history and guarded reversal')
class RiderTrackingMigrationTests(TransactionTestCase):
    def migrate(self, *targets):
        executor = MigrationExecutor(connection)
        executor.migrate(list(targets))
        return executor.loader.project_state(list(targets)).apps

    def tearDown(self):
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())
        super().tearDown()

    def test_history_is_preserved_and_legacy_coordinates_are_never_promoted(self):
        history = self.migrate(ORDERS_CHECKOUT, AUTH_PREVIOUS)
        users = history.get_model('authentication', 'User').objects
        buyer = users.create(username='legacy-customer', email='legacy-customer@example.invalid')
        rider = users.create(username='legacy-rider', role='delivery', email='legacy-rider@example.invalid')
        seller = users.create(username='legacy-seller', role='seller', email='legacy-seller@example.invalid')
        now = timezone.now()
        shop = history.get_model('marketplace', 'Shop').objects.create(owner=seller, name='Legacy fixture shop', city='Damak')
        fleet = history.get_model('authentication', 'DeliveryPartnerProfile').objects.create(
            user=rider, city='Damak', current_lat='13.100001', current_lng='24.100001', last_location_updated_at=now,
        )
        orders = history.get_model('orders', 'Order').objects
        common = dict(
            customer=buyer, delivery_partner=rider, shop=shop, total=10, subtotal=10, delivery_otp='1234',
            assigned_at=now - timedelta(minutes=5), picked_up_at=now,
        )
        active = orders.create(status='out_for_delivery', **common)
        terminal = orders.create(status='delivered', delivered_at=now, **common)
        frozen = history.get_model('orders', 'OrderTrackingEvent').objects.create(
            order=terminal, event_type='location_update', description='Legacy fixture checkpoint',
            latitude='15.200001', longitude='26.200001',
        )
        for target in ((ORDERS_TRACKING, AUTH_TRACKING), (ORDERS_CHECKOUT, AUTH_PREVIOUS), (ORDERS_TRACKING, AUTH_TRACKING)):
            fresh = self.migrate(*target)
            self.assertEqual(
                str(fresh.get_model('authentication', 'DeliveryPartnerProfile').objects.get(pk=fleet.pk).current_lat),
                '13.100001',
            )
            self.assertEqual(
                str(fresh.get_model('orders', 'OrderTrackingEvent').objects.get(pk=frozen.pk).longitude),
                '26.200001',
            )
            if target[0] == ORDERS_TRACKING:
                new_orders = fresh.get_model('orders', 'Order').objects
                self.assertIsNotNone(new_orders.get(pk=active.pk).tracking_assignment)
                self.assertIsNone(new_orders.get(pk=terminal.pk).tracking_assignment)
                self.assertFalse(OrderRiderLocation.objects.exists())
        order = Order.objects.get(pk=active.pk)
        OrderRiderLocation.objects.create(
            order=order, assignment=order.tracking_assignment, customer_revision=0, rider_revision=0,
            latitude='17.300001', longitude='28.300001', sampled_at=now, received_at=now, source='device',
        )
        with self.assertRaises(IrreversibleError):
            self.migrate(ORDERS_CHECKOUT)
        self.assertIn(ORDERS_TRACKING, MigrationRecorder(connection).applied_migrations())
        self.assertEqual(OrderRiderLocation.objects.count(), 1)
        OrderRiderLocation.objects.all().delete()
        LocationAccessRevision.objects.create(user_id=rider.pk, changed_at=now)
        with self.assertRaises(IrreversibleError):
            self.migrate(ORDERS_CHECKOUT, AUTH_PREVIOUS)
        self.assertIn(AUTH_TRACKING, MigrationRecorder(connection).applied_migrations())
        self.assertEqual(LocationAccessRevision.objects.count(), 1)
        historical_event = history.get_model('orders', 'OrderTrackingEvent').objects.get(pk=frozen.pk)
        self.assertEqual(historical_event.description, 'Legacy fixture checkpoint')
        self.assertEqual(DeliveryPartnerProfile.objects.get(pk=fleet.pk).last_location_updated_at, now)
