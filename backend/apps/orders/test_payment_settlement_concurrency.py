from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal
from threading import Barrier, Event, local
from time import monotonic
from unittest import skipUnless
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import IntegrityError, connection, connections, transaction
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.recorder import MigrationRecorder
from django.db.models.deletion import ProtectedError
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.marketplace.models import Category, Product, Shop
from apps.orders.models import Order, OrderItem, OrderTrackingEvent, PaymentReconciliationReceipt, PaymentTransaction


TIMEOUT = 8
ORDERS_PREVIOUS = ('orders', '0004_order_assigned_at_order_delivery_otp_and_more')
ORDERS_WALLET = ('orders', '0005_wallet_verification_integrity')
ORDERS_FULFILLMENT = ('orders', '0006_fulfillment_reservation_integrity')
ORDERS_CHECKOUT = ('orders', '0007_checkout_identity')


def _new_db_session(callback):
    """Run against a dedicated thread-local connection with bounded SQL waits."""
    database = connections['default']
    try:
        with database.cursor() as cursor:
            cursor.execute("SET lock_timeout TO '8s'")
            cursor.execute("SET statement_timeout TO '10s'")
            cursor.execute('SELECT pg_backend_pid()')
            pid = cursor.fetchone()[0]
        return callback(pid)
    finally:
        database.close()


