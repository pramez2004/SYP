from datetime import timedelta
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.db import DatabaseError, connection, transaction
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase, APITransactionTestCase

from apps.marketplace.models import Product, Shop
from .models import (
    CartItem, CartState, Checkout, Order, OrderItem, OrderTrackingEvent, PaymentReconciliationReceipt, PaymentTransaction,
)
from .payments import PaymentGatewayError, _http_json_request

PROVIDER = 'apps.orders.payments._http_json_request'


def khalti_session():
    return {'pidx': 'synthetic-session', 'payment_url': 'https://test-pay.khalti.com/?pidx=synthetic-session',
            'expires_at': (timezone.now() + timedelta(minutes=10)).isoformat()}


class CheckoutFixtures:
    def setUp(self):
        users = get_user_model().objects
        self.buyer = users.create_user(username='checkout-buyer', email='checkout-buyer@example.invalid')
        self.other = users.create_user(username='checkout-other', email='checkout-other@example.invalid')
        self.seller = users.create_user(username='checkout-seller', email='checkout-seller@example.invalid', role='seller')
        self.shop = Shop.objects.create(owner=self.seller, name='First Shop', city='Damak', is_verified=True)
        self.product = self.make_product('First product', '125.25', 10, self.shop)
        self.client.force_authenticate(self.buyer)

    def make_product(self, name, price, stock, shop=None):
        if shop is None:
            shop = Shop.objects.create(owner=self.seller, name=f'{name} Shop', city='Damak', is_verified=True)
        return Product.objects.create(shop=shop, name_en=name, price=price, stock=stock)

    def cart_item(self, *, actor=None, product=None, quantity=2):
        return CartItem.objects.create(user=actor or self.buyer, product=product or self.product, quantity=quantity)

    @staticmethod
    def actor_client(actor):
        client = APIClient(raise_request_exception=False)
        client.force_authenticate(actor)
        return client

    @staticmethod
    def cart_url():
        return reverse('orders:cart-list')

    def review(self, client=None):
        response = (client or self.client).get(self.cart_url())
        self.assertEqual(response.status_code, 200, response.data)
        self.assertIn('no-store', response['Cache-Control'])
        return response.data

    def submit(self, review, *, client=None, method='cod', route='cart-checkout', **fields):
        body = {
            'delivery_city': 'Damak', 'delivery_address': 'Synthetic address', 'delivery_phone': '9800000000',
            'cart_revision': review['cart_revision'], 'payment_method': method, **fields,
        }
        return (client or self.client).post(
            reverse(f'orders:{route}'), body, format='json', HTTP_IDEMPOTENCY_KEY=review['checkout_key'],
        )

    @staticmethod
    def intent_url(review, route='checkout-intent'):
        return reverse(f'orders:{route}', args=[review['checkout_key']])

    def abandon(self, review, client=None):
        return (client or self.client).post(
            self.intent_url(review, 'checkout-abandon'), {'cart_revision': review['cart_revision']}, format='json',
        )

    def assert_counts(self, checkout, orders, attempts, stock, *, receipts=0, tombstones=0):
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, stock)
        self.assertEqual(Checkout.objects.filter(disposition='committed').count(), checkout)
        self.assertEqual(Checkout.objects.filter(disposition='abandoned').count(), tombstones)
        self.assertEqual(Order.objects.count(), orders)
        self.assertEqual(PaymentTransaction.objects.count(), attempts)
        self.assertEqual(PaymentReconciliationReceipt.objects.count(), receipts)


