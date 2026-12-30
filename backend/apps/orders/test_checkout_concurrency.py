from concurrent.futures import ThreadPoolExecutor
from datetime import date
from threading import Event
from time import monotonic
from types import SimpleNamespace
from unittest import skipUnless
from unittest.mock import patch
from uuid import uuid4

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.db import IntegrityError, connection, transaction
from django.db.migrations.exceptions import IrreversibleError
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.recorder import MigrationRecorder
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.festivals.models import Festival, TrackedCelebration
from apps.festivals.test_package_review import import_package, reviewed_package, stop_tracking
from apps.marketplace.models import Product, Shop
from .models import CartItem, CartState, Checkout, Order, OrderItem, OrderTrackingEvent, PaymentTransaction
from .test_checkout import CheckoutFixtures, PROVIDER, khalti_session
from .test_payment_settlement_concurrency import ORDERS_CHECKOUT, ORDERS_FULFILLMENT, TIMEOUT, _new_db_session


@skipUnless(connection.vendor == 'postgresql', 'Requires independent PostgreSQL row locks')
class CheckoutPostgresTests(CheckoutFixtures, TransactionTestCase):
    client_class = APIClient

    def race(self, first, second):
        """Keep the first real API write uncommitted and prove the contender waits for its PID."""
        holding, started, release = Event(), Event(), Event()
        pids = {}

        def holder(pid):
            pids['holder'] = pid
            with transaction.atomic():
                result = first()
                holding.set()
                if not release.wait(TIMEOUT):
                    raise AssertionError('First checkout operation was not released.')
            return result

        def contender(pid):
            pids['contender'] = pid
            started.set()
            return second()

        with ThreadPoolExecutor(max_workers=2) as pool:
            left = pool.submit(_new_db_session, holder)
            try:
                self.assertTrue(holding.wait(TIMEOUT))
                right = pool.submit(_new_db_session, contender)
                self.assertTrue(started.wait(TIMEOUT))
                self.assertNotEqual(pids['holder'], pids['contender'])
                self.wait_for_blocker(pids['contender'], pids['holder'])
            finally:
                release.set()
            return left.result(TIMEOUT), right.result(TIMEOUT)

    def wait_for_blocker(self, contender, holder):
        deadline = monotonic() + TIMEOUT
        while monotonic() < deadline:
            with connection.cursor() as cursor:
                cursor.execute('SELECT pg_blocking_pids(%s)', [contender])
                if holder in cursor.fetchone()[0]:
                    return
            Event().wait(0.02)
        self.fail('The contender did not wait on the other application operation.')

    def submit_as(self, review, actor=None, **fields):
        return self.submit(review, client=self.actor_client(actor or self.buyer), **fields)

    def test_independent_same_key_equivalent_conflicting_and_different_key_submissions(self):
        scenarios = (
            ('equivalent', {}, {}, 200, None),
            ('conflicting', {}, {'customer_note': 'other intent'}, 409, 'checkout_key_conflict'),
            ('different-key', {'checkout_key': str(uuid4())}, {}, 409, 'cart_already_consumed'),
        )
        for count, (name, revision, payload, code, conflict) in enumerate(scenarios, start=1):
            with self.subTest(scenario=name), patch(PROVIDER) as provider:
                self.cart_item()
                review = self.review()
                first, second = self.race(
                    lambda: self.submit_as(review, method='esewa'),
                    lambda: self.submit_as({**review, **revision}, route='checkout-alias', method='esewa', **payload),
                )
                self.assertEqual(first.status_code, 201, first.data)
                self.assertEqual(second.status_code, code, second.data)
                if conflict:
                    self.assertEqual(second.data['code'], conflict)
                    if conflict == 'cart_already_consumed':
                        self.assertEqual(second.data['checkout_key'], review['checkout_key'])
                else:
                    self.assertEqual(second.data, first.data)
                self.assert_counts(count, count, count, 10 - count * 2)
                self.assertEqual(OrderItem.objects.filter(quantity=2, reservation_state='reserved').count(), count)
                self.assertEqual(OrderTrackingEvent.objects.filter(event_type='placed').count(), count)
                self.assertFalse(CartItem.objects.exists())
                provider.assert_not_called()

    def test_abandon_wins_fences_inflight_submission_without_consuming_cart(self):
        item = self.cart_item()
        review = self.review()
        self.assertEqual(self.client.get(self.intent_url(review)).status_code, 404)
        with patch(PROVIDER) as provider:
            abandoned, denied = self.race(
                lambda: self.abandon(review, self.actor_client(self.buyer)),
                lambda: self.submit_as(review, method='esewa'),
            )
            provider.assert_not_called()
        self.assertEqual((abandoned.status_code, abandoned.data['code']), (200, 'checkout_abandoned'))
        self.assertEqual((denied.status_code, denied.data['code']), (409, 'checkout_abandoned'))
        self.assertEqual(self.submit({**review, 'checkout_key': str(uuid4())}).data['code'], 'cart_changed')
        self.assertEqual(CartItem.objects.get().pk, item.pk)
        self.assertEqual(CartItem.objects.get().quantity, 2)
        self.assert_counts(0, 0, 0, 10, tombstones=1)
        self.assertEqual(self.abandon(review).data, abandoned.data)
        self.assertNotEqual(self.review()['cart_revision'], review['cart_revision'])

    def test_checkout_wins_discard_returns_existing_purchase_for_either_key(self):
        self.cart_item()
        review = self.review()
        alternate = {**review, 'checkout_key': str(uuid4())}
        checkout, discarded = self.race(
            lambda: self.submit_as(review, method='esewa'),
            lambda: self.abandon(alternate, self.actor_client(self.buyer)),
        )
        self.assertEqual(checkout.status_code, 201, checkout.data)
        self.assertEqual(discarded.status_code, 200, discarded.data)
        self.assertEqual(discarded.data, checkout.data)
        self.assertEqual(self.abandon(review).data, checkout.data)
        self.assert_counts(1, 1, 1, 8)
        self.assertFalse(CartItem.objects.exists())
        self.assertEqual(OrderItem.objects.get().reservation_state, 'reserved')

    def test_quantity_update_wins_then_checkout_wins_against_an_unrelated_add(self):
        item = self.cart_item()
        review = self.review()
        other_product = self.make_product('Unrelated item', '49.50', 5, self.shop)
        patched, stale = self.race(
            lambda: self.actor_client(self.buyer).put(reverse('orders:cart-detail', args=[item.pk]),
                                                      {'quantity': 3}, format='json'),
            lambda: self.submit_as(review),
        )
        self.assertEqual(patched.status_code, 200)
        self.assertEqual((stale.status_code, stale.data['code']), (409, 'cart_changed'))
        self.assertEqual(CartItem.objects.get().quantity, 3)
        self.assert_counts(0, 0, 0, 10)

        updated = self.review()
        checkout, created = self.race(
            lambda: self.submit_as(updated),
            lambda: self.actor_client(self.buyer).post(self.cart_url(), {'product': other_product.pk, 'quantity': 1}),
        )
        self.assertEqual(checkout.status_code, 201, checkout.data)
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual((CartItem.objects.get().product_id, CartItem.objects.get().quantity), (other_product.pk, 1))
        self.assertEqual((OrderItem.objects.get().quantity, OrderItem.objects.get().reservation_state), (3, 'reserved'))
        self.assert_counts(1, 1, 0, 7)

    def test_cart_clear_and_checkout_use_serial_order(self):
        self.cart_item()
        old = self.review()

        def clear():
            return self.actor_client(self.buyer).delete(reverse('orders:cart-clear'))

        cleared, stale = self.race(clear, lambda: self.submit_as(old))
        self.assertEqual(cleared.status_code, 204)
        self.assertEqual((stale.status_code, stale.data['code']), (409, 'cart_changed'))
        self.assertFalse(CartItem.objects.exists())
        self.assert_counts(0, 0, 0, 10)
        self.cart_item()
        current = self.review()
        purchased, cleared = self.race(lambda: self.submit_as(current), clear)
        self.assertEqual((purchased.status_code, cleared.status_code), (201, 204))
        self.assertFalse(CartItem.objects.exists())
        self.assertEqual(OrderItem.objects.get().reservation_state, 'reserved')
        self.assert_counts(1, 1, 0, 8)

    def test_first_cart_state_insert_serializes_concurrent_adds(self):
        self.assertFalse(CartState.objects.exists())

        def add(quantity):
            return self.actor_client(self.buyer).post(self.cart_url(), {'product': self.product.pk, 'quantity': quantity})

        added, replaced = self.race(lambda: add(1), lambda: add(2))
        self.assertEqual((added.status_code, replaced.status_code), (201, 201))
        self.assertEqual(CartState.objects.filter(customer=self.buyer).count(), 1)
        self.assertEqual(CartItem.objects.get().quantity, 2)
        self.assert_counts(0, 0, 0, 10)

    def package_plan(self, quantity=5):
        return TrackedCelebration.objects.create(
            user=self.buyer, custom_title='Family celebration', target_date_ad=date(2026, 12, 20),
            planned_items=[{'product_id': self.product.pk, 'quantity': quantity}],
        )

    def import_as_buyer(self, plan, body):
        return import_package(self.actor_client(self.buyer), plan, body)

    def test_competing_reviewed_imports_for_same_and_different_plans_are_serialized(self):
        first = self.package_plan()
        other = self.package_plan(7)
        for competitor in (first, other):
            with self.subTest(plan=competitor.pk):
                body, _ = reviewed_package(self, first)
                competing_body, _ = reviewed_package(self, competitor)
                winner, rejected = self.race(
                    lambda: self.import_as_buyer(first, body),
                    lambda: self.import_as_buyer(competitor, competing_body),
                )
                self.assertEqual((winner.status_code, winner.data['total_units_added']), (200, 5))
                self.assertEqual((rejected.status_code, rejected.data['code']), (409, 'cart_changed'))
                self.assertEqual(self.review()['cart_revision'], winner.data['cart']['cart_revision'])
                self.assertEqual(CartItem.objects.get().quantity, 5)
                self.assertEqual(self.client.delete(reverse('orders:cart-clear')).status_code, 204)

    def test_seller_move_wins_before_import_and_import_wins_before_later_move(self):
        self.cart_item()
        plan = self.package_plan()
        body, _ = reviewed_package(self, plan)
        replacement = Shop.objects.create(owner=self.seller, name=self.shop.name, city=self.shop.city, is_verified=True)
        product_url = reverse('marketplace:product-detail', args=[self.product.pk])

        def move(shop):
            return self.actor_client(self.seller).patch(product_url, {'shop': shop.pk}, format='json')

        generation = CartState.objects.get().generation
        moved, refused = self.race(lambda: move(replacement), lambda: self.import_as_buyer(plan, body))
        self.assertEqual(moved.status_code, 200)
        self.assertEqual((refused.status_code, refused.data['code']), (409, 'merchant_changed'))
        self.assertEqual(CartItem.objects.get().quantity, 2)
        self.assertEqual(CartState.objects.get().generation, generation)
        fresh, _ = reviewed_package(self, plan)
        accepted, moved_back = self.race(lambda: self.import_as_buyer(plan, fresh), lambda: move(self.shop))
        self.assertEqual((accepted.status_code, moved_back.status_code), (200, 200))
        self.assertEqual(accepted.data['total_units_added'], 3)
        self.assertEqual(accepted.data['lines'][0]['shop_id'], replacement.pk)
        self.assertEqual(self.review()['items'][0]['product_detail']['shop'], self.shop.pk)

    def test_seller_suspension_in_either_order_serializes_with_import(self):
        plan = self.package_plan()
        body, _ = reviewed_package(self, plan)

        def suspend():
            seller = get_user_model().objects.get(pk=self.seller.pk)
            seller.is_active = False
            seller.save(update_fields=['is_active'])

        _, refused = self.race(suspend, lambda: self.import_as_buyer(plan, body))
        self.assertEqual((refused.status_code, refused.data['code']), (409, 'offer_changed'))
        self.assertFalse(CartItem.objects.exists())
        self.seller.is_active = True
        self.seller.save(update_fields=['is_active'])
        fresh, _ = reviewed_package(self, plan)
        accepted, _ = self.race(lambda: self.import_as_buyer(plan, fresh), suspend)
        self.assertEqual(accepted.status_code, 200, accepted.data)
        self.assertEqual(CartItem.objects.get().quantity, 5)
        self.assertFalse(get_user_model().objects.get(pk=self.seller.pk).is_active)

    def test_plan_import_takes_single_sorted_union_for_cart_and_new_products(self):
        other = self.make_product('Cart only', '12.00', 7)
        self.cart_item(product=other)
        plan = self.package_plan()
        body, _ = reviewed_package(self, plan)
        locks = []
        user_table = get_user_model()._meta.db_table
        plan_table = TrackedCelebration._meta.db_table
        tables = ['marketplace_product', 'marketplace_shop', user_table, plan_table]

        def observe(execute, sql, params, many, context):
            for table in tables:
                if sql.startswith('SELECT') and f'FROM "{table}"' in sql and 'FOR ' in sql:
                    locks.append((table, sql, params))
            return execute(sql, params, many, context)

        with connection.execute_wrapper(observe):
            added = self.import_as_buyer(plan, body)
        self.assertEqual(added.status_code, 200, added.content)
        self.assertEqual([table for table, _, _ in locks], tables)
        self.assertEqual(set(locks[0][2]), {self.product.pk, other.pk})
        for table, sql, _ in locks[:2]:
            self.assertIn(f'ORDER BY "{table}"."id" ASC FOR ', sql)
        # Django may order a single selected column by its ordinal or alias.
        seller_sql = locks[2][1]
        self.assertTrue(seller_sql.startswith(f'SELECT "{user_table}"."id"'))
        self.assertRegex(seller_sql, rf'ORDER BY (1|"pk"|"{user_table}"\."id") ASC FOR NO KEY UPDATE')

        self.assertCountEqual(CartItem.objects.values_list('quantity', flat=True), [2, 5])

    def test_import_blocked_on_product_leaves_plan_free_for_festival_edit(self):
        plan = self.package_plan()
        body, _ = reviewed_package(self, plan)
        started = Event()
        pids = []

        def contender(pid):
            pids.append(pid)
            started.set()
            return self.import_as_buyer(plan, body)

        with ThreadPoolExecutor(max_workers=1) as pool:
            with transaction.atomic():
                Product.objects.select_for_update().get(pk=self.product.pk)
                with connection.cursor() as cursor:
                    cursor.execute('SELECT pg_backend_pid()')
                    holder = cursor.fetchone()[0]
                future = pool.submit(_new_db_session, contender)
                self.assertTrue(started.wait(TIMEOUT))
                self.wait_for_blocker(pids[0], holder)
                # The edit path must still be able to take user then plan.
                get_user_model().objects.select_for_update(no_key=True, nowait=True).get(pk=self.buyer.pk)
                TrackedCelebration.objects.select_for_update(nowait=True).get(pk=plan.pk)
                changed = self.client.patch(
                    reverse('festivals:tracked-celebration-detail', args=[plan.pk]),
                    {'festival': None, 'notes': 'Newer save', 'readiness_version': 1}, format='json',
                )
                self.assertEqual(changed.status_code, 200, changed.data)
            refused = future.result(TIMEOUT)
        self.assertEqual((refused.status_code, refused.data['code']), (409, 'readiness_version_changed'))
        self.assertFalse(CartItem.objects.exists())

    def test_stale_stop_tracking_loses_after_save_and_late_edit_cannot_resurrect_plan(self):
        plan = self.package_plan()
        detail = reverse('festivals:tracked-celebration-detail', args=[plan.pk])

        def edit(version):
            return self.actor_client(self.buyer).patch(
                detail, {'notes': 'Edited elsewhere', 'readiness_version': version}, format='json',
            )

        def stop(version):
            return self.actor_client(self.buyer).delete(stop_tracking(plan, version))

        saved, refused = self.race(lambda: edit(1), lambda: stop(1))
        self.assertEqual(saved.status_code, 200)
        self.assertEqual((refused.status_code, refused.data['code']), (409, 'readiness_version_changed'))
        plan.refresh_from_db()
        self.assertEqual((plan.notes, plan.readiness_version), ('Edited elsewhere', 2))
        removed, late = self.race(lambda: stop(2), lambda: edit(2))
        self.assertEqual((removed.status_code, late.status_code), (204, 404))
        self.assertFalse(TrackedCelebration.objects.filter(pk=plan.pk).exists())

    def test_festival_import_wins_and_original_checkout_cannot_consume_its_addition(self):
        self.cart_item()
        review = self.review()
        event = TrackedCelebration.objects.create(
            user=self.buyer, custom_title='Synthetic gathering', target_date_ad=date(2026, 12, 20),
            planned_items=[{'product_id': self.product.pk, 'quantity': 5}],
        )
        body, _ = reviewed_package(self, event)
        imported, stale = self.race(
            lambda: self.import_as_buyer(event, body),
            lambda: self.submit_as(review),
        )
        self.assertEqual(imported.status_code, 200, imported.data)
        self.assertEqual(imported.data['total_units_added'], 3)
        self.assertEqual((stale.status_code, stale.data['code']), (409, 'cart_changed'))
        self.assertEqual(CartItem.objects.get().quantity, 5)
        event.refresh_from_db()
        self.assertFalse(event.is_package_ordered)
        self.assertIsNone(event.supplies_state)

        current = self.review()
        before_purchase, _ = reviewed_package(self, event)
        purchased, imported_again = self.race(
            lambda: self.submit_as(current),
            lambda: self.import_as_buyer(event, before_purchase),
        )
        self.assertEqual(purchased.status_code, 201, purchased.data)
        self.assertEqual((imported_again.status_code, imported_again.data['code']), (409, 'cart_changed'))
        self.assertFalse(CartItem.objects.exists())
        # A deliberate fresh review can still top up after purchase.
        after_purchase, _ = reviewed_package(self, event)
        self.assertEqual(self.import_as_buyer(event, after_purchase).status_code, 200)
        self.assertEqual(CartItem.objects.get().quantity, 5)
        self.assertEqual((OrderItem.objects.get().quantity, OrderItem.objects.get().reservation_state), (5, 'reserved'))
        self.assert_counts(1, 1, 0, 5)

    def test_plan_save_fences_stale_attestation_and_package_import(self):
        event = TrackedCelebration.objects.create(
            user=self.buyer, custom_title='Gathering', target_date_ad=date(2026, 12, 20),
            planned_items=[{'product_id': self.product.pk, 'quantity': 2}],
        )
        detail = reverse('festivals:tracked-celebration-detail', args=[event.pk])

        def resize(quantity, version):
            return self.actor_client(self.buyer).patch(
                detail, {'planned_items': [{'product_id': self.product.pk, 'quantity': quantity}],
                         'readiness_version': version}, format='json',
            )

        saved, stale = self.race(
            lambda: resize(3, 1),
            lambda: self.actor_client(self.buyer).patch(
                detail, {'supplies_state': 'ready', 'readiness_version': 1}, format='json',
            ),
        )
        self.assertEqual(saved.status_code, 200, saved.data)
        self.assertEqual((stale.status_code, stale.data['code']), (409, 'readiness_version_changed'))
        event.refresh_from_db()
        body, _ = reviewed_package(self, event)
        changed, stale_import = self.race(
            lambda: resize(4, 2),
            lambda: self.import_as_buyer(event, body),
        )
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual((stale_import.status_code, stale_import.data['code']), (409, 'readiness_version_changed'))
        self.assertFalse(CartItem.objects.exists())

    def test_concurrent_festival_assignments_accept_only_one_new_association(self):
        festival = Festival.objects.create(
            slug='synthetic-festival', name_en='Synthetic festival', date_start=date(2026, 12, 20),
            bs_year=2083, bs_month=9, bs_day=5,
        )
        first, second = [
            TrackedCelebration.objects.create(
                user=self.buyer, custom_title=title, target_date_ad=festival.date_start,
            )
            for title in ('First plan', 'Second plan')
        ]

        def assign(plan):
            return self.actor_client(self.buyer).patch(
                reverse('festivals:tracked-celebration-detail', args=[plan.pk]),
                {'festival': festival.pk, 'readiness_version': 1}, format='json',
            )

        accepted, rejected = self.race(lambda: assign(first), lambda: assign(second))
        self.assertEqual(accepted.status_code, 200, accepted.data)
        self.assertEqual((rejected.status_code, rejected.data['code']), (409, 'festival_already_tracked'))
        self.assertEqual(
            list(TrackedCelebration.objects.filter(user=self.buyer, festival=festival).values_list('pk', flat=True)),
            [first.pk],
        )

    def test_last_unit_cannot_be_oversold_by_two_customers(self):
        Product.objects.filter(pk=self.product.pk).update(stock=1)
        self.cart_item(quantity=1)
        self.cart_item(actor=self.other, quantity=1)
        left = self.review()
        right = self.review(self.actor_client(self.other))
        purchase, unavailable = self.race(lambda: self.submit_as(left), lambda: self.submit_as(right, self.other))
        self.assertEqual(purchase.status_code, 201, purchase.data)
        self.assertEqual(unavailable.status_code, 400, unavailable.data)
        self.assertIn('Insufficient stock', unavailable.data['detail'])
        self.assert_counts(1, 1, 0, 0)
        self.assertEqual((CartItem.objects.get().user_id, CartItem.objects.get().quantity), (self.other.pk, 1))
        self.assertEqual((OrderItem.objects.get().quantity, OrderItem.objects.get().reservation_state), (1, 'reserved'))

    def test_opposite_cart_insertion_order_locks_multiple_products_then_shops(self):
        second_product = self.make_product('Second checkout product', '49.50', 7)
        self.cart_item()
        self.cart_item(product=second_product, quantity=1)
        self.cart_item(actor=self.other, product=second_product, quantity=1)
        self.cart_item(actor=self.other)
        a = self.review()
        b = self.review(self.actor_client(self.other))

        def checkout_with_sql_evidence(review, actor):
            acquired = []

            def observe(execute, sql, params, many, context):
                for table in ('marketplace_product', 'marketplace_shop'):
                    if sql.startswith('SELECT') and f'FROM "{table}"' in sql and 'FOR ' in sql:
                        self.assertIn(f'ORDER BY "{table}"."id" ASC FOR ', sql)
                        acquired.append(table)
                return execute(sql, params, many, context)

            with connection.execute_wrapper(observe):
                response = self.submit_as(review, actor)
            self.assertEqual(acquired, ['marketplace_product', 'marketplace_shop'])
            return response

        first, second = self.race(lambda: checkout_with_sql_evidence(a, self.buyer),
                                  lambda: checkout_with_sql_evidence(b, self.other))
        self.assertEqual((first.status_code, second.status_code), (201, 201))
        self.assert_counts(2, 4, 0, 6)
        second_product.refresh_from_db()
        self.assertEqual(second_product.stock, 5)
        self.assertFalse(CartItem.objects.exists())
        self.assertCountEqual(OrderItem.objects.values_list('quantity', 'reservation_state'), [(2, 'reserved'), (1, 'reserved')] * 2)

    def test_catalog_deletions_and_checkout_serialize_in_both_orders(self):
        transient = self.make_product('Deleted first', '12.34', 5)
        self.cart_item(product=transient)
        review = self.review()
        seller_product = reverse('marketplace:product-detail', args=[transient.pk])
        deleted, stale = self.race(
            lambda: self.actor_client(self.seller).delete(seller_product),
            lambda: self.submit_as(review),
        )
        self.assertEqual(deleted.status_code, 204)
        self.assertEqual((stale.status_code, stale.data['code']), (409, 'cart_changed'))
        self.assertFalse(Product.objects.filter(pk=transient.pk).exists())
        self.assertFalse(CartItem.objects.exists())
        self.assert_counts(0, 0, 0, 10)

        self.cart_item()
        second = self.review()
        seller_shop = reverse('marketplace:shop-detail', args=[self.shop.pk])
        purchase, protected = self.race(
            lambda: self.submit_as(second),
            lambda: self.actor_client(self.seller).delete(seller_shop),
        )
        self.assertEqual(purchase.status_code, 201, purchase.data)
        self.assertEqual(protected.status_code, 409, protected.data)
        self.assertTrue(Shop.objects.filter(pk=self.shop.pk).exists())
        self.assert_counts(1, 1, 0, 8)
        self.assertFalse(CartItem.objects.exists())
        self.assertEqual(OrderItem.objects.get().reservation_state, 'reserved')

    def test_catalog_deletion_rechecks_current_owner_after_waiting_on_admin_transfer(self):
        successor = get_user_model().objects.create_user(
            username='checkout-successor', email='checkout-successor@example.invalid', role='seller',
        )

        def transfer():
            shop = Shop.objects.get(pk=self.shop.pk)
            shop.owner = successor
            admin.site._registry[Shop].save_model(None, shop, SimpleNamespace(changed_data=['owner']), True)

        self.cart_item()
        original_review = self.review()
        url = reverse('marketplace:product-detail', args=[self.product.pk])
        _, stale_delete = self.race(transfer, lambda: self.actor_client(self.seller).delete(url))
        self.assertEqual(stale_delete.status_code, 403, stale_delete.data)
        self.product.refresh_from_db()
        self.assertEqual(self.product.shop.owner_id, successor.pk)
        self.assertEqual(CartItem.objects.get().product_id, self.product.pk)
        self.assertEqual(self.submit(original_review).data['code'], 'cart_changed')
        self.assert_counts(0, 0, 0, 10)

    def test_shop_delete_cannot_expand_to_a_product_added_during_lock_wait(self):
        started = Event()
        pids = {}
        shop_url = reverse('marketplace:shop-detail', args=[self.shop.pk])

        def delete_shop(pid):
            pids['delete'] = pid
            started.set()
            return self.actor_client(self.seller).delete(shop_url)

        with ThreadPoolExecutor(max_workers=1) as pool:
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute('SELECT pg_backend_pid()')
                    observer = cursor.fetchone()[0]
                Product.objects.select_for_update().get(pk=self.product.pk)
                deletion = pool.submit(_new_db_session, delete_shop)
                self.assertTrue(started.wait(TIMEOUT))
                self.wait_for_blocker(pids['delete'], observer)
                catalog = self.actor_client(self.seller)
                added = catalog.post(reverse('marketplace:product-list'), {
                    'shop': self.shop.pk, 'name_en': 'Introduced during deletion', 'price': '25.00', 'stock': 2,
                }, format='json')
                self.assertEqual(added.status_code, 201, added.data)
            refused = deletion.result(TIMEOUT)
        self.assertEqual(refused.status_code, 409, refused.data)
        self.assertIn('changed during deletion', refused.data['detail'])
        self.assertEqual(Product.objects.filter(shop=self.shop).count(), 2)
        self.assert_counts(0, 0, 0, 10)

    def test_checkout_can_use_last_unit_released_by_concurrent_cancellation(self):
        Product.objects.filter(pk=self.product.pk).update(stock=1)
        self.cart_item(actor=self.other, quantity=1)
        first_review = self.review(self.actor_client(self.other))
        self.assertEqual(self.submit_as(first_review, self.other).status_code, 201)
        original = Order.objects.get()
        self.cart_item(quantity=1)
        next_review = self.review()
        cancelled, ordered = self.race(
            lambda: self.actor_client(self.other).post(reverse('orders:order-cancel', args=[original.pk])),
            lambda: self.submit_as(next_review),
        )
        self.assertEqual((cancelled.status_code, ordered.status_code), (200, 201))
        self.assert_counts(2, 2, 0, 0)
        self.assertCountEqual(OrderItem.objects.values_list('quantity', 'reservation_state'), [(1, 'released'), (1, 'reserved')])
        self.assertFalse(CartItem.objects.exists())

    def test_uncommitted_multishop_reservations_are_invisible_and_rollback_together(self):
        other_product = self.make_product('Rollback second shop', '49.50', 7)
        self.cart_item()
        self.cart_item(product=other_product, quantity=1)
        review = self.review()
        held, release = Event(), Event()
        create = OrderTrackingEvent.objects.create

        def fail_after_second_shop(**fields):
            if fields['order'].shop_id == other_product.shop_id:
                held.set()
                self.assertTrue(release.wait(TIMEOUT))
                raise RuntimeError('Synthetic failure after both reservation and stock writes')
            return create(**fields)

        with patch.object(OrderTrackingEvent.objects, 'create', side_effect=fail_after_second_shop), ThreadPoolExecutor(max_workers=1) as pool:
            request = pool.submit(_new_db_session, lambda pid: self.submit_as(review, method='esewa'))
            try:
                self.assertTrue(held.wait(TIMEOUT))
                self.assert_counts(0, 0, 0, 10)
                self.assertFalse(OrderItem.objects.exists())
                self.assertEqual(CartItem.objects.count(), 2)
                self.assertEqual(Product.objects.get(pk=other_product.pk).stock, 7)
            finally:
                release.set()
            self.assertEqual(request.result(TIMEOUT).status_code, 500)
        self.assert_counts(0, 0, 0, 10)
        self.assertFalse(OrderItem.objects.exists())
        self.assertEqual(CartItem.objects.count(), 2)
        self.assertEqual(self.submit_as(review, method='esewa').status_code, 201)
        self.assert_counts(1, 2, 1, 8)

    def test_cancel_before_claim_blocks_provider_then_claim_before_cancel_holds_original(self):
        self.cart_item(quantity=1)
        cancelled_review = self.review()
        self.assertEqual(self.submit_as(cancelled_review, method='khalti').status_code, 201)
        tx = PaymentTransaction.objects.get()
        cancel = reverse('orders:payment-cancel', args=[tx.transaction_uuid])
        init = self.intent_url(cancelled_review, 'checkout-initialize')
        with patch(PROVIDER) as provider:
            cancelled, denied = self.race(
                lambda: self.actor_client(self.buyer).post(cancel), lambda: self.actor_client(self.buyer).post(init),
            )
            provider.assert_not_called()
        self.assertEqual((cancelled.status_code, denied.status_code, denied.data['payment_state']), (200, 409, 'cancelled'))
        self.assertEqual(OrderItem.objects.get().reservation_state, 'released')
        self.assert_counts(1, 1, 1, 10)

        self.cart_item()
        review = self.review()
        self.assertEqual(self.submit_as(review, method='khalti').status_code, 201)
        held = PaymentTransaction.objects.exclude(pk=tx.pk).get()
        order = held.orders.get()
        init = self.intent_url(review, 'checkout-initialize')
        entered, release = Event(), Event()

        def provider(*args, **kwargs):
            self.assertTrue(connection.get_autocommit())
            self.assertFalse(connection.in_atomic_block)
            entered.set()
            self.assertTrue(release.wait(TIMEOUT))
            return khalti_session()

        with patch(PROVIDER, side_effect=provider) as send, ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(_new_db_session, lambda pid: self.actor_client(self.buyer).post(init))
            try:
                self.assertTrue(entered.wait(TIMEOUT))
                held.refresh_from_db()
                self.assertEqual(held.initiation_state, 'dispatching')
                self.assertEqual(self.client.post(init).status_code, 202)
                for route, reference in (('payment-cancel', held.transaction_uuid), ('order-cancel', order.pk)):
                    self.assertEqual(self.client.post(reverse(f'orders:{route}', args=[reference])).status_code, 409)
                seller = self.actor_client(self.seller)
                for next_state in ('cancelled', 'confirmed'):
                    response = seller.post(reverse('orders:order-update-status', args=[order.pk]), {'status': next_state})
                    self.assertEqual(response.status_code, 409)
                self.assertEqual(order.items.get().reservation_state, 'reserved')
            finally:
                release.set()
            self.assertEqual(pending.result(TIMEOUT).data, {'payment_state': 'ready'})
            send.assert_called_once()
        self.assert_counts(2, 2, 2, 8)


