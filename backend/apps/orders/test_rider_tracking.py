from datetime import timedelta, timezone as datetime_timezone
from decimal import Decimal
from unittest.mock import patch
from uuid import uuid4

from django.conf import settings
from django.contrib.auth.models import Permission
from django.test import Client
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from apps.authentication.models import DeliveryPartnerProfile, LocationAccessRevision, User
from apps.marketplace.models import Category, Product, Shop
from .models import (
    CartItem, Order, OrderItem, OrderRiderLocation, OrderTrackingEvent, PaymentReconciliationReceipt, PaymentTransaction,
)
from .views import PaymentReconciliationRequired, verify_wallet_payment


class TrackingFixtures:
    def setUp(self):
        self.buyer = self.user('buyer')
        self.other_buyer = self.user('other-buyer')
        self.seller = self.user('seller', User.Role.SELLER)
        self.other_seller = self.user('other-seller', User.Role.SELLER)
        self.rider = self.user('rider', User.Role.DELIVERY)
        self.replacement = self.user('replacement', User.Role.DELIVERY)
        self.pandit = self.user('pandit', User.Role.PANDIT)
        self.admin = self.user('admin', User.Role.ADMIN, is_staff=True)
        self.shop = Shop.objects.create(owner=self.seller, name='Fixture shop', city='Damak', is_verified=True)
        category = Category.objects.create(name_en='Fixture item', slug='location-fixture-item')
        self.product = Product.objects.create(shop=self.shop, category=category, name_en='Fixture item', price=100, stock=10)

    def user(self, name, role=User.Role.CUSTOMER, **kwargs):
        user = User.objects.create_user(username=name, email=f'{name}@example.invalid', role=role, **kwargs)
        if role == User.Role.DELIVERY:
            DeliveryPartnerProfile.objects.create(user=user, city='Damak', phone='9800000000')
        return user

    def order(self, *, buyer=None, stage=Order.Status.PACKED, **extra):
        order = Order.objects.create(
            customer=buyer or self.buyer, shop=self.shop, status=stage, total=100, subtotal=100,
            recipient_name='Fixture recipient', delivery_city='Fixture city',
            delivery_address='Fixture private address', delivery_phone='9800000001',
            customer_note='Fixture buyer note', **extra,
        )
        OrderItem.objects.create(
            order=order, product=self.product, product_name='Fixture item', quantity=1, unit_price=100, line_total=100,
            reservation_state=OrderItem.ReservationState.RESERVED,
        )
        return order

    def request(self, actor, method, route, order=None, data=None):
        client = APIClient()
        if actor is not None:
            client.force_authenticate(actor)
        url = reverse(route, args=[order.pk] if order is not None else [])
        return getattr(client, method)(url, data=data, format='json')

    def assign(self, order, rider):
        return self.request(self.seller, 'post', 'orders:order-assign-rider', order, {'rider_id': rider.pk})

    def pickup(self, order, rider):
        return self.request(rider, 'post', 'orders:order-rider-pickup', order)

    def in_transit(self, *, order=None, rider=None):
        rider = rider or self.rider
        order = order or self.order()
        self.assertEqual(self.assign(order, rider).status_code, 200)
        response = self.pickup(order, rider)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertIsInstance(response.data['tracking_context'], str)
        order.refresh_from_db()
        return order, response.data['tracking_context']

    def track(self, order, actor=None):
        return self.request(actor or self.buyer, 'get', 'orders:order-tracking', order)

    def sample(self, order, context, *, rider=None, **changes):
        data = {
            'latitude': '12.345678', 'longitude': '-67.123456',
            'sampled_at': timezone.now().isoformat(), 'source': 'device', 'tracking_context': context,
            **changes,
        }
        return self.request(rider or self.rider, 'post', 'orders:order-rider-gps', order, data)

    def complete(self, order, *, rider=None, otp=None, cod_collected=True):
        return self.request(rider or self.rider, 'post', 'orders:order-rider-deliver', order, {
            'otp': otp if otp is not None else order.delivery_otp, 'cod_collected': cod_collected,
        })

    def set_account(self, user, **changes):
        return api_client_with_actor(self.admin).patch(
            reverse('authentication:user-detail', args=[user.pk]), changes, format='json',
        )


