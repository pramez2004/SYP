import base64
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Event, local
from time import monotonic
from unittest import skipUnless
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import IntegrityError, connection, transaction
from django.db.migrations.exceptions import IrreversibleError
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.recorder import MigrationRecorder
from django.db.models.deletion import ProtectedError
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.authentication.models import DeliveryPartnerProfile
from apps.authentication.rate_limits import timestamp_us
from apps.marketplace.models import Category, Product, Shop
from .models import CartItem, CartState, Checkout, Order, OrderItem, OrderTrackingEvent, PaymentReconciliationReceipt, PaymentTransaction
from .payments import generate_esewa_signature
from .test_payment_settlement_concurrency import (
    ORDERS_CHECKOUT, ORDERS_FULFILLMENT, ORDERS_WALLET, TIMEOUT, _new_db_session,
)

ORDERS_TRACKING = ('orders', '0008_order_rider_location')
ORDERS_PIN = ('orders', '0009_delivery_pin_attempts')


@skipUnless(connection.vendor == 'postgresql', 'Requires independent PostgreSQL row locks')
class FulfillmentPostgresTests(TransactionTestCase):
    def setUp(self):
        users = get_user_model().objects
        self.buyer = users.create_user(username='fulfillment-buyer', email='fulfillment-buyer@example.invalid')
        self.seller = users.create_user(username='fulfillment-seller', email='fulfillment-seller@example.invalid', role='seller')
        self.rider = users.create_user(username='fulfillment-rider', email='fulfillment-rider@example.invalid', role='delivery')
        DeliveryPartnerProfile.objects.create(user=self.rider, city='Damak', is_available=True)
        self.shop = Shop.objects.create(owner=self.seller, name='Fulfillment Shop', city='Damak', is_verified=True)
        category = Category.objects.create(name_en='Fulfillment items', slug='fulfillment-items')
        self.product = Product.objects.create(shop=self.shop, category=category, name_en='Fixture item', price=50, stock=10)

    def post(self, actor, route, key=None, data=None):
        client = APIClient(raise_request_exception=False)
        client.force_authenticate(actor)
        payload = data or {}
        headers = {}
        if route == 'cart-checkout':
            review = client.get(reverse('orders:cart-list')).data
            payload = {**payload, 'cart_revision': review['cart_revision']}
            headers['HTTP_IDEMPOTENCY_KEY'] = review['checkout_key']
        return client.post(reverse(f'orders:{route}', args=[] if key is None else [key]), payload, format='json', **headers)

    def checkout(self, method='cod'):
        CartItem.objects.create(user=self.buyer, product=self.product, quantity=2)
        response = self.post(self.buyer, 'cart-checkout', data=self.checkout_data(method))
        self.assertEqual(response.status_code, 201, response.data)
        return Order.objects.get(pk=response.data['orders'][0]['id'])

    def checkout_data(self, method):
        return {'payment_method': method, 'delivery_city': 'Damak', 'delivery_address': 'Fixture address',
                'delivery_phone': '9800000000'}

    def wallet_order(self):
        order = self.checkout('esewa')
        return order, PaymentTransaction.objects.get(orders=order)

    def verify(self, attempt):
        return self.post(self.buyer, 'payment-verify', attempt.transaction_uuid).status_code

    def proof(self, attempt, amount='100.00'):
        return {'transaction_uuid': attempt.transaction_uuid, 'product_code': settings.ESEWA_PRODUCT_CODE,
                'total_amount': amount, 'status': 'COMPLETE', 'ref_id': 'verified-reference'}

    def callback(self, attempt):
        fields = ('transaction_code', 'status', 'total_amount', 'transaction_uuid', 'product_code', 'signed_field_names')
        payload = {
            'transaction_code': 'synthetic-signed-code', 'status': 'COMPLETE',
            'total_amount': str(attempt.amount), 'transaction_uuid': attempt.transaction_uuid,
            'product_code': settings.ESEWA_PRODUCT_CODE, 'signed_field_names': ','.join(fields),
        }
        payload['signature'] = generate_esewa_signature(','.join(
            f'{field}={payload[field]}' for field in fields
        ))
        encoded = base64.b64encode(json.dumps(payload).encode()).decode()
        return APIClient().get(reverse('orders:esewa-callback'), {'data': encoded}).status_code

    def transition(self, order, status):
        return self.post(self.seller, 'order-update-status', order.pk, {'status': status}).status_code

    def cancel(self, order):
        return self.post(self.buyer, 'order-cancel', order.pk).status_code

    def race(self, first, second, *, hold_model=Order):
        """Pause after the first actual write and verify the contender waits on that DB session."""
        holding, started, release = Event(), Event(), Event()
        actor = local()
        pids = {}
        original_save = hold_model.save

        def save(instance, *args, **kwargs):
            result = original_save(instance, *args, **kwargs)
            if getattr(actor, 'first', False) and not holding.is_set():
                holding.set()
                if not release.wait(TIMEOUT):
                    raise RuntimeError('Timed out releasing the first writer.')
            return result

        def start(pid, callback, is_first):
            actor.first = is_first
            pids[is_first] = pid
            if not is_first:
                started.set()
            return callback()

        with patch.object(hold_model, 'save', save), ThreadPoolExecutor(max_workers=2) as pool:
            left = pool.submit(_new_db_session, lambda pid: start(pid, first, True))
            try:
                self.assertTrue(holding.wait(TIMEOUT))
                right = pool.submit(_new_db_session, lambda pid: start(pid, second, False))
                self.assertTrue(started.wait(TIMEOUT))
                self.assertNotEqual(pids[True], pids[False])
                deadline = monotonic() + TIMEOUT
                while monotonic() < deadline:
                    with connection.cursor() as cursor:
                        cursor.execute('SELECT pg_blocking_pids(%s)', [pids[False]])
                        if pids[True] in cursor.fetchone()[0]:
                            break
                    Event().wait(0.02)
                else:
                    self.fail('The independent contender did not wait on the first application write.')
            finally:
                release.set()
            return left.result(TIMEOUT), right.result(TIMEOUT)

    def assert_state(self, order, status, reservation, stock, *, events=None):
        order.refresh_from_db()
        self.product.refresh_from_db()
        self.assertEqual(order.status, status)
        self.assertEqual(order.items.get().reservation_state, reservation)
        self.assertEqual(self.product.stock, stock)
        if events is not None:
            self.assertEqual(list(order.tracking_events.values_list('event_type', flat=True)), events)

    def test_settlement_wins_against_buyer_cancel(self):
        order, attempt = self.wallet_order()
        with patch('apps.orders.payments._http_json_request', return_value=self.proof(attempt)):
            self.assertEqual(self.race(lambda: self.verify(attempt), lambda: self.cancel(order),
                                       hold_model=PaymentTransaction), (200, 409))
        self.assert_state(order, 'placed', 'reserved', 8, events=['placed'])
        self.assertTrue(order.is_paid)
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, 'completed')
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())

    def test_buyer_cancel_wins_against_verified_settlement(self):
        order, attempt = self.wallet_order()
        with patch('apps.orders.payments._http_json_request', return_value=self.proof(attempt)):
            self.assertEqual(self.race(lambda: self.cancel(order), lambda: self.verify(attempt)), (200, 409))
        self.assert_state(order, 'cancelled', 'released', 10, events=['placed', 'cancelled'])
        self.assertFalse(order.is_paid)
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, 'initiated')
        self.assertEqual(PaymentReconciliationReceipt.objects.get(payment=attempt).reason, 'canceled_checkout')

    def test_fulfillment_wins_against_buyer_cancel(self):
        order = self.checkout()
        self.assertEqual(self.race(lambda: self.transition(order, 'confirmed'), lambda: self.cancel(order)), (200, 400))
        self.assert_state(order, 'confirmed', 'reserved', 8, events=['placed', 'confirmed'])

    def test_buyer_cancel_wins_against_fulfillment(self):
        order = self.checkout()
        self.assertEqual(self.race(lambda: self.cancel(order), lambda: self.transition(order, 'confirmed')), (200, 400))
        self.assert_state(order, 'cancelled', 'released', 10, events=['placed', 'cancelled'])

    def test_same_order_cancels_once(self):
        order = self.checkout()
        self.assertEqual(self.race(lambda: self.cancel(order), lambda: self.transition(order, 'cancelled')), (200, 400))
        self.assert_state(order, 'cancelled', 'released', 10, events=['placed', 'cancelled'])

    def test_two_orders_restore_exact_shared_stock(self):
        first, second = self.checkout(), self.checkout()
        self.assertEqual(self.race(lambda: self.cancel(first), lambda: self.cancel(second), hold_model=Product), (200, 200))
        for order in (first, second):
            self.assert_state(order, 'cancelled', 'released', 10, events=['placed', 'cancelled'])

    def test_collection_and_delivery_complete_once(self):
        order = self.checkout()
        self.assertEqual(self.transition(order, 'confirmed'), 200)
        self.assertEqual(self.transition(order, 'packed'), 200)
        self.assertEqual(self.post(self.seller, 'order-assign-rider', order.pk, {'rider_id': self.rider.pk}).status_code, 200)
        self.assertEqual(self.post(self.rider, 'order-rider-pickup', order.pk).status_code, 200)
        order.refresh_from_db()

        def deliver():
            return self.post(self.rider, 'order-rider-deliver', order.pk, {
                'otp': order.delivery_otp, 'cod_collected': True,
            }).status_code

        self.assertEqual(self.race(deliver, deliver), (200, 400))
        self.assert_state(order, 'delivered', 'consumed', 8)
        self.assertTrue(order.is_paid)
        delivery = order.tracking_events.get(event_type='delivered')
        self.assertEqual(delivery.actor_id, self.rider.pk)
        self.assertIn('collection confirmed', delivery.description)

    def prepare_courier_order(self, *, picked_up=True):
        order = self.checkout()
        self.assertEqual(self.transition(order, 'confirmed'), 200)
        self.assertEqual(self.transition(order, 'packed'), 200)
        self.assertEqual(self.post(self.seller, 'order-assign-rider', order.pk, {'rider_id': self.rider.pk}).status_code, 200)
        if picked_up:
            self.assertEqual(self.post(self.rider, 'order-rider-pickup', order.pk).status_code, 200)
        order.refresh_from_db()
        return order

    def post_pin(self, rider, order, pin=None):
        return self.post(rider, 'order-rider-deliver', order.pk, {
            'otp': order.delivery_otp if pin is None else pin, 'cod_collected': True,
        }).status_code

    def test_reassignment_fences_previous_rider_pin_and_retains_order_budget(self):
        order = self.prepare_courier_order(picked_up=False)
        replacement = get_user_model().objects.create_user(
            username='replacement-rider', email='replacement-rider@example.invalid', role='delivery',
        )
        DeliveryPartnerProfile.objects.create(user=replacement, city='Damak', is_available=True)
        synthetic_history = [timestamp_us(timezone.now() - timedelta(minutes=2))]
        Order.objects.filter(pk=order.pk).update(delivery_pin_failures=synthetic_history)

        def reassign():
            return self.post(
                self.seller, 'order-assign-rider', order.pk, {'rider_id': replacement.pk},
            ).status_code

        self.assertEqual(self.race(reassign, lambda: self.post_pin(self.rider, order)), (200, 403))
        order.refresh_from_db()
        self.assertEqual(order.delivery_partner_id, replacement.pk)
        self.assertEqual(order.delivery_pin_failures, synthetic_history)
        self.assertEqual(self.post_pin(replacement, order), 400)  # Pickup still required.
        self.assertEqual(self.post(replacement, 'order-rider-pickup', order.pk).status_code, 200)
        self.assertEqual(self.post_pin(replacement, order), 200)
        self.assert_state(order, 'delivered', 'consumed', 8)

    def test_valid_pin_wins_against_cancellation_after_pickup(self):
        order = self.prepare_courier_order()
        self.assertEqual(self.race(lambda: self.post_pin(self.rider, order), lambda: self.cancel(order)), (200, 400))
        self.assert_state(order, 'delivered', 'consumed', 8)
        self.assertEqual(order.delivery_pin_failures, [])
        self.assertTrue(order.is_paid)
        self.assertEqual(order.tracking_events.filter(event_type='delivered').count(), 1)

    def test_cancellation_wins_against_ineligible_pin_before_assignment(self):
        order = self.checkout()
        self.assertEqual(self.race(lambda: self.cancel(order), lambda: self.post_pin(self.rider, order, '0192')), (200, 403))
        self.assert_state(order, 'cancelled', 'released', 10)
        self.assertEqual(order.delivery_pin_failures, [])
        self.assertFalse(order.is_paid)
        self.assertFalse(order.tracking_events.filter(event_type='delivered').exists())

    def test_valid_pin_handoff_failure_rolls_back_without_charging_the_budget(self):
        order = self.prepare_courier_order()
        past = [timestamp_us(timezone.now() - timedelta(minutes=2))]
        Order.objects.filter(pk=order.pk).update(delivery_pin_failures=past)
        with patch('apps.orders.views.create_tracking_event', side_effect=RuntimeError('synthetic handoff event failure')):
            self.assertEqual(self.post_pin(self.rider, order), 500)
        self.assert_state(order, 'out_for_delivery', 'reserved', 8)
        self.assertEqual(order.delivery_pin_failures, past)
        self.assertFalse(order.is_paid)
        self.assertIsNone(order.delivered_at)
        self.assertFalse(order.tracking_events.filter(event_type='delivered').exists())
        self.assertEqual(self.post_pin(self.rider, order), 200)
        self.assert_state(order, 'delivered', 'consumed', 8)
        self.assertEqual(order.delivery_pin_failures, past)
        self.assertEqual(order.tracking_events.filter(event_type='delivered').count(), 1)

    def test_final_incorrect_pin_wins_against_valid_pin_across_independent_workers(self):
        order = self.prepare_courier_order()
        now = timezone.now()
        past = [timestamp_us(now - timedelta(minutes=minute)) for minute in (8, 6, 4, 2)]
        Order.objects.filter(pk=order.pk).update(delivery_pin_failures=past)

        def deliver(code):
            return self.post(self.rider, 'order-rider-deliver', order.pk, {
                'otp': code, 'cod_collected': True,
            }).status_code

        wrong = '0000' if order.delivery_otp != '0000' else '0001'
        self.assertEqual(self.race(lambda: deliver(wrong), lambda: deliver(order.delivery_otp)), (400, 429))
        self.assert_state(order, 'out_for_delivery', 'reserved', 8)
        self.assertFalse(order.is_paid)
        self.assertEqual(order.delivery_pin_failures[:4], past)
        self.assertEqual(len(order.delivery_pin_failures), 5)
        self.assertFalse(order.tracking_events.filter(event_type='delivered').exists())

    def test_receipt_wins_against_fulfillment(self):
        order, attempt = self.wallet_order()
        with patch('apps.orders.payments._http_json_request', return_value=self.proof(attempt)):
            self.assertEqual(self.verify(attempt), 200)
        with patch('apps.orders.payments._http_json_request', return_value=self.proof(attempt, '90.00')):
            self.assertEqual(self.race(lambda: self.callback(attempt), lambda: self.transition(order, 'confirmed'),
                                       hold_model=PaymentReconciliationReceipt), (409, 409))
        self.assert_state(order, 'placed', 'reserved', 8, events=['placed'])
        self.assertEqual(PaymentReconciliationReceipt.objects.get(payment=attempt).order_snapshot[0]['status'], 'placed')

    def test_fulfillment_wins_then_hold_blocks_progress(self):
        order, attempt = self.wallet_order()
        with patch('apps.orders.payments._http_json_request', return_value=self.proof(attempt)):
            self.assertEqual(self.verify(attempt), 200)
        with patch('apps.orders.payments._http_json_request', return_value=self.proof(attempt, '90.00')):
            self.assertEqual(self.race(lambda: self.transition(order, 'confirmed'), lambda: self.callback(attempt)), (200, 409))
        self.assertEqual(self.transition(order, 'packed'), 409)
        self.assert_state(order, 'confirmed', 'reserved', 8, events=['placed', 'confirmed'])
        self.assertEqual(PaymentReconciliationReceipt.objects.get(payment=attempt).order_snapshot[0]['status'], 'confirmed')

    def test_cancellation_rolls_back_written_reservation_and_stock(self):
        order = self.checkout()
        with patch('apps.orders.views.create_tracking_event', side_effect=RuntimeError('Synthetic write failure')):
            result = _new_db_session(lambda pid: self.cancel(order))
        self.assertEqual(result, 500)
        self.assert_state(order, 'placed', 'reserved', 8, events=['placed'])
        self.assertEqual(self.cancel(order), 200)
        self.assert_state(order, 'cancelled', 'released', 10, events=['placed', 'cancelled'])

    def test_checkout_rolls_back_after_stock_and_reservation_writes(self):
        CartItem.objects.create(user=self.buyer, product=self.product, quantity=2)
        with patch.object(OrderTrackingEvent.objects, 'create', side_effect=RuntimeError('Synthetic write failure')):
            code = _new_db_session(lambda pid: self.post(
                self.buyer, 'cart-checkout', data=self.checkout_data('esewa'),
            ).status_code)
        self.assertEqual(code, 500)
        self.assertFalse(Order.objects.exists())
        self.assertFalse(OrderItem.objects.exists())
        self.assertFalse(PaymentTransaction.objects.exists())
        self.assertFalse(Checkout.objects.exists())
        self.assertEqual(CartItem.objects.get().quantity, 2)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 10)

    def test_khalti_init_runs_after_commit_outside_locks_and_preserves_later_cart(self):
        CartItem.objects.create(user=self.buyer, product=self.product, quantity=2)
        purchase = self.post(self.buyer, 'cart-checkout', data=self.checkout_data('khalti'))
        self.assertEqual(purchase.status_code, 201, purchase.data)
        waiting, release = Event(), Event()

        def provider(url, **kwargs):
            self.assertFalse(connection.in_atomic_block)
            self.assertTrue(connection.get_autocommit())
            self.assertEqual(kwargs['payload']['amount'], 10000)
            waiting.set()
            self.assertTrue(release.wait(TIMEOUT))
            return {'pidx': 'fixture-session', 'payment_url': 'https://test-pay.khalti.com/?pidx=fixture-session',
                    'expires_at': (timezone.now() + timedelta(minutes=10)).isoformat()}

        with patch('apps.orders.payments._http_json_request', side_effect=provider), ThreadPoolExecutor(max_workers=1) as pool:
            request = pool.submit(_new_db_session, lambda pid: self.post(
                self.buyer, 'checkout-initialize', purchase.data['checkout_key'],
            ))
            try:
                self.assertTrue(waiting.wait(TIMEOUT))
                with transaction.atomic():
                    attempt = PaymentTransaction.objects.select_for_update(nowait=True).get()
                    self.assertEqual(attempt.initiation_state, 'dispatching')
                    self.assertEqual(Order.objects.select_for_update(nowait=True).get().status, 'placed')
                    self.assertEqual(OrderItem.objects.select_for_update(nowait=True).get().reservation_state, 'reserved')
                    Product.objects.select_for_update(nowait=True).get(pk=self.product.pk)
                    Shop.objects.select_for_update(nowait=True).get(pk=self.shop.pk)
                    CartState.objects.select_for_update(nowait=True).get(customer=self.buyer)
                client = APIClient()
                client.force_authenticate(self.buyer)
                response = client.post(reverse('orders:cart-list'), {'product': self.product.pk, 'quantity': 3})
                self.assertEqual(response.status_code, 201, response.data)
            finally:
                release.set()
            initialized = request.result(TIMEOUT)
        self.assertEqual(initialized.status_code, 200, initialized.data)
        self.assertEqual(initialized.data, {'payment_state': 'ready'})
        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(PaymentTransaction.objects.count(), 1)
        self.assertEqual(CartItem.objects.get(user=self.buyer, product=self.product).quantity, 3)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 8)

    def test_cosmetic_catalog_update_keeps_concurrently_restored_stock(self):
        order = self.checkout()

        def rename():
            client = APIClient()
            client.force_authenticate(self.seller)
            return client.patch(reverse('marketplace:product-detail', args=[self.product.pk]),
                                {'name_en': 'Renamed fixture'}, format='json').status_code

        self.assertEqual(self.race(lambda: self.cancel(order), rename, hold_model=Product), (200, 200))
        self.assert_state(order, 'cancelled', 'released', 10)
        self.assertEqual(self.product.name_en, 'Renamed fixture')