class CheckoutIdentityTests(CheckoutFixtures, APITestCase):
    def test_recovery_after_replenishment_conflict_and_intentional_identical_purchase(self):
        self.cart_item()
        review = self.review()
        with patch(PROVIDER) as provider:
            first = self.submit(review, delivery_phone='+977 9800000000', recipient_name=' Example ', unit_price='0.01')
            self.assertEqual(first.status_code, 201, first.data)
            self.assertEqual(first.data['orders'][0]['total'], '250.50')
            self.assertEqual(first.data['payment_state'], 'not_applicable')
            self.assertNotIn('payment', first.data)
            self.assertFalse(CartItem.objects.exists())
            self.cart_item()
            replenished = self.review()
            replay = self.submit(review, route='checkout-alias', recipient_name='Example', total='0.02')
            self.assertEqual(replay.status_code, 200, replay.data)
            self.assertEqual(replay.data, first.data)
            self.assertEqual(self.client.get(self.intent_url(review)).data, first.data)
            for field, change in (('recipient_name', 'Other Name'), ('customer_note', 'leave outside'),
                                  ('delivery_address', 'Elsewhere'), ('payment_method', 'esewa')):
                payload = {'recipient_name': 'Example', field: change}
                response = self.submit(review, **payload)
                self.assertEqual((response.status_code, response.data['code']), (409, 'checkout_key_conflict'))
            different = self.submit({**review, 'checkout_key': str(uuid4())})
            self.assertEqual(different.status_code, 409)
            self.assertEqual(different.data['code'], 'cart_already_consumed')
            self.assertEqual(different.data['checkout_key'], first.data['checkout_key'])
            self.assertEqual(self.review()['cart_revision'], replenished['cart_revision'])
            self.assert_counts(1, 1, 0, 8)
            second = self.submit(replenished, recipient_name='Example')
            self.assertEqual(second.status_code, 201, second.data)
            self.assertNotEqual(second.data['orders'][0]['id'], first.data['orders'][0]['id'])
            provider.assert_not_called()
        self.assert_counts(2, 2, 0, 6)
        self.assertCountEqual(OrderItem.objects.values_list('quantity', 'reservation_state'), [(2, 'reserved')] * 2)
        self.assertEqual(OrderTrackingEvent.objects.filter(event_type='placed').count(), 2)

    def test_key_and_revision_are_owner_scoped_on_all_routes(self):
        self.cart_item()
        a = self.review()
        self.assertEqual(self.submit(a, method='esewa').status_code, 201)
        self.cart_item(actor=self.other, quantity=1)
        b_client = self.actor_client(self.other)
        for result in (
            b_client.get(self.intent_url(a)),
            self.abandon(a, b_client), self.submit(a, client=b_client),
        ):
            self.assertIn(result.status_code, (404, 409))
            self.assertIn('no-store', result['Cache-Control'])
            self.assertFalse({'checkout_key', 'payment', 'payment_url', 'pidx', 'orders'} & set(result.data))
        b = {**self.review(b_client), 'checkout_key': a['checkout_key']}
        own = self.submit(b, client=b_client)
        self.assertEqual(own.status_code, 201, own.data)
        self.assertEqual(Order.objects.get(pk=own.data['orders'][0]['id']).customer_id, self.other.pk)
        self.assert_counts(2, 2, 1, 7)

    def test_valid_owner_discard_fences_delayed_submission_and_quote_aba(self):
        self.cart_item()
        old = self.review()
        Product.objects.filter(pk=self.product.pk).update(price='130.00')
        self.assertEqual(self.client.get(self.intent_url(old)).status_code, 404)
        for _ in range(2):
            discarded = self.abandon(old)
            self.assertEqual((discarded.status_code, discarded.data), (200, {'code': 'checkout_abandoned'}))
        Product.objects.filter(pk=self.product.pk).update(price='125.25')
        after = self.review()
        self.assertNotEqual(old['cart_revision'], after['cart_revision'])
        self.assertEqual(self.submit(old).data['code'], 'checkout_abandoned')
        self.assertEqual(self.submit({**old, 'checkout_key': str(uuid4())}).data['code'], 'cart_changed')
        self.assertEqual(self.submit({**after, 'checkout_key': old['checkout_key']}).data['code'], 'checkout_abandoned')
        self.assertEqual(CartItem.objects.get().quantity, 2)
        self.assert_counts(0, 0, 0, 10, tombstones=1)
        self.assertEqual(self.submit(after).status_code, 201)
        prior = self.abandon({**after, 'checkout_key': str(uuid4())})
        self.assertEqual(prior.data['checkout_key'], after['checkout_key'])
        self.assert_counts(1, 1, 0, 8, tombstones=1)

    def test_malformed_request_and_empty_cart_are_rejected_without_purchase_effects(self):
        review = self.review()
        self.assertEqual(self.submit(review).status_code, 400)
        for route in ('cart-checkout', 'checkout-alias'):
            self.assertEqual(self.client.post(reverse(f'orders:{route}'), {}).status_code, 400)
            self.assertEqual(self.submit({**review, 'checkout_key': 'invalid'}, route=route).status_code, 400)
            self.assertEqual(self.submit({**review, 'cart_revision': 'invalid'}, route=route).status_code, 400)
        response = self.client.post(self.intent_url(review, 'checkout-abandon'), ['invalid'], format='json')
        self.assertEqual(response.status_code, 400)
        self.assert_counts(0, 0, 0, 10)

    def test_material_catalog_and_cart_quantity_changes_require_review(self):
        item = self.cart_item()
        before = self.review()
        item_url = reverse('orders:cart-detail', args=[item.pk])
        self.assertEqual(self.client.patch(item_url, {'quantity': 2}).status_code, 200)
        self.assertEqual(self.review()['cart_revision'], before['cart_revision'])
        self.assertEqual(self.client.put(item_url, {'quantity': 1}).status_code, 200)
        self.assertEqual(self.client.patch(item_url, {'quantity': 2}).status_code, 200)
        self.assertEqual(self.submit(before).data['code'], 'cart_changed')
        latest = self.review()
        Product.objects.filter(pk=self.product.pk).update(price='130.00')
        self.assertEqual(self.submit(latest).data['code'], 'cart_changed')
        Product.objects.filter(pk=self.product.pk).update(price='0.00')
        invalid = self.submit(self.review())
        self.assertEqual(invalid.status_code, 400)
        self.assertIn('invalid price', invalid.data['detail'])
        self.assertEqual(CartItem.objects.get().quantity, 2)
        self.assert_counts(0, 0, 0, 10)

    def test_rollback_on_second_shop_or_after_cart_delete_and_safe_same_key_retry(self):
        self.cart_item()
        other_product = self.make_product('Second product', '49.50', 7)
        self.cart_item(product=other_product, quantity=1)
        review = self.review()
        create = OrderTrackingEvent.objects.create

        def fail_second(**fields):
            if fields['order'].shop_id == other_product.shop_id:
                raise RuntimeError('Synthetic second shop failure')
            return create(**fields)

        for target, failure in ((OrderTrackingEvent.objects, fail_second),
                                (PaymentTransaction.objects, RuntimeError('Synthetic payment insert failure'))):
            with patch.object(target, 'create', side_effect=failure):
                response = self.submit(review, client=self.actor_client(self.buyer), method='esewa')
            self.assertEqual(response.status_code, 500)
            self.assert_counts(0, 0, 0, 10)
            self.assertFalse(OrderItem.objects.exists())
            self.assertFalse(OrderTrackingEvent.objects.exists())
            self.assertEqual(self.review()['cart_revision'], review['cart_revision'])
            other_product.refresh_from_db()
            self.assertEqual(other_product.stock, 7)
        response = self.submit(review, method='esewa')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertCountEqual([order['total'] for order in response.data['orders']], ['250.50', '49.50'])
        self.assert_counts(1, 2, 1, 8)
        attempt = PaymentTransaction.objects.get()
        self.assertEqual(attempt.amount, 300)
        self.assertEqual(attempt.orders.count(), 2)
        self.assertCountEqual(OrderItem.objects.values_list('quantity', 'reservation_state'), [(2, 'reserved'), (1, 'reserved')])
        self.assertFalse(CartItem.objects.exists())


