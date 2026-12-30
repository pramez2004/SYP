"""Planner review and import contracts on current and historical saved packages."""
from datetime import date
from decimal import Decimal
from time import time
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from rest_framework.test import APIClient, APITestCase

from apps.marketplace.models import Product, Shop
from apps.orders.models import CartItem, CartState, Checkout, Order, OrderItem, PaymentTransaction
from apps.orders.test_checkout import CheckoutFixtures, PROVIDER
from apps.pandits.models import PanditBooking

from .models import LifeRitual, TrackedCelebration


def detail(plan):
    return reverse('festivals:tracked-celebration-detail', args=[plan.pk])


def reviewed_package(case, plan):
    cart = case.client.get(reverse('orders:cart-list'))
    case.assertEqual(cart.status_code, 200)
    body = {'readiness_version': plan.readiness_version, 'cart_revision': cart.data['cart_revision']}
    reviewed = case.client.post(detail(plan) + 'package-review/', body, format='json')
    case.assertEqual(reviewed.status_code, 200, reviewed.content)
    case.assertIn('no-store', reviewed['Cache-Control'])
    case.assertEqual(reviewed.data['tracked_celebration_id'], plan.pk)
    case.assertEqual(reviewed.data['cart_revision'], body['cart_revision'])
    case.assertEqual(reviewed.data['readiness_version'], plan.readiness_version)
    case.assertTrue(reviewed.data['expires_at'])
    return {**body, 'review_proof': reviewed.data['review_proof']}, reviewed.data['lines']


def import_package(client, plan, body):
    return client.post(detail(plan) + 'import-reviewed-package/', body, format='json')


def stop_tracking(plan, version):
    return detail(plan) + f'stop-tracking/?readiness_version={version}'