@skipUnless(connection.vendor == 'postgresql', 'Requires PostgreSQL migration and constraints')
class ReservationMigrationPostgresTests(TransactionTestCase):
    def migrate(self, target):
        executor = MigrationExecutor(connection)
        executor.migrate([target])
        return executor.loader.project_state([target]).apps

    def tearDown(self):
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())
        super().tearDown()

    def test_pin_history_migration_defaults_for_historical_orders_and_refuses_history_loss(self):
        history = self.migrate(ORDERS_TRACKING)
        historical_orders = history.get_model('orders', 'Order').objects
        user = get_user_model().objects.create_user(username='pin-history', email='pin-history@example.invalid')
        shop = Shop.objects.create(owner=user, city='Damak', name='PIN History Shop')
        fixture = {
            'customer_id': user.pk, 'shop_id': shop.pk, 'subtotal': 10, 'total': 10, 'delivery_otp': '0042',
        }
        before = historical_orders.create(**fixture)
        current = self.migrate(ORDERS_PIN).get_model('orders', 'Order').objects
        after = historical_orders.create(**fixture)
        for order_id in (before.pk, after.pk):
            order = current.get(pk=order_id)
            self.assertEqual(order.delivery_pin_failures, [])
            self.assertEqual(order.delivery_otp, '0042')

        failures = [timestamp_us(timezone.now())]
        current.filter(pk=before.pk).update(delivery_pin_failures=failures)
        with self.assertRaisesMessage(IrreversibleError, 'Order delivery PIN failure history must be preserved'):
            self.migrate(ORDERS_TRACKING)
        self.assertIn(ORDERS_PIN, MigrationRecorder(connection).applied_migrations())
        self.assertEqual(current.get(pk=before.pk).delivery_pin_failures, failures)
        self.assertEqual(current.get(pk=after.pk).delivery_pin_failures, [])

    def test_forward_preserves_unknown_history_and_reverse_refuses_evidence(self):
        before = self.migrate(ORDERS_WALLET)
        user = get_user_model().objects.create_user(username='migration-fixture')
        shop = Shop.objects.create(owner=user, city='Damak', name='Migration Shop')
        category = Category.objects.create(name_en='Fixture', slug='reservation-fixture')
        product = Product.objects.create(shop=shop, category=category, name_en='Fixture', price=5, stock=8)
        old_order = before.get_model('orders', 'Order').objects.create(
            customer_id=user.pk, shop_id=shop.pk, subtotal=10, total=10,
        )
        old_lines = before.get_model('orders', 'OrderItem').objects
        legacy = old_lines.create(order_id=old_order.pk, quantity=0, unit_price=0, line_total=0)
        line = old_lines.create(
            order_id=old_order.pk, product_id=product.pk, quantity=2, unit_price=5, line_total=10,
        )
        for target in (ORDERS_FULFILLMENT, ORDERS_WALLET, ORDERS_FULFILLMENT):
            migrated = self.migrate(target).get_model('orders', 'OrderItem')
            ambiguous = migrated.objects.get(pk=legacy.pk)
            self.assertEqual((ambiguous.product_id, ambiguous.quantity), (None, 0))
            item = migrated.objects.get(pk=line.pk)
            self.assertEqual((item.product_id, item.quantity), (product.pk, 2))
            if target == ORDERS_FULFILLMENT:
                self.assertIsNone(ambiguous.reservation_state)
                self.assertIsNone(item.reservation_state)

        for state in ('reserved', 'released', 'consumed'):
            with self.subTest(state=state):
                OrderItem.objects.filter(pk=line.pk).update(reservation_state=state)
                with self.assertRaises(IrreversibleError):
                    self.migrate(ORDERS_WALLET)
                self.assertIn(ORDERS_FULFILLMENT, MigrationRecorder(connection).applied_migrations())
                self.assertEqual(OrderItem.objects.get(pk=line.pk).reservation_state, state)
        with self.assertRaises(IntegrityError), transaction.atomic():
            OrderItem.objects.filter(pk=legacy.pk).update(reservation_state='reserved')
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())
        with self.assertRaises(ProtectedError):
            product.delete()
        with self.assertRaises(ProtectedError):
            shop.delete()
        with self.assertRaises(ProtectedError):
            Order.objects.get(pk=old_order.pk).delete()
        product.refresh_from_db()
        self.assertEqual(product.stock, 8)