class CheckoutAdminTests(CheckoutFixtures, APITestCase):
    def setUp(self):
        super().setUp()
        operator = get_user_model().objects.create_superuser(
            username='checkout-admin', email='checkout-admin@example.invalid',
        )
        self.admin_client = APIClient()
        self.admin_client.force_login(operator)

    def delete_admin_object(self, model, pk):
        return self.admin_client.post(reverse(f'admin:{model}_delete', args=[pk]), {'post': 'yes'})

    def delete_admin_batch(self, model, *pks):
        return self.admin_client.post(reverse(f'admin:{model}_changelist'), {
            'action': 'delete_selected', '_selected_action': pks, 'post': 'yes',
        })

    def test_cart_admin_is_read_only_and_shop_single_and_bulk_deletion_stale_the_review(self):
        first = self.make_product('Single unpurchased', '20.00', 5)
        second = self.make_product('Bulk unpurchased one', '10.00', 4)
        third = self.make_product('Bulk unpurchased two', '15.00', 3)
        item = self.cart_item(product=first)
        self.cart_item(product=second)
        self.cart_item(product=third)
        before = self.review()

        change = reverse('admin:orders_cartitem_change', args=[item.pk])
        self.assertEqual(self.admin_client.get(change).status_code, 200)
        self.assertEqual(self.admin_client.post(change, {'quantity': 1}).status_code, 403)
        self.assertEqual(self.admin_client.get(reverse('admin:orders_cartitem_add')).status_code, 403)
        self.assertEqual(self.delete_admin_object('orders_cartitem', item.pk).status_code, 403)
        self.delete_admin_batch('orders_cartitem', item.pk)
        self.assertEqual(self.review()['cart_revision'], before['cart_revision'])

        limited = get_user_model().objects.create_user(
            username='limited-catalog-admin', email='limited-catalog-admin@example.invalid', is_staff=True,
        )
        limited.user_permissions.add(*Permission.objects.filter(
            content_type__app_label='marketplace', codename__in=('delete_shop', 'delete_product'),
        ))
        limited_client = APIClient()
        limited_client.force_login(limited)
        delete_shop = reverse('admin:marketplace_shop_delete', args=[first.shop_id])
        self.assertEqual(limited_client.post(delete_shop, {'post': 'yes'}).status_code, 403)
        self.assertTrue(CartItem.objects.filter(pk=item.pk).exists())

        self.assertEqual(self.delete_admin_object('marketplace_shop', first.shop_id).status_code, 302)
        self.assertFalse(CartItem.objects.filter(pk=item.pk).exists())
        self.assertEqual(self.submit(before).data['code'], 'cart_changed')
        middle = self.review()
        self.assertEqual(self.delete_admin_batch('marketplace_shop', second.shop_id, third.shop_id).status_code, 302)
        self.assertFalse(CartItem.objects.exists())
        self.assertEqual(self.submit(middle).data['code'], 'cart_changed')
        self.assert_counts(0, 0, 0, 10)

    def test_user_admin_catalog_cascades_serialize_and_protect_consumed_identity(self):
        users = get_user_model().objects
        transient = users.create_user(username='catalog-transient', email='catalog-transient@example.invalid', role='seller')
        shop = Shop.objects.create(owner=transient, name='Transient Shop', city='Damak', is_verified=True)
        product = self.make_product('Transient product', '5.00', 5, shop)
        self.cart_item(product=product)
        before = self.review()
        self.assertEqual(self.delete_admin_object('authentication_user', transient.pk).status_code, 302)
        self.assertFalse(Product.objects.filter(pk=product.pk).exists())
        self.assertFalse(CartItem.objects.exists())
        self.assertEqual(self.submit(before).data['code'], 'cart_changed')

        another = users.create_user(username='catalog-bulk', email='catalog-bulk@example.invalid')
        self.cart_item(actor=self.other)
        self.review(self.actor_client(self.other))
        self.assertEqual(self.delete_admin_batch('authentication_user', self.other.pk, another.pk).status_code, 302)
        self.assertFalse(CartState.objects.filter(customer_id__in=[self.other.pk, another.pk]).exists())
        self.assertFalse(CartItem.objects.exists())

        self.cart_item()
        purchase = self.review()
        self.assertEqual(self.submit(purchase).status_code, 201)
        self.assertEqual(self.delete_admin_object('authentication_user', self.buyer.pk).status_code, 200)
        self.assertEqual(self.delete_admin_object('marketplace_shop', self.shop.pk).status_code, 200)
        self.assertTrue(users.filter(pk=self.buyer.pk).exists())
        self.assertTrue(Shop.objects.filter(pk=self.shop.pk).exists())
        self.assert_counts(1, 1, 0, 8)
        self.assertEqual(OrderItem.objects.get().reservation_state, 'reserved')


