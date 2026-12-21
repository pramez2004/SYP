import base64
import json
from datetime import timedelta
from decimal import Decimal
from io import BytesIO, StringIO
from unittest.mock import patch
from urllib.parse import urlencode
from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.test import APITestCase, APITransactionTestCase

from apps.authentication.models import DeliveryPartnerProfile
from apps.festivals.models import Festival
from apps.marketplace.models import Category, Product, Shop
from apps.orders.models import (
    CartItem, Order, OrderItem, OrderTrackingEvent, PaymentReconciliationReceipt, PaymentTransaction,
)
from apps.pandits.models import PanditProfile
from apps.orders.payments import (
    KHALTI_SESSION_KEY,
    PaymentGatewayError,
    build_esewa_form_fields,
    generate_esewa_signature,
    verify_esewa_callback_signature,
)

User = get_user_model()


class ReviewedCheckoutRequests:
    def _post_checkout(self, url, payload, **kwargs):
        review = self.client.get(reverse('orders:cart-list'))
        self.assertEqual(review.status_code, 200)
        return self.client.post(
            url, {**payload, 'cart_revision': review.data['cart_revision']},
            HTTP_IDEMPOTENCY_KEY=review.data['checkout_key'], **kwargs,
        )

    def _initialize_checkout(self, purchase):
        return self.client.post(reverse('orders:checkout-initialize', args=[purchase.data['checkout_key']]))