@skipUnless(connection.vendor == 'postgresql', 'Requires independent PostgreSQL row locks')
class WalletSettlementPostgresTests(TransactionTestCase):
    def setUp(self):
        user_model = get_user_model()
        self.owner = user_model.objects.create_user(username='pg-buyer', email='pg-buyer@example.invalid')
        seller = user_model.objects.create_user(username='pg-seller', email='pg-seller@example.invalid', role='seller')
        self.shop = Shop.objects.create(owner=seller, name='Synthetic Wallet Shop', city='Damak')
        category = Category.objects.create(name_en='Synthetic Wallet Items', slug='synthetic-wallet-items')
        self.product = Product.objects.create(
            shop=self.shop, category=category, name_en='Synthetic item', price='50.00', stock=8,
        )
        self.payment = self._allocate('pg-payment')

    def _allocate(self, name):
        payment = PaymentTransaction.objects.create(
            user=self.owner, transaction_uuid=name, pidx=f'{name}-pidx', amount='100.00', gateway='khalti',
        )
        for _ in range(2):
            order = Order.objects.create(
                customer=self.owner, shop=self.shop, subtotal='50.00', total='50.00', payment_method='khalti',
            )
            OrderItem.objects.create(
                order=order, product=self.product, product_name='Synthetic item', unit_price='50.00',
                quantity=1, line_total='50.00', reservation_state=OrderItem.ReservationState.RESERVED,
            )
            payment.orders.add(order)
        payment.refresh_from_db()
        return payment

    def _proof(self, *, paisa=10000):
        return {
            'pidx': self.payment.pidx, 'status': 'Completed', 'transaction_id': 'pg-receipt-ref',
            'total_amount': paisa, 'refunded': False,
        }

    def _request(self, endpoint):
        client = APIClient()
        if endpoint == 'callback':
            return client.get(reverse('orders:khalti-callback'), {
                'pidx': self.payment.pidx, 'purchase_order_id': self.payment.transaction_uuid,
            })
        client.force_authenticate(self.owner)
        return client.post(reverse(f'orders:payment-{endpoint}', args=[self.payment.transaction_uuid]))

    def _assert_payment_state(self, payment_status, paid, stock):
        self.payment.refresh_from_db()
        self.product.refresh_from_db()
        self.assertEqual(self.payment.status, payment_status)
        self.assertEqual(self.payment.orders.filter(is_paid=paid).count(), 2)
        self.assertEqual(self.product.stock, stock)

    def _wait_until_blocked(self, wait_pid, lock_pid):
        deadline = monotonic() + TIMEOUT
        while monotonic() < deadline:
            with connection.cursor() as cursor:
                cursor.execute('SELECT pg_blocking_pids(%s)', [wait_pid])
                if lock_pid in cursor.fetchone()[0]:
                    return
            Event().wait(0.02)
        self.fail('The contender did not wait for the settlement transaction lock.')

    def _concurrent_confirmations(self, *, paisa, expected_response):
        in_provider = Barrier(2, timeout=TIMEOUT)
        first_holds_lock, release_first = Event(), Event()
        actor = local()
        sessions = {}
        writes = []
        save_payment = PaymentTransaction.save

        def mock_provider(*args, **kwargs):
            self.assertFalse(connection.in_atomic_block)
            in_provider.wait()
            if actor.endpoint == 'verify':
                self.assertTrue(first_holds_lock.wait(TIMEOUT))
            return self._proof(paisa=paisa)

        def observe_save(payment, *args, **kwargs):
            writes.append(actor.endpoint)
            if actor.endpoint == 'callback':
                self.assertTrue(connection.in_atomic_block)
                first_holds_lock.set()
                self.assertTrue(release_first.wait(TIMEOUT))
            return save_payment(payment, *args, **kwargs)

        def request(endpoint):
            def execute(pid):
                actor.endpoint = endpoint
                sessions[endpoint] = pid
                return self._request(endpoint).status_code
            return _new_db_session(execute)

        with (
            patch('apps.orders.payments._http_json_request', side_effect=mock_provider),
            patch.object(PaymentTransaction, 'save', observe_save),
            ThreadPoolExecutor(max_workers=2) as pool,
        ):
            callback = pool.submit(request, 'callback')
            verify = pool.submit(request, 'verify')
            try:
                self.assertTrue(first_holds_lock.wait(TIMEOUT))
                self.assertNotEqual(sessions['callback'], sessions['verify'])
                self._wait_until_blocked(sessions['verify'], sessions['callback'])
            finally:
                release_first.set()
            self.assertEqual(callback.result(TIMEOUT), expected_response)
            self.assertEqual(verify.result(TIMEOUT), expected_response)
        self.assertEqual(writes, ['callback'])

    def test_callback_and_owner_serialize_one_settlement(self):
        self._concurrent_confirmations(paisa=10000, expected_response=200)
        self._assert_payment_state(PaymentTransaction.Status.COMPLETED, True, 8)
        self.assertEqual(self.payment.gateway_ref_id, 'pg-receipt-ref')
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())
        order_ids = list(self.payment.orders.values_list('pk', flat=True))
        self.assertFalse(OrderTrackingEvent.objects.filter(order_id__in=order_ids).exists())
        self.assertEqual(self._request('cancel').status_code, 400)

    def test_callback_and_owner_serialize_one_receipt(self):
        self._concurrent_confirmations(paisa=9999, expected_response=409)
        self._assert_payment_state(PaymentTransaction.Status.INITIATED, False, 8)
        receipt = PaymentReconciliationReceipt.objects.get(payment=self.payment)
        self.assertEqual(receipt.received_amount, Decimal('99.99'))
        self.assertEqual(receipt.provider_reference, 'pg-receipt-ref')
        self.assertEqual(self._request('cancel').status_code, 409)

    def test_receipt_committed_during_resume_lookup_withholds_url(self):
        session = {'khalti_session': {
            'payment_url': f'https://test-pay.khalti.com/?pidx={self.payment.pidx}',
            'expires_at': (timezone.now() + timedelta(minutes=10)).isoformat(),
        }}
        PaymentTransaction.objects.filter(pk=self.payment.pk).update(raw_response=session)
        initial_orders = list(self.payment.orders.order_by('pk').values())
        waiting, release = Event(), Event()
        main_pid = connection.connection.info.backend_pid
        worker_pids = []

        def provider(*args, **kwargs):
            self.assertFalse(connection.in_atomic_block)
            if connection.connection.info.backend_pid == main_pid:
                return self._proof(paisa=9999)
            waiting.set()
            self.assertTrue(release.wait(TIMEOUT))
            return {**self._proof(), 'status': 'Initiated', 'transaction_id': None}

        def resume(pid):
            worker_pids.append(pid)
            return self._request('resume')

        with (
            patch('apps.orders.payments._http_json_request', side_effect=provider),
            ThreadPoolExecutor(max_workers=1) as pool,
        ):
            result = pool.submit(_new_db_session, resume)
            try:
                self.assertTrue(waiting.wait(TIMEOUT))
                self.assertNotEqual(worker_pids, [main_pid])
                with transaction.atomic():
                    PaymentTransaction.objects.select_for_update(nowait=True).get(pk=self.payment.pk)
                    list(self.payment.orders.select_for_update(of=('self',), nowait=True))
                self.assertEqual(self._request('callback').status_code, 409)
            finally:
                release.set()
            response = result.result(TIMEOUT)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data['code'], 'payment_reconciliation_required')
        self.assertNotIn('payment_url', response.data)
        self._assert_payment_state(PaymentTransaction.Status.INITIATED, False, 8)
        self.assertEqual(self.payment.raw_response, session)
        self.assertEqual(list(self.payment.orders.order_by('pk').values()), initial_orders)
        self.assertEqual(PaymentTransaction.objects.count(), 1)
        self.assertEqual(PaymentReconciliationReceipt.objects.get(payment=self.payment).received_amount, Decimal('99.99'))

    def test_concurrent_esewa_bridge_requests_issue_only_one_form(self):
        self.payment.orders.update(payment_method=Order.PaymentMethod.ESEWA)
        PaymentTransaction.objects.filter(pk=self.payment.pk).update(
            gateway=PaymentTransaction.Gateway.ESEWA, pidx='', raw_response={'esewa_bridge': 'ready'},
        )
        path = reverse('orders:esewa-pay-bridge', args=[self.payment.transaction_uuid])
        ready = Barrier(2, timeout=TIMEOUT)

        def open_bridge(pid):
            ready.wait()
            response = APIClient().get(path)
            return pid, response.status_code, b'<form' in response.content

        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(_new_db_session, open_bridge) for _ in range(2)]
            results = [future.result(TIMEOUT) for future in futures]
        self.assertNotEqual(results[0][0], results[1][0])
        self.assertCountEqual([result[1:] for result in results], [(200, True), (409, False)])
        self._assert_payment_state(PaymentTransaction.Status.INITIATED, False, 8)
        self.assertEqual(self.payment.raw_response, {'esewa_bridge': 'issued'})
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())

    def _pause_lookup_and_change(self, change, proof):
        waiting, resume = Event(), Event()

        def mock_provider(*args, **kwargs):
            self.assertFalse(connection.in_atomic_block)
            waiting.set()
            self.assertTrue(resume.wait(TIMEOUT))
            return proof

        with patch('apps.orders.payments._http_json_request', side_effect=mock_provider):
            with ThreadPoolExecutor(max_workers=1) as pool:
                worker = pool.submit(_new_db_session, lambda pid: self._request('verify').status_code)
                try:
                    self.assertTrue(waiting.wait(TIMEOUT))
                    with transaction.atomic():
                        # The unrelated connection can acquire all affected rows while provider I/O waits.
                        PaymentTransaction.objects.select_for_update(nowait=True).get(pk=self.payment.pk)
                        list(Order.objects.select_for_update(nowait=True).filter(payment_transactions=self.payment))
                    change()
                finally:
                    resume.set()
                return worker.result(TIMEOUT)

    def test_payment_cancellation_wins_during_unlocked_lookup(self):
        def cancel():
            self.assertEqual(self._request('cancel').status_code, 200)

        self.assertEqual(self._pause_lookup_and_change(cancel, self._proof()), 409)
        self._assert_payment_state(PaymentTransaction.Status.CANCELED, False, 10)
        self.assertEqual(self.payment.orders.filter(status=Order.Status.CANCELLED).count(), 2)
        receipt = PaymentReconciliationReceipt.objects.get(payment=self.payment)
        self.assertEqual(receipt.reason, PaymentReconciliationReceipt.Reason.CANCELED_CHECKOUT)
        self.assertTrue(receipt.verification_evidence['checkout_canceled'])
        self.assertEqual(self._request('cancel').status_code, 409)

    def test_order_cancellation_wins_during_unlocked_lookup(self):
        order = self.payment.orders.order_by('pk').first()

        def cancel():
            client = APIClient()
            client.force_authenticate(self.owner)
            self.assertEqual(client.post(reverse('orders:order-cancel', args=[order.pk])).status_code, 200)

        self.assertEqual(self._pause_lookup_and_change(cancel, self._proof()), 409)
        self._assert_payment_state(PaymentTransaction.Status.INITIATED, False, 9)
        self.assertEqual(self.payment.orders.filter(status=Order.Status.CANCELLED).count(), 1)
        receipt = PaymentReconciliationReceipt.objects.get(payment=self.payment)
        self.assertEqual(receipt.reason, PaymentReconciliationReceipt.Reason.CANCELED_CHECKOUT)

    def test_changed_identity_cannot_apply_old_provider_proof(self):
        def replace_identity():
            PaymentTransaction.objects.filter(pk=self.payment.pk).update(pidx='pg-rebound-fixture')

        self.assertEqual(self._pause_lookup_and_change(replace_identity, self._proof()), 409)
        self._assert_payment_state(PaymentTransaction.Status.INITIATED, False, 8)
        self.assertEqual(self.payment.pidx, 'pg-rebound-fixture')
        self.assertEqual(self.payment.gateway_ref_id, '')
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())

    def test_changed_allocation_cannot_apply_old_provider_proof(self):
        def change_amount():
            with transaction.atomic():
                PaymentTransaction.objects.filter(pk=self.payment.pk).update(amount='101.00')
                self.payment.orders.filter(pk=self.payment.orders.first().pk).update(total='51.00')

        self.assertEqual(self._pause_lookup_and_change(change_amount, self._proof()), 409)
        self._assert_payment_state(PaymentTransaction.Status.INITIATED, False, 8)
        self.assertEqual(self.payment.amount, Decimal('101.00'))
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())

    def test_non_success_response_cannot_downgrade_concurrent_completion(self):
        proof = self._proof()
        first_in_lookup, resume = Event(), Event()
        main_pid = connection.connection.info.backend_pid

        def provider(*args, **kwargs):
            if connection.connection.info.backend_pid == main_pid:
                return proof
            first_in_lookup.set()
            self.assertTrue(resume.wait(TIMEOUT))
            return {**proof, 'status': 'Expired'}

        with patch('apps.orders.payments._http_json_request', side_effect=provider):
            with ThreadPoolExecutor(max_workers=1) as pool:
                pending = pool.submit(_new_db_session, lambda pid: self._request('verify').status_code)
                try:
                    self.assertTrue(first_in_lookup.wait(TIMEOUT))
                    self.assertEqual(self._request('callback').status_code, 200)
                finally:
                    resume.set()
                self.assertEqual(pending.result(TIMEOUT), 409)
        self._assert_payment_state(PaymentTransaction.Status.COMPLETED, True, 8)
        self.assertEqual(self.payment.raw_response['status'], 'Completed')

    def test_order_write_failure_rolls_back_allocation_and_can_retry(self):
        fail_order = self.payment.orders.order_by('pk').last().pk
        save_order = Order.save

        def fail_second(order, *args, **kwargs):
            if order.pk == fail_order and order.is_paid:
                raise RuntimeError('synthetic second-order save failure')
            return save_order(order, *args, **kwargs)

        with patch('apps.orders.payments._http_json_request', return_value=self._proof()):
            with patch.object(Order, 'save', fail_second):
                with self.assertRaisesMessage(RuntimeError, 'synthetic second-order save failure'):
                    self._request('verify')
            self._assert_payment_state(PaymentTransaction.Status.INITIATED, False, 8)
            self.assertEqual(self.payment.gateway_ref_id, '')
            self.assertEqual(self.payment.raw_response, {})
            self.assertFalse(PaymentReconciliationReceipt.objects.exists())
            self.assertEqual(self._request('verify').status_code, 200)
        self._assert_payment_state(PaymentTransaction.Status.COMPLETED, True, 8)

    def test_receipt_write_failure_rolls_back_reference_claim_and_can_retry(self):
        with patch('apps.orders.payments._http_json_request', return_value=self._proof(paisa=10001)):
            with patch.object(PaymentReconciliationReceipt.objects, 'create', side_effect=RuntimeError('synthetic receipt failure')):
                with self.assertRaisesMessage(RuntimeError, 'synthetic receipt failure'):
                    self._request('verify')
            self._assert_payment_state(PaymentTransaction.Status.INITIATED, False, 8)
            self.assertEqual(self.payment.gateway_ref_id, '')
            self.assertFalse(PaymentReconciliationReceipt.objects.exists())
            self.assertEqual(self._request('verify').status_code, 409)
        self.assertEqual(PaymentReconciliationReceipt.objects.count(), 1)

    def test_two_attempts_cannot_concurrently_claim_same_provider_reference(self):
        other = self._allocate('pg-other-payment')
        overlap = Barrier(2, timeout=TIMEOUT)

        def provider(*args, **kwargs):
            overlap.wait()
            return {**self._proof(), 'pidx': kwargs['payload']['pidx']}

        def verify(payment):
            client = APIClient()
            client.force_authenticate(self.owner)
            return client.post(reverse('orders:payment-verify', args=[payment.transaction_uuid])).status_code

        with patch('apps.orders.payments._http_json_request', side_effect=provider):
            with ThreadPoolExecutor(max_workers=2) as pool:
                first = pool.submit(_new_db_session, lambda pid: verify(self.payment))
                second = pool.submit(_new_db_session, lambda pid: verify(other))
                self.assertCountEqual([first.result(TIMEOUT), second.result(TIMEOUT)], [200, 409])
        self.assertEqual(PaymentTransaction.objects.filter(gateway_ref_id='pg-receipt-ref').count(), 1)
        self.assertEqual(Order.objects.filter(is_paid=True).count(), 2)
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())

    def test_concurrent_direct_writes_enforce_both_khalti_unique_indexes(self):
        for field, constraint in (
            ('pidx', 'orders_khalti_pidx_assigned_uniq'),
            ('gateway_ref_id', 'orders_khalti_ref_assigned_uniq'),
        ):
            with self.subTest(field=field):
                overlap = Barrier(2, timeout=TIMEOUT)

                def write(index):
                    try:
                        with transaction.atomic():
                            overlap.wait()
                            PaymentTransaction.objects.create(
                                transaction_uuid=f'{field}-{index}', user_id=self.owner.pk,
                                amount='1.00', gateway='khalti', **{field: 'concurrent-key'},
                            )
                    except IntegrityError as exc:
                        return exc.__cause__.diag.constraint_name
                    return 'committed'

                with ThreadPoolExecutor(max_workers=2) as pool:
                    first = pool.submit(_new_db_session, lambda pid: write(1))
                    second = pool.submit(_new_db_session, lambda pid: write(2))
                    self.assertCountEqual([first.result(TIMEOUT), second.result(TIMEOUT)], ['committed', constraint])
                self.assertEqual(PaymentTransaction.objects.filter(**{field: 'concurrent-key'}).count(), 1)