class KhaltiInitiationTests(CheckoutFixtures, APITransactionTestCase):
    def purchase(self):
        self.cart_item()
        review = self.review()
        with patch(PROVIDER) as provider:
            created = self.submit(review, method='khalti')
            provider.assert_not_called()
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(created.data['payment_state'], 'not_started')
        self.assertIsNone(created.data['payment']['payment_url'])
        return review, PaymentTransaction.objects.get()

    def initialize(self, review, client=None):
        return (client or self.client).post(self.intent_url(review, 'checkout-initialize'))

    def test_claim_commits_through_registered_nonatomic_route_and_nested_caller_fails_closed(self):
        review, attempt = self.purchase()

        def acknowledge(url, **kwargs):
            self.assertTrue(connection.get_autocommit())
            self.assertFalse(connection.in_atomic_block)
            self.assertEqual(PaymentTransaction.objects.get(pk=attempt.pk).initiation_state, 'dispatching')
            self.assertFalse(kwargs['allow_redirects'])
            self.assertEqual(kwargs['payload']['purchase_order_id'], attempt.transaction_uuid)
            self.assertEqual(kwargs['payload']['amount'], 25050)
            return khalti_session()

        with patch(PROVIDER, side_effect=acknowledge) as provider:
            with transaction.atomic():
                self.assertEqual(self.initialize(review).status_code, 503)
                provider.assert_not_called()
            with patch.dict(connection.settings_dict, {'ATOMIC_REQUESTS': True}):
                self.assertEqual(self.initialize(review).data, {'payment_state': 'ready'})
                self.assertEqual(self.initialize(review).data, {'payment_state': 'ready'})
            provider.assert_called_once()
        attempt.refresh_from_db()
        self.assertEqual(attempt.pidx, 'synthetic-session')
        self.assertEqual(attempt.initiation_state, 'ready')
        recovery = self.client.get(self.intent_url(review))
        self.assertNotContains(recovery, 'synthetic-session')
        self.assertIsNone(recovery.data['payment']['payment_url'])
        self.assert_counts(1, 1, 1, 8)

    def test_local_configuration_failure_never_claims_and_allows_cancellation(self):
        review, attempt = self.purchase()
        with override_settings(KHALTI_SECRET_KEY=''), patch(PROVIDER) as provider:
            self.assertEqual(self.initialize(review).status_code, 503)
            provider.assert_not_called()
        attempt.refresh_from_db()
        self.assertEqual(attempt.initiation_state, 'not_started')
        self.assertIsNone(attempt.initiation_claim)
        cancelled = self.client.post(reverse('orders:payment-cancel', args=[attempt.transaction_uuid]))
        self.assertEqual(cancelled.status_code, 200, cancelled.data)
        self.assert_counts(1, 1, 1, 10)
        self.assertEqual(OrderItem.objects.get().reservation_state, 'released')

    def test_foreign_owner_cannot_claim_or_identify_an_attempt(self):
        review, attempt = self.purchase()
        outsider = self.actor_client(self.other)
        with patch(PROVIDER) as provider:
            denied = self.initialize(review, outsider)
            absent = self.initialize({**review, 'checkout_key': str(uuid4())}, outsider)
            provider.assert_not_called()
        self.assertEqual((denied.status_code, denied.data), (absent.status_code, absent.data))
        self.assertEqual(denied.status_code, 404)
        self.assertIn('no-store', denied['Cache-Control'])
        attempt.refresh_from_db()
        self.assertEqual(attempt.initiation_state, 'not_started')
        self.assert_counts(1, 1, 1, 8)

    def test_abrupt_exit_before_transport_retains_unexpired_and_aged_claim(self):
        class Interrupted(BaseException):
            pass

        review, attempt = self.purchase()
        with patch(PROVIDER) as provider:
            with patch('apps.orders.views.initiate_khalti_payment', side_effect=Interrupted), self.assertRaises(Interrupted):
                self.initialize(review)
            self.assertEqual(self.initialize(review).status_code, 202)
            attempt.refresh_from_db()
            self.assertEqual(attempt.initiation_state, 'dispatching')
            self.assertEqual(attempt.pidx, '')
            aged = attempt.initiation_claimed_at + timedelta(seconds=60)
            with patch('django.utils.timezone.now', return_value=aged):
                self.assertEqual(self.initialize(review).data['code'], 'payment_initialization_uncertain')
                self.assertEqual(self.client.get(self.intent_url(review)).data['payment_state'], 'uncertain')
                self.assertEqual(self.client.post(reverse('orders:payment-cancel', args=[attempt.transaction_uuid])).status_code, 409)
                self.assertEqual(self.actor_client(self.seller).post(
                    reverse('orders:order-update-status', args=[Order.objects.get().pk]), {'status': 'confirmed'},
                ).status_code, 409)
            provider.assert_not_called()
        self.assert_counts(1, 1, 1, 8)
        self.assertEqual(OrderItem.objects.get().reservation_state, 'reserved')

    def test_success_then_persistence_failure_has_no_replacement_attempt_or_unsafe_binding(self):
        review, attempt = self.purchase()
        save = PaymentTransaction.save

        def fail_provider_binding(instance, *args, **kwargs):
            if instance.initiation_state == 'ready':
                raise DatabaseError('Synthetic failure persisting acknowledgement')
            return save(instance, *args, **kwargs)

        with patch(PROVIDER, return_value=khalti_session()) as provider, patch.object(
            PaymentTransaction, 'save', fail_provider_binding,
        ):
            self.assertEqual(self.initialize(review).status_code, 409)
            self.assertEqual(self.initialize(review).status_code, 409)
            callback = self.client.get(reverse('orders:khalti-callback'), {
                'purchase_order_id': attempt.transaction_uuid, 'pidx': 'synthetic-session',
            })
            self.assertEqual(callback.status_code, 400)
            provider.assert_called_once()
        attempt.refresh_from_db()
        self.assertEqual((attempt.initiation_state, attempt.initiation_outcome, attempt.pidx), ('uncertain', 'persistence_failure', ''))
        self.assert_counts(1, 1, 1, 8)

    def test_verified_receipt_overrides_initialization_hold_and_operator_view_is_read_only(self):
        review, attempt = self.purchase()

        def observe_receipt(*args, **kwargs):
            PaymentReconciliationReceipt.objects.create(
                payment=attempt, gateway='khalti', provider_payment_id='verified-fixture', provider_reference='fixture-ref',
                expected_amount=attempt.amount, received_amount=attempt.amount - 1, verified_at=timezone.now(),
                reason='amount_mismatch', order_snapshot=[], verification_evidence={},
            )
            return khalti_session()

        with patch(PROVIDER, side_effect=observe_receipt) as provider:
            initialized = self.initialize(review)
            self.assertEqual(initialized.data['code'], 'payment_reconciliation_required')
            self.assertEqual(self.client.get(self.intent_url(review)).data['payment_state'], 'reconciliation_required')
            self.assertEqual(self.initialize(review).data['payment_state'], 'reconciliation_required')
            provider.assert_called_once()
        attempt.refresh_from_db()
        self.assertEqual(attempt.pidx, '')
        self.assertEqual(attempt.initiation_state, 'uncertain')
        PaymentTransaction.objects.filter(pk=attempt.pk).update(raw_response={'sentinel': 'private-fixture-proof'})
        url = reverse('admin:orders_paymenttransaction_change', args=[attempt.pk])
        admin_client = APIClient()
        admin_client.force_login(get_user_model().objects.create_user(
            username='checkout-operator', email='checkout-operator@example.invalid', is_staff=True,
        ))
        self.assertEqual(admin_client.get(url).status_code, 403)
        operator = get_user_model().objects.get(username='checkout-operator')
        operator.user_permissions.add(Permission.objects.get(codename='view_paymenttransaction'))
        visible = admin_client.get(url)
        self.assertContains(visible, attempt.transaction_uuid)
        self.assertContains(visible, review['checkout_key'])
        self.assertContains(visible, 'reserved')
        self.assertNotContains(visible, 'private-fixture-proof')
        self.assertNotContains(visible, str(attempt.initiation_claim))
        self.assertEqual(admin_client.post(url, {'initiation_state': 'ready'}).status_code, 403)
        self.assert_counts(1, 1, 1, 8, receipts=1)

    def test_separate_reviewed_purchase_survives_earlier_initialization_hold(self):
        earlier, attempt = self.purchase()
        with patch(PROVIDER, side_effect=PaymentGatewayError('Synthetic timeout')) as provider:
            self.assertEqual(self.initialize(earlier).data['payment_state'], 'uncertain')
            self.assertEqual(self.client.post(self.cart_url(), {'product': self.product.pk, 'quantity': 2}).status_code, 201)
            separate = self.review()
            result = self.submit(separate)
            self.assertEqual(result.status_code, 201, result.data)
            self.assertEqual(result.data['payment_state'], 'not_applicable')
            self.assertEqual(self.client.get(self.intent_url(earlier)).data['payment_state'], 'uncertain')
            self.assertEqual(self.initialize(earlier).data['payment_state'], 'uncertain')
            provider.assert_called_once()
        attempt.refresh_from_db()
        self.assertEqual(attempt.initiation_state, 'uncertain')
        self.assert_counts(2, 2, 1, 6)

    def test_initiation_transport_does_not_follow_redirects(self):
        from email.message import Message
        from io import BytesIO

        opener = Mock()
        headers = Message()
        headers['Location'] = 'https://example.invalid/second-provider-request'

        def configure(https_handler, redirect_handler):
            def send(request, timeout):
                redirect_handler.add_parent(opener)
                redirected = redirect_handler.http_error_302(request, BytesIO(), 302, 'Found', headers)
                self.assertIsNone(redirected)
                raise HTTPError(request.full_url, 302, 'Found', headers, None)

            opener.open.side_effect = send
            return opener

        with patch('urllib.request.build_opener', side_effect=configure) as factory:
            with self.assertRaises(PaymentGatewayError) as error:
                _http_json_request('https://example.invalid/first-provider-request', method='POST',
                                   payload={'synthetic': True}, allow_redirects=False)
        self.assertIsInstance(error.exception.__cause__, HTTPError)
        self.assertEqual(error.exception.__cause__.code, 302)
        factory.assert_called_once()
        opener.open.assert_called_once()