def api_client_with_actor(actor):
    client = APIClient()
    client.force_authenticate(actor)
    return client


class OrderRiderPrivacyTests(TrackingFixtures, APITestCase):
    def test_ordinary_routes_scope_location_and_status(self):
        order, context = self.in_transit()
        self.assertEqual(self.sample(order, context).status_code, 200)
        live = self.track(order)
        self.assertEqual(live.data['tracking_state'], 'live')
        self.assertEqual(
            set(live.data['location']),
            {'latitude', 'longitude', 'sampled_at', 'received_at', 'expires_at', 'source'},
        )
        self.assertIn('no-store', live.headers['Cache-Control'])
        self.assertIn('private', live.headers['Cache-Control'])

        self.assertEqual(self.request(None, 'get', 'orders:order-tracking', order).status_code, 401)
        self.assertEqual(self.request(None, 'post', 'orders:order-rider-gps', order, {}).status_code, 401)
        missing = Order(pk=order.pk + 1000)
        unknown = self.track(missing, self.other_buyer)
        for actor in [self.other_buyer, self.other_seller, self.replacement, self.pandit, self.admin]:
            with self.subTest(actor=actor.username):
                response = self.track(order, actor)
                self.assertEqual(response.status_code, 404)
                self.assertEqual(response.data, unknown.data)

        self.admin.user_permissions.add(Permission.objects.get(content_type__app_label='orders', codename='view_order'))
        for actor in [self.seller, self.rider, self.admin]:
            response = self.track(order, actor)
            self.assertEqual(response.status_code, 200, response.data)
            self.assertNotIn('location', response.data)
            self.assertIsNone(response.data['delivery_otp'])
        self.assertEqual(self.sample(order, context, rider=self.replacement).status_code, 404)
        self.assertEqual(self.sample(order, context, rider=self.buyer).status_code, 403)
        self.assertEqual(self.sample(order, context, rider_id=self.replacement.pk).status_code, 400)
        self.assertFalse(OrderRiderLocation.objects.exclude(order=order).exists())

    def test_tracking_window_begins_after_real_pickup(self):
        for stage in [Order.Status.PLACED, Order.Status.CONFIRMED, Order.Status.PACKED]:
            order = self.order(stage=stage)
            self.assertEqual(self.track(order).data['tracking_state'], 'inactive')
        order = self.order()
        self.assertEqual(self.assign(order, self.rider).status_code, 200)
        self.assertEqual(self.track(order).data['tracking_state'], 'inactive')
        self.assertEqual(self.sample(order, 'A' * 43).status_code, 409)
        order, context = self.in_transit(order=self.order())
        self.assertEqual(self.track(order).data['tracking_state'], 'unavailable')
        payload = self.sample(order, context, source='demo')
        self.assertEqual(payload.status_code, 200)
        self.assertEqual(self.track(order).data['location']['source'], 'demo')
        checkout = self.order(fulfillment_type=Order.FulfillmentType.PICKUP)
        self.assertEqual(self.assign(checkout, self.rider).status_code, 400)
        self.assertEqual(self.track(checkout).data['tracking_state'], 'inactive')
        self.assertEqual(self.sample(checkout, context).status_code, 404)
        Order.objects.filter(pk=checkout.pk).update(
            delivery_partner=self.rider, status=Order.Status.OUT_FOR_DELIVERY,
            tracking_assignment=uuid4(), assigned_at=order.assigned_at, picked_up_at=order.picked_up_at,
        )
        self.assertEqual(self.track(checkout).data['tracking_state'], 'inactive')
        self.assertEqual(self.sample(checkout, context).status_code, 409)
        self.assertEqual(self.complete(order, otp='xxxx').status_code, 400)
        self.assertEqual(self.complete(order, cod_collected=False).status_code, 400)
        self.assertEqual(self.track(order).data['tracking_state'], 'live')

    def test_freshness_clock_skew_ordering_and_capture_normalization(self):
        order, context = self.in_transit()
        now = order.picked_up_at + timedelta(minutes=2)
        with patch('apps.orders.tracking.timezone.now', return_value=now):
            expired = (now - timedelta(seconds=30)).isoformat()
            self.assertEqual(self.sample(order, context, sampled_at=expired).status_code, 400)
            first = (now - timedelta(seconds=29)).isoformat()
            self.assertEqual(self.sample(order, context, sampled_at=first, latitude=0, longitude=0).status_code, 200)
            self.assertEqual(self.sample(order, context, sampled_at=first).status_code, 409)
            before = (now - timedelta(seconds=29, microseconds=1)).isoformat()
            self.assertEqual(self.sample(order, context, sampled_at=before).status_code, 409)
            beyond_skew = (now + timedelta(seconds=5, microseconds=1)).isoformat()
            self.assertEqual(self.sample(order, context, sampled_at=beyond_skew).status_code, 400)
            accepted_at = now + timedelta(seconds=5)
            accepted = accepted_at.astimezone(datetime_timezone(timedelta(hours=5, minutes=45))).isoformat()
            self.assertEqual(self.sample(order, context, sampled_at=accepted, latitude=-90, longitude=180).status_code, 200)
        row = OrderRiderLocation.objects.get(order=order)
        self.assertEqual(row.sampled_at, accepted_at)
        self.assertEqual(row.received_at, now)
        with patch('apps.orders.tracking.timezone.now', return_value=now + timedelta(seconds=29, microseconds=999999)):
            self.assertEqual(self.track(order).data['tracking_state'], 'live')
        for delay in (30, 31):
            with patch('apps.orders.tracking.timezone.now', return_value=now + timedelta(seconds=delay)):
                response = self.track(order)
                self.assertEqual(response.data['tracking_state'], 'stale')
                self.assertNotIn('location', response.data)
        row.refresh_from_db()
        self.assertEqual(row.received_at, now)

    def test_validation_preserves_accepted_order_sample_and_excludes_other_fields(self):
        order, context = self.in_transit()
        self.assertEqual(self.sample(order, context).status_code, 200)
        stored = OrderRiderLocation.objects.values().get(order=order)
        invalid_fields = [
            {'latitude': 90.000001}, {'longitude': -180.000001}, {'latitude': None},
            {'longitude': False}, {'latitude': 'NaN'}, {'longitude': 'Infinity'},
            {'latitude': []}, {'latitude': '1.1234567'}, {'longitude': {}},
            {'sampled_at': 'unavailable'}, {'sampled_at': '2026-01-01T10:00:00'},
            {'sampled_at': (order.picked_up_at - timedelta(microseconds=1)).isoformat()},
            {'source': 'fixture-private-marker'}, {'received_at': timezone.now().isoformat()}, {'accuracy': 1},
        ]
        for payload in invalid_fields:
            with self.subTest(payload=payload):
                response = self.sample(order, context, **payload)
                self.assertEqual(response.status_code, 400, response.data)
                self.assertNotIn(b'fixture-private-marker', response.content)
                self.assertEqual(OrderRiderLocation.objects.values().get(order=order), stored)
        response = self.request(self.rider, 'post', 'orders:order-rider-gps', order, {
            'latitude': 0, 'tracking_context': context, 'sampled_at': timezone.now().isoformat(), 'source': 'device',
        })
        self.assertEqual(response.status_code, 400)
        response = self.request(self.rider, 'post', 'orders:order-rider-location', order, {
            'checkpoint_code': 'arrived', 'tracking_context': context, 'note': 'Fixture private checkpoint',
        })
        self.assertEqual(response.status_code, 400)
        self.assertFalse(order.tracking_events.filter(event_type='location_update').exists())

    def test_reassignment_generation_and_delivery_isolation(self):
        first, first_context = self.in_transit()
        second, second_context = self.in_transit(order=self.order(buyer=self.other_buyer))
        self.assertEqual(self.sample(first, first_context, latitude=10).status_code, 200)
        self.assertEqual(self.sample(second, second_context, latitude=20).status_code, 200)
        self.assertNotIn('location', self.track(second).data)
        self.assertEqual(self.track(second, self.other_buyer).data['location']['latitude'], '20.000000')
        self.assertEqual(self.complete(first).status_code, 200)
        self.assertFalse(OrderRiderLocation.objects.filter(order=first).exists())
        self.assertEqual(self.track(first).data['tracking_state'], 'ended')
        self.assertEqual(self.sample(first, first_context).status_code, 409)
        self.assertEqual(self.track(second, self.other_buyer).data['location']['latitude'], '20.000000')

        future = self.order()
        self.assertEqual(self.assign(future, self.rider).status_code, 200)
        future.refresh_from_db()
        original = future.tracking_assignment
        self.assertEqual(self.assign(future, self.rider).status_code, 200)
        future.refresh_from_db()
        self.assertEqual(future.tracking_assignment, original)
        self.assertEqual(self.assign(future, self.replacement).status_code, 200)
        self.assertEqual(self.assign(future, self.rider).status_code, 200)
        future.refresh_from_db()
        self.assertNotEqual(future.tracking_assignment, original)
        pickup = self.pickup(future, self.rider)
        self.assertEqual(pickup.status_code, 200)
        self.assertEqual(self.sample(future, first_context).status_code, 409)
        self.assertEqual(self.track(future).data['tracking_state'], 'unavailable')

    def test_account_status_and_role_revisions_require_fresh_context_and_capture(self):
        order, context = self.in_transit()
        for actor, revoke, restore in [
            (self.rider, {'is_active': False}, {'is_active': True}),
            (self.buyer, {'role': User.Role.PANDIT}, {'role': User.Role.CUSTOMER}),
        ]:
            self.assertEqual(self.sample(order, context).status_code, 200)
            marked = OrderRiderLocation.objects.get(order=order)
            self.assertEqual(self.set_account(actor, **revoke).status_code, 200)
            after = self.track(order)
            self.assertNotIn('location', after.data)
            self.assertEqual(self.sample(order, context).status_code, 409)
            self.assertEqual(self.set_account(actor, **restore).status_code, 200)
            self.assertNotIn('location', self.track(order).data)
            self.assertEqual(self.sample(order, context).status_code, 409)
            revision = LocationAccessRevision.objects.get(user=actor)
            self.assertEqual(revision.generation, 2)
            self.assertEqual(self.set_account(actor, **restore).status_code, 200)
            revision.refresh_from_db()
            self.assertEqual(revision.generation, 2)
            deliveries = self.request(self.rider, 'get', 'orders:rider-deliveries')
            context = next(row['tracking_context'] for row in deliveries.data if row['id'] == order.pk)
            self.assertEqual(self.sample(order, context, sampled_at=marked.sampled_at.isoformat()).status_code, 400)
        self.assertEqual(self.sample(order, context).status_code, 200)

    def test_history_stays_stored_and_hidden_from_apis_and_admin(self):
        order, context = self.in_transit()
        profile = self.rider.delivery_profile
        profile.current_lat = Decimal('23.432100')
        profile.current_lng = Decimal('65.567800')
        profile.last_location_updated_at = timezone.now()
        profile.save(update_fields=['current_lat', 'current_lng', 'last_location_updated_at'])
        event = OrderTrackingEvent.objects.create(
            order=order, event_type='location_update', title='Fixture legacy title', description='Fixture sensitive note',
            latitude=Decimal('23.432100'), longitude=Decimal('65.567800'), actor=self.buyer,
        )
        self.assertEqual(self.track(order).data['tracking_state'], 'unavailable')
        self.assertEqual(self.sample(order, context).status_code, 200)
        self.assertEqual(self.complete(order).status_code, 200)
        paths = [
            self.track(order),
            self.request(self.rider, 'get', 'orders:rider-deliveries'),
            self.request(self.rider, 'get', 'orders:order-detail', order),
            self.request(self.rider, 'get', 'orders:rider-profile'),
            self.request(self.seller, 'get', 'orders:order-detail', order),
        ]
        for response in paths:
            self.assertEqual(response.status_code, 200)
            for value in (b'23.432100', b'65.567800', b'Fixture sensitive note', b'Fixture legacy title', b'current_lat'):
                self.assertNotIn(value, response.content)
        for response in paths[1:3]:
            for value in (b'delivery_address', b'delivery_phone', b'Fixture buyer note', b'Fixture recipient'):
                self.assertNotIn(value, response.content)

        staff = self.user('superuser', User.Role.ADMIN, is_staff=True, is_superuser=True)
        browser = Client()
        browser.force_login(staff)
        for name, instance in [
            ('orders_ordertrackingevent', event), ('orders_order', order),
            ('authentication_deliverypartnerprofile', profile),
        ]:
            response = browser.get(reverse(f'admin:{name}_change', args=[instance.pk]))
            self.assertEqual(response.status_code, 200)
            for value in ('23.432100', '65.567800', 'Fixture sensitive note', 'Fixture legacy title',
                          'Current lat', 'Current lng', 'Last location updated at'):
                self.assertNotContains(response, value)
        profile.refresh_from_db()
        event.refresh_from_db()
        self.assertEqual(profile.current_lat, Decimal('23.432100'))
        self.assertEqual(event.longitude, Decimal('65.567800'))
        self.assertEqual(event.description, 'Fixture sensitive note')

    def test_admin_rejects_filters_on_private_tracking_fields(self):
        staff = self.user('filter-admin', User.Role.ADMIN, is_staff=True, is_superuser=True)
        browser = Client()
        browser.force_login(staff)
        for model, private_fields, ordinary_filter in [
            (
                'authentication_deliverypartnerprofile',
                ('current_lat', 'current_lng', 'last_location_updated_at'),
                {'is_available__exact': '1'},
            ),
            (
                'orders_ordertrackingevent', ('latitude', 'longitude', 'title', 'description'),
                {'event_type__exact': OrderTrackingEvent.EventType.LOCATION_UPDATE},
            ),
            (
                'orders_order', ('delivery_otp', 'tracking_assignment', 'orderriderlocation'),
                {'status__exact': Order.Status.PACKED},
            ),
        ]:
            url = reverse(f'admin:{model}_changelist')
            self.assertEqual(browser.get(url, ordinary_filter).status_code, 200)
            for field in private_fields:
                for suffix, value in [('', 'fixture'), ('__isnull', 'True')]:
                    with self.subTest(model=model, field=field, suffix=suffix):
                        with self.assertLogs('django.security.DisallowedModelAdminLookup', level='ERROR'):
                            response = browser.get(url, {field + suffix: value})
                        self.assertEqual(response.status_code, 400)

    def test_wallet_reconciliation_atomically_retires_current_sample(self):
        CartItem.objects.create(user=self.buyer, product=self.product, quantity=1)
        buyer = api_client_with_actor(self.buyer)
        cart = buyer.get(reverse('orders:cart-list')).data
        checkout = buyer.post(reverse('orders:cart-checkout'), {
            'cart_revision': cart['cart_revision'], 'payment_method': Order.PaymentMethod.ESEWA,
            'delivery_city': 'Damak', 'delivery_address': 'Fixture address', 'delivery_phone': '9800000000',
        }, format='json', HTTP_IDEMPOTENCY_KEY=cart['checkout_key'])
        self.assertEqual(checkout.status_code, 201, checkout.data)
        order = Order.objects.get(pk=checkout.data['orders'][0]['id'])
        payment = PaymentTransaction.objects.get(orders=order)
        verify = reverse('orders:payment-verify', args=[payment.transaction_uuid])
        evidence = {
            'transaction_uuid': payment.transaction_uuid, 'product_code': settings.ESEWA_PRODUCT_CODE,
            'status': 'COMPLETE', 'ref_id': 'fixture-stable-reference', 'total_amount': str(payment.amount),
        }
        with patch('apps.orders.payments._http_json_request', return_value=evidence):
            settled = buyer.post(verify, format='json')
        self.assertEqual(settled.status_code, 200, settled.data)
        payment.refresh_from_db()
        for phase in (Order.Status.CONFIRMED, Order.Status.PACKED):
            response = self.request(self.seller, 'post', 'orders:order-update-status', order, {'status': phase})
            self.assertEqual(response.status_code, 200, response.data)
        order, context = self.in_transit(order=order)
        self.assertEqual(self.sample(order, context).status_code, 200)
        sample = OrderRiderLocation.objects.values().get(order=order)
        generation = order.tracking_assignment
        discrepancy = {**evidence, 'total_amount': str(payment.amount - Decimal('0.01'))}

        with patch('apps.orders.payments._http_json_request', return_value=discrepancy):
            with patch.object(
                PaymentReconciliationReceipt.objects, 'create', side_effect=RuntimeError('Fixture write failure'),
            ):
                with self.assertRaisesMessage(RuntimeError, 'Fixture write failure'):
                    verify_wallet_payment(payment)
            self.assertEqual(OrderRiderLocation.objects.values().get(order=order), sample)
            order.refresh_from_db()
            self.assertEqual(order.tracking_assignment, generation)
            self.assertFalse(PaymentReconciliationReceipt.objects.filter(payment=payment).exists())
            with self.assertRaises(PaymentReconciliationRequired):
                verify_wallet_payment(payment)
        self.assertEqual(buyer.post(verify, format='json').status_code, 409)
        receipt = PaymentReconciliationReceipt.objects.get(payment=payment)
        self.assertEqual(receipt.reason, PaymentReconciliationReceipt.Reason.AMOUNT_MISMATCH_AFTER_SETTLEMENT)
        order.refresh_from_db()
        self.assertTrue(order.is_paid)
        self.assertNotEqual(order.tracking_assignment, generation)
        self.assertFalse(OrderRiderLocation.objects.filter(order=order).exists())
        tracked = self.track(order)
        self.assertEqual(tracked.data['tracking_state'], 'inactive')
        self.assertEqual(tracked.data['action_hold'], 'reconciliation_required')
        self.assertNotIn('location', tracked.data)
        self.assertEqual(self.sample(order, context).status_code, 409)
        self.assertFalse(OrderRiderLocation.objects.filter(order=order).exists())

    def test_django_user_admin_changes_revoke_current_sample_and_context(self):
        order, context = self.in_transit()
        staff = self.user('account-admin', User.Role.ADMIN, is_staff=True, is_superuser=True)
        browser = Client()
        browser.force_login(staff)
        url = reverse('admin:authentication_user_change', args=[self.rider.pk])
        joined = timezone.localtime(self.rider.date_joined)
        form = {
            'username': self.rider.username, 'email': self.rider.email,
            'preferred_language': self.rider.preferred_language,
            'date_joined_0': joined.date().isoformat(), 'date_joined_1': joined.time().isoformat(),
            'city': self.rider.city, '_save': 'Save',
        }
        for generation, change in [
            (1, {'role': User.Role.DELIVERY}),
            (2, {'role': User.Role.DELIVERY, 'is_active': 'on'}),
            (3, {'role': User.Role.PANDIT, 'is_active': 'on'}),
            (4, {'role': User.Role.DELIVERY, 'is_active': 'on'}),
        ]:
            if generation in (1, 3):
                self.assertEqual(self.sample(order, context).status_code, 200)
                self.assertEqual(self.track(order).data['tracking_state'], 'live')
            changed = browser.post(url, {**form, **change})
            self.assertEqual(changed.status_code, 302, getattr(changed, 'context_data', None))
            self.rider.refresh_from_db()
            self.assertEqual(self.rider.is_active, 'is_active' in change)
            self.assertEqual(self.rider.role, change['role'])
            self.assertEqual(LocationAccessRevision.objects.get(user=self.rider).generation, generation)
            self.assertNotIn('location', self.track(order).data)
            response = self.sample(order, context)
            self.assertEqual(response.status_code, 403 if generation == 3 else 409)
            self.assertTrue(OrderRiderLocation.objects.filter(order=order).exists())
            if generation in (2, 4):
                own = self.request(self.rider, 'get', 'orders:rider-deliveries').data
                current_context = next(row['tracking_context'] for row in own if row['id'] == order.pk)
                self.assertNotEqual(current_context, context)
                context = current_context
        self.assertEqual(self.sample(order, context).status_code, 200)

    def test_account_write_paths_preserve_only_intended_security_changes(self):
        stale = User.objects.get(pk=self.rider.pk)
        self.assertEqual(self.set_account(self.rider, is_active=False).status_code, 200)

        from apps.authentication.serializers import UserProfileSerializer
        profile = UserProfileSerializer(stale, data={'city': 'Fixture city update'}, partial=True)
        self.assertTrue(profile.is_valid())
        profile.save()
        self.assertFalse(User.objects.get(pk=self.rider.pk).is_active)

        stale.is_active = True
        stale.set_password('Fictional-new-password')
        stale.save()
        self.assertFalse(User.objects.get(pk=self.rider.pk).is_active)
        self.assertEqual(LocationAccessRevision.objects.get(user=stale).generation, 1)

    def test_dispatch_availability_ignores_retired_fields(self):
        order = self.order()
        response = self.request(self.rider, 'patch', 'orders:rider-availability', data={'current_lat': 12})
        self.assertEqual(response.status_code, 400)
        response = self.request(self.rider, 'patch', 'orders:rider-availability', data={'is_available': False})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('current_lat', response.data)
        self.assertEqual(self.assign(order, self.rider).status_code, 400)
        self.assertEqual(self.assign(order, self.replacement).status_code, 200)
        self.assertFalse(OrderRiderLocation.objects.exists())


