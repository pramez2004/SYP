import base64
import json
from datetime import timedelta
from decimal import Decimal
from io import StringIO
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.test import APITestCase

from apps.authentication.models import DeliveryPartnerProfile
from apps.festivals.models import Festival
from apps.marketplace.models import Category, Product, Shop
from apps.orders.models import CartItem, Order, OrderItem, OrderTrackingEvent, PaymentTransaction
from apps.orders.payments import (
    PaymentGatewayError,
    build_esewa_form_fields,
    generate_esewa_signature,
    verify_esewa_callback_signature,
)

User = get_user_model()


class OrdersAPITests(APITestCase):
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

        res = self.client.post(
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
        res_empty = self.client.post(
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
        res_blank = self.client.post(
            self.checkout_url,
            {'delivery_city': '   ', 'delivery_address': 'Damak-5', 'delivery_phone': '9801234567'},
        )
        self.assertEqual(res_blank.status_code, status.HTTP_400_BAD_REQUEST)

        # 3. Stock drops after adding to cart -> checkout rejects without clamping
        self.client.post(self.cart_url, {'product': self.prod1.id, 'quantity': 5})
        self.prod1.stock = 2
        self.prod1.save()

        res_stock = self.client.post(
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

        res_city = self.client.post(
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
            res_bad = self.client.post(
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
        res_short_addr = self.client.post(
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
        res_norm = self.client.post(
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
        res_pickup_no_name = self.client.post(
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

        res_pickup_ok = self.client.post(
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
        - Forward transitions placed -> confirmed -> packed -> out_for_delivery -> delivered succeed.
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
            line_total='300.00',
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
        self.assertEqual(
            self.client.post(update_status_url, {'status': 'out_for_delivery'}).status_code,
            status.HTTP_200_OK,
        )
        res_deliv = self.client.post(update_status_url, {'status': 'delivered'})
        self.assertEqual(res_deliv.status_code, status.HTTP_200_OK)
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.DELIVERED)
        self.assertTrue(order.is_paid)
        self.assertIsNotNone(order.delivered_at)

        # Terminal delivered -> cancelled rejected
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
            line_total='200.00',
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
            line_total='100.00',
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
            {'total': 5, 'customers': 2, 'sellers': 2, 'admins': 1, 'active': 5},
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


class PaymentGatewayAPITests(APITestCase):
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

        res1 = self.client.post(self.checkout_url, self._checkout_payload(), format='json')
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res1.data['payment_method'], 'cod')
        self.assertEqual(res1.data['payment_status'], 'pending')
        self.assertNotIn('payment', res1.data)
        self.assertEqual(PaymentTransaction.objects.count(), 0)

        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=1)
        res2 = self.client.post(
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

        res = self.client.post(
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
                'raw': {'status': 'COMPLETE', 'ref_id': 'ESW-REF-900'},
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
        res = self.client.post(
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
        with self.assertLogs('security', level='WARNING') as amt_logs:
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

        res = self.client.post(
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
            return_value={'status': 'FAILED', 'ref_id': '', 'total_amount': '300.00', 'raw': {'status': 'FAILED'}},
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

        res = self.client.post(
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
    def test_khalti_gateway_error_returns_502_and_rolls_back_checkout(self):
        """Upstream Khalti initiation error returns 502 and leaves orders/cart/stock untouched."""
        self.client.force_authenticate(self.customer1)
        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=2)

        with patch(
            'apps.orders.payments._http_json_request',
            side_effect=PaymentGatewayError('Khalti sandbox unreachable'),
        ):
            res = self.client.post(
                self.checkout_url,
                self._checkout_payload(payment_method='khalti'),
                format='json',
            )
        self.assertEqual(res.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(PaymentTransaction.objects.count(), 0)
        self.assertEqual(CartItem.objects.filter(user=self.customer1).count(), 1)
        self.prod1.refresh_from_db()
        self.assertEqual(self.prod1.stock, 10)

    @override_settings(
        KHALTI_SECRET_KEY='test-khalti-secret',
        KHALTI_BASE_URL='https://dev.khalti.com/api/v2',
    )
    def test_khalti_checkout_paisa_callback_verify_and_cancel(self):
        """Khalti initiates in paisa, verifies via callback + /verify/, and cancels cleanly."""
        self.client.force_authenticate(self.customer1)
        self._add_two_shop_items()

        with patch('apps.orders.payments._http_json_request') as mock_http:
            mock_http.return_value = {
                'pidx': 'pidx-cb-001',
                'payment_url': 'https://test-pay.khalti.com/?pidx=pidx-cb-001',
            }
            res = self.client.post(
                self.checkout_url,
                self._checkout_payload(payment_method='khalti'),
                format='json',
            )

        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['payment_method'], 'khalti')
        self.assertEqual(res.data['payment']['pidx'], 'pidx-cb-001')
        self.assertEqual(
            res.data['payment']['payment_url'],
            'https://test-pay.khalti.com/?pidx=pidx-cb-001',
        )
        # Verify paisa conversion (700.00 NPR == 70000 paisa) and Auth header
        call_kwargs = mock_http.call_args.kwargs
        self.assertEqual(call_kwargs['payload']['amount'], 70000)
        self.assertEqual(call_kwargs['headers']['Authorization'], 'Key test-khalti-secret')

        tx_uuid = res.data['payment']['transaction_uuid']
        tx = PaymentTransaction.objects.get(transaction_uuid=tx_uuid)
        self.assertEqual(tx.pidx, 'pidx-cb-001')
        self.assertEqual(tx.orders.count(), 2)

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
            mock_http.return_value = {
                'pidx': 'pidx-cb-002',
                'payment_url': 'https://test-pay.khalti.com/?pidx=pidx-cb-002',
            }
            res2 = self.client.post(
                self.checkout_url,
                self._checkout_payload(payment_method='khalti'),
                format='json',
            )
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
        self.assertEqual(verify2.data['gateway_ref_id'], 'KHL-TXN-89')
        self.assertEqual(verify2.data['orders'][0]['payment_status'], 'paid')
        self.assertTrue(verify2.data['orders'][0]['is_paid'])

        # Third Khalti session: cancel unpaid session and verify stock restored
        self.prod1.refresh_from_db()
        stock_before = self.prod1.stock
        CartItem.objects.create(user=self.customer1, product=self.prod1, quantity=2)
        with patch('apps.orders.payments._http_json_request') as mock_http:
            mock_http.return_value = {
                'pidx': 'pidx-cb-003',
                'payment_url': 'https://test-pay.khalti.com/?pidx=pidx-cb-003',
            }
            res3 = self.client.post(
                self.checkout_url,
                self._checkout_payload(payment_method='khalti'),
                format='json',
            )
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


class DeliveryTrackingAPITests(APITestCase):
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
        checkout_res = self.client.post(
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
        self.assertTrue(User.objects.get(username='rider_damak').check_password('RiderPass123!'))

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
        placed_res = self.client.post(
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
        fix = {'latitude': '26.662500', 'longitude': '87.705000'}
        self.client.force_authenticate(rider)
        self.assertEqual(
            self.client.post(gps_url, fix, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(self.client.post(pickup_url).status_code, status.HTTP_200_OK)
        event_ids = list(order.tracking_events.values_list('id', flat=True))

        for fix in (
            fix,
            {'latitude': '26.662800', 'longitude': '87.705200'},
        ):
            response = self.client.post(gps_url, fix, format='json')
            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertEqual(response.data['latitude'], fix['latitude'])
            self.assertEqual(response.data['longitude'], fix['longitude'])
            self.assertIsNotNone(response.data['last_location_updated_at'])

        updated_at = response.json()['last_location_updated_at']
        self.assertEqual(
            self.client.post(gps_url, {'latitude': 91, 'longitude': 87}, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.client.force_authenticate(other_rider)
        self.assertIn(
            self.client.post(gps_url, {'latitude': 25, 'longitude': 86}, format='json').status_code,
            (status.HTTP_403_FORBIDDEN, status.HTTP_404_NOT_FOUND),
        )

        profile = DeliveryPartnerProfile.objects.get(user=rider)
        self.assertEqual(profile.current_lat, Decimal('26.662800'))
        self.assertEqual(profile.current_lng, Decimal('87.705200'))
        self.assertEqual(list(order.tracking_events.values_list('id', flat=True)), event_ids)

        self.client.force_authenticate(self.customer)
        tracking_url = reverse('orders:order-tracking', kwargs={'pk': order.id})
        tracking = self.client.get(tracking_url)
        self.assertEqual(tracking.status_code, status.HTTP_200_OK)
        self.assertEqual(tracking.data['shop_location'], {
            'city': 'Damak', 'latitude': 26.6586, 'longitude': 87.7000,
        })
        partner = tracking.json()['delivery_partner']
        self.assertEqual(partner['current_lat'], '26.662800')
        self.assertEqual(partner['current_lng'], '87.705200')
        self.assertEqual(parse_datetime(updated_at), profile.last_location_updated_at)
        self.assertEqual(parse_datetime(partner['last_location_updated_at']), profile.last_location_updated_at)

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
            current_lat=Decimal('26.670000'), current_lng=Decimal('87.710000'),
            last_location_updated_at=timezone.now(),
        )
        self.client.force_authenticate(self.customer)
        archived_partner = self.client.get(tracking_url).data['delivery_partner']
        self.assertEqual(archived_partner['current_lat'], '26.662800')
        self.assertEqual(archived_partner['current_lng'], '87.705200')

    def test_otp_visibility_security_and_rider_full_delivery_lifecycle(self):
        """Customer sees OTP on tracking; rider cannot see OTP; full pickup/location/OTP handoff works."""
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

        # Unrelated customer gets 403
        self.client.force_authenticate(self.other_customer)
        self.assertEqual(self.client.get(tracking_url).status_code, status.HTTP_403_FORBIDDEN)

        # Customer owner sees OTP + rider info + events
        self.client.force_authenticate(self.customer)
        cust_track = self.client.get(tracking_url)
        self.assertEqual(cust_track.status_code, status.HTTP_200_OK)
        self.assertEqual(cust_track.data['delivery_otp'], otp)
        self.assertEqual(cust_track.data['delivery_partner']['id'], damak_rider.id)
        self.assertEqual(cust_track.data['fulfillment_method'], 'delivery')

        # Admin sees OTP
        self.client.force_authenticate(self.admin)
        admin_track = self.client.get(tracking_url)
        self.assertEqual(admin_track.status_code, status.HTTP_200_OK)
        self.assertEqual(admin_track.data['delivery_otp'], otp)

        # Rider profile & availability update
        self.client.force_authenticate(damak_rider)
        prof_res = self.client.get(self.rider_profile_url)
        self.assertEqual(prof_res.status_code, status.HTTP_200_OK)
        self.assertEqual(prof_res.data['active_deliveries_count'], 1)

        avail_res = self.client.patch(
            self.rider_availability_url,
            {'is_available': True, 'current_lat': '26.660100', 'current_lng': '87.701200'},
            format='json',
        )
        self.assertEqual(avail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(avail_res.data['current_lat'], '26.660100')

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
                'note': 'Crossing Damak Chowk, 5 mins away',
                'latitude': '26.662500',
                'longitude': '87.705000',
            },
            format='json',
        )
        self.assertEqual(loc_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(loc_res.data['event_type'], 'location_update')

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
        self.assertEqual(final_track.data['delivery_partner']['current_lat'], '26.662500')

    def test_prepaid_order_delivery_does_not_require_cod_collected(self):
        """Paid eSewa order completes OTP delivery without requiring cod_collected=True."""
        call_command('seed_riders', stdout=StringIO())
        damak_rider = User.objects.get(username='rider_damak')

        order = self._create_packed_order(payment_method='esewa')
        order.payment_status = Order.PaymentStatus.PAID
        order.is_paid = True
        order.save(update_fields=['payment_status', 'is_paid', 'updated_at'])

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