class PersonalShoppingTests(CheckoutFixtures, APITestCase):
    def test_personal_receipts_are_owner_only_and_separate_from_work(self):
        url = reverse('orders:order-list')
        personal = {'scope': 'personal'}
        for role in ('customer', 'seller', 'delivery', 'pandit'):
            with self.subTest(role=role):
                buyer = get_user_model().objects.create_user(
                    username=role, email=f'{role}@example.invalid', role=role,
                )
                client = self.actor_client(buyer)
                self.assertEqual(client.post(self.cart_url(), {'product': self.product.pk}).status_code, 201)
                review = self.review(client)
                receipt = self.submit(review, client=client)
                self.assertEqual(receipt.status_code, 201, receipt.data)
                pk = receipt.data['orders'][0]['id']
                detail = reverse('orders:order-detail', args=[pk])
                self.assertEqual([row['id'] for row in client.get(url, personal).data['results']], [pk])
                self.assertEqual(client.get(detail, personal).data['items'][0]['quantity'], 1)
                for actor in (self.other, self.seller):
                    foreign = self.actor_client(actor)
                    self.assertEqual(foreign.get(detail, personal).status_code, 404)
                    self.assertEqual(foreign.get(url, personal).data['count'], 0)
                    self.assertEqual(foreign.get(self.intent_url(review)).status_code, 404)
                if role in ('seller', 'delivery'):
                    self.assertEqual(client.get(url).data['count'], 0)
                    self.assertEqual(client.get(detail).status_code, 404)
                self.assertEqual(client.post(reverse('orders:order-update-status', args=[pk]),
                                             {'status': 'confirmed'}).status_code, 403)
                self.assertEqual(self.actor_client(self.other).post(
                    reverse('orders:order-cancel', args=[pk])).status_code, 403)
                self.assertEqual(client.post(reverse('orders:order-cancel', args=[pk])).status_code, 200)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 10)

    def test_admin_and_self_sale_are_rejected_before_reservation(self):
        admin = get_user_model().objects.create_user(username='admin', email='admin@example.invalid', role='admin')
        denied = self.actor_client(admin)
        self.assertEqual(denied.get(self.cart_url()).status_code, 403)
        self.assertEqual(denied.get(reverse('orders:order-list'), {'scope': 'personal'}).status_code, 403)
        seller = self.actor_client(self.seller)
        self.assertEqual(seller.post(self.cart_url(), {'product': self.product.pk}).status_code, 400)
        self.cart_item(actor=self.seller)
        review = self.review(seller)
        for route in ('cart-checkout', 'checkout-alias'):
            self.assertEqual(self.submit(review, client=denied, route=route).status_code, 403)
            self.assertEqual(self.submit(review, client=seller, route=route).status_code, 400)
        self.assert_counts(0, 0, 0, 10)