@skipUnless(connection.vendor == 'postgresql', 'Requires disposable PostgreSQL schema transitions and constraints')
class CheckoutMigrationPostgresTests(CheckoutFixtures, TransactionTestCase):
    client_class = APIClient

    @staticmethod
    def migrate(target):
        executor = MigrationExecutor(connection)
        executor.migrate([target])
        return executor.loader.project_state([target]).apps

    def tearDown(self):
        self.restore_latest_migrations()
        super().tearDown()

    @staticmethod
    def restore_latest_migrations():
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())

    def test_forward_preserves_legacy_links_and_empty_schema_can_reverse(self):
        old = self.migrate(ORDERS_FULFILLMENT)
        historical = old.get_model('orders', 'Order').objects.create(
            customer_id=self.buyer.pk, shop_id=self.shop.pk, subtotal=125.25, total=125.25,
            payment_method='khalti', is_paid=True, payment_status='paid',
        )
        line = old.get_model('orders', 'OrderItem').objects.create(
            order_id=historical.pk, product_id=self.product.pk, quantity=1, unit_price=125.25, line_total=125.25,
        )
        attempt = old.get_model('orders', 'PaymentTransaction').objects.create(
            transaction_uuid='synthetic-legacy-uuid', user_id=self.buyer.pk, gateway='khalti', amount=125.25,
            status='completed', pidx='synthetic-legacy-pidx', raw_response={'synthetic': True},
        )
        attempt.orders.add(historical)
        receipt = old.get_model('orders', 'PaymentReconciliationReceipt').objects.create(
            payment_id=attempt.pk, gateway='khalti', provider_payment_id=attempt.pidx, provider_reference='fixture-ref',
            expected_amount=125.25, received_amount=124.25, verified_at=timezone.now(), reason='amount_mismatch',
            order_snapshot=[], verification_evidence={'synthetic': True},
        )
        item = old.get_model('orders', 'CartItem').objects.create(user_id=self.buyer.pk, product_id=self.product.pk, quantity=1)

        for target in (ORDERS_CHECKOUT, ORDERS_FULFILLMENT, ORDERS_CHECKOUT):
            state = self.migrate(target)
            loaded = state.get_model('orders', 'PaymentTransaction').objects.get(pk=attempt.pk)
            self.assertEqual((loaded.pidx, loaded.raw_response), ('synthetic-legacy-pidx', {'synthetic': True}))
            self.assertEqual(list(loaded.orders.values_list('pk', flat=True)), [historical.pk])
            self.assertIsNone(state.get_model('orders', 'OrderItem').objects.get(pk=line.pk).reservation_state)
            self.assertEqual(state.get_model('orders', 'CartItem').objects.get(pk=item.pk).quantity, 1)
            self.assertEqual(state.get_model('orders', 'PaymentReconciliationReceipt').objects.get(pk=receipt.pk).verification_evidence,
                             {'synthetic': True})
            if target == ORDERS_CHECKOUT:
                self.assertIsNone(loaded.checkout_id)
                self.assertIsNone(loaded.initiation_state)
                self.assertFalse(CartState.objects.exists())
        self.restore_latest_migrations()
        self.review()
        self.assertEqual(CartState.objects.filter(customer=self.buyer).count(), 1)

    def test_database_constraints_and_reversal_refusal_preserve_purchase_and_retired_keys(self):
        self.cart_item()
        abandoned = self.review()
        self.assertEqual(self.abandon(abandoned).status_code, 200)
        with self.assertRaises(IrreversibleError):
            self.migrate(ORDERS_FULFILLMENT)
        self.assertIn(ORDERS_CHECKOUT, MigrationRecorder(connection).applied_migrations())
        self.assertEqual(Checkout.objects.get().disposition, 'abandoned')
        self.restore_latest_migrations()
        self.assertEqual(self.submit(self.review(), method='khalti').status_code, 201)
        checkout = Checkout.objects.get(disposition='committed')

        def copy_checkout(**overrides):
            fields = {field: getattr(checkout, field) for field in (
                'cart_id', 'key', 'source_generation', 'source_revision', 'disposition', 'fingerprint_version', 'fingerprint',
            )}
            return Checkout.objects.create(**{**fields, **overrides})

        for invalid in (
            lambda: copy_checkout(source_generation=uuid4()),
            lambda: copy_checkout(key=uuid4()),
            lambda: copy_checkout(key=uuid4(), source_generation=uuid4(), fingerprint=''),
            lambda: Order.objects.create(checkout=checkout, shop=self.shop, customer=self.buyer, subtotal=0, total=0),
            lambda: PaymentTransaction.objects.create(checkout=checkout, transaction_uuid='duplicate-attempt',
                                                      user=self.buyer, gateway='khalti', amount=1, initiation_state='not_started'),
            lambda: PaymentTransaction.objects.filter(checkout=checkout).update(initiation_state='dispatching'),
        ):
            with self.assertRaises(IntegrityError), transaction.atomic():
                invalid()
        with self.assertRaises(IrreversibleError):
            self.migrate(ORDERS_FULFILLMENT)
        self.assertIn(ORDERS_CHECKOUT, MigrationRecorder(connection).applied_migrations())
        self.assert_counts(1, 1, 1, 8, tombstones=1)