class PackageReviewTests(CheckoutFixtures, APITestCase):
    def plan(self, *products, **fields):
        items = [{'product_id': product.pk, 'quantity': target} for product, target in products]
        return TrackedCelebration.objects.create(
            user=self.buyer, custom_title='Family occasion', target_date_ad=date(2026, 12, 24),
            planned_items=items, **fields,
        )

    def assert_refused(self, plan, body, code, status=409):
        # An unchanged generation alone cannot prove the absence of writes.
        models = (TrackedCelebration, CartState, CartItem, Checkout, Order, OrderItem, PaymentTransaction)

        def snapshot():
            return [list(model.objects.order_by('pk').values()) for model in models]

        before = snapshot()
        with CaptureQueriesContext(connection) as queries:
            result = import_package(self.client, plan, body)
        self.assertEqual(result.status_code, status, result.content)
        self.assertEqual(result.data['code'], code)
        self.assertIn('no-store', result['Cache-Control'])
        self.assertEqual(snapshot(), before)
        self.assertFalse([
            q['sql'] for q in queries if q['sql'].startswith(('INSERT ', 'UPDATE ', 'DELETE '))
            and ('orders_cartitem' in q['sql'] or 'orders_cartstate' in q['sql'])
        ])

    def test_legacy_and_missing_preconditions_cannot_bootstrap_or_mutate_a_cart(self):
        plan = self.plan((self.product, 5))
        for payload in ({}, {'readiness_version': 1}, {'items': plan.planned_items}):
            response = self.client.post(detail(plan) + 'add-package-to-cart/', payload, format='json')
            self.assertEqual((response.status_code, response.data['code']), (428, 'review_required'))
        self.assert_refused(plan, {}, 'review_required', 428)
        self.assertFalse(CartState.objects.exists())
        body, _ = reviewed_package(self, plan)
        self.assertEqual(CartState.objects.filter(customer=self.buyer).count(), 1)
        for field in body:
            self.assert_refused(plan, {k: v for k, v in body.items() if k != field}, 'review_required', 428)
        CartState.objects.filter(customer=self.buyer).delete()
        self.assert_refused(plan, body, 'cart_changed')
        self.assertFalse(CartState.objects.exists())
        self.assertFalse(CartItem.objects.exists())

    def test_import_rejects_unsigned_overrides_and_mismatched_review_context(self):
        plan = self.plan((self.product, 5))
        body, _ = reviewed_package(self, plan)
        for override in ({'items': []}, {'shop_id': self.shop.pk}, {'readiness_version': True}, {'cart_revision': 'x'}):
            with self.subTest(override=override):
                self.assert_refused(plan, {**body, **override}, 'invalid_request', 400)
        self.assert_refused(plan, {**body, 'review_proof': body['review_proof'] + 'x'}, 'review_invalid')
        self.assert_refused(self.plan((self.product, 5)), body, 'review_invalid')
        # A bad historical writer may even have changed the package without incrementing version.
        plan.planned_items[0]['quantity'] = 9
        plan.save(update_fields=['planned_items'])
        self.assertEqual(import_package(self.client, plan, body).status_code, 409)
        self.assertFalse(CartItem.objects.exists())

    def test_expiry_and_duplicate_json_fields_require_another_review(self):
        plan = self.plan((self.product, 5))
        body, _ = reviewed_package(self, plan)
        with patch('django.core.signing.time.time', return_value=time() + 600):
            self.assert_refused(plan, body, 'review_expired')
        request = ('{"readiness_version":1,"readiness_version":1,"cart_revision":"'
                   + body['cart_revision'] + '","review_proof":"' + body['review_proof'] + '"}')
        response = self.client.post(detail(plan) + 'import-reviewed-package/', request, content_type='application/json')
        self.assertEqual((response.status_code, response.data['code']), (400, 'invalid_request'))
        self.assertFalse(CartItem.objects.exists())

    def test_plan_endpoints_mask_other_owners_and_reject_inactive_or_anonymous_access(self):
        plan = self.plan((self.product, 5))
        body, _ = reviewed_package(self, plan)
        self.other.is_active = False
        self.other.save(update_fields=['is_active'])
        for client, expected in (
            (APIClient(), 401), (self.actor_client(self.seller), 404), (self.actor_client(self.other), 403),
        ):
            for response in (
                client.post(detail(plan) + 'package-review/', {'readiness_version': 1,
                            'cart_revision': body['cart_revision']}, format='json'),
                import_package(client, plan, body), client.delete(stop_tracking(plan, 1)),
            ):
                self.assertEqual(response.status_code, expected, response.content)
                self.assertNotIn(plan.custom_title, str(response.data))
                self.assertNotIn('review_proof', response.data)
            if expected == 404:
                absent = client.delete('/api/festivals/tracked/99999999/stop-tracking/?readiness_version=1')
                self.assertEqual(client.delete(stop_tracking(plan, 1)).data, absent.data)
        self.assertTrue(TrackedCelebration.objects.filter(pk=plan.pk).exists())
        self.assertFalse(CartItem.objects.exists())

    def test_board_b_historical_lines_use_live_shops_and_preserve_readiness(self):
        flower_shop = Shop.objects.create(owner=self.seller, name='Itahari Flower Shop', city='Itahari', is_verified=True)
        lamps = self.make_product('Clay lamps', '25.00', 10, self.shop)
        wicks = self.make_product('Cotton wicks', '10.00', 12, self.shop)
        flowers = self.make_product('Marigold garlands', '75.00', 0, flower_shop)
        prices = {p.pk: Decimal(p.price) for p in (lamps, wicks, flowers)}
        plan = self.plan((lamps, 18), (wicks, 12), (flowers, 4), supplies_state='pending')
        plan.planned_items[0].update(shop_id=flower_shop.pk, shop_name='Untrusted snapshot')
        plan.save(update_fields=['planned_items'])
        self.cart_item(product=lamps, quantity=3)
        self.cart_item(product=wicks, quantity=2)
        before = self.client.get(detail(plan)).data
        body, lines = reviewed_package(self, plan)
        by_id = {row['product_id']: row for row in lines}
        self.assertEqual(by_id[lamps.pk]['shop_id'], self.shop.pk)
        self.assertEqual(by_id[lamps.pk]['shop_name'], self.shop.name)
        self.assertEqual(by_id[flowers.pk]['shop_id'], flower_shop.pk)
        response = import_package(self.client, plan, body)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIn('no-store', response['Cache-Control'])
        receipt = response.data
        self.assertEqual((receipt['outcome'], receipt['added_count'], len(receipt['skipped_items'])), ('partial', 2, 2))
        self.assertEqual((receipt['total_units_requested'], receipt['total_units_added'],
                          receipt['total_units_shortfall']), (34, 17, 12))
        self.assertNotEqual(receipt['cart']['cart_revision'], body['cart_revision'])
        for field, units, estimate in (
            ('requested_quantity', 34, 870), ('previous_quantity', 5, 95),
            ('added_quantity', 17, 275), ('covered_quantity', 22, 370), ('shortfall_quantity', 12, 500),
        ):
            self.assertEqual(sum(row[field] for row in receipt['lines']), units)
            self.assertEqual(sum(prices[row['product_id']] * row[field] for row in receipt['lines']), estimate)
        self.assertEqual(receipt['cart']['cart_total'], '370.00')
        self.assertEqual(before['readiness_percent'], 25)
        self.assertEqual(self.client.get(detail(plan)).data, before)
        self.assertFalse(Order.objects.exists())

    def test_mixed_package_and_equal_display_shop_switch_fail_before_first_write(self):
        stable = self.make_product('Unchanged', '3.00', 8, self.shop)
        plan = self.plan((stable, 5), (self.product, 5))
        self.cart_item(quantity=2)
        body, original = reviewed_package(self, plan)
        other = get_user_model().objects.create_user(username='next', email='next@example.invalid', role='seller')
        replacement = Shop.objects.create(owner=other, name=self.shop.name, city=self.shop.city, is_verified=True)
        Product.objects.filter(pk=self.product.pk).update(shop=replacement)
        self.assert_refused(plan, body, 'merchant_changed')
        self.assertEqual(CartItem.objects.get().quantity, 2)
        fresh, lines = reviewed_package(self, plan)
        self.assertEqual(original[0]['merchant_reference'], lines[0]['merchant_reference'])
        self.assertNotEqual(original[1]['merchant_reference'], lines[1]['merchant_reference'])
        self.assertIn(replacement.pk, [line['shop_id'] for line in lines])
        result = import_package(self.client, plan, fresh)
        self.assertEqual(result.data['total_units_added'], 8)

    def test_owner_only_change_is_detected_without_any_cart_or_shop_label_change(self):
        plan = self.plan((self.product, 5))
        body, original = reviewed_package(self, plan)
        other = get_user_model().objects.create_user(username='successor', email='s@example.invalid', role='seller')
        Shop.objects.filter(pk=self.shop.pk).update(owner=other)
        self.assertEqual(self.review()['cart_revision'], body['cart_revision'])
        self.assert_refused(plan, body, 'merchant_changed')
        _, current = reviewed_package(self, plan)
        self.assertNotEqual(original[0]['merchant_reference'], current[0]['merchant_reference'])

    def test_shop_change_with_no_shortfall_still_invalidates_the_review(self):
        self.cart_item(quantity=7)
        plan = self.plan((self.product, 5))
        body, _ = reviewed_package(self, plan)
        replacement = Shop.objects.create(owner=self.seller, name='Other', city=self.shop.city, is_verified=True)
        Product.objects.filter(pk=self.product.pk).update(shop=replacement)
        self.assert_refused(plan, body, 'merchant_changed')
        fresh, _ = reviewed_package(self, plan)
        result = import_package(self.client, plan, fresh)
        self.assertEqual(result.data['total_units_added'], 0)
        self.assertEqual(result.data['cart']['cart_revision'], fresh['cart_revision'])
        self.assertEqual(CartItem.objects.get().quantity, 7)

    def test_rename_and_city_change_require_fresh_review_without_claiming_ownership_change(self):
        plan = self.plan((self.product, 5))
        for edit in ({'name': 'Renamed'}, {'city': 'Itahari'}):
            body, _ = reviewed_package(self, plan)
            Shop.objects.filter(pk=self.shop.pk).update(**edit)
            self.assert_refused(plan, body, 'offer_changed')

    def test_ineligible_products_hide_merchant_information_and_cannot_supply_new_units(self):
        plan = self.plan((self.product, 5))
        for model, obj, field, value in (
            (Shop, self.shop, 'is_verified', False),
            (Shop, self.shop, 'is_active', False),
            (Product, self.product, 'is_available', False),
            (get_user_model(), self.seller, 'is_active', False),
            (get_user_model(), self.seller, 'role', 'customer'),
        ):
            with self.subTest(model=model.__name__, field=field):
                original = getattr(obj, field)
                body, _ = reviewed_package(self, plan)
                model.objects.filter(pk=obj.pk).update(**{field: value})
                self.assert_refused(plan, body, 'offer_changed')
                fresh, lines = reviewed_package(self, plan)
                self.assertFalse(lines[0]['available'])
                self.assertNotIn('merchant_reference', lines[0])
                receipt = import_package(self.client, plan, fresh)
                self.assertEqual(receipt.data['total_units_added'], 0)
                self.assertEqual(receipt.data['lines'][0]['reason'], 'unavailable')
                for evidence in (lines, receipt.data):
                    self.assertNotIn(self.product.name_en, str(evidence))
                    self.assertNotIn(self.shop.name, str(evidence))
                    self.assertNotIn('suspend', str(evidence).lower())
                model.objects.filter(pk=obj.pk).update(**{field: original})
                self.assert_refused(plan, fresh, 'offer_changed')
        self.assertFalse(CartItem.objects.exists())

    def test_reviewed_unavailable_product_cannot_be_replaced_by_a_listing(self):
        plan = self.plan((self.product, 5))
        body, _ = reviewed_package(self, plan)
        self.product.delete()
        self.assertEqual(import_package(self.client, plan, body).status_code, 409)
        fresh, lines = reviewed_package(self, plan)
        self.assertFalse(lines[0]['available'])
        result = import_package(self.client, plan, fresh)
        self.assertEqual((result.data['lines'][0]['reason'], result.data['total_units_shortfall']), ('missing', 5))
        self.assertFalse(CartItem.objects.exists())

    def test_zero_add_replay_after_restock_needs_a_deliberate_fresh_review(self):
        plan = self.plan((self.product, 5))
        Product.objects.filter(pk=self.product.pk).update(stock=0)
        body, lines = reviewed_package(self, plan)
        self.assertEqual((lines[0]['covered_quantity'], lines[0]['added_quantity']), (0, 0))
        for _ in range(2):
            result = import_package(self.client, plan, body)
            self.assertEqual((result.data['outcome'], result.data['total_units_added']), ('none_added', 0))
            self.assertEqual(result.data['cart']['cart_revision'], body['cart_revision'])
        Product.objects.filter(pk=self.product.pk).update(stock=5)
        self.assert_refused(plan, body, 'quantity_changed')
        fresh, _ = reviewed_package(self, plan)
        self.assertEqual(import_package(self.client, plan, fresh).data['total_units_added'], 5)
        self.assert_refused(plan, fresh, 'cart_changed')
        self.assertEqual(CartItem.objects.get().quantity, 5)

    def test_positive_review_cannot_complete_as_a_replayable_zero_add(self):
        plan = self.plan((self.product, 5))
        self.cart_item(quantity=2)
        positive, _ = reviewed_package(self, plan)
        Product.objects.filter(pk=self.product.pk).update(stock=2)
        self.assert_refused(plan, positive, 'quantity_changed')
        zero, _ = reviewed_package(self, plan)
        self.assertEqual(import_package(self.client, plan, zero).data['total_units_added'], 0)
        Product.objects.filter(pk=self.product.pk).update(stock=4)
        self.assert_refused(plan, zero, 'quantity_changed')
        fresh, _ = reviewed_package(self, plan)
        self.assertEqual(import_package(self.client, plan, fresh).data['total_units_added'], 2)

    def test_stock_shrinks_to_partial_and_increase_above_reviewed_coverage_requires_consent(self):
        plan = self.plan((self.product, 5))
        self.cart_item(quantity=1)
        Product.objects.filter(pk=self.product.pk).update(stock=3)
        body, lines = reviewed_package(self, plan)
        self.assertEqual((lines[0]['covered_quantity'], lines[0]['added_quantity']), (3, 2))
        Product.objects.filter(pk=self.product.pk).update(stock=4)
        self.assert_refused(plan, body, 'quantity_changed')
        Product.objects.filter(pk=self.product.pk).update(stock=2)
        result = import_package(self.client, plan, body)
        self.assertEqual((result.data['outcome'], result.data['total_units_added'],
                          result.data['total_units_shortfall']), ('partial', 1, 3))

    def test_cart_edits_remove_clear_and_lost_response_are_fenced(self):
        plan = self.plan((self.product, 5))
        item = self.cart_item()
        url = reverse('orders:cart-detail', args=[item.pk])
        other_device = self.actor_client(self.buyer)
        body, _ = reviewed_package(self, plan)
        self.assertEqual(other_device.patch(url, {'quantity': 1}, format='json').status_code, 200)
        self.assert_refused(plan, body, 'cart_changed')
        body, _ = reviewed_package(self, plan)
        self.assertEqual(other_device.delete(url).status_code, 204)
        self.assert_refused(plan, body, 'cart_changed')
        body, _ = reviewed_package(self, plan)
        self.assertEqual(import_package(self.client, plan, body).data['total_units_added'], 5)
        self.assert_refused(plan, body, 'cart_changed')
        new_review, _ = reviewed_package(self, plan)
        self.assertEqual(other_device.delete(reverse('orders:cart-clear')).status_code, 204)
        for stale in (body, new_review):
            self.assert_refused(plan, stale, 'cart_changed')
        self.assertFalse(CartItem.objects.exists())

    def test_full_revision_covers_unrelated_cart_product_even_without_generation_change(self):
        plan = self.plan((self.product, 5))
        unrelated = self.make_product('Other item', '20.00', 5)
        self.cart_item(product=unrelated)
        body, _ = reviewed_package(self, plan)
        generation = CartState.objects.get().generation
        Product.objects.filter(pk=unrelated.pk).update(price='22.00')
        self.assert_refused(plan, body, 'cart_changed')
        self.assertEqual(CartState.objects.get().generation, generation)

    def test_stop_tracking_requires_one_valid_version_and_preserves_a_newer_save(self):
        plan = self.plan((self.product, 5))
        legacy = self.client.delete(detail(plan))
        self.assertEqual((legacy.status_code, legacy.data['code']), (428, 'readiness_version_required'))
        self.assertEqual(self.client.delete(detail(plan) + 'stop-tracking/').status_code, 428)
        mixed = self.client.delete(stop_tracking(plan, 1), {'readiness_version': 1}, format='json')
        self.assertEqual(mixed.status_code, 400)
        for value in ('', '0', '-1', '1.0', '1&readiness_version=1', '9' * 25):
            self.assertEqual(self.client.delete(stop_tracking(plan, value)).status_code, 400)
        edit = self.actor_client(self.buyer).patch(
            detail(plan), {'readiness_version': 1, 'notes': 'Newer note', 'supplies_state': 'ready'}, format='json',
        )
        self.assertEqual(edit.status_code, 200)
        stale = self.client.delete(stop_tracking(plan, 1))
        self.assertEqual((stale.status_code, stale.data['code']), (409, 'readiness_version_changed'))
        plan.refresh_from_db()
        self.assertEqual((plan.notes, plan.supplies_state, plan.readiness_version), ('Newer note', 'ready', 2))
        renewed = stop_tracking(plan, 2)
        self.assertEqual(self.client.delete(renewed).status_code, 204)
        self.assertEqual(self.client.delete(renewed).status_code, 404)

    @patch(PROVIDER)
    def test_deletion_preserves_other_plans_cart_purchase_wallet_and_linked_booking(self, provider):
        from .tests import TrackedCelebrationAPITests

        self.cart_item()
        purchase = self.submit(self.review(), method='esewa')
        self.assertEqual(purchase.status_code, 201)
        self.cart_item(quantity=1)
        booking = TrackedCelebrationAPITests._ceremony_booking(self, customer=self.buyer)
        plan = self.plan((self.product, 5), ceremony_booking=booking, final_check_done=True,
                         is_package_ordered=True, pandit_booking_id=42)
        other = self.plan((self.product, 3))

        def snapshot():
            return [list(model.objects.order_by('pk').values()) for model in (
                PanditBooking, CartState, CartItem, Checkout, Order, OrderItem, PaymentTransaction, Product,
            )]

        before = snapshot()
        self.assertEqual(self.client.delete(stop_tracking(plan, 1)).status_code, 204)
        self.assertEqual(snapshot(), before)
        self.assertEqual(list(TrackedCelebration.objects.values_list('pk', flat=True)), [other.pk])
        provider.assert_not_called()

    def test_custom_and_ritual_occurrences_allow_distinct_household_plans(self):
        ritual = LifeRitual.objects.create(slug='rite', name_en='Rite')
        for fields in ({'custom_title': 'Family day'}, {'life_ritual': ritual.pk}):
            body = {**fields, 'target_date_ad': '2026-12-24', 'supplies_state': 'pending',
                    'ceremony_lead_not_required': False}
            first, second = [self.client.post('/api/festivals/tracked/', body, format='json') for _ in range(2)]
            self.assertEqual((first.status_code, second.status_code), (201, 201))
            self.assertNotEqual(first.data['id'], second.data['id'])