@skipUnless(connection.vendor == 'postgresql', 'Requires disposable PostgreSQL schema transitions')
class WalletMigrationPostgresTests(TransactionTestCase):
    def _migrate(self, target):
        executor = MigrationExecutor(connection)
        executor.migrate([target])
        return executor.loader.project_state([target]).apps

    def _historical_payments(self):
        apps = self._migrate(ORDERS_PREVIOUS)
        user = apps.get_model('authentication', 'User').objects.create(
            username='migration-buyer', email='migration-buyer@example.invalid',
        )
        return apps, user

    def _historical_attempt(self, apps, user, name, **kwargs):
        return apps.get_model('orders', 'PaymentTransaction').objects.create(
            user=user, transaction_uuid=name, amount='1.00', **{'gateway': 'khalti', **kwargs},
        )

    def tearDown(self):
        # Only the synthetic fixture database is active. Restore the normal graph for Django's flush.
        executor = MigrationExecutor(connection)
        if ORDERS_WALLET not in executor.loader.applied_migrations:
            executor.loader.project_state([ORDERS_PREVIOUS]).apps.get_model(
                'orders', 'PaymentTransaction',
            ).objects.all().delete()
        executor.migrate(executor.loader.graph.leaf_nodes())
        super().tearDown()

    def test_forward_and_empty_reverse_preserve_legacy_payments_and_allocations(self):
        apps, user = self._historical_payments()
        # The migration rewinds orders only. Marketplace remains at its own latest schema.
        shop = Shop.objects.create(owner_id=user.pk, name='Migration seller', city='Damak')
        category = Category.objects.create(name_en='Migration inventory', slug='migration-inventory')
        product = Product.objects.create(
            shop=shop, category=category, name_en='Migration item', price='1.00', stock=5,
        )
        order_model = apps.get_model('orders', 'Order')
        order = order_model.objects.create(
            customer=user, shop_id=shop.pk, subtotal='1.00', total='1.00', payment_method='khalti',
        )
        order_model.objects.create(
            customer=user, shop_id=shop.pk, subtotal='1.00', total='1.00', payment_method='cod',
        )
        apps.get_model('orders', 'OrderItem').objects.create(
            order=order, product_id=product.pk, product_name=product.name_en, unit_price='1.00',
            quantity=1, line_total='1.00',
        )
        rows = (
            ('opaque', {'pidx': '\tCase-Sensitive ', 'gateway_ref_id': 'Prior-Ref'}),
            ('opaque-case', {'pidx': '\tcase-sensitive ', 'gateway_ref_id': 'prior-ref'}),
            ('blank-a', {}), ('blank-b', {}),
            ('spaces-a', {'pidx': '\t\u2003', 'gateway_ref_id': '\n  '}),
            ('spaces-b', {'pidx': '\t\u2003', 'gateway_ref_id': '\n  '}),
            ('other-gateway', {'gateway': 'esewa', 'pidx': '\tCase-Sensitive ', 'gateway_ref_id': 'Prior-Ref'}),
        )
        for name, values in rows:
            attempt = self._historical_attempt(apps, user, name, **values)
            if name == 'opaque':
                attempt.orders.add(order)
        record = apps.get_model('orders', 'PaymentTransaction')
        expected_order_info = tuple(order_model.objects.order_by('pk').values_list('pk', 'total', 'status', 'is_paid'))
        expected_payments = tuple(record.objects.order_by('pk').values_list('transaction_uuid', 'pidx', 'gateway_ref_id'))

        for target in (ORDERS_WALLET, ORDERS_PREVIOUS, ORDERS_WALLET):
            with self.subTest(target=target):
                models = self._migrate(target)
                actual = models.get_model('orders', 'PaymentTransaction')
                self.assertEqual(tuple(actual.objects.order_by('pk').values_list('transaction_uuid', 'pidx', 'gateway_ref_id')), expected_payments)
                self.assertEqual(list(actual.objects.get(transaction_uuid='opaque').orders.values_list('pk', flat=True)), [order.pk])
                actual_orders = models.get_model('orders', 'Order').objects.order_by('pk')
                self.assertEqual(tuple(actual_orders.values_list('pk', 'total', 'status', 'is_paid')), expected_order_info)
                product.refresh_from_db()
                self.assertEqual(product.stock, 5)
        self.assertFalse(models.get_model('orders', 'PaymentReconciliationReceipt').objects.exists())
        for values in ({'pidx': None}, {'gateway_ref_id': None}):
            with self.subTest(values=values), self.assertRaises(IntegrityError), transaction.atomic():
                actual.objects.create(
                    user_id=user.pk, transaction_uuid='null-not-allowed', amount='1.00', gateway='khalti', **values,
                )

    def test_forward_collision_halts_atomically_and_reports_counts_only(self):
        apps, user = self._historical_payments()
        for prefix, key in (('pidx-dupe', 'pidx'), ('ref-dupe', 'gateway_ref_id')):
            for index in (1, 2):
                self._historical_attempt(apps, user, f'{prefix}-{index}', **{key: f'fixture-{prefix}-sensitive'})
        model = apps.get_model('orders', 'PaymentTransaction')
        before = list(model.objects.order_by('pk').values())

        with self.assertRaises(RuntimeError) as rejected:
            self._migrate(ORDERS_WALLET)
        self.assertIn('pidx=1, gateway_ref_id=1', str(rejected.exception))
        self.assertNotIn('fixture-', str(rejected.exception))
        self.assertEqual(list(model.objects.order_by('pk').values()), before)
        self.assertNotIn(ORDERS_WALLET, MigrationRecorder(connection).applied_migrations())
        self.assertNotIn('orders_paymentreconciliationreceipt', connection.introspection.table_names())
        with connection.cursor() as cursor:
            constraints = connection.introspection.get_constraints(cursor, model._meta.db_table)
        self.assertNotIn('orders_khalti_pidx_assigned_uniq', constraints)
        self.assertNotIn('orders_khalti_ref_assigned_uniq', constraints)

    def test_reverse_refuses_to_drop_receipts_and_attempt_deletion_is_protected(self):
        user = get_user_model().objects.create_user(username='migration-audit', email='migration-audit@example.invalid')
        payment = PaymentTransaction.objects.create(
            user=user, transaction_uuid='retain-payment', amount='1.00', gateway='khalti',
            pidx='retain-identifier', gateway_ref_id='retain-reference',
        )
        receipt = PaymentReconciliationReceipt.objects.create(
            payment=payment, gateway='khalti', provider_payment_id='retain-identifier',
            provider_reference='retain-reference', expected_amount='1.00', received_amount='0.50',
            verified_at=timezone.now(), reason='amount_mismatch', order_snapshot=[], verification_evidence={},
        )
        with self.assertRaises(ProtectedError):
            payment.delete()
        with self.assertRaisesMessage(RuntimeError, 'verified reconciliation receipts must be retained'):
            self._migrate(ORDERS_PREVIOUS)
        self.assertIn(ORDERS_WALLET, MigrationRecorder(connection).applied_migrations())
        self.assertEqual(PaymentReconciliationReceipt.objects.get(pk=receipt.pk).payment_id, payment.pk)