class PersonalTrackingTests(TrackingFixtures, APITestCase):
    def test_personal_tracking_is_distinct_from_work(self):
        for buyer in (self.buyer, self.other_seller, self.replacement, self.pandit):
            with self.subTest(role=buyer.role):
                order, context = self.in_transit(order=self.order(buyer=buyer))
                self.assertEqual(self.sample(order, context).status_code, 200)
                url = reverse('orders:order-tracking', args=[order.pk])
                personal = {'scope': 'personal'}
                live = api_client_with_actor(buyer).get(url, personal)
                self.assertEqual(live.data['tracking_state'], 'live')
                self.assertEqual(live.data['delivery_otp'], order.delivery_otp)
                for actor in (self.seller, self.rider, self.other_buyer):
                    client = api_client_with_actor(actor)
                    self.assertEqual(client.get(url, personal).status_code, 404)
                    self.assertEqual(client.get(reverse('orders:order-detail', args=[order.pk]), personal).status_code, 404)
                    if actor != self.other_buyer:
                        work = client.get(url)
                        self.assertIsNone(work.data['delivery_otp'])
                        self.assertNotIn('location', work.data)
                if buyer == self.replacement:
                    self.assertEqual(api_client_with_actor(buyer).get(reverse('orders:rider-deliveries')).data, [])