class OrdersAPITests(ReviewedCheckoutRequests, APITestCase):
    def setUp(self):
        self.customer1 = User.objects.create_user(
            username='cust1',
            email='cust1@test.com',
            password='Password123!',
            role='customer',
            city='Damak',
            first_name='Customer',
            last_name='One',
        )
        self.customer2 = User.objects.create_user(
            username='cust2',
            email='cust2@test.com',
            password='Password123!',
            role='customer',
            city='Damak',
            first_name='Customer',
            last_name='Two',
        )
        self.seller1 = User.objects.create_user(
            username='seller1',
            email='seller1@test.com',
            password='Password123!',
            role='seller',
            city='Damak',
            first_name='Seller',
            last_name='One',
        )
        self.seller2 = User.objects.create_user(
            username='seller2',
            email='seller2@test.com',
            password='Password123!',
            role='seller',
            city='Birtamod',
            first_name='Seller',
            last_name='Two',
        )
        self.admin = User.objects.create_user(
            username='admin1',
            email='admin1@test.com',
            password='Password123!',
            role='admin',
            is_staff=True,
        )

        self.shop1 = Shop.objects.create(
            owner=self.seller1,
            name='Damak Puja House',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        self.shop2 = Shop.objects.create(
            owner=self.seller2,
            name='Birtamod Puja Store',
            city='Birtamod',
            is_verified=True,
            is_active=True,
        )

        self.category = Category.objects.create(name_en='Puja', name_ne='पूजा', slug='puja')

        self.prod1 = Product.objects.create(
            shop=self.shop1,
            category=self.category,
            name_en='Damak Agarbatti',
            price='100.00',
            stock=10,
            is_available=True,
        )
        self.prod2 = Product.objects.create(
            shop=self.shop2,
            category=self.category,
            name_en='Birtamod Kalash',
            price='500.00',
            stock=5,
            is_available=True,
        )

        self.cart_url = reverse('orders:cart-list')
        self.cart_clear_url = reverse('orders:cart-clear')
        self.checkout_url = reverse('orders:cart-checkout')
        self.orders_url = reverse('orders:order-list')
        self.seller_orders_url = reverse('orders:order-seller-orders')

    # --- Auth & Cart Validation ---

    def test_anonymous_rejected_on_cart_and_orders(self):
        """Unauthenticated callers get 401 on cart, checkout, and order endpoints."""
        for url in (
            self.cart_url,
            self.cart_clear_url,
            self.checkout_url,
            self.orders_url,
            self.seller_orders_url,
        ):
            res = self.client.get(url)
            self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED, url)

        self.assertEqual(
            self.client.post(self.cart_url, {'product': self.prod1.id, 'quantity': 1}).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_cart_validation_rejects_invalid_quantity_unavailable_and_unverified_shop(self):
        """Reject quantity <= 0, quantity > stock, unavailable product, or inactive/unverified shop."""
        unverified_shop = Shop.objects.create(
            owner=self.seller1,
            name='Unverified Shop',
            city='Damak',
            is_verified=False,
            is_active=True,
        )
        inactive_shop = Shop.objects.create(
            owner=self.seller1,
            name='Inactive Shop',
            city='Damak',
            is_verified=True,
            is_active=False,
        )
        prod_unverified = Product.objects.create(
            shop=unverified_shop,
            category=self.category,
            name_en='Unverified Item',
            price='50.00',
            stock=5,
            is_available=True,
        )
        prod_inactive_shop = Product.objects.create(
            shop=inactive_shop,
            category=self.category,
            name_en='Inactive Shop Item',
            price='50.00',
            stock=5,
            is_available=True,
        )
        prod_unavailable = Product.objects.create(
            shop=self.shop1,
            category=self.category,
            name_en='Unavailable Item',
            price='50.00',
            stock=5,
            is_available=False,
        )

        self.client.force_authenticate(user=self.customer1)

        invalid_payloads = [
            {'product': self.prod1.id, 'quantity': 0},
            {'product': self.prod1.id, 'quantity': -2},
            {'product': self.prod1.id, 'quantity': 11},  # stock is 10
            {'product': prod_unavailable.id, 'quantity': 1},
            {'product': prod_unverified.id, 'quantity': 1},
            {'product': prod_inactive_shop.id, 'quantity': 1},
        ]
        for payload in invalid_payloads:
            res = self.client.post(self.cart_url, payload)
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, payload)

        self.assertEqual(CartItem.objects.count(), 0)

    def test_cart_crud_totals_update_clear_and_user_isolation(self):
        """
        Cart list computes line totals + cart_total cleanly;
        PATCH updates quantity; DELETE item and clear work; carts are isolated per user.
        """
        prod_discounted = Product.objects.create(
            shop=self.shop1,
            category=self.category,
            name_en='Discounted Diyo',
            price='150.00',
            discount_price='120.00',
            stock=10,
            is_available=True,
        )

        self.client.force_authenticate(user=self.customer1)
        add1 = self.client.post(self.cart_url, {'product': self.prod1.id, 'quantity': 2})
        self.assertEqual(add1.status_code, status.HTTP_201_CREATED)
        add2 = self.client.post(self.cart_url, {'product': prod_discounted.id, 'quantity': 3})
        self.assertEqual(add2.status_code, status.HTTP_201_CREATED)

        list_res = self.client.get(self.cart_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data['item_count'], 2)
        # 2 * 100.00 + 3 * 120.00 = 560.00
        self.assertEqual(Decimal(list_res.data['cart_total']), Decimal('560.00'))

        # Customer 2 cannot modify or delete customer 1's cart item
        item1_id = add1.data['id']
        item1_url = reverse('orders:cart-detail', kwargs={'pk': item1_id})
        self.client.force_authenticate(user=self.customer2)
        self.assertEqual(self.client.patch(item1_url, {'quantity': 1}).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.delete(item1_url).status_code, status.HTTP_404_NOT_FOUND)

        # Customer 1 updates item1 quantity -> 4
        self.client.force_authenticate(user=self.customer1)
        patch_res = self.client.patch(item1_url, {'quantity': 4})
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['quantity'], 4)
        self.assertEqual(Decimal(patch_res.data['line_total']), Decimal('400.00'))

        # Reject exceeding stock on PATCH
        bad_patch = self.client.patch(item1_url, {'quantity': 99})
        self.assertEqual(bad_patch.status_code, status.HTTP_400_BAD_REQUEST)

        # Delete single item
        del_res = self.client.delete(item1_url)
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(CartItem.objects.filter(user=self.customer1).count(), 1)

        # Clear remaining cart
        clear_res = self.client.delete(self.cart_clear_url)
        self.assertEqual(clear_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(CartItem.objects.filter(user=self.customer1).count(), 0)

        empty_res = self.client.get(self.cart_url)
        self.assertEqual(empty_res.data['item_count'], 0)
        self.assertEqual(Decimal(empty_res.data['cart_total']), Decimal('0.00'))

    # --- Atomic COD Checkout & Snapshots ---

    def test_add_to_cart_and_checkout_creates_orders_snapshots_and_reduces_stock(self):
        """
        Cart with items from 2 verified shops in same city creates 2 COD orders,
        snapshots product_name & effective unit_price (including discount_price),
        deducts stock atomically, and keeps snapshots unaffected by later price edits.
        """
        shop1b = Shop.objects.create(
            owner=self.seller2,
            name='Damak Flowers Shop',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        prod1b = Product.objects.create(
            shop=shop1b,
            category=self.category,
            name_en='Damak Marigold',
            price='80.00',
            discount_price='50.00',
            stock=20,
            is_available=True,
        )

        self.client.force_authenticate(user=self.customer1)
        self.client.post(self.cart_url, {'product': self.prod1.id, 'quantity': 2})
        self.client.post(self.cart_url, {'product': prod1b.id, 'quantity': 3})

        res = self._post_checkout(
            self.checkout_url,
            {
                'delivery_city': 'damak',  # case-insensitive match
                'delivery_address': 'Main Chowk, Ward 5',
                'delivery_phone': '9801234567',
                'customer_note': 'Deliver by 10 AM',
            },
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(res.data['orders']), 2)

        orders = Order.objects.filter(customer=self.customer1)
        self.assertEqual(orders.count(), 2)
        for order in orders:
            self.assertEqual(order.payment_method, 'cod')
            self.assertFalse(order.is_paid)
            self.assertEqual(order.status, Order.Status.PLACED)

        flower_order = orders.get(shop=shop1b)
        self.assertEqual(flower_order.total, Decimal('150.00'))
        flower_item = flower_order.items.get()
        self.assertEqual(flower_item.product_name, 'Damak Marigold')
        self.assertEqual(flower_item.unit_price, Decimal('50.00'))

        # Mutate product price after checkout -> OrderItem snapshot stays unchanged
        Product.objects.filter(id=prod1b.id).update(
            price=Decimal('999.00'),
            discount_price=None,
        )
        flower_item.refresh_from_db()
        self.assertEqual(flower_item.unit_price, Decimal('50.00'))

        self.prod1.refresh_from_db()
        prod1b.refresh_from_db()
        self.assertEqual(self.prod1.stock, 8)
        self.assertEqual(prod1b.stock, 17)
        self.assertEqual(CartItem.objects.filter(user=self.customer1).count(), 0)

    def test_checkout_rejections_and_atomic_rollback(self):
        """
        Checkout rejects empty cart, blank delivery fields, stock drops below cart qty,
        and mismatched shop city — rolling back cleanly with cart & stock intact.
        """
        self.client.force_authenticate(user=self.customer1)

        # 1. Empty cart checkout -> 400
        res_empty = self._post_checkout(
            self.checkout_url,
            {
                'delivery_city': 'Damak',
                'delivery_address': 'Damak-5',
                'delivery_phone': '9801234567',
            },
        )
        self.assertEqual(res_empty.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('cart is empty', res_empty.data['detail'].lower())

        # 2. Missing / blank delivery fields -> 400
        self.client.post(self.cart_url, {'product': self.prod1.id, 'quantity': 2})
        res_blank = self._post_checkout(
            self.checkout_url,
            {'delivery_city': '   ', 'delivery_address': 'Damak-5', 'delivery_phone': '9801234567'},
        )
        self.assertEqual(res_blank.status_code, status.HTTP_400_BAD_REQUEST)

        # 3. Stock drops after adding to cart -> checkout rejects without clamping
        self.client.post(self.cart_url, {'product': self.prod1.id, 'quantity': 5})
        self.prod1.stock = 2
        self.prod1.save()

        res_stock = self._post_checkout(
            self.checkout_url,
            {
                'delivery_city': 'Damak',
                'delivery_address': 'Damak-5',
                'delivery_phone': '9801234567',
            },
        )
        self.assertEqual(res_stock.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('Insufficient stock', res_stock.data['detail'])
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 2)
        self.assertEqual(Order.objects.count(), 0)

        # 4. City mismatch rolls back multi-item cart without deducting stock
        self.prod1.stock = 10
        self.prod1.save()
        self.client.post(self.cart_url, {'product': self.prod1.id, 'quantity': 2})  # Damak
        self.client.post(self.cart_url, {'product': self.prod2.id, 'quantity': 1})  # Birtamod

        res_city = self._post_checkout(
            self.checkout_url,
            {
                'delivery_city': 'Damak',
                'delivery_address': 'Main Chowk',
                'delivery_phone': '9801234567',
            },
        )
        self.assertEqual(res_city.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('does not match shop city', res_city.data['detail'])
        self.prod1.refresh_from_db()
        self.prod2.refresh_from_db()
        self.assertEqual(self.prod1.stock, 10)
        self.assertEqual(self.prod2.stock, 5)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(CartItem.objects.filter(user=self.customer1).count(), 2)

    def test_checkout_nepal_phone_validation_and_structured_delivery_fields(self):
        """
        Rejects non-Nepal / invalid length phones & too-short delivery_address (400),
        normalizes +977/spaces/hyphens to 10 digits, persists structured delivery fields,
        and allows pickup fulfillment without city-mismatch rejection.
        """
        self.client.force_authenticate(user=self.customer1)
        self.client.post(self.cart_url, {'product': self.prod1.id, 'quantity': 1})

        # 1. Invalid phone formats (8 digits, wrong prefix, letters) -> 400
        for bad_phone in ('98111125', '1234567890', '98412abc67', '+97798111125'):
            res_bad = self._post_checkout(
                self.checkout_url,
                {
                    'recipient_name': 'Sita Rai',
                    'delivery_city': 'Damak',
                    'delivery_address': 'Ward 5, Main Chowk',
                    'delivery_phone': bad_phone,
                },
            )
            self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST, bad_phone)
            self.assertIn('delivery_phone', res_bad.data)
            self.assertIn(
                'Enter a valid 10-digit Nepali mobile number starting with 98, 97, or 96.',
                str(res_bad.data['delivery_phone']),
            )

        # 2. Address shorter than 5 non-whitespace chars -> 400
        res_short_addr = self._post_checkout(
            self.checkout_url,
            {
                'recipient_name': 'Sita Rai',
                'delivery_city': 'Damak',
                'delivery_address': 'a b  ',
                'delivery_phone': '9841234567',
            },
        )
        self.assertEqual(res_short_addr.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('delivery_address', res_short_addr.data)

        # 3. Prefixed +977 with spaces/hyphens normalizes to 9841234567 & persists structured fields -> 201
        res_norm = self._post_checkout(
            self.checkout_url,
            {
                'recipient_name': 'Sita Rai',
                'delivery_province': 'Koshi Province',
                'delivery_city': 'Damak',
                'delivery_area': 'Ward 5, Main Chowk',
                'delivery_landmark': 'House #12, Near Beldangi Road',
                'delivery_address': 'Ward 5, Main Chowk, House #12, Near Beldangi Road',
                'delivery_phone': '+977 984-123-4567',
                'address_label': 'office',
                'fulfillment_type': 'delivery',
            },
        )
        self.assertEqual(res_norm.status_code, status.HTTP_201_CREATED)
        order = Order.objects.get(id=res_norm.data['orders'][0]['id'])
        self.assertEqual(order.delivery_phone, '9841234567')
        self.assertEqual(order.recipient_name, 'Sita Rai')
        self.assertEqual(order.delivery_province, 'Koshi Province')
        self.assertEqual(order.delivery_area, 'Ward 5, Main Chowk')
        self.assertEqual(order.delivery_landmark, 'House #12, Near Beldangi Road')
        self.assertEqual(order.address_label, Order.AddressLabel.OFFICE)
        self.assertEqual(order.fulfillment_type, Order.FulfillmentType.DELIVERY)

        # 4. Pickup requires recipient_name & skips city-mismatch rejection -> 201
        self.client.post(self.cart_url, {'product': self.prod1.id, 'quantity': 1})
        res_pickup_no_name = self._post_checkout(
            self.checkout_url,
            {
                'recipient_name': '  ',
                'delivery_city': 'Itahari',
                'delivery_phone': '9741234567',
                'fulfillment_type': 'pickup',
            },
        )
        self.assertEqual(res_pickup_no_name.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('recipient_name', res_pickup_no_name.data)

        res_pickup_ok = self._post_checkout(
            self.checkout_url,
            {
                'recipient_name': 'Sita Rai',
                'delivery_city': 'Itahari',
                'delivery_phone': '9741234567',
                'fulfillment_type': 'pickup',
            },
        )
        self.assertEqual(res_pickup_ok.status_code, status.HTTP_201_CREATED)
        pickup_order = Order.objects.get(id=res_pickup_ok.data['orders'][0]['id'])
        self.assertEqual(pickup_order.fulfillment_type, Order.FulfillmentType.PICKUP)
        self.assertEqual(pickup_order.delivery_phone, '9741234567')

    # --- Role-Scoped Visibility & Filters ---

    def test_customer_seller_admin_order_visibility_and_filters(self):
        """
        - Customer sees only own orders; 404 on other customer's order detail; 403 on seller-orders/.
        - Seller sees only own shops' orders on /orders/ and /orders/seller-orders/.
        - Admin sees all orders.
        - ?status= and ?shop= filters work cleanly.
        """
        order1 = Order.objects.create(
            customer=self.customer1,
            shop=self.shop1,
            status=Order.Status.PLACED,
            delivery_city='Damak',
            delivery_address='Damak',
            delivery_phone='9800000000',
            subtotal='100.00',
            total='100.00',
        )
        order2 = Order.objects.create(
            customer=self.customer2,
            shop=self.shop2,
            status=Order.Status.CONFIRMED,
            delivery_city='Birtamod',
            delivery_address='Birtamod',
            delivery_phone='9800000000',
            subtotal='500.00',
            total='500.00',
        )

        # Customer 1 visibility + forbidden seller endpoint
        self.client.force_authenticate(user=self.customer1)
        res_c1 = self.client.get(self.orders_url)
        c1_ids = [o['id'] for o in res_c1.data.get('results', res_c1.data)]
        self.assertEqual(c1_ids, [order1.id])
        self.assertEqual(
            self.client.get(reverse('orders:order-detail', kwargs={'pk': order2.pk})).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(reverse('orders:order-cancel', kwargs={'pk': order2.pk})).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(self.client.get(self.seller_orders_url).status_code, status.HTTP_403_FORBIDDEN)

        # Seller 1 visibility on /orders/ and /orders/seller-orders/
        self.client.force_authenticate(user=self.seller1)
        for endpoint in (self.orders_url, self.seller_orders_url):
            res_s1 = self.client.get(endpoint)
            self.assertEqual(res_s1.status_code, status.HTTP_200_OK)
            s1_ids = [o['id'] for o in res_s1.data.get('results', res_s1.data)]
            self.assertEqual(s1_ids, [order1.id])
        self.assertEqual(
            self.client.get(reverse('orders:order-detail', kwargs={'pk': order2.pk})).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Admin sees all + ?status= and ?shop= filters work
        self.client.force_authenticate(user=self.admin)
        admin_all = self.client.get(self.orders_url)
        admin_ids = {o['id'] for o in admin_all.data.get('results', admin_all.data)}
        self.assertEqual(admin_ids, {order1.id, order2.id})

        by_status = self.client.get(self.orders_url, {'status': 'confirmed'})
        self.assertEqual([o['id'] for o in by_status.data.get('results', by_status.data)], [order2.id])

        by_shop = self.client.get(self.orders_url, {'shop': self.shop1.id})
        self.assertEqual([o['id'] for o in by_shop.data.get('results', by_shop.data)], [order1.id])

    # --- Status State Machine & Cancel Stock Restoration ---

    def test_status_progression_invalid_transitions_and_cancel_stock_restoration(self):
        """
        - Seller confirms and packs. Assigned rider completes delivery after pickup and PIN.
        - delivered sets delivered_at and is_paid=True; terminal states reject further changes.
        - Customer cancels placed order cleanly (restores stock once; 2nd cancel -> 400).
        - Seller cancels confirmed order cleanly (restores stock once).
        """
        self.prod1.stock = 7
        self.prod1.save()

        order = Order.objects.create(
            customer=self.customer1,
            shop=self.shop1,
            status=Order.Status.PLACED,
            delivery_city='Damak',
            delivery_address='Damak',
            delivery_phone='9800000000',
            subtotal='300.00',
            total='300.00',
        )
        OrderItem.objects.create(
            order=order,
            product=self.prod1,
            product_name=self.prod1.name_en,
            unit_price=self.prod1.price,
            quantity=3,
            line_total='300.00', reservation_state=OrderItem.ReservationState.RESERVED,
        )

        update_status_url = reverse('orders:order-update-status', kwargs={'pk': order.pk})
        cancel_url = reverse('orders:order-cancel', kwargs={'pk': order.pk})

        # Other seller -> 403; customer -> 403 on update_status
        self.client.force_authenticate(user=self.seller2)
        self.assertEqual(
            self.client.post(update_status_url, {'status': 'confirmed'}).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.force_authenticate(user=self.customer1)
        self.assertEqual(
            self.client.post(update_status_url, {'status': 'confirmed'}).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Invalid skips from placed -> packed / delivered rejected with allowed_transitions
        self.client.force_authenticate(user=self.seller1)
        for bad_target in ('packed', 'delivered'):
            skip_res = self.client.post(update_status_url, {'status': bad_target})
            self.assertEqual(skip_res.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertEqual(
                set(skip_res.data['allowed_transitions']),
                {'confirmed', 'cancelled'},
            )

        # placed -> confirmed
        self.assertEqual(
            self.client.post(update_status_url, {'status': 'confirmed'}).status_code,
            status.HTTP_200_OK,
        )
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.CONFIRMED)
        self.assertIsNotNone(order.confirmed_at)

        # Backward confirmed -> placed rejected; customer cancel once confirmed -> 400
        self.assertEqual(
            self.client.post(update_status_url, {'status': 'placed'}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.client.force_authenticate(user=self.customer1)
        self.assertEqual(self.client.post(cancel_url).status_code, status.HTTP_400_BAD_REQUEST)

        # confirmed -> packed -> cannot cancel from packed -> out_for_delivery -> delivered
        self.client.force_authenticate(user=self.seller1)
        self.assertEqual(
            self.client.post(update_status_url, {'status': 'packed'}).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.post(update_status_url, {'status': 'confirmed'}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(update_status_url, {'status': 'cancelled'}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        for target in ('out_for_delivery', 'delivered'):
            self.assertEqual(self.client.post(update_status_url, {'status': target}).status_code, 400)
        call_command('seed_riders', stdout=StringIO())
        rider = User.objects.get(username='rider_damak')
        self.assertEqual(self.client.post(
            reverse('orders:order-assign-rider', args=[order.pk]), {'rider_id': rider.pk},
        ).status_code, 200)
        order.refresh_from_db()
        self.client.force_authenticate(user=rider)
        self.assertEqual(self.client.post(reverse('orders:order-rider-pickup', args=[order.pk])).status_code, 200)
        res_deliv = self.client.post(reverse('orders:order-rider-deliver', args=[order.pk]),
                                     {'otp': order.delivery_otp, 'cod_collected': True}, format='json')
        self.assertEqual(res_deliv.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.DELIVERED)
        self.assertTrue(order.is_paid)
        self.assertIsNotNone(order.delivered_at)

        self.assertEqual(order.items.get().reservation_state, OrderItem.ReservationState.CONSUMED)

        # Terminal delivered -> cancelled rejected
        self.client.force_authenticate(user=self.seller1)
        self.assertEqual(
            self.client.post(update_status_url, {'status': 'cancelled'}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Customer cancel while placed restores stock once (7 -> 9); 2nd cancel -> 400
        order_cust_cancel = Order.objects.create(
            customer=self.customer1,
            shop=self.shop1,
            status=Order.Status.PLACED,
            delivery_city='Damak',
            delivery_address='Damak',
            delivery_phone='9800000000',
            subtotal='200.00',
            total='200.00',
        )
        OrderItem.objects.create(
            order=order_cust_cancel,
            product=self.prod1,
            product_name=self.prod1.name_en,
            unit_price=self.prod1.price,
            quantity=2,
            line_total='200.00', reservation_state=OrderItem.ReservationState.RESERVED,
        )
        self.client.force_authenticate(user=self.customer1)
        cust_cancel_url = reverse('orders:order-cancel', kwargs={'pk': order_cust_cancel.pk})
        self.assertEqual(self.client.post(cust_cancel_url).status_code, status.HTTP_200_OK)
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 9)

        # Second cancel rejected and does not double-restore stock
        self.assertEqual(self.client.post(cust_cancel_url).status_code, status.HTTP_400_BAD_REQUEST)
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 9)

        # Seller cancelling confirmed order restores stock once (9 -> 10)
        order_seller_cancel = Order.objects.create(
            customer=self.customer1,
            shop=self.shop1,
            status=Order.Status.CONFIRMED,
            delivery_city='Damak',
            delivery_address='Damak',
            delivery_phone='9800000000',
            subtotal='100.00',
            total='100.00',
        )
        OrderItem.objects.create(
            order=order_seller_cancel,
            product=self.prod1,
            product_name=self.prod1.name_en,
            unit_price=self.prod1.price,
            quantity=1,
            line_total='100.00', reservation_state=OrderItem.ReservationState.RESERVED,
        )
        self.client.force_authenticate(user=self.seller1)
        seller_cancel_url = reverse('orders:order-update-status', kwargs={'pk': order_seller_cancel.pk})
        self.assertEqual(
            self.client.post(seller_cancel_url, {'status': 'cancelled'}).status_code,
            status.HTTP_200_OK,
        )
        order_seller_cancel.refresh_from_db()
        self.assertEqual(order_seller_cancel.status, Order.Status.CANCELLED)
        self.assertFalse(order_seller_cancel.is_paid)
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 10)

    # --- Health Check & Admin Summary ---

    def test_health_check_returns_ok_for_anonymous(self):
        """GET /api/health/ returns 200 ok for unauthenticated probes."""
        self.client.logout()
        res = self.client.get(reverse('health-check'))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data, {'status': 'ok', 'service': 'chaad-baad-api'})

    def test_admin_summary_counts_registered_roles_independently_of_activity(self):
        def account(name, role, active=True):
            return User.objects.create_user(
                username=name, email=f'{name}@example.test', role=role, is_active=active,
            )

        rider = account('rider', User.Role.DELIVERY)
        account('inactive-rider', User.Role.DELIVERY, active=False)
        pandit = account('pandit', User.Role.PANDIT)
        account('second-pandit', User.Role.PANDIT)
        account('inactive-pandit', User.Role.PANDIT, active=False)
        account('second-admin', User.Role.ADMIN)
        DeliveryPartnerProfile.objects.create(user=rider, city='Damak', is_available=False)
        PanditProfile.objects.create(
            user=pandit, display_name='Test Pandit', city='Damak', is_verified=False, is_available=False,
        )
        for shopper in (self.seller1, rider, pandit):
            CartItem.objects.create(user=shopper, product=self.prod2, quantity=1)

        url = reverse('orders:order-admin-summary')
        for professional in (rider, pandit):
            self.client.force_authenticate(user=professional)
            self.assertEqual(self.client.get(url).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin)
        response = self.client.get(url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        users = response.data['users']
        self.assertEqual(users, {
            'total': 11, 'customers': 2, 'sellers': 2, 'riders': 2, 'pandits': 3, 'admins': 2, 'active': 9,
        })
        roles = ('customers', 'sellers', 'riders', 'pandits', 'admins')
        self.assertEqual(sum(users[key] for key in roles), users['total'])

    def test_admin_summary_rbac_empty_and_populated_aggregates(self):
        """
        GET /api/orders/admin-summary/ restricts non-admins (401/403), handles empty
        orders cleanly ('0.00' revenue/commission), and returns accurate aggregates &
        descending top_shops ranking on populated data.
        """
        summary_url = reverse('orders:order-admin-summary')

        # 1. RBAC checks
        self.client.logout()
        self.assertEqual(self.client.get(summary_url).status_code, status.HTTP_401_UNAUTHORIZED)
        for non_admin in (self.customer1, self.seller1):
            self.client.force_authenticate(user=non_admin)
            self.assertEqual(self.client.get(summary_url).status_code, status.HTTP_403_FORBIDDEN)

        # 2. Empty-orders baseline
        self.client.force_authenticate(user=self.admin)
        empty_res = self.client.get(summary_url)
        self.assertEqual(empty_res.status_code, status.HTTP_200_OK)
        self.assertEqual(empty_res.data['orders']['total'], 0)
        self.assertEqual(empty_res.data['orders']['delivered_revenue'], '0.00')
        self.assertEqual(empty_res.data['orders']['estimated_commission_5pct'], '0.00')
        self.assertEqual(empty_res.data['orders']['estimated_commission_10pct'], '0.00')
        self.assertEqual(empty_res.data['top_shops'], [])

        # 3. Populate shops, festivals, products, and multi-status orders
        Shop.objects.create(
            owner=self.seller1,
            name='Pending Shop',
            city='Damak',
            is_verified=False,
            is_active=True,
        )
        Shop.objects.create(
            owner=self.seller2,
            name='Inactive Shop',
            city='Birtamod',
            is_verified=True,
            is_active=False,
        )

        today = timezone.localdate()
        Festival.objects.create(
            name_en='Past Fest',
            name_ne='विगत',
            slug='summary-past',
            date_start=today - timedelta(days=5),
            bs_year=2083,
            bs_month=8,
            bs_day=1,
        )
        Festival.objects.create(
            name_en='Upcoming Fest',
            name_ne='आगामी',
            slug='summary-upcoming',
            date_start=today + timedelta(days=5),
            bs_year=2083,
            bs_month=8,
            bs_day=20,
        )

        Product.objects.create(
            shop=self.shop1,
            category=self.category,
            name_en='Zero Stock Item',
            price='100.00',
            stock=0,
            is_available=False,
        )

        # Orders: shop2 delivered 500 + 250 = 750; shop1 delivered 200; placed 999 & cancelled 888 (excluded)
        Order.objects.create(
            customer=self.customer1,
            shop=self.shop1,
            status=Order.Status.DELIVERED,
            delivery_city='Damak',
            delivery_address='Damak-1',
            delivery_phone='9800000001',
            subtotal='200.00',
            total='200.00',
            is_paid=True,
        )
        Order.objects.create(
            customer=self.customer1,
            shop=self.shop2,
            status=Order.Status.DELIVERED,
            delivery_city='Birtamod',
            delivery_address='Birtamod-1',
            delivery_phone='9800000002',
            subtotal='500.00',
            total='500.00',
            is_paid=True,
        )
        Order.objects.create(
            customer=self.customer2,
            shop=self.shop2,
            status=Order.Status.DELIVERED,
            delivery_city='Birtamod',
            delivery_address='Birtamod-2',
            delivery_phone='9800000003',
            subtotal='250.00',
            total='250.00',
            is_paid=True,
        )
        Order.objects.create(
            customer=self.customer1,
            shop=self.shop1,
            status=Order.Status.PLACED,
            delivery_city='Damak',
            delivery_address='Damak-2',
            delivery_phone='9800000004',
            subtotal='999.00',
            total='999.00',
        )
        Order.objects.create(
            customer=self.customer2,
            shop=self.shop1,
            status=Order.Status.CANCELLED,
            delivery_city='Damak',
            delivery_address='Damak-3',
            delivery_phone='9800000005',
            subtotal='888.00',
            total='888.00',
        )

        pop_res = self.client.get(summary_url)
        self.assertEqual(pop_res.status_code, status.HTTP_200_OK)
        data = pop_res.data

        self.assertEqual(
            data['users'],
            {'total': 5, 'customers': 2, 'sellers': 2, 'riders': 0, 'pandits': 0, 'admins': 1, 'active': 5},
        )
        self.assertEqual(
            data['shops'],
            {'total': 4, 'verified': 3, 'pending_verification': 1, 'inactive': 1},
        )
        self.assertEqual(data['festivals'], {'total': 2, 'upcoming': 1})
        self.assertEqual(data['products'], {'total': 3, 'available': 2, 'out_of_stock': 1})

        # Delivered revenue = 200 + 500 + 250 = 950.00; 5% = 47.50; 10% = 95.00
        self.assertEqual(data['orders']['total'], 5)
        self.assertEqual(
            data['orders']['by_status'],
            {
                'placed': 1,
                'confirmed': 0,
                'packed': 0,
                'out_for_delivery': 0,
                'delivered': 3,
                'cancelled': 1,
            },
        )
        self.assertEqual(data['orders']['delivered_revenue'], '950.00')
        self.assertEqual(data['orders']['estimated_commission_5pct'], '47.50')
        self.assertEqual(data['orders']['estimated_commission_10pct'], '95.00')

        self.assertEqual(len(data['top_shops']), 2)
        self.assertEqual(
            data['top_shops'][0],
            {
                'shop_id': self.shop2.id,
                'shop_name': 'Birtamod Puja Store',
                'city': 'Birtamod',
                'delivered_orders': 2,
                'delivered_revenue': '750.00',
            },
        )
        self.assertEqual(
            data['top_shops'][1],
            {
                'shop_id': self.shop1.id,
                'shop_name': 'Damak Puja House',
                'city': 'Damak',
                'delivered_orders': 1,
                'delivered_revenue': '200.00',
            },
        )


class PaymentGatewayAPITests(ReviewedCheckoutRequests, APITransactionTestCase):
    def setUp(self):
        self.customer1 = User.objects.create_user(
            username='paycust1',
            email='paycust1@test.com',
            password='Password123!',
            role='customer',
            city='Damak',
            first_name='Pay',
            last_name='Customer',
        )
        self.customer2 = User.objects.create_user(
            username='paycust2',
            email='paycust2@test.com',
            password='Password123!',
            role='customer',
            city='Damak',
        )
        self.seller1 = User.objects.create_user(
            username='payseller1',
            email='payseller1@test.com',
            password='Password123!',
            role='seller',
            city='Damak',
        )
        self.seller2 = User.objects.create_user(
            username='payseller2',
            email='payseller2@test.com',
            password='Password123!',
            role='seller',
            city='Damak',
        )

        self.shop1 = Shop.objects.create(
            owner=self.seller1,
            name='Damak Samagri',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        self.shop2 = Shop.objects.create(
            owner=self.seller2,
            name='Damak Brass Works',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        self.category = Category.objects.create(name_en='Puja Kits', name_ne='पूजा सामग्री', slug='puja-kits')
        self.prod1 = Product.objects.create(
            shop=self.shop1,
            category=self.category,
            name_en='Dhoop Pack',
            price='100.00',
            stock=10,
            is_available=True,
        )
        self.prod2 = Product.objects.create(
            shop=self.shop2,
            category=self.category,
            name_en='Brass Diya',
            price='500.00',
            stock=5,
            is_available=True,
        )

        self.cart_url = reverse('orders:cart-list')
        self.checkout_url = reverse('orders:cart-checkout')
        self.checkout_alias_url = reverse('orders:checkout-alias')

    def _checkout_payload(self, payment_method=None):
        payload = {
            'recipient_name': 'Pay Customer',
            'delivery_city': 'Damak',
            'delivery_address': 'Damak-5, Koshi',
            'delivery_phone': '9800001122',
            'fulfillment_type': 'delivery',
        }
        if payment_method is not None:
            payload['payment_method'] = payment_method
        return payload

    def _add_two_shop_items(self):
        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=2)  # 200.00
        CartItem.objects.create(user=self.customer1, product=self.prod2, quantity=1)  # 500.00

    def test_cod_checkout_backward_compatible_and_checkout_alias(self):
        """Default checkout and explicit COD on /checkout/ alias keep COD pending semantics."""
        self.client.force_authenticate(self.customer1)
        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=1)

        res1 = self._post_checkout(self.checkout_url, self._checkout_payload(), format='json')
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res1.data['payment_method'], 'cod')
        self.assertEqual(res1.data['payment_status'], 'pending')
        self.assertNotIn('payment', res1.data)
        self.assertEqual(PaymentTransaction.objects.count(), 0)

        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=1)
        res2 = self._post_checkout(
            self.checkout_alias_url,
            self._checkout_payload(payment_method='cod'),
            format='json',
        )
        self.assertEqual(res2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res2.data['payment_method'], 'cod')
        self.assertEqual(PaymentTransaction.objects.count(), 0)
        order = Order.objects.get(id=res2.data['orders'][0]['id'])
        self.assertEqual(order.payment_status, Order.PaymentStatus.PENDING)
        self.assertFalse(order.is_paid)

    def test_esewa_hmac_signature_generation_and_callback_verification(self):
        """HMAC-SHA256 signatures verify cleanly and reject tampered payloads."""
        with override_settings(ESEWA_SECRET_KEY='8gBm/:&EnhH.1/q', ESEWA_PRODUCT_CODE='EPAYTEST'):
            sig = generate_esewa_signature('total_amount=700.00,transaction_uuid=cb-test123,product_code=EPAYTEST')
            self.assertTrue(bool(sig))

            order = Order.objects.create(
                customer=self.customer1,
                shop=self.shop1,
                delivery_city='Damak',
                delivery_address='Damak-5',
                delivery_phone='9800001122',
                subtotal='700.00',
                total='700.00',
                payment_method=Order.PaymentMethod.ESEWA,
            )
            tx = PaymentTransaction.objects.create(
                transaction_uuid='cb-test123',
                user=self.customer1,
                gateway=PaymentTransaction.Gateway.ESEWA,
                amount=Decimal('700.00'),
            )
            tx.orders.add(order)

            fields = build_esewa_form_fields(
                tx,
                success_url='https://example.com/ok',
                failure_url='https://example.com/fail',
            )
            self.assertEqual(fields['total_amount'], '700.00')
            self.assertEqual(fields['product_code'], 'EPAYTEST')
            self.assertEqual(fields['signature'], sig)

            callback_message = (
                'transaction_code=ESW001,status=COMPLETE,total_amount=700.00,'
                'transaction_uuid=cb-test123,product_code=EPAYTEST,'
                'signed_field_names=transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names'
            )
            callback_payload = {
                'transaction_code': 'ESW001',
                'status': 'COMPLETE',
                'total_amount': '700.00',
                'transaction_uuid': 'cb-test123',
                'product_code': 'EPAYTEST',
                'signed_field_names': (
                    'transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names'
                ),
                'signature': generate_esewa_signature(callback_message),
            }
            self.assertTrue(verify_esewa_callback_signature(callback_payload))

            tampered = dict(callback_payload)
            tampered['total_amount'] = '1.00'
            self.assertFalse(verify_esewa_callback_signature(tampered))

    @override_settings(
        ESEWA_SECRET_KEY='8gBm/:&EnhH.1/q',
        ESEWA_PRODUCT_CODE='EPAYTEST',
        ESEWA_FORM_URL='https://rc-epay.esewa.com.np/api/epay/main/v2/form',
    )
    def test_esewa_multishop_checkout_bridge_callback_and_verify_idempotency(self):
        """Multi-shop eSewa checkout creates 1 PaymentTransaction for 2 orders and verifies cleanly."""
        self.client.force_authenticate(self.customer1)
        self._add_two_shop_items()

        res = self._post_checkout(
            self.checkout_url,
            self._checkout_payload(payment_method='esewa'),
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(res.data['orders']), 2)
        self.assertEqual(res.data['payment_method'], 'esewa')
        self.assertEqual(res.data['payment_status'], 'pending')

        payment = res.data['payment']
        tx_uuid = payment['transaction_uuid']
        self.assertEqual(payment['gateway'], 'esewa')
        self.assertEqual(payment['amount'], '700.00')
        self.assertIn(f'/api/orders/payments/esewa/pay/{tx_uuid}/', payment['payment_url'])

        tx = PaymentTransaction.objects.get(transaction_uuid=tx_uuid)
        self.assertEqual(tx.orders.count(), 2)
        self.prod1.refresh_from_db()
        self.prod2.refresh_from_db()
        self.assertEqual(self.prod1.stock, 8)
        self.assertEqual(self.prod2.stock, 4)
        self.assertEqual(CartItem.objects.filter(user=self.customer1).count(), 0)

        # Bridge HTML renders auto-submit POST form with HMAC signature
        bridge_url = reverse('orders:esewa-pay-bridge', kwargs={'transaction_uuid': tx_uuid})
        bridge_res = self.client.get(bridge_url)
        self.assertEqual(bridge_res.status_code, status.HTTP_200_OK)
        body = bridge_res.content.decode('utf-8')
        self.assertIn('id="esewa-pay-form"', body)
        self.assertIn('https://rc-epay.esewa.com.np/api/epay/main/v2/form', body)
        self.assertIn('value="700.00"', body)

        # Failure URL renders clean mobile-friendly page
        failure_res = self.client.get(reverse('orders:esewa-failure'), {'transaction_uuid': tx_uuid})
        self.assertEqual(failure_res.status_code, status.HTTP_200_OK)

        # Signed eSewa callback with tampered signature is rejected with 400
        signed_names = 'transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names'
        msg = (
            f'transaction_code=ESW900,status=COMPLETE,total_amount=700.00,'
            f'transaction_uuid={tx_uuid},product_code=EPAYTEST,signed_field_names={signed_names}'
        )
        valid_payload = {
            'transaction_code': 'ESW900',
            'status': 'COMPLETE',
            'total_amount': '700.00',
            'transaction_uuid': tx_uuid,
            'product_code': 'EPAYTEST',
            'signed_field_names': signed_names,
            'signature': generate_esewa_signature(msg),
        }
        bad_payload = dict(valid_payload, signature='tampered==')
        bad_encoded = base64.b64encode(json.dumps(bad_payload).encode('utf-8')).decode('utf-8')
        bad_cb = self.client.get(reverse('orders:esewa-callback'), {'data': bad_encoded})
        self.assertEqual(bad_cb.status_code, status.HTTP_400_BAD_REQUEST)

        # Valid callback verifies server-to-server and marks both orders paid
        good_encoded = base64.b64encode(json.dumps(valid_payload).encode('utf-8')).decode('utf-8')
        with patch(
            'apps.orders.views.check_esewa_status',
            return_value={
                'status': 'COMPLETE',
                'ref_id': 'ESW-REF-900',
                'total_amount': '700.00',
                'product_code': 'EPAYTEST',
                'transaction_uuid': tx_uuid,
            },
        ):
            good_cb = self.client.get(reverse('orders:esewa-callback'), {'data': good_encoded})
        self.assertEqual(good_cb.status_code, status.HTTP_200_OK)
        self.assertIn('Payment Successful', good_cb.content.decode('utf-8'))

        tx.refresh_from_db()
        self.assertEqual(tx.status, PaymentTransaction.Status.COMPLETED)
        self.assertEqual(tx.gateway_ref_id, 'ESW-REF-900')
        for order in tx.orders.all():
            self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
            self.assertTrue(order.is_paid)

        # /verify/ by owner is idempotent when already completed (no extra gateway call)
        verify_url = reverse('orders:payment-verify', kwargs={'transaction_uuid': tx_uuid})
        with patch('apps.orders.views.check_esewa_status') as mock_check:
            verify_res = self.client.post(verify_url)
            mock_check.assert_not_called()
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)
        self.assertEqual(verify_res.data['status'], 'completed')
        self.assertEqual(len(verify_res.data['orders']), 2)
        self.assertEqual(verify_res.data['orders'][0]['payment_status'], 'paid')

        # Non-owner gets 403 on verify & cancel
        self.client.force_authenticate(self.customer2)
        self.assertEqual(self.client.post(verify_url).status_code, status.HTTP_403_FORBIDDEN)
        cancel_url = reverse('orders:payment-cancel', kwargs={'transaction_uuid': tx_uuid})
        self.assertEqual(self.client.post(cancel_url).status_code, status.HTTP_403_FORBIDDEN)

        # Owner cannot cancel an already completed payment
        self.client.force_authenticate(self.customer1)
        self.assertEqual(self.client.post(cancel_url).status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(
        ESEWA_SECRET_KEY='8gBm/:&EnhH.1/q',
        ESEWA_PRODUCT_CODE='EPAYTEST',
    )
    def test_esewa_callback_rejects_mismatched_product_code_and_amount(self):
        """Callback rejects tampered signature, wrong product_code, or mismatched amount."""
        self.client.force_authenticate(self.customer1)
        self._add_two_shop_items()
        res = self._post_checkout(
            self.checkout_url,
            self._checkout_payload(payment_method='esewa'),
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        tx_uuid = res.data['payment']['transaction_uuid']
        tx = PaymentTransaction.objects.get(transaction_uuid=tx_uuid)
        signed_names = 'transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names'

        # 1. Valid HMAC signature but wrong product_code -> rejected with 400
        wrong_prod_msg = (
            f'transaction_code=ESW901,status=COMPLETE,total_amount=700.00,'
            f'transaction_uuid={tx_uuid},product_code=EVILCODE,signed_field_names={signed_names}'
        )
        wrong_prod_payload = {
            'transaction_code': 'ESW901',
            'status': 'COMPLETE',
            'total_amount': '700.00',
            'transaction_uuid': tx_uuid,
            'product_code': 'EVILCODE',
            'signed_field_names': signed_names,
            'signature': generate_esewa_signature(wrong_prod_msg),
        }
        wrong_prod_b64 = base64.b64encode(
            json.dumps(wrong_prod_payload).encode('utf-8')
        ).decode('utf-8')
        with self.assertLogs('security', level='WARNING') as sec_logs:
            bad_prod_res = self.client.get(
                reverse('orders:esewa-callback'),
                {'data': wrong_prod_b64},
            )
        self.assertEqual(bad_prod_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(any('signature or product_code mismatch' in l for l in sec_logs.output))

        # 2. Valid HMAC + product_code but wrong total_amount -> rejected with 400
        wrong_amt_msg = (
            f'transaction_code=ESW902,status=COMPLETE,total_amount=1.00,'
            f'transaction_uuid={tx_uuid},product_code=EPAYTEST,signed_field_names={signed_names}'
        )
        wrong_amt_payload = {
            'transaction_code': 'ESW902',
            'status': 'COMPLETE',
            'total_amount': '1.00',
            'transaction_uuid': tx_uuid,
            'product_code': 'EPAYTEST',
            'signed_field_names': signed_names,
            'signature': generate_esewa_signature(wrong_amt_msg),
        }
        wrong_amt_b64 = base64.b64encode(
            json.dumps(wrong_amt_payload).encode('utf-8')
        ).decode('utf-8')
        with (
            self.assertLogs('security', level='WARNING') as amt_logs,
            patch('apps.orders.payments._http_json_request', return_value=self._esewa_proof(tx)),
        ):
            bad_amt_res = self.client.get(
                reverse('orders:esewa-callback'),
                {'data': wrong_amt_b64},
            )
        self.assertEqual(bad_amt_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(any('amount mismatch' in l for l in amt_logs.output))

        tx.refresh_from_db()
        self.assertEqual(tx.status, PaymentTransaction.Status.INITIATED)

    def test_esewa_verify_failed_and_cancel_restores_stock(self):
        """Unpaid eSewa verification failure + cancel endpoint restores product stock atomically."""
        self.client.force_authenticate(self.customer1)
        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=3)

        res = self._post_checkout(
            self.checkout_url,
            self._checkout_payload(payment_method='esewa'),
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        tx_uuid = res.data['payment']['transaction_uuid']

        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 7)

        verify_url = reverse('orders:payment-verify', kwargs={'transaction_uuid': tx_uuid})
        with patch(
            'apps.orders.views.check_esewa_status',
            return_value={
                'status': 'NOT_FOUND', 'ref_id': None, 'total_amount': '300.00',
                'product_code': settings.ESEWA_PRODUCT_CODE, 'transaction_uuid': tx_uuid,
            },
        ):
            verify_res = self.client.post(verify_url)
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)
        self.assertEqual(verify_res.data['status'], 'failed')

        cancel_url = reverse('orders:payment-cancel', kwargs={'transaction_uuid': tx_uuid})
        cancel_res = self.client.post(cancel_url)
        self.assertEqual(cancel_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel_res.data['status'], 'canceled')

        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 10)
        tx = PaymentTransaction.objects.get(transaction_uuid=tx_uuid)
        order = tx.orders.first()
        self.assertEqual(order.status, Order.Status.CANCELLED)
        self.assertEqual(order.payment_status, Order.PaymentStatus.FAILED)

    @override_settings(KHALTI_SECRET_KEY='')
    def test_khalti_missing_secret_returns_503_and_rolls_back_checkout(self):
        """Missing KHALTI_SECRET_KEY returns 503 and rolls back orders, stock, and cart."""
        self.client.force_authenticate(self.customer1)
        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=2)

        res = self._post_checkout(
            self.checkout_url,
            self._checkout_payload(payment_method='khalti'),
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(PaymentTransaction.objects.count(), 0)
        self.assertEqual(CartItem.objects.filter(user=self.customer1).count(), 1)
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 10)

    @override_settings(KHALTI_SECRET_KEY='test-khalti-secret')
    def test_khalti_gateway_error_holds_the_committed_checkout(self):
        self.client.force_authenticate(self.customer1)
        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=2)
        res = self._post_checkout(self.checkout_url, self._checkout_payload(payment_method='khalti'), format='json')
        self.assertEqual(res.status_code, 201)
        with patch(
            'apps.orders.payments._http_json_request',
            side_effect=PaymentGatewayError('Synthetic timeout'),
        ) as provider:
            for _ in range(2):
                uncertain = self._initialize_checkout(res)
                self.assertEqual(uncertain.status_code, 409)
                self.assertEqual(uncertain.data['code'], 'payment_initialization_uncertain')
            provider.assert_called_once()
        tx = PaymentTransaction.objects.get()
        self.assertEqual(tx.initiation_state, PaymentTransaction.InitiationState.UNCERTAIN)
        self.assertEqual(tx.pidx, '')
        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(OrderItem.objects.get().reservation_state, OrderItem.ReservationState.RESERVED)
        self.assertFalse(CartItem.objects.exists())
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 8)

    @override_settings(
        KHALTI_SECRET_KEY='test-khalti-secret',
        KHALTI_BASE_URL='https://dev.khalti.com/api/v2',
    )
    def test_khalti_checkout_paisa_callback_verify_and_cancel(self):
        """Khalti initiates in paisa, verifies via callback + /verify/, and cancels cleanly."""
        self.client.force_authenticate(self.customer1)
        self._add_two_shop_items()

        with patch('apps.orders.payments._http_json_request') as mock_http:
            mock_http.return_value = self._khalti_session('pidx-cb-001')
            res = self._post_checkout(
                self.checkout_url,
                self._checkout_payload(payment_method='khalti'),
                format='json',
            )
            self.assertEqual(self._initialize_checkout(res).status_code, 200)

        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['payment_method'], 'khalti')
        self.assertNotIn('pidx', res.data['payment'])
        self.assertNotContains(res, 'pidx-cb-001', status_code=201)
        self.assertIsNone(res.data['payment']['payment_url'])
        # Verify paisa conversion (700.00 NPR == 70000 paisa) and Auth header
        call_kwargs = mock_http.call_args.kwargs
        self.assertEqual(call_kwargs['payload']['amount'], 70000)
        self.assertEqual(call_kwargs['headers']['Authorization'], 'Key test-khalti-secret')

        tx_uuid = res.data['payment']['transaction_uuid']
        tx = PaymentTransaction.objects.get(transaction_uuid=tx_uuid)
        self.assertEqual(tx.pidx, 'pidx-cb-001')
        self.assertEqual(tx.orders.count(), 2)
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_initiated(tx)) as lookup:
            pending = self._verify(tx)
            self.assertEqual(pending.data['status'], 'initiated')
            self.assertNotIn('pidx', pending.data)
            self.assertNotIn('payment_url', pending.data)
            self.assertNotContains(pending, tx.pidx)
            self.assertEqual(self._resume(tx).data['payment_url'], 'https://test-pay.khalti.com/?pidx=pidx-cb-001')
            self.assertEqual(lookup.call_count, 2)
            for call in lookup.call_args_list:
                self.assertEqual(call.kwargs['payload'], {'pidx': tx.pidx})

        # Khalti callback verifies server-to-server lookup and marks both orders paid
        with patch(
            'apps.orders.payments._http_json_request',
            return_value={
                'pidx': 'pidx-cb-001',
                'status': 'Completed',
                'transaction_id': 'KHL-TXN-88',
                'total_amount': 70000,
            },
        ):
            cb_res = self.client.get(
                reverse('orders:khalti-callback'),
                {'pidx': 'pidx-cb-001', 'purchase_order_id': tx_uuid},
            )
        self.assertEqual(cb_res.status_code, status.HTTP_200_OK)
        self.assertIn('Payment Successful', cb_res.content.decode('utf-8'))

        tx.refresh_from_db()
        self.assertEqual(tx.status, PaymentTransaction.Status.COMPLETED)
        self.assertEqual(tx.gateway_ref_id, 'KHL-TXN-88')
        for order in tx.orders.all():
            self.assertEqual(order.payment_status, Order.PaymentStatus.PAID)
            self.assertTrue(order.is_paid)

        # Second Khalti session: verify via authenticated POST /verify/ endpoint
        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=1)
        with patch('apps.orders.payments._http_json_request') as mock_http:
            mock_http.return_value = self._khalti_session('pidx-cb-002')
            res2 = self._post_checkout(
                self.checkout_url,
                self._checkout_payload(payment_method='khalti'),
                format='json',
            )
            self.assertEqual(self._initialize_checkout(res2).status_code, 200)
        tx2_uuid = res2.data['payment']['transaction_uuid']

        with patch(
            'apps.orders.payments._http_json_request',
            return_value={
                'pidx': 'pidx-cb-002',
                'status': 'Completed',
                'transaction_id': 'KHL-TXN-89',
                'total_amount': 10000,
            },
        ):
            verify2 = self.client.post(
                reverse('orders:payment-verify', kwargs={'transaction_uuid': tx2_uuid})
            )
        self.assertEqual(verify2.status_code, status.HTTP_200_OK)
        self.assertEqual(verify2.data['status'], 'completed')
        self.assertNotIn('pidx', verify2.data)
        self.assertNotIn('payment_url', verify2.data)
        self.assertNotContains(verify2, 'pidx-cb-002')
        self.assertEqual(verify2.data['gateway_ref_id'], 'KHL-TXN-89')
        self.assertEqual(verify2.data['orders'][0]['payment_status'], 'paid')
        self.assertTrue(verify2.data['orders'][0]['is_paid'])

        # Third Khalti session: cancel unpaid session and verify stock restored
        self.prod1.refresh_from_db()
        stock_before = self.prod1.stock
        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=2)
        with patch('apps.orders.payments._http_json_request') as mock_http:
            mock_http.return_value = self._khalti_session('pidx-cb-003')
            res3 = self._post_checkout(
                self.checkout_url,
                self._checkout_payload(payment_method='khalti'),
                format='json',
            )
            self.assertEqual(self._initialize_checkout(res3).status_code, 200)
        tx3_uuid = res3.data['payment']['transaction_uuid']
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, stock_before - 2)

        cancel3 = self.client.post(
            reverse('orders:payment-cancel', kwargs={'transaction_uuid': tx3_uuid})
        )
        self.assertEqual(cancel3.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel3.data['status'], 'canceled')
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, stock_before)


    @staticmethod
    def _khalti_session(pidx):
        return {
            'pidx': pidx,
            'payment_url': f"https://test-pay.khalti.com/?{urlencode({'pidx': pidx})}",
            'expires_at': (timezone.now() + timedelta(hours=1)).isoformat(),
        }

    def _wallet_checkout(self, method='khalti', pidx='khalti-proof', *, two_shops=True):
        self.client.force_authenticate(self.customer1)
        if two_shops:
            self._add_two_shop_items()
        else:
            CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=1)
        with patch(
            'apps.orders.payments._http_json_request',
            return_value=self._khalti_session(pidx),
        ):
            res = self._post_checkout(self.checkout_url, self._checkout_payload(method), format='json')
            if method == 'khalti':
                self.assertEqual(self._initialize_checkout(res).status_code, 200)
        self.assertEqual(res.status_code, 201)
        return PaymentTransaction.objects.get(transaction_uuid=res.data['payment']['transaction_uuid'])

    def _verify(self, tx):
        return self.client.post(reverse('orders:payment-verify', args=[tx.transaction_uuid]))

    def _resume(self, tx, data=None):
        return self.client.post(reverse('orders:payment-resume', args=[tx.transaction_uuid]), data=data)

    def _khalti_callback(self, tx, pidx=None):
        return self.client.get(reverse('orders:khalti-callback'), {
            'pidx': tx.pidx if pidx is None else pidx,
            'purchase_order_id': tx.transaction_uuid,
        })

    def _khalti_proof(self, tx, **changes):
        return {
            'status': 'Completed', 'pidx': tx.pidx, 'transaction_id': 'khalti-reference',
            'total_amount': int(tx.amount * 100), 'refunded': False, **changes,
        }

    def _khalti_initiated(self, tx, **changes):
        return {**self._khalti_proof(tx), 'status': 'Initiated', 'transaction_id': None, **changes}

    def test_guarded_resume_repeats_lookup_without_creating_or_writing_a_payment(self):
        tx = self._wallet_checkout(pidx=' Precise-Id\t')
        payment_before = PaymentTransaction.objects.values().get(pk=tx.pk)
        orders_before = list(tx.orders.values())
        stock_before = list(Product.objects.order_by('pk').values_list('stock', flat=True))
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_initiated(tx)) as provider:
            for _ in range(2):
                response = self._resume(tx, {'payment_url': 'https://invalid.example/replacement'})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data, {
                    'status': 'resumable', 'payment_url': tx.raw_response[KHALTI_SESSION_KEY]['payment_url'],
                })
                self.assertIn('no-store', response['Cache-Control'])
            self.assertEqual(provider.call_count, 2)
            for call in provider.call_args_list:
                self.assertTrue(call.args[0].endswith('/epayment/lookup/'))
                self.assertEqual(call.kwargs['payload'], {'pidx': tx.pidx})
        self.assertEqual(PaymentTransaction.objects.count(), 1)
        self.assertEqual(PaymentTransaction.objects.values().get(pk=tx.pk), payment_before)
        self.assertEqual(list(tx.orders.values()), orders_before)
        self.assertEqual(list(Product.objects.order_by('pk').values_list('stock', flat=True)), stock_before)
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())

    def test_resume_requires_owner_without_provider_contact(self):
        tx = self._wallet_checkout()
        with patch('apps.orders.payments._http_json_request') as provider:
            self.assertEqual(self.client.post(reverse('orders:payment-resume', args=['missing'])).status_code, 404)
            self.client.force_authenticate(self.customer2)
            for forbidden in (self._resume(tx), self._verify(tx)):
                self.assertEqual(set(forbidden.data), {'detail'})
                self.assertNotContains(forbidden, tx.pidx, status_code=403)
            self.client.force_authenticate(None)
            anonymous = self._resume(tx)
            self.assertIn(anonymous.status_code, (401, 403))
            self.assertEqual(set(anonymous.data), {'detail'})
            self.assertNotContains(anonymous, tx.pidx, status_code=anonymous.status_code)
            provider.assert_not_called()

    def test_resume_distinguishes_confirmed_receipt_from_verification_required_and_settled(self):
        tx = self._wallet_checkout()
        payment_before = PaymentTransaction.objects.values().get(pk=tx.pk)
        orders_before = list(tx.orders.values())
        proof = self._khalti_proof(tx, total_amount=69999)
        with patch('apps.orders.payments._http_json_request', return_value=proof):
            response = self._resume(tx)
            self.assertEqual(response.status_code, 409)
            self.assertEqual(response.data['code'], 'payment_verification_required')
            self.assertNotIn('payment_url', response.data)
            self.assertEqual(PaymentTransaction.objects.values().get(pk=tx.pk), payment_before)
            self.assertEqual(list(tx.orders.values()), orders_before)
            self.assertFalse(PaymentReconciliationReceipt.objects.exists())
            self.assertEqual(self._verify(tx).data['code'], 'payment_reconciliation_required')
        receipt = PaymentReconciliationReceipt.objects.values().get(payment=tx)
        with patch('apps.orders.payments._http_json_request') as provider:
            for response in (self._verify(tx), self._resume(tx), self.client.post(reverse('orders:payment-cancel', args=[tx.transaction_uuid]))):
                self.assertEqual(response.status_code, 409)
                self.assertEqual(set(response.data), {'code', 'detail'})
                self.assertEqual(response.data['code'], 'payment_reconciliation_required')
                self.assertIn('Please do not pay again', response.data['detail'])
                self.assertNotContains(response, tx.pidx, status_code=409)
            provider.assert_not_called()
        self.assertEqual(PaymentReconciliationReceipt.objects.values().get(payment=tx), receipt)

        paid = self._wallet_checkout(pidx='paid-checkout')
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_proof(paid, transaction_id='paid-ref')):
            self.assertEqual(self._verify(paid).data['status'], 'completed')
        with patch('apps.orders.payments._http_json_request') as provider:
            self.assertEqual(self._resume(paid).data, {'status': 'completed'})
            self.assertEqual(self.client.post(reverse('orders:payment-cancel', args=[paid.transaction_uuid])).status_code, 400)
            PaymentTransaction.objects.filter(pk=paid.pk).update(raw_response={})
            self.assertEqual(self._resume(paid).data['code'], 'payment_verification_required')
            provider.assert_not_called()

    def test_failed_unpaid_khalti_attempt_allows_owner_cancellation_but_not_resume(self):
        tx = self._wallet_checkout(two_shops=False)
        cancel = reverse('orders:payment-cancel', args=[tx.transaction_uuid])
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_initiated(tx, status='Expired')):
            verified = self._verify(tx)
        self.assertEqual(verified.data['status'], 'failed')
        self.assertNotIn('pidx', verified.data)
        tx.refresh_from_db()
        failed_evidence = tx.raw_response
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 9)
        with patch('apps.orders.payments._http_json_request') as provider:
            self.assertEqual(self._resume(tx).status_code, 409)
            self.client.force_authenticate(self.customer2)
            self.assertEqual(self.client.post(cancel).status_code, 403)
            self.client.force_authenticate(self.customer1)
            for _ in range(2):
                response = self.client.post(cancel)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data['status'], 'canceled')
                self.assertNotIn('pidx', response.data)
                self.assertNotIn('payment_url', response.data)
            provider.assert_not_called()
        tx.refresh_from_db()
        self.prod1.refresh_from_db()
        order = tx.orders.get()
        self.assertEqual(self.prod1.stock, 10)
        self.assertEqual((order.status, order.payment_status, order.is_paid), ('cancelled', 'failed', False))
        self.assertEqual(order.tracking_events.filter(event_type=OrderTrackingEvent.EventType.CANCELLED).count(), 1)
        self.assertEqual(tx.raw_response, failed_evidence)
        self.assertEqual(PaymentTransaction.objects.count(), 1)
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())

    def test_resume_fails_closed_for_ambiguous_or_unavailable_provider_status(self):
        tx = self._wallet_checkout()
        for proof, expected_status in (
            (self._khalti_initiated(tx, status='Pending'), 409),
            (self._khalti_initiated(tx, status='unknown'), 502),
            (self._khalti_initiated(tx, pidx='another-id'), 502),
            (self._khalti_initiated(tx, total_amount='70000'), 409),
            (self._khalti_initiated(tx, total_amount=69999), 409),
            (self._khalti_initiated(tx, transaction_id='unexpected-provider-reference'), 409),
            (self._khalti_initiated(tx, refunded=True), 409),
            ({'status': 'Initiated', 'pidx': tx.pidx, 'total_amount': 70000}, 409),
        ):
            with self.subTest(proof=proof), patch('apps.orders.payments._http_json_request', return_value=proof):
                response = self._resume(tx)
                self.assertEqual(response.status_code, expected_status)
                self.assertNotIn('code', response.data)
                self.assertNotIn('payment_url', response.data)
        with patch('apps.orders.payments._http_json_request', side_effect=PaymentGatewayError('mock timeout')):
            self.assertEqual(self._resume(tx).status_code, 502)
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())
        self.assertFalse(tx.orders.filter(is_paid=True).exists())

    def test_resume_rejects_locally_ineligible_checkout_before_provider_contact(self):
        tx = self._wallet_checkout()
        original = tx.raw_response
        for session in (
            {},
            {KHALTI_SESSION_KEY: {**original[KHALTI_SESSION_KEY], 'expires_at': timezone.now().isoformat()}},
            {KHALTI_SESSION_KEY: {**original[KHALTI_SESSION_KEY], 'payment_url': 'https://test-pay.khalti.com/?pidx=other'}},
            {KHALTI_SESSION_KEY: {**original[KHALTI_SESSION_KEY], 'payment_url': 'https://paypal.example.invalid/?pidx=khalti-proof'}},
        ):
            PaymentTransaction.objects.filter(pk=tx.pk).update(raw_response=session)
            with patch('apps.orders.payments._http_json_request') as provider:
                self.assertEqual(self._resume(tx).status_code, 409)
                provider.assert_not_called()
        PaymentTransaction.objects.filter(pk=tx.pk).update(raw_response=original)
        order = tx.orders.first()
        tx.orders.filter(pk=order.pk).update(status=Order.Status.CANCELLED)
        with patch('apps.orders.payments._http_json_request') as provider:
            self.assertEqual(self._resume(tx).status_code, 409)
            provider.assert_not_called()

    def test_invalid_khalti_initiation_metadata_holds_each_original_checkout(self):
        self.client.force_authenticate(self.customer1)
        session = self._khalti_session('init-validation')
        for count, invalid in enumerate((
            {'expires_at': None}, {'expires_at': '2030-01-01T00:00:00'},
            {'payment_url': 'https://test-pay.khalti.com@invalid.example/?pidx=init-validation'},
            {'payment_url': 'https://test-pay.khalti.com/?pidx=init-validation&pidx=wrong'},
        ), start=1):
            CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=1)
            with self.subTest(invalid=invalid), patch(
                'apps.orders.payments._http_json_request', return_value={**session, **invalid},
            ) as provider:
                purchase = self._post_checkout(self.checkout_url, self._checkout_payload('khalti'), format='json')
                self.assertEqual(purchase.status_code, 201)
                self.assertEqual(self._initialize_checkout(purchase).status_code, 409)
                self.assertEqual(self._initialize_checkout(purchase).status_code, 409)
                provider.assert_called_once()
                self.assertEqual(PaymentTransaction.objects.filter(initiation_state='uncertain', pidx='').count(), count)
                self.assertEqual(Order.objects.count(), count)
                self.assertEqual(OrderItem.objects.filter(reservation_state='reserved').count(), count)
                self.assertFalse(CartItem.objects.exists())
                self.prod1.refresh_from_db()
                self.assertEqual(self.prod1.stock, 10 - count)

    def test_esewa_initial_bridge_can_issue_one_form_and_resume_never_returns_url(self):
        tx = self._wallet_checkout(method='esewa')
        bridge = reverse('orders:esewa-pay-bridge', args=[tx.transaction_uuid])
        with patch('apps.orders.payments._http_json_request') as provider:
            self.assertEqual(self._resume(tx).status_code, 409)
            self.assertEqual(self.client.head(bridge).status_code, 405)
            tx.refresh_from_db()
            self.assertEqual(tx.raw_response['esewa_bridge'], 'ready')
            first = self.client.get(bridge)
            self.assertContains(first, '<form', status_code=200)
            self.assertIn('no-store', first['Cache-Control'])
            self.assertNotContains(self.client.get(bridge), '<form', status_code=409)
            self.assertEqual(self._resume(tx).status_code, 409)
            provider.assert_not_called()
        tx.refresh_from_db()
        self.assertEqual(tx.raw_response['esewa_bridge'], 'issued')
        self.assertEqual(tx.status, PaymentTransaction.Status.INITIATED)
        self.assertFalse(tx.orders.filter(is_paid=True).exists())
        self.assertEqual(PaymentTransaction.objects.count(), 1)

    def test_legacy_reservations_block_new_wallet_payment_actions_and_keep_receipts_verifiable(self):
        for gateway in ('esewa', 'khalti'):
            for mixed in (False, True):
                with self.subTest(gateway=gateway, mixed=mixed):
                    tx = self._wallet_checkout(method=gateway, pidx=f'{gateway}-{mixed}', two_shops=mixed)
                    lines = OrderItem.objects.filter(order__in=tx.orders.all()).order_by('pk')
                    # One shop in the mixed checkout still has a valid reservation.
                    lines.filter(order=tx.orders.get(shop=self.shop1)).update(reservation_state=None)
                    self.assertEqual(set(lines.values_list('reservation_state', flat=True)),
                                     {None, 'reserved'} if mixed else {None})
                    payment_before = PaymentTransaction.objects.values().get(pk=tx.pk)
                    orders_before = list(tx.orders.order_by('pk').values())
                    lines_before = list(lines.values())
                    stock_before = list(Product.objects.order_by('pk').values_list('pk', 'stock'))
                    with patch('apps.orders.payments._http_json_request') as provider:
                        if gateway == 'esewa':
                            response = self.client.get(reverse('orders:esewa-pay-bridge', args=[tx.transaction_uuid]))
                            self.assertNotContains(response, '<form', status_code=409)
                        else:
                            response = self._resume(tx)
                            self.assertEqual(response.status_code, 409)
                            self.assertEqual(set(response.data), {'detail'})
                            self.assertNotIn(tx.pidx, response.content.decode())
                        provider.assert_not_called()
                    self.assertEqual(PaymentTransaction.objects.values().get(pk=tx.pk), payment_before)
                    self.assertEqual(list(tx.orders.order_by('pk').values()), orders_before)
                    self.assertEqual(list(lines.values()), lines_before)
                    self.assertEqual(list(Product.objects.order_by('pk').values_list('pk', 'stock')), stock_before)
                    self.assertFalse(PaymentReconciliationReceipt.objects.filter(payment=tx).exists())

                    # Previously sent wallet funds still follow authoritative verification.
                    reference = f'legacy-{gateway}-{mixed}'
                    if gateway == 'esewa':
                        proof = self._esewa_proof(tx, ref_id=reference, total_amount='699.99' if mixed else str(tx.amount))
                    else:
                        proof = self._khalti_proof(
                            tx, transaction_id=reference, total_amount=69999 if mixed else int(tx.amount * 100),
                        )
                    with patch('apps.orders.payments._http_json_request', return_value=proof) as provider:
                        verified = self._verify(tx)
                        provider.assert_called_once()
                    if mixed:
                        self.assertEqual(verified.status_code, 409)
                        self.assertEqual(verified.data['code'], 'payment_reconciliation_required')
                        self.assertEqual(tx.reconciliation_receipt.provider_reference, reference)
                        self.assertEqual(list(tx.orders.order_by('pk').values()), orders_before)
                    else:
                        self.assertEqual(verified.status_code, 200)
                        self.assertEqual(verified.data['status'], 'completed')
                        self.assertTrue(tx.orders.get().is_paid)
                    self.assertEqual(list(lines.values()), lines_before)
                    self.assertEqual(list(Product.objects.order_by('pk').values_list('pk', 'stock')), stock_before)

    def test_khalti_resume_rechecks_reservations_before_releasing_url(self):
        tx = self._wallet_checkout()
        line = OrderItem.objects.filter(order__in=tx.orders.all()).order_by('pk').first()
        payment_before = PaymentTransaction.objects.values().get(pk=tx.pk)

        def change_reservation_during_lookup(*args, **kwargs):
            OrderItem.objects.filter(pk=line.pk).update(reservation_state=None)
            return self._khalti_initiated(tx)

        with patch('apps.orders.payments._http_json_request', side_effect=change_reservation_during_lookup) as provider:
            response = self._resume(tx)
        provider.assert_called_once()
        self.assertEqual(response.status_code, 409)
        self.assertEqual(set(response.data), {'detail'})
        self.assertEqual(PaymentTransaction.objects.values().get(pk=tx.pk), payment_before)
        self.assertFalse(tx.orders.filter(is_paid=True).exists())
        self.assertFalse(PaymentReconciliationReceipt.objects.filter(payment=tx).exists())
        self.prod1.refresh_from_db()
        self.prod2.refresh_from_db()
        self.assertEqual((self.prod1.stock, self.prod2.stock), (8, 4))

    def _esewa_proof(self, tx, **changes):
        return {
            'status': 'COMPLETE', 'product_code': settings.ESEWA_PRODUCT_CODE,
            'transaction_uuid': tx.transaction_uuid, 'ref_id': 'esewa-reference',
            'total_amount': str(tx.amount), **changes,
        }

    def _signed_esewa_callback(self, tx, amount, *, changes=None, signed_fields=None):
        fields = signed_fields or (
            'transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names'
        )
        payload = {
            'transaction_code': 'signed-esewa-code', 'status': 'COMPLETE', 'total_amount': amount,
            'transaction_uuid': tx.transaction_uuid, 'product_code': settings.ESEWA_PRODUCT_CODE,
            'signed_field_names': fields, **(changes or {}),
        }
        payload['signature'] = generate_esewa_signature(','.join(
            f'{field}={payload[field]}' for field in fields.split(',')
        ))
        return base64.b64encode(json.dumps(payload).encode()).decode()

    def test_khalti_callback_binds_opaque_identity_and_requires_consistent_selectors(self):
        tx = self._wallet_checkout(pidx=' Order-Case\t')
        callback = reverse('orders:khalti-callback')
        self.client.force_authenticate(user=None)
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_proof(tx)) as upstream:
            self.assertEqual(self._khalti_callback(tx, pidx=tx.pidx.strip()).status_code, 400)
            self.assertEqual(self.client.get(callback, {'purchase_order_id': tx.transaction_uuid}).status_code, 400)
            self.assertEqual(self.client.get(callback, {'pidx': [tx.pidx, tx.pidx]}).status_code, 400)
            self.assertEqual(self.client.get(callback, {
                'pidx': tx.pidx, 'purchase_order_id': 'other-attempt',
            }).status_code, 404)
            upstream.assert_not_called()
            result = self._khalti_callback(tx)
            self.assertEqual(result.status_code, 200)
            self.assertContains(result, 'Payment Successful')
            self.assertEqual(upstream.call_args.kwargs['payload'], {'pidx': tx.pidx})
        tx.refresh_from_db()
        self.assertEqual(tx.status, PaymentTransaction.Status.COMPLETED)
        self.assertEqual(tx.pidx, ' Order-Case\t')

    def test_khalti_rejects_ambiguous_or_malformed_provider_proof(self):
        tx = self._wallet_checkout()
        original = self._khalti_proof(tx)
        invalid = [
            {k: v for k, v in original.items() if k != key}
            for key in ('pidx', 'total_amount', 'transaction_id')
        ] + [
            {**original, **values} for values in (
                {'pidx': 'different-pidx'}, {'pidx': False}, {'transaction_id': ' \t'},
                {'total_amount': None}, {'total_amount': True}, {'total_amount': '70000'},
                {'total_amount': 70000.25}, {'total_amount': -1}, {'total_amount': 0},
                {'total_amount': {}}, {'total_amount': float('nan')}, {'refunded': True},
                {'status': 'COMPLETED'},
            )
        ]
        for data in invalid:
            with self.subTest(proof=data), patch('apps.orders.payments._http_json_request', return_value=data):
                self.assertEqual(self._verify(tx).status_code, 502)
                self.assertEqual(self._khalti_callback(tx).status_code, 502)
        with patch('apps.orders.payments._http_json_request', side_effect=PaymentGatewayError('timeout')):
            self.assertEqual(self._verify(tx).status_code, 502)
            self.assertEqual(self._khalti_callback(tx).status_code, 502)
        with patch('apps.orders.payments._http_json_request', return_value={**original, 'status': 'Pending'}):
            self.assertEqual(self._verify(tx).data['status'], PaymentTransaction.Status.INITIATED)
        tx.refresh_from_db()
        self.assertEqual(tx.status, PaymentTransaction.Status.INITIATED)
        self.assertFalse(tx.orders.filter(is_paid=True).exists())
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())

    def test_khalti_missing_stored_binding_and_foreign_owner_never_call_provider(self):
        tx = self._wallet_checkout()
        tx.pidx = '\t\u2003'
        tx.save(update_fields=['pidx'])
        with patch('apps.orders.payments._http_json_request') as upstream:
            self.assertEqual(self._verify(tx).status_code, 502)
            self.assertEqual(self._khalti_callback(tx, pidx='other-pidx').status_code, 400)
            self.client.force_authenticate(self.customer2)
            self.assertEqual(self._verify(tx).status_code, 403)
            self.client.force_authenticate(user=None)
            self.assertIn(self._verify(tx).status_code, (401, 403))
            upstream.assert_not_called()

    def test_khalti_discrepancies_reconcile_entire_checkout_once(self):
        for paisa, use_callback in ((69999, False), (70001, True)):
            with self.subTest(paisa=paisa):
                tx = self._wallet_checkout(pidx=f'khalti-{paisa}')
                proof = self._khalti_proof(tx, total_amount=paisa, transaction_id=f'ref-{paisa}', extra='private-data')
                with patch('apps.orders.payments._http_json_request', return_value=proof):
                    result = self._khalti_callback(tx) if use_callback else self._verify(tx)
                    self.assertContains(result, 'Please do not pay again', status_code=409)
                    receipt = PaymentReconciliationReceipt.objects.get(payment=tx)
                    self.assertContains(self._khalti_callback(tx), 'requires reconciliation', status_code=409)
                with patch('apps.orders.payments._http_json_request') as upstream:
                    self.assertContains(self._verify(tx), 'Please do not pay again', status_code=409)
                    cancel = self.client.post(reverse('orders:payment-cancel', args=[tx.transaction_uuid]))
                    self.assertContains(cancel, 'requires reconciliation', status_code=409)
                    upstream.assert_not_called()
                tx.refresh_from_db()
                self.assertEqual(tx.status, PaymentTransaction.Status.INITIATED)
                self.assertFalse(tx.orders.filter(is_paid=True).exists())
                self.assertEqual(receipt.expected_amount, Decimal('700.00'))
                self.assertEqual(receipt.received_amount, Decimal(paisa).scaleb(-2))
                self.assertEqual(receipt.reason, PaymentReconciliationReceipt.Reason.AMOUNT_MISMATCH)
                self.assertEqual(receipt.provider_reference, tx.gateway_ref_id)
                self.assertEqual(receipt.currency, 'NPR')
                self.assertEqual(receipt.status, PaymentReconciliationReceipt.Status.PENDING)
                self.assertEqual([o['total'] for o in receipt.order_snapshot], ['200.00', '500.00'])
                self.assertNotIn('extra', receipt.verification_evidence)
                self.assertEqual(PaymentReconciliationReceipt.objects.filter(payment=tx).count(), 1)
                with patch('apps.orders.payments._http_json_request', return_value={**proof, 'total_amount': 70000}):
                    self.assertContains(self._khalti_callback(tx), 'conflicts with a recorded receipt', status_code=409)
                receipt.refresh_from_db()
                self.assertEqual(receipt.received_amount, Decimal(paisa).scaleb(-2))

    def test_khalti_one_order_cancelled_holds_both_allocations_without_restoring_twice(self):
        tx = self._wallet_checkout()
        order = tx.orders.get(shop=self.shop1)
        self.assertEqual(self.client.post(reverse('orders:order-cancel', args=[order.pk])).status_code, 200)
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_proof(tx)):
            self.assertContains(self._verify(tx), 'requires reconciliation', status_code=409)
            self.assertContains(self._khalti_callback(tx), 'requires reconciliation', status_code=409)
        receipt = PaymentReconciliationReceipt.objects.get(payment=tx)
        self.assertEqual(receipt.received_amount, tx.amount)
        self.assertEqual(receipt.reason, PaymentReconciliationReceipt.Reason.CANCELED_CHECKOUT)
        self.assertEqual(list(tx.orders.order_by('pk').values_list('status', 'payment_status', 'is_paid')), [
            (Order.Status.CANCELLED, Order.PaymentStatus.PENDING, False),
            (Order.Status.PLACED, Order.PaymentStatus.PENDING, False),
        ])
        self.prod1.refresh_from_db()
        self.prod2.refresh_from_db()
        self.assertEqual((self.prod1.stock, self.prod2.stock), (10, 4))

    def test_khalti_canceled_attempt_with_still_active_orders_holds_allocation(self):
        tx = self._wallet_checkout()
        tx.status = PaymentTransaction.Status.CANCELED
        tx.save(update_fields=['status'])
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_proof(tx)):
            self.assertContains(self._verify(tx), 'requires reconciliation', status_code=409)
        tx.refresh_from_db()
        self.assertEqual(tx.status, PaymentTransaction.Status.CANCELED)
        self.assertEqual(tx.orders.filter(status=Order.Status.PLACED, is_paid=False).count(), 2)
        receipt = PaymentReconciliationReceipt.objects.get(payment=tx)
        self.assertEqual(receipt.reason, PaymentReconciliationReceipt.Reason.CANCELED_CHECKOUT)
        self.prod1.refresh_from_db()
        self.prod2.refresh_from_db()
        self.assertEqual((self.prod1.stock, self.prod2.stock), (8, 4))

    def test_khalti_completion_history_survives_conflicts_and_later_order_cancellation(self):
        tx = self._wallet_checkout()
        proof = self._khalti_proof(tx)
        with patch('apps.orders.payments._http_json_request', return_value=proof):
            self.assertEqual(self._verify(tx).status_code, 200)
            self.assertContains(self._khalti_callback(tx), 'Payment Successful')
        tx.refresh_from_db()
        original = tx.raw_response
        order = tx.orders.get(shop=self.shop1)
        self.assertEqual(self.client.post(reverse('orders:order-cancel', args=[order.pk])).status_code, 409)
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 8)
        self.assertEqual(order.items.get().reservation_state, OrderItem.ReservationState.RESERVED)
        # Materialize existing legacy cancellation history without invoking a new cancellation.
        Order.objects.filter(pk=order.pk).update(status=Order.Status.CANCELLED)
        order.items.update(reservation_state=None)
        Product.objects.filter(pk=self.prod1.pk).update(stock=10)
        with patch('apps.orders.payments._http_json_request', return_value=proof):
            self.assertContains(self._khalti_callback(tx), 'Payment Successful')
        self.assertFalse(PaymentReconciliationReceipt.objects.filter(payment=tx).exists())
        with patch('apps.orders.payments._http_json_request', return_value={**proof, 'transaction_id': 'conflicting'}):
            self.assertContains(self._khalti_callback(tx), 'conflicts with payment history', status_code=409)
        with patch('apps.orders.payments._http_json_request', return_value={**proof, 'total_amount': 69999}):
            self.assertContains(self._khalti_callback(tx), 'requires reconciliation', status_code=409)
        tx.refresh_from_db()
        self.assertEqual(tx.status, PaymentTransaction.Status.COMPLETED)
        self.assertEqual(tx.raw_response, original)
        self.assertEqual(tx.orders.filter(is_paid=True).count(), 2)
        self.assertEqual(tx.orders.get(pk=order.pk).status, Order.Status.CANCELLED)
        self.assertEqual(tx.reconciliation_receipt.reason, PaymentReconciliationReceipt.Reason.AMOUNT_MISMATCH_AFTER_SETTLEMENT)
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 10)

    def test_pending_reconciliation_holds_active_order_and_rejects_seller_or_buyer_cancellation(self):
        tx = self._wallet_checkout(two_shops=False)
        order = tx.orders.get()
        self.client.force_authenticate(self.seller1)
        confirm = reverse('orders:order-update-status', args=[order.pk])
        before = self.client.post(confirm, {'status': 'confirmed'})
        self.assertEqual(before.status_code, 409)
        self.assertEqual(before.json()['code'], 'payment_pending')
        self.client.force_authenticate(self.customer1)
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_proof(tx, total_amount=9999)):
            self.assertEqual(self._verify(tx).status_code, 409)
        self.assertEqual(self.client.post(reverse('orders:order-cancel', args=[order.pk])).status_code, 409)
        visible = self.client.get(reverse('orders:order-detail', args=[order.pk]))
        self.assertEqual(visible.data['action_hold'], 'reconciliation_required')
        self.assertEqual(visible.data['allowed_actions'], [])
        self.assertNotIn('verification_evidence', visible.data)
        self.client.force_authenticate(self.seller1)
        for target in ('confirmed', 'cancelled'):
            denied = self.client.post(confirm, {'status': target})
            self.assertEqual(denied.status_code, 409)
            self.assertEqual(denied.json()['code'], 'reconciliation_required')
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.PLACED)
        self.assertFalse(order.is_paid)
        self.assertEqual(order.items.get().reservation_state, 'reserved')
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 9)

    def test_khalti_identifier_collision_holds_checkout_and_blocks_conflicting_settlement(self):
        tx = self._wallet_checkout(two_shops=False)
        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=1)
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_session(tx.pidx)) as provider:
            purchase = self._post_checkout(self.checkout_url, self._checkout_payload('khalti'), format='json')
            self.assertEqual(purchase.status_code, 201)
            self.assertEqual(self._initialize_checkout(purchase).status_code, 409)
            self.assertEqual(self._initialize_checkout(purchase).status_code, 409)
            provider.assert_called_once()
        held = PaymentTransaction.objects.exclude(pk=tx.pk).get()
        self.assertEqual((held.initiation_state, held.initiation_outcome, held.pidx), ('uncertain', 'binding_conflict', ''))
        self.assertEqual(Order.objects.count(), 2)
        self.assertFalse(CartItem.objects.exists())
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 8)
        other = self._wallet_checkout(pidx='other-pidx', two_shops=False)
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_proof(tx, total_amount=9999)):
            self.assertEqual(self._verify(tx).status_code, 409)
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_proof(other)):
            self.assertContains(self._verify(other), 'already associated', status_code=409)
        other.refresh_from_db()
        self.assertEqual(other.status, PaymentTransaction.Status.INITIATED)
        self.assertEqual(other.gateway_ref_id, '')
        self.assertFalse(other.orders.filter(is_paid=True).exists())
        self.assertEqual(PaymentReconciliationReceipt.objects.count(), 1)

    def test_esewa_signature_and_amount_rules_preserve_exact_grouped_amounts(self):
        Product.objects.filter(pk=self.prod1.pk).update(price=Decimal('1000.00'))
        tx = self._wallet_checkout(method='esewa', two_shops=False)
        callback = reverse('orders:esewa-callback')
        invalid_payloads = [
            self._signed_esewa_callback(tx, '1,00.0'),
            self._signed_esewa_callback(tx, '1000.0000000000000000001'),
            self._signed_esewa_callback(tx, '1,000.0', changes={'status': 'PENDING'}),
            self._signed_esewa_callback(tx, '1,000.0', signed_fields='transaction_code,status,total_amount,transaction_uuid,signed_field_names'),
            self._signed_esewa_callback(tx, '1,000.0', signed_fields='transaction_code,status,total_amount,transaction_uuid,transaction_uuid,signed_field_names'),
        ]
        with patch('apps.orders.payments._http_json_request', return_value=self._esewa_proof(tx)) as upstream:
            for data in invalid_payloads:
                self.assertEqual(self.client.get(callback, {'data': data}).status_code, 400)
            upstream.assert_not_called()
            valid = self._signed_esewa_callback(tx, '1,000.0')
            self.assertContains(self.client.get(callback, {'data': valid}), 'Payment Successful')
        tx.refresh_from_db()
        self.assertEqual(tx.gateway_ref_id, 'esewa-reference')
        self.assertTrue(tx.orders.get().is_paid)

    def test_esewa_authoritative_lookup_rejects_wrong_echo_and_binary_float_rounding(self):
        tx = self._wallet_checkout(method='esewa')
        for values in (
            {'transaction_uuid': 'not-this-attempt'}, {'product_code': 'other-merchant'}, {'ref_id': None},
            {'total_amount': '700.00000000001'}, {'total_amount': True}, {'total_amount': 'NaN'},
        ):
            with self.subTest(values=values), patch(
                'apps.orders.payments._http_json_request', return_value=self._esewa_proof(tx, **values),
            ):
                self.assertEqual(self._verify(tx).status_code, 502)
        raw = json.dumps(self._esewa_proof(tx, total_amount='raw-number')).replace(
            '"raw-number"', '700.00000000000000001',
        )
        with patch('apps.orders.payments.urllib.request.urlopen', return_value=BytesIO(raw.encode())):
            self.assertEqual(self._verify(tx).status_code, 502)
        tx.refresh_from_db()
        self.assertEqual(tx.status, PaymentTransaction.Status.INITIATED)
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())
        self.assertFalse(tx.orders.filter(is_paid=True).exists())

    def test_esewa_authoritative_discrepancy_blocks_success_and_payment_bridge(self):
        tx = self._wallet_checkout(method='esewa')
        callback = reverse('orders:esewa-callback')
        data = self._signed_esewa_callback(tx, '699.99')
        with patch('apps.orders.payments._http_json_request', return_value=self._esewa_proof(tx, total_amount='699.99')) as lookup:
            self.assertContains(self.client.get(callback, {'data': data}), 'requires reconciliation', status_code=409)
            self.assertIn('total_amount=700.00', lookup.call_args.args[0])
        self.assertContains(self._verify(tx), 'requires reconciliation', status_code=409)
        bridge = self.client.get(reverse('orders:esewa-pay-bridge', args=[tx.transaction_uuid]))
        self.assertContains(bridge, 'Please do not pay again', status_code=409)
        self.assertNotContains(bridge, '<form', status_code=409)
        receipt = PaymentReconciliationReceipt.objects.get(payment=tx)
        self.assertEqual(receipt.provider_payment_id, tx.transaction_uuid)
        self.assertEqual(receipt.received_amount, Decimal('699.99'))
        self.assertFalse(tx.orders.filter(is_paid=True).exists())

    def test_esewa_owner_can_settle_exact_authoritative_amount_without_callback(self):
        tx = self._wallet_checkout(method='esewa')
        with patch('apps.orders.payments._http_json_request', return_value=self._esewa_proof(tx)) as lookup:
            self.assertEqual(self._verify(tx).data['status'], PaymentTransaction.Status.COMPLETED)
        self.assertIn(f'transaction_uuid={tx.transaction_uuid}', lookup.call_args.args[0])
        self.assertIn('total_amount=700.00', lookup.call_args.args[0])
        tx.refresh_from_db()
        self.assertEqual(tx.gateway_ref_id, 'esewa-reference')
        self.assertEqual(tx.orders.filter(is_paid=True).count(), 2)
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())

    def test_legacy_completed_payment_requires_verified_binding_for_successful_retry(self):
        tx = self._wallet_checkout(method='esewa')
        tx.orders.update(is_paid=True, payment_status=Order.PaymentStatus.PAID)
        tx.status = PaymentTransaction.Status.COMPLETED
        tx.gateway_ref_id = 'esewa-reference'
        tx.raw_response = {'status': 'COMPLETE'}
        tx.save(update_fields=['status', 'gateway_ref_id', 'raw_response'])
        with patch('apps.orders.payments._http_json_request', return_value={'status': 'COMPLETE'}) as lookup:
            self.assertEqual(self._verify(tx).status_code, 502)
            lookup.assert_called_once()
        with patch('apps.orders.payments._http_json_request', return_value=self._esewa_proof(tx)) as lookup:
            self.assertEqual(self._verify(tx).data['status'], PaymentTransaction.Status.COMPLETED)
            lookup.assert_called_once()
        tx.refresh_from_db()
        self.assertEqual(tx.raw_response, {'status': 'COMPLETE'})
        self.assertEqual(tx.orders.filter(is_paid=True).count(), 2)
        self.assertFalse(PaymentReconciliationReceipt.objects.exists())

    def test_legacy_completed_payment_retains_fresh_discrepancy_for_same_reference(self):
        tx = self._wallet_checkout(method='esewa')
        tx.orders.update(is_paid=True, payment_status=Order.PaymentStatus.PAID)
        tx.status = PaymentTransaction.Status.COMPLETED
        tx.raw_response = {'status': 'COMPLETE'}
        tx.save(update_fields=['status', 'raw_response'])
        orders = tx.orders.order_by('pk').values('pk', 'total', 'status', 'payment_status', 'is_paid')
        prior_orders = list(orders)
        provider = self._esewa_proof(tx, total_amount='699.99')

        with patch('apps.orders.payments._http_json_request', return_value=provider):
            for prior_reference in ('', 'different-reference'):
                with self.subTest(prior_reference=prior_reference):
                    PaymentTransaction.objects.filter(pk=tx.pk).update(gateway_ref_id=prior_reference)
                    self.assertNotContains(self._verify(tx), 'requires reconciliation', status_code=409)
                    self.assertFalse(PaymentReconciliationReceipt.objects.filter(payment=tx).exists())

            PaymentTransaction.objects.filter(pk=tx.pk).update(gateway_ref_id=provider['ref_id'])
            self.assertContains(self._verify(tx), 'requires reconciliation', status_code=409)
            receipts = PaymentReconciliationReceipt.objects.filter(payment=tx)
            receipt = receipts.values().get()
            self.assertEqual(receipt['reason'], PaymentReconciliationReceipt.Reason.AMOUNT_MISMATCH_AFTER_SETTLEMENT)
            self.assertEqual(receipt['expected_amount'], Decimal('700.00'))
            self.assertEqual(receipt['received_amount'], Decimal('699.99'))
            self.assertEqual(receipt['provider_reference'], provider['ref_id'])

            callback = reverse('orders:esewa-callback')
            signed = self._signed_esewa_callback(tx, str(tx.amount))
            self.assertContains(self.client.get(callback, {'data': signed}), 'requires reconciliation', status_code=409)
            self.assertEqual(receipts.values().get(), receipt)

        tx.refresh_from_db()
        self.assertEqual(tx.status, PaymentTransaction.Status.COMPLETED)
        self.assertEqual(tx.gateway_ref_id, provider['ref_id'])
        self.assertEqual(tx.raw_response, {'status': 'COMPLETE'})
        self.assertEqual(list(orders.all()), prior_orders)
        self.prod1.refresh_from_db()
        self.prod2.refresh_from_db()
        self.assertEqual((self.prod1.stock, self.prod2.stock), (8, 4))

    def test_reconciliation_admin_view_requires_permission_and_financial_rows_are_read_only(self):
        tx = self._wallet_checkout()
        with patch('apps.orders.payments._http_json_request', return_value=self._khalti_proof(tx, total_amount=1)):
            self.assertEqual(self._verify(tx).status_code, 409)
        receipt = PaymentReconciliationReceipt.objects.get(payment=tx)
        list_url = reverse('admin:orders_paymentreconciliationreceipt_changelist')
        detail_url = reverse('admin:orders_paymentreconciliationreceipt_change', args=[receipt.pk])
        account = User.objects.create_user(
            username='wallet-auditor', email='wallet-auditor@example.invalid', is_staff=True,
        )
        self.client.force_login(self.seller1)
        self.assertEqual(self.client.get(detail_url).status_code, 302)
        self.client.force_login(account)
        self.assertEqual(self.client.get(detail_url).status_code, 403)
        account.user_permissions.add(*Permission.objects.filter(content_type__app_label='orders'))
        self.client.force_login(account)
        payment_detail_url = reverse('admin:orders_paymenttransaction_change', args=[tx.pk])
        self.assertNotContains(self.client.get(payment_detail_url), tx.raw_response[KHALTI_SESSION_KEY]['payment_url'])
        self.assertContains(self.client.get(list_url, {'status__exact': 'pending', 'q': tx.transaction_uuid}), tx.transaction_uuid)
        self.assertContains(self.client.get(detail_url), 'Expected amount')
        self.assertEqual(self.client.post(detail_url, {'expected_amount': '0.01'}).status_code, 403)
        self.assertEqual(self.client.post(reverse('admin:orders_paymentreconciliationreceipt_delete', args=[receipt.pk]), {'post': 'yes'}).status_code, 403)
        self.assertEqual(self.client.post(reverse('admin:orders_paymenttransaction_change', args=[tx.pk]), {'status': 'completed'}).status_code, 403)
        wallet_order = tx.orders.first()
        self.assertEqual(self.client.post(reverse('admin:orders_order_change', args=[wallet_order.pk]), {'is_paid': True}).status_code, 403)
        receipt.refresh_from_db()
        self.assertEqual(receipt.expected_amount, Decimal('700.00'))
        self.assertFalse(tx.orders.filter(is_paid=True).exists())


class DeliveryTrackingAPITests(ReviewedCheckoutRequests, APITestCase):
    def setUp(self):
        self.customer = User.objects.create_user(
            username='trackcust',
            email='trackcust@test.com',
            password='Password123!',
            role='customer',
            city='Damak',
            first_name='Sita',
            last_name='Rai',
        )
        self.other_customer = User.objects.create_user(
            username='othercust',
            email='othercust@test.com',
            password='Password123!',
            role='customer',
            city='Damak',
        )
        self.seller = User.objects.create_user(
            username='trackseller',
            email='trackseller@test.com',
            password='Password123!',
            role='seller',
            city='Damak',
            first_name='Hari',
            last_name='Shrestha',
        )
        self.admin = User.objects.create_user(
            username='trackadmin',
            email='trackadmin@test.com',
            password='Password123!',
            role='admin',
            is_staff=True,
        )

        self.shop = Shop.objects.create(
            owner=self.seller,
            name='Damak Samagri Ghar',
            city='Damak',
            address='Damak-6, Main Road',
            phone='9801122334',
            is_verified=True,
            is_active=True,
        )
        self.category = Category.objects.create(name_en='Dhoop', name_ne='धूप', slug='dhoop')
        self.product = Product.objects.create(
            shop=self.shop,
            category=self.category,
            name_en='Sandalwood Dhoop',
            price='150.00',
            stock=20,
            is_available=True,
        )

        self.checkout_url = reverse('orders:cart-checkout')
        self.partners_url = reverse('orders:delivery-partner-list')
        self.rider_profile_url = reverse('orders:rider-profile')
        self.rider_availability_url = reverse('orders:rider-availability')
        self.rider_deliveries_url = reverse('orders:rider-deliveries')

    def _create_packed_order(self, payment_method='cod', fulfillment_type='delivery'):
        self.client.force_authenticate(self.customer)
        CartItem.objects.create(user=self.customer, product=self.product, quantity=2)
        checkout_res = self._post_checkout(
            self.checkout_url,
            {
                'recipient_name': 'Sita Rai',
                'delivery_city': 'Damak',
                'delivery_area': 'Ward 5',
                'delivery_landmark': 'Near Bus Park',
                'delivery_address': 'Ward 5, Near Bus Park',
                'delivery_phone': '9800002211',
                'fulfillment_type': fulfillment_type,
                'payment_method': payment_method,
            },
            format='json',
        )
        self.assertEqual(checkout_res.status_code, status.HTTP_201_CREATED)
        order_id = checkout_res.data['orders'][0]['id']
        if payment_method == 'esewa':
            attempt = PaymentTransaction.objects.get(orders=order_id)
            proof = {
                'transaction_uuid': attempt.transaction_uuid, 'product_code': settings.ESEWA_PRODUCT_CODE,
                'status': 'COMPLETE', 'ref_id': 'demo-verified-reference', 'total_amount': str(attempt.amount),
            }
            with patch('apps.orders.payments._http_json_request', return_value=proof):
                verified = self.client.post(reverse('orders:payment-verify', args=[attempt.transaction_uuid]))
            self.assertEqual(verified.status_code, 200, verified.data)

        self.client.force_authenticate(self.seller)
        update_url = reverse('orders:order-update-status', kwargs={'pk': order_id})
        self.assertEqual(
            self.client.post(update_url, {'status': 'confirmed'}, format='json').status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.post(update_url, {'status': 'packed'}, format='json').status_code,
            status.HTTP_200_OK,
        )
        return Order.objects.get(id=order_id)

    def test_seed_riders_idempotency_and_register_blocks_delivery_role(self):
        """seed_riders creates 3 Koshi riders cleanly and registration rejects role=delivery."""
        out1 = StringIO()
        call_command('seed_riders', stdout=out1)
        self.assertEqual(DeliveryPartnerProfile.objects.count(), 3)
        self.assertTrue(User.objects.get(username='rider_damak').is_delivery_partner)
        self.assertTrue(User.objects.get(username='rider_damak').check_password(settings.DEMO_SEED_PASSWORD))

        out2 = StringIO()
        call_command('seed_riders', stdout=out2)
        self.assertEqual(DeliveryPartnerProfile.objects.count(), 3)

        reg_res = self.client.post(
            reverse('authentication:register'),
            {
                'username': 'self_rider',
                'email': 'self_rider@test.com',
                'password': 'StrongPassword123!',
                'password2': 'StrongPassword123!',
                'role': 'delivery',
            },
            format='json',
        )
        self.assertEqual(reg_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_list_delivery_partners_by_city_and_permissions(self):
        """Sellers and admins can filter available riders by city; customers get 403."""
        call_command('seed_riders', stdout=StringIO())

        self.client.force_authenticate(self.customer)
        self.assertEqual(self.client.get(self.partners_url).status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(self.seller)
        all_res = self.client.get(self.partners_url)
        self.assertEqual(all_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(all_res.data), 3)

        damak_res = self.client.get(self.partners_url, {'city': 'damak'})
        self.assertEqual(damak_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(damak_res.data), 1)
        self.assertEqual(damak_res.data[0]['username'], 'rider_damak')
        self.assertEqual(damak_res.data[0]['active_deliveries_count'], 0)

    def test_assign_rider_validation_manual_and_auto_assign(self):
        """Reject non-packed/pickup orders; manual and auto-assign select lowest-load rider."""
        call_command('seed_riders', stdout=StringIO())
        damak_rider = User.objects.get(username='rider_damak')
        second_damak_rider = User.objects.create_user(
            username='rider_damak_2',
            email='rider_damak_2@test.com',
            password='RiderPass123!',
            role='delivery',
            city='Damak',
            first_name='Kiran',
            last_name='Magar',
        )
        DeliveryPartnerProfile.objects.create(
            user=second_damak_rider,
            city='Damak',
            phone='9842011199',
            vehicle_type='scooter',
            vehicle_number='Pradesh 1-02-099 Pa 4321',
            is_available=True,
        )

        # Reject non-packed (placed) order
        self.client.force_authenticate(self.customer)
        CartItem.objects.create(user=self.customer, product=self.product, quantity=1)
        placed_res = self._post_checkout(
            self.checkout_url,
            {
                'recipient_name': 'Sita Rai',
                'delivery_city': 'Damak',
                'delivery_area': 'Ward 5',
                'delivery_landmark': 'Chowk',
                'delivery_address': 'Ward 5, Chowk',
                'delivery_phone': '9800002211',
                'fulfillment_type': 'delivery',
            },
            format='json',
        )
        placed_id = placed_res.data['orders'][0]['id']
        self.client.force_authenticate(self.seller)
        self.assertEqual(
            self.client.post(
                reverse('orders:order-assign-rider', kwargs={'pk': placed_id}),
                {'auto_assign': True},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Reject packed pickup order
        pickup_order = self._create_packed_order(fulfillment_type='pickup')
        self.client.force_authenticate(self.seller)
        self.assertEqual(
            self.client.post(
                reverse('orders:order-assign-rider', kwargs={'pk': pickup_order.id}),
                {'auto_assign': True},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Manual assign rider_damak to order1
        order1 = self._create_packed_order()
        self.client.force_authenticate(self.seller)
        res1 = self.client.post(
            reverse('orders:order-assign-rider', kwargs={'pk': order1.id}),
            {'rider_id': damak_rider.id},
            format='json',
        )
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        self.assertEqual(res1.data['delivery_partner']['id'], damak_rider.id)
        self.assertEqual(res1.data['delivery_partner_summary']['id'], damak_rider.id)
        self.assertNotIn('delivery_otp', res1.data)

        order1.refresh_from_db()
        self.assertEqual(len(order1.delivery_otp), 4)
        self.assertTrue(order1.delivery_otp.isdigit())
        self.assertIsNotNone(order1.assigned_at)
        self.assertIsNotNone(order1.estimated_delivery_at)

        # Auto-assign order2 should choose second_damak_rider (0 active vs 1 active)
        order2 = self._create_packed_order()
        self.client.force_authenticate(self.seller)
        res2 = self.client.post(
            reverse('orders:order-assign-rider', kwargs={'pk': order2.id}),
            {'auto_assign': True},
            format='json',
        )
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(res2.data['delivery_partner']['id'], second_damak_rider.id)

        # Fallback when Damak riders are all unavailable -> assigns another city's available rider
        DeliveryPartnerProfile.objects.filter(city__iexact='Damak').update(is_available=False)
        order3 = self._create_packed_order()
        self.client.force_authenticate(self.seller)
        res3 = self.client.post(
            reverse('orders:order-assign-rider', kwargs={'pk': order3.id}),
            {'auto_assign': True},
            format='json',
        )
        self.assertEqual(res3.status_code, status.HTTP_200_OK)
        self.assertIn(
            res3.data['delivery_partner']['id'],
            [
                User.objects.get(username='rider_birtamod').id,
                User.objects.get(username='rider_itahari').id,
            ],
        )

    def test_rider_gps_updates_tracking_without_adding_timeline_events(self):
        from .models import OrderRiderLocation

        call_command('seed_riders', stdout=StringIO())
        rider = User.objects.get(username='rider_damak')
        other_rider = User.objects.get(username='rider_birtamod')
        order = self._create_packed_order()
        assign_url = reverse('orders:order-assign-rider', kwargs={'pk': order.id})
        self.assertEqual(
            self.client.post(assign_url, {'rider_id': rider.id}, format='json').status_code,
            status.HTTP_200_OK,
        )

        gps_url = reverse('orders:order-rider-gps', kwargs={'pk': order.id})
        pickup_url = reverse('orders:order-rider-pickup', kwargs={'pk': order.id})
        fix = {'latitude': '12.000100', 'longitude': '67.000200', 'source': 'device'}
        self.client.force_authenticate(rider)
        self.assertEqual(
            self.client.post(gps_url, {
                **fix, 'tracking_context': 'A' * 43, 'sampled_at': timezone.now().isoformat(),
            }, format='json').status_code,
            status.HTTP_409_CONFLICT,
        )
        pickup = self.client.post(pickup_url)
        self.assertEqual(pickup.status_code, status.HTTP_200_OK)
        context = pickup.data['tracking_context']
        event_ids = list(order.tracking_events.values_list('id', flat=True))

        for fix in (
            fix,
            {'latitude': '12.000300', 'longitude': '67.000400', 'source': 'device'},
        ):
            payload = {**fix, 'tracking_context': context, 'sampled_at': timezone.now().isoformat()}
            response = self.client.post(gps_url, payload, format='json')
            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertEqual(set(response.data), {'received_at'})
            self.assertIsNotNone(response.data['received_at'])

        updated_at = response.json()['received_at']
        self.assertEqual(
            self.client.post(gps_url, {**payload, 'latitude': 91}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.client.force_authenticate(other_rider)
        self.assertEqual(
            self.client.post(gps_url, payload, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )

        profile = DeliveryPartnerProfile.objects.get(user=rider)
        self.assertIsNone(profile.current_lat)
        self.assertIsNone(profile.current_lng)
        self.assertEqual(list(order.tracking_events.values_list('id', flat=True)), event_ids)

        self.client.force_authenticate(self.customer)
        tracking_url = reverse('orders:order-tracking', kwargs={'pk': order.id})
        tracking = self.client.get(tracking_url)
        self.assertEqual(tracking.status_code, status.HTTP_200_OK)
        self.assertEqual(tracking.data['shop_location'], {
            'city': 'Damak', 'latitude': 26.6586, 'longitude': 87.7000,
        })
        self.assertEqual(tracking.data['tracking_state'], 'live')
        location = tracking.json()['location']
        self.assertEqual(location['latitude'], '12.000300')
        self.assertEqual(location['longitude'], '67.000400')
        sample = OrderRiderLocation.objects.get(order=order)
        self.assertEqual(parse_datetime(updated_at), sample.received_at)
        self.assertEqual(parse_datetime(location['received_at']), sample.received_at)

        order.refresh_from_db()
        self.client.force_authenticate(rider)
        deliver_url = reverse('orders:order-rider-deliver', kwargs={'pk': order.id})
        self.assertEqual(
            self.client.post(
                deliver_url, {'otp': order.delivery_otp, 'cod_collected': True}, format='json',
            ).status_code,
            status.HTTP_200_OK,
        )
        DeliveryPartnerProfile.objects.filter(user=rider).update(
            current_lat=Decimal('13.000300'), current_lng=Decimal('68.000400'),
            last_location_updated_at=timezone.now(),
        )
        self.client.force_authenticate(self.customer)
        archived = self.client.get(tracking_url).data
        self.assertEqual(archived['tracking_state'], 'ended')
        self.assertNotIn('location', archived)
        self.assertNotIn('current_lat', archived['delivery_partner'])
        self.assertFalse(OrderRiderLocation.objects.filter(order=order).exists())

    def test_otp_visibility_security_and_rider_full_delivery_lifecycle(self):
        """Customer sees OTP on tracking; rider cannot see OTP; full pickup/location/OTP handoff works."""
        from django.contrib.auth.models import Permission

        call_command('seed_riders', stdout=StringIO())
        damak_rider = User.objects.get(username='rider_damak')
        other_rider = User.objects.get(username='rider_birtamod')

        order = self._create_packed_order(payment_method='cod')
        self.client.force_authenticate(self.seller)
        assign_res = self.client.post(
            reverse('orders:order-assign-rider', kwargs={'pk': order.id}),
            {'rider_id': damak_rider.id},
            format='json',
        )
        self.assertEqual(assign_res.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        otp = order.delivery_otp

        tracking_url = reverse('orders:order-tracking', kwargs={'pk': order.id})

        # An unrelated customer receives the same status as a missing order.
        self.client.force_authenticate(self.other_customer)
        self.assertEqual(self.client.get(tracking_url).status_code, status.HTTP_404_NOT_FOUND)

        # Customer owner sees OTP + rider info + events
        self.client.force_authenticate(self.customer)
        cust_track = self.client.get(tracking_url)
        self.assertEqual(cust_track.status_code, status.HTTP_200_OK)
        self.assertEqual(cust_track.data['delivery_otp'], otp)
        self.assertEqual(cust_track.data['delivery_partner']['id'], damak_rider.id)
        self.assertEqual(cust_track.data['fulfillment_method'], 'delivery')

        # Administrators can track the order without the buyer's PIN.
        self.admin.user_permissions.add(Permission.objects.get(content_type__app_label='orders', codename='view_order'))
        self.client.force_authenticate(self.admin)
        admin_track = self.client.get(tracking_url)
        self.assertEqual(admin_track.status_code, status.HTTP_200_OK)
        self.assertIsNone(admin_track.data['delivery_otp'])
        self.assertIn('no-store', cust_track.headers['Cache-Control'])

        # Rider profile & availability update
        self.client.force_authenticate(damak_rider)
        prof_res = self.client.get(self.rider_profile_url)
        self.assertEqual(prof_res.status_code, status.HTTP_200_OK)
        self.assertEqual(prof_res.data['active_deliveries_count'], 1)

        avail_res = self.client.patch(
            self.rider_availability_url,
            {'is_available': True},
            format='json',
        )
        self.assertEqual(avail_res.status_code, status.HTTP_200_OK)
        self.assertIs(avail_res.data['is_available'], True)
        self.assertNotIn('current_lat', avail_res.data)

        # Rider tracking and deliveries list strictly omit delivery_otp
        rider_track = self.client.get(tracking_url)
        self.assertEqual(rider_track.status_code, status.HTTP_200_OK)
        self.assertIsNone(rider_track.data['delivery_otp'])

        deliveries_res = self.client.get(self.rider_deliveries_url)
        self.assertEqual(deliveries_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(deliveries_res.data), 1)
        self.assertNotIn('delivery_otp', deliveries_res.data[0])
        self.assertEqual(deliveries_res.data[0]['shop_city'], 'Damak')

        # Wrong rider cannot pick up
        pickup_url = reverse('orders:order-rider-pickup', kwargs={'pk': order.id})
        self.client.force_authenticate(other_rider)
        self.assertEqual(self.client.post(pickup_url).status_code, status.HTTP_403_FORBIDDEN)

        # Assigned rider picks up (packed -> out_for_delivery)
        self.client.force_authenticate(damak_rider)
        pickup_res = self.client.post(pickup_url)
        self.assertEqual(pickup_res.status_code, status.HTTP_200_OK)
        self.assertEqual(pickup_res.data['status'], Order.Status.OUT_FOR_DELIVERY)
        self.assertIsNotNone(pickup_res.data['picked_up_at'])

        # Rider sends live location checkpoint
        loc_url = reverse('orders:order-rider-location', kwargs={'pk': order.id})
        loc_res = self.client.post(
            loc_url,
            {
                'checkpoint_code': 'almost_there',
                'tracking_context': pickup_res.data['tracking_context'],
            },
            format='json',
        )
        self.assertEqual(loc_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(loc_res.data['event_type'], 'location_update')
        self.assertEqual(loc_res.data['checkpoint_code'], 'almost_there')

        # Wrong OTP rejected (400)
        deliver_url = reverse('orders:order-rider-deliver', kwargs={'pk': order.id})
        wrong_otp = '9999' if otp != '9999' else '0000'
        self.assertEqual(
            self.client.post(
                deliver_url,
                {'otp': wrong_otp, 'cod_collected': True},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Unpaid COD without cod_collected=True rejected (400)
        self.assertEqual(
            self.client.post(
                deliver_url,
                {'otp': otp, 'cod_collected': False},
                format='json',
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Valid OTP + cod_collected=True completes delivery and marks paid
        deliver_res = self.client.post(
            deliver_url,
            {'otp': otp, 'cod_collected': True},
            format='json',
        )
        self.assertEqual(deliver_res.status_code, status.HTTP_200_OK)
        self.assertEqual(deliver_res.data['status'], Order.Status.DELIVERED)
        self.assertTrue(deliver_res.data['is_paid'])
        self.assertEqual(deliver_res.data['payment_status'], Order.PaymentStatus.PAID)

        # Check full chronological timeline on /tracking/
        self.client.force_authenticate(self.customer)
        final_track = self.client.get(tracking_url)
        event_types = [e['event_type'] for e in final_track.data['tracking_events']]
        self.assertEqual(
            event_types,
            [
                'placed',
                'confirmed',
                'packed',
                'rider_assigned',
                'out_for_delivery',
                'location_update',
                'delivered',
            ],
        )
        self.assertEqual(final_track.data['tracking_state'], 'ended')
        self.assertNotIn('location', final_track.data)
        self.assertNotIn('current_lat', final_track.data['delivery_partner'])

    def test_prepaid_order_delivery_does_not_require_cod_collected(self):
        """Paid eSewa order completes OTP delivery without requiring cod_collected=True."""
        call_command('seed_riders', stdout=StringIO())
        damak_rider = User.objects.get(username='rider_damak')

        order = self._create_packed_order(payment_method='esewa')
        self.assertTrue(order.is_paid)

        self.client.force_authenticate(self.seller)
        self.assertEqual(
            self.client.post(
                reverse('orders:order-assign-rider', kwargs={'pk': order.id}),
                {'rider_id': damak_rider.id},
                format='json',
            ).status_code,
            status.HTTP_200_OK,
        )
        order.refresh_from_db()

        self.client.force_authenticate(damak_rider)
        self.assertEqual(
            self.client.post(
                reverse('orders:order-rider-pickup', kwargs={'pk': order.id})
            ).status_code,
            status.HTTP_200_OK,
        )
        deliver_res = self.client.post(
            reverse('orders:order-rider-deliver', kwargs={'pk': order.id}),
            {'otp': order.delivery_otp, 'cod_collected': False},
            format='json',
        )
        self.assertEqual(deliver_res.status_code, status.HTTP_200_OK)
        self.assertEqual(deliver_res.data['status'], Order.Status.DELIVERED)
        self.assertTrue(deliver_res.data['is_paid'])

    def test_reassign_rider_while_packed_idempotent_and_blocked_after_pickup(self):
        """Reassigning while packed logs reassignment and preserves OTP; blocked after pickup."""
        call_command('seed_riders', stdout=StringIO())
        damak_rider = User.objects.get(username='rider_damak')
        birtamod_rider = User.objects.get(username='rider_birtamod')
        itahari_rider = User.objects.get(username='rider_itahari')

        order = self._create_packed_order(payment_method='cod')
        assign_url = reverse('orders:order-assign-rider', kwargs={'pk': order.id})
        self.client.force_authenticate(self.seller)

        res1 = self.client.post(assign_url, {'rider_id': damak_rider.id}, format='json')
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        original_otp = order.delivery_otp
        self.assertEqual(
            order.tracking_events.filter(event_type=OrderTrackingEvent.EventType.RIDER_ASSIGNED).count(),
            1,
        )

        # Submitting same rider again returns 200 idempotently with no duplicate event
        same_res = self.client.post(assign_url, {'rider_id': damak_rider.id}, format='json')
        self.assertEqual(same_res.status_code, status.HTTP_200_OK)
        self.assertEqual(
            order.tracking_events.filter(event_type=OrderTrackingEvent.EventType.RIDER_ASSIGNED).count(),
            1,
        )

        # Reassigning to another rider while packed succeeds, preserves OTP, and logs event
        res2 = self.client.post(assign_url, {'rider_id': birtamod_rider.id}, format='json')
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(res2.data['delivery_partner']['id'], birtamod_rider.id)
        order.refresh_from_db()
        self.assertEqual(order.delivery_partner_id, birtamod_rider.id)
        self.assertEqual(order.delivery_otp, original_otp)
        assigned_events = list(
            order.tracking_events.filter(event_type=OrderTrackingEvent.EventType.RIDER_ASSIGNED)
        )
        self.assertEqual(len(assigned_events), 2)
        self.assertEqual(assigned_events[-1].title, 'Delivery Rider Reassigned')

        # Pickup moves status to out_for_delivery; further reassignment must be rejected (400)
        self.client.force_authenticate(birtamod_rider)
        self.assertEqual(
            self.client.post(
                reverse('orders:order-rider-pickup', kwargs={'pk': order.id})
            ).status_code,
            status.HTTP_200_OK,
        )
        self.client.force_authenticate(self.seller)
        blocked_res = self.client.post(assign_url, {'rider_id': itahari_rider.id}, format='json')
        self.assertEqual(blocked_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_shop_pickup_is_actor_specific_and_records_cod_collection_once(self):
        order = self._create_packed_order(fulfillment_type='pickup')
        complete_url = reverse('orders:order-complete-pickup', args=[order.pk])
        self.assertEqual(self.client.post(complete_url).status_code, 400)
        self.assertEqual(order.items.get().reservation_state, OrderItem.ReservationState.RESERVED)
        foreign_seller = User.objects.create_user(username='pickup-outsider', role='seller')
        self.client.force_authenticate(foreign_seller)
        self.assertEqual(self.client.post(complete_url, {'cod_collected': True}).status_code, 403)
        self.client.force_authenticate(self.seller)
        detail = self.client.get(reverse('orders:order-detail', args=[order.pk]))
        self.assertEqual(detail.data['allowed_actions'], ['complete_pickup'])
        handoff = self.client.post(complete_url, {'cod_collected': True}, format='json')
        self.assertEqual(handoff.status_code, 200)
        self.assertEqual(handoff.data['status'], 'delivered')
        self.assertTrue(handoff.data['is_paid'])
        self.assertEqual(handoff.data['allowed_actions'], [])
        self.assertEqual(self.client.post(complete_url, {'cod_collected': True}).status_code, 400)
        event = order.tracking_events.get(event_type=OrderTrackingEvent.EventType.DELIVERED)
        self.assertEqual(event.actor_id, self.seller.pk)
        self.assertIn('collection confirmed', event.description)
        self.assertEqual(order.items.get().reservation_state, OrderItem.ReservationState.CONSUMED)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 18)

    def test_standard_delivery_cannot_be_reclassified_as_shop_pickup(self):
        order = self._create_packed_order()
        response = self.client.post(
            reverse('orders:order-complete-pickup', args=[order.pk]),
            {'fulfillment_type': 'pickup', 'cod_collected': True}, format='json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.patch(reverse('orders:order-detail', args=[order.pk]), {
            'fulfillment_type': 'pickup',
        }).status_code, 405)
        order.refresh_from_db()
        self.assertEqual(order.fulfillment_type, Order.FulfillmentType.DELIVERY)
        self.assertEqual(order.status, Order.Status.PACKED)
        self.assertFalse(order.is_paid)
        self.assertEqual(order.items.get().reservation_state, OrderItem.ReservationState.RESERVED)

    def test_reservation_evidence_is_required_and_database_rejects_invalid_shape(self):
        order = self._create_packed_order(fulfillment_type='pickup')
        line = order.items.get()
        for values in ({'reservation_state': 'invalid'}, {'product': None}, {'quantity': 0}):
            with self.subTest(values=values), self.assertRaises(IntegrityError), transaction.atomic():
                OrderItem.objects.filter(pk=line.pk).update(**values)
        line.refresh_from_db()
        self.assertEqual((line.reservation_state, line.product_id, line.quantity), ('reserved', self.product.pk, 2))
        # The historical fixture intentionally has no verifiable reservation marker.
        OrderItem.objects.filter(pk=line.pk).update(reservation_state=None)
        complete = reverse('orders:order-complete-pickup', args=[order.pk])
        result = self.client.post(complete, {'cod_collected': True})
        self.assertEqual(result.status_code, 409)
        self.assertEqual(result.json()['code'], 'review_required')
        detail = self.client.get(reverse('orders:order-detail', args=[order.pk]))
        self.assertEqual(detail.data['allowed_actions'], [])
        self.assertEqual(detail.data['action_hold'], 'review_required')
        self.client.force_authenticate(self.customer)
        order.status = Order.Status.PLACED
        order.save(update_fields=['status'])
        self.assertEqual(self.client.post(reverse('orders:order-cancel', args=[order.pk])).status_code, 409)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 18)
        self.assertIsNone(order.items.get().reservation_state)
        self.assertFalse(order.tracking_events.filter(event_type__in=['delivered', 'cancelled']).exists())

    def test_wallet_pickup_fulfills_without_rewriting_verified_financial_evidence(self):
        order = self._create_packed_order(payment_method='esewa', fulfillment_type='pickup')
        attempt = PaymentTransaction.objects.get(orders=order)
        proof = attempt.raw_response
        result = self.client.post(reverse('orders:order-complete-pickup', args=[order.pk]), {
            'cod_collected': True,
        }, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(order.items.get().reservation_state, 'consumed')
        attempt.refresh_from_db()
        self.assertEqual(attempt.raw_response, proof)
        self.assertNotIn('collection confirmed', order.tracking_events.get(event_type='delivered').description)

    def test_invalid_and_leading_zero_delivery_pins_do_not_mutate_wallet_or_stock(self):
        order = self._create_packed_order(payment_method='esewa')
        call_command('seed_riders', stdout=StringIO())
        rider = User.objects.get(username='rider_damak')
        self.assertEqual(self.client.post(
            reverse('orders:order-assign-rider', args=[order.pk]), {'rider_id': rider.pk},
        ).status_code, 200)
        Order.objects.filter(pk=order.pk).update(delivery_otp='0427')
        self.client.force_authenticate(rider)
        self.assertEqual(self.client.post(reverse('orders:order-rider-pickup', args=[order.pk])).status_code, 200)
        complete = reverse('orders:order-rider-deliver', args=[order.pk])
        for body in (['otp'], 'otp', 1234, None):
            with self.subTest(body=body):
                self.assertEqual(self.client.post(
                    complete, data=json.dumps(body), content_type='application/json',
                ).status_code, 400)
        order.refresh_from_db()
        self.assertEqual(order.delivery_pin_failures, [])
        for payload in ({}, {'otp': '427'}, {'otp': 1234}, {'otp': '०४२७'}, {'otp': ' 0427'}, {'otp': '0042'}):
            with self.subTest(payload=payload):
                self.assertEqual(self.client.post(complete, payload, format='json').status_code, 400)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.OUT_FOR_DELIVERY)
        self.assertEqual(len(order.delivery_pin_failures), 1)
        self.assertEqual(order.items.get().reservation_state, 'reserved')
        self.assertEqual(self.client.post(complete, {'otp': '0427'}, format='json').status_code, 200)
        self.assertEqual(order.items.get().reservation_state, 'consumed')
        self.client.force_authenticate(self.customer)
        tracked = self.client.get(reverse('orders:order-tracking', args=[order.pk]))
        self.assertIsNone(tracked.data['delivery_otp'])
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 18)

    def test_delivery_pin_throttle_rejects_retry_without_changing_order(self):
        order = self._create_packed_order()
        call_command('seed_riders', stdout=StringIO())
        rider = User.objects.get(username='rider_damak')
        self.assertEqual(self.client.post(
            reverse('orders:order-assign-rider', args=[order.pk]), {'rider_id': rider.pk},
        ).status_code, 200)
        Order.objects.filter(pk=order.pk).update(delivery_otp='3176')
        self.client.force_authenticate(rider)
        self.assertEqual(self.client.post(reverse('orders:order-rider-pickup', args=[order.pk])).status_code, 200)
        complete = reverse('orders:order-rider-deliver', args=[order.pk])
        now = timezone.now()
        for index in range(5):
            with patch('apps.orders.views.timezone.now', return_value=now + timedelta(minutes=index * 2)):
                rejected = self.client.post(complete, {'otp': '1122', 'cod_collected': True}, format='json')
            self.assertEqual(rejected.status_code, 400)
            self.assertNotIn('1122', rejected.content.decode())
        with patch('apps.orders.views.timezone.now', return_value=now + timedelta(minutes=14, seconds=59)):
            blocked = self.client.post(complete, {'otp': '3176', 'cod_collected': True}, format='json')
        self.assertEqual(blocked.status_code, 429)
        self.assertEqual(blocked.headers['Retry-After'], '1')
        order.refresh_from_db()
        self.assertEqual(len(order.delivery_pin_failures), 5)
        with patch('apps.orders.views.timezone.now', return_value=now + timedelta(minutes=15)):
            self.assertEqual(self.client.post(complete, {'otp': '1122', 'cod_collected': True}, format='json').status_code, 400)
            blocked_again = self.client.post(complete, {'otp': '3176', 'cod_collected': True}, format='json')
        self.assertEqual(blocked_again.status_code, 429)
        self.assertEqual(blocked_again.headers['Retry-After'], '120')
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.OUT_FOR_DELIVERY)
        self.assertFalse(order.is_paid)
        self.assertIsNone(order.delivered_at)
        self.assertEqual(order.items.get().reservation_state, 'reserved')
        self.assertFalse(order.tracking_events.filter(event_type='delivered').exists())
