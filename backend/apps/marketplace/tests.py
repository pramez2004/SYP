from decimal import Decimal
import io
import tempfile
from PIL import Image
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.festivals.models import Festival, PujaItem, RitualStep
from apps.marketplace.models import Category, Product, Shop
from apps.orders.models import Order, OrderItem

User = get_user_model()


class MarketplaceAPITests(APITestCase):
    def setUp(self):
        self.seller1 = User.objects.create_user(
            username='seller1',
            email='seller1@test.com',
            password='Password123!',
            role='seller',
            city='Damak',
        )
        self.seller2 = User.objects.create_user(
            username='seller2',
            email='seller2@test.com',
            password='Password123!',
            role='seller',
            city='Birtamod',
        )
        self.customer = User.objects.create_user(
            username='customer1',
            email='customer1@test.com',
            password='Password123!',
            role='customer',
            city='Damak',
        )
        self.admin = User.objects.create_user(
            username='admin1',
            email='admin1@test.com',
            password='Password123!',
            role='admin',
            is_staff=True,
        )

        self.category = Category.objects.create(
            name_en='Puja Essentials',
            name_ne='पूजा सामग्री',
            slug='puja-essentials',
            order=1,
        )
        self.category_flowers = Category.objects.create(
            name_en='Flowers',
            name_ne='फूल',
            slug='flowers',
            order=2,
        )

        self.categories_url = reverse('marketplace:category-list')
        self.shops_url = reverse('marketplace:shop-list')
        self.my_shop_url = reverse('marketplace:shop-my-shop')
        self.my_shops_url = reverse('marketplace:shop-my-shops')
        self.products_url = reverse('marketplace:product-list')
        self.my_products_url = reverse('marketplace:product-my-products')

    def test_linked_products_and_shops_retain_order_history(self):
        shop = Shop.objects.create(owner=self.seller1, name='Linked Shop', city='Damak', is_verified=True)
        target = Shop.objects.create(owner=self.seller1, name='Other Shop', city='Damak', is_verified=True)
        product = Product.objects.create(shop=shop, category=self.category, name_en='Reserved', price=100, stock=8)
        order = Order.objects.create(customer=self.customer, shop=shop, subtotal=200, total=200)
        line = OrderItem.objects.create(
            order=order, product=product, product_name=product.name_en,
            quantity=2, unit_price=100, line_total=200, reservation_state='reserved',
        )
        self.client.force_authenticate(self.seller1)
        shop_url = reverse('marketplace:shop-detail', args=[shop.pk])
        product_url = reverse('marketplace:product-detail', args=[product.pk])
        self.assertEqual(self.client.delete(shop_url).status_code, 409)
        self.assertEqual(self.client.delete(product_url).status_code, 409)
        self.assertEqual(self.client.patch(product_url, {'shop': target.pk}, format='json').status_code, 409)
        self.assertEqual(self.client.patch(product_url, {'is_available': False}, format='json').status_code, 200)
        product.refresh_from_db()
        line.refresh_from_db()
        self.assertEqual((product.shop_id, product.stock, product.is_available), (shop.pk, 8, False))
        self.assertEqual((line.product_id, line.quantity, line.reservation_state), (product.pk, 2, 'reserved'))

    def test_product_update_returns_not_found_for_malformed_id(self):
        self.client.force_authenticate(self.seller1)
        url = reverse('marketplace:product-detail', args=['invalid-id'])
        for method in (self.client.patch, self.client.put):
            with self.subTest(method=method.__name__):
                response = method(url, {'name_en': 'Fixture item'}, format='json')
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    # --- Original Core Tests ---

    def test_seller_creates_unverified_shop_and_cannot_create_product_until_verified(self):
        """
        Seller creates shop (defaults to is_verified=False).
        Cannot create a product while shop is unverified.
        Once verified, seller can create products.
        """
        self.client.force_authenticate(user=self.seller1)

        shop_data = {
            'name': 'Damak Puja Bhandar',
            'city': 'Damak',
            'phone': '9800000000',
            'description': 'Authentic puja items in Damak',
        }
        res = self.client.post(self.shops_url, shop_data)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['name'], 'Damak Puja Bhandar')
        self.assertFalse(res.data['is_verified'])

        shop = Shop.objects.get(id=res.data['id'])
        self.assertFalse(shop.is_verified)
        self.assertEqual(shop.owner, self.seller1)

        product_data = {
            'name_en': 'Brass Diyo',
            'name_ne': 'पित्तलको दियो',
            'price': '150.00',
            'stock': 20,
            'category': self.category.id,
        }
        product_res = self.client.post(self.products_url, product_data)
        self.assertEqual(product_res.status_code, status.HTTP_403_FORBIDDEN)

        shop.is_verified = True
        shop.save()

        product_res2 = self.client.post(self.products_url, product_data)
        self.assertEqual(product_res2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(product_res2.data['name_en'], 'Brass Diyo')
        self.assertEqual(Product.objects.count(), 1)

    def test_verified_seller_creates_product_and_another_seller_cannot_edit_or_delete(self):
        """Verified seller creates product; another seller cannot edit or delete it."""
        shop1 = Shop.objects.create(
            owner=self.seller1,
            name='Seller 1 Shop',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        product = Product.objects.create(
            shop=shop1,
            category=self.category,
            name_en='Sandalwood Paste',
            price='250.00',
            stock=15,
        )

        Shop.objects.create(
            owner=self.seller2,
            name='Seller 2 Shop',
            city='Birtamod',
            is_verified=True,
            is_active=True,
        )

        detail_url = reverse('marketplace:product-detail', kwargs={'pk': product.pk})

        self.client.force_authenticate(user=self.seller2)
        edit_res = self.client.patch(detail_url, {'price': '999.00'})
        self.assertEqual(edit_res.status_code, status.HTTP_403_FORBIDDEN)

        del_res = self.client.delete(detail_url)
        self.assertEqual(del_res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Product.objects.filter(id=product.id).exists())

        self.client.force_authenticate(user=self.seller1)
        owner_edit_res = self.client.patch(detail_url, {'price': '220.00'})
        self.assertEqual(owner_edit_res.status_code, status.HTTP_200_OK)
        product.refresh_from_db()
        self.assertEqual(str(product.price), '220.00')

        owner_del_res = self.client.delete(detail_url)
        self.assertEqual(owner_del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Product.objects.filter(id=product.id).exists())

    def test_customer_cannot_create_product_and_anonymous_sees_only_verified_shop_products(self):
        """
        Customer cannot create a product (403).
        Anonymous user can list products of verified active shops only.
        """
        verified_shop = Shop.objects.create(
            owner=self.seller1,
            name='Verified Shop',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        Product.objects.create(
            shop=verified_shop,
            name_en='Verified Puja Item',
            price='100.00',
            stock=10,
        )

        unverified_shop = Shop.objects.create(
            owner=self.seller2,
            name='Unverified Shop',
            city='Birtamod',
            is_verified=False,
            is_active=True,
        )
        Product.objects.create(
            shop=unverified_shop,
            name_en='Unverified Item',
            price='100.00',
            stock=10,
        )

        self.client.force_authenticate(user=self.customer)
        cust_res = self.client.post(
            self.products_url,
            {'name_en': 'Customer Item', 'price': '50.00', 'stock': 5},
        )
        self.assertEqual(cust_res.status_code, status.HTTP_403_FORBIDDEN)

        self.client.logout()
        anon_res = self.client.get(self.products_url)
        self.assertEqual(anon_res.status_code, status.HTTP_200_OK)
        results = anon_res.data.get('results', anon_res.data)
        product_names = [p['name_en'] for p in results]
        self.assertIn('Verified Puja Item', product_names)
        self.assertNotIn('Unverified Item', product_names)

    # --- Categories ---

    def test_categories_public_read_and_admin_only_write(self):
        """Categories allow public list/retrieve; only admin can create/update/delete."""
        verified_shop = Shop.objects.create(
            owner=self.seller1,
            name='Count Shop',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        Product.objects.create(
            shop=verified_shop,
            category=self.category,
            name_en='Available Item',
            price='100.00',
            stock=5,
            is_available=True,
        )
        Product.objects.create(
            shop=verified_shop,
            category=self.category,
            name_en='Hidden Item',
            price='100.00',
            stock=5,
            is_available=False,
        )

        # Public list and retrieve
        list_res = self.client.get(self.categories_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        results = list_res.data.get('results', list_res.data)
        self.assertEqual(len(results), 2)

        detail_url = reverse('marketplace:category-detail', kwargs={'slug': self.category.slug})
        detail_res = self.client.get(detail_url)
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_res.data['product_count'], 1)

        payload = {
            'slug': 'incense',
            'name_en': 'Incense',
            'name_ne': 'धूप',
            'icon': 'smoke',
            'order': 3,
        }

        # Anonymous rejected (401)
        self.assertEqual(
            self.client.post(self.categories_url, payload).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.patch(detail_url, {'name_en': 'Changed'}).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.delete(detail_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        # Customer & Seller rejected (403)
        for non_admin in (self.customer, self.seller1):
            self.client.force_authenticate(user=non_admin)
            self.assertEqual(
                self.client.post(self.categories_url, payload).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.patch(detail_url, {'name_en': 'Changed'}).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.delete(detail_url).status_code,
                status.HTTP_403_FORBIDDEN,
            )

        # Admin CRUD succeeds
        self.client.force_authenticate(user=self.admin)
        create_res = self.client.post(self.categories_url, payload)
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)

        new_detail_url = reverse('marketplace:category-detail', kwargs={'slug': 'incense'})
        patch_res = self.client.patch(new_detail_url, {'name_en': 'Sacred Incense'})
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['name_en'], 'Sacred Incense')

        del_res = self.client.delete(new_detail_url)
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Category.objects.filter(slug='incense').exists())

    # --- Shops RBAC, Visibility & Filters ---

    def test_shop_visibility_my_shop_self_verify_and_admin_verify(self):
        """
        - Creating shop ignores is_verified=True from payload.
        - Unverified shop hidden publicly, visible via my-shop/ and my-shops/.
        - Seller cannot self-verify; customer cannot create; other seller gets 403.
        - Admin /verify/ approves shop; non-admin gets 403.
        """
        # Customer cannot create shop
        self.client.force_authenticate(user=self.customer)
        cust_post = self.client.post(self.shops_url, {'name': 'Fake Shop', 'city': 'Damak'})
        self.assertEqual(cust_post.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(self.my_shop_url).status_code, status.HTTP_403_FORBIDDEN)

        # Seller attempts to spoof is_verified=True on create
        self.client.force_authenticate(user=self.seller1)
        res = self.client.post(
            self.shops_url,
            {
                'name': 'Damak Samagri',
                'city': 'Damak',
                'phone': '9842000001',
                'is_verified': True,
            },
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertFalse(res.data['is_verified'])
        shop_id = res.data['id']
        shop_detail_url = reverse('marketplace:shop-detail', kwargs={'pk': shop_id})
        verify_url = reverse('marketplace:shop-verify', kwargs={'pk': shop_id})

        # Unverified shop hidden from public list and detail (even for authenticated callers)
        self.assertEqual(self.client.get(shop_detail_url).status_code, status.HTTP_404_NOT_FOUND)
        self.client.logout()
        public_list = self.client.get(self.shops_url)
        self.assertEqual(public_list.status_code, status.HTTP_200_OK)
        self.assertEqual(len(public_list.data.get('results', public_list.data)), 0)
        self.assertEqual(self.client.get(shop_detail_url).status_code, status.HTTP_404_NOT_FOUND)

        # Owner sees unverified shop on my-shop/ and my-shops/
        self.client.force_authenticate(user=self.seller1)
        for own_url in (self.my_shop_url, self.my_shops_url):
            own_res = self.client.get(own_url)
            self.assertEqual(own_res.status_code, status.HTTP_200_OK)
            self.assertEqual(len(own_res.data), 1)
            self.assertEqual(own_res.data[0]['id'], shop_id)
            self.assertFalse(own_res.data[0]['is_verified'])

        # Seller cannot self-verify via PATCH
        self_patch = self.client.patch(
            shop_detail_url,
            {'name': 'Damak Puja House', 'is_verified': True},
        )
        self.assertEqual(self_patch.status_code, status.HTTP_200_OK)
        shop = Shop.objects.get(id=shop_id)
        self.assertEqual(shop.name, 'Damak Puja House')
        self.assertFalse(shop.is_verified)

        # Another seller gets 403 on PATCH and DELETE
        self.client.force_authenticate(user=self.seller2)
        self.assertEqual(
            self.client.patch(shop_detail_url, {'name': 'Hijacked'}).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.delete(shop_detail_url).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Non-admin cannot verify via /verify/
        self.assertEqual(
            self.client.patch(verify_url, {'is_verified': True}).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.client.force_authenticate(user=self.seller1)
        self.assertEqual(
            self.client.patch(verify_url, {'is_verified': True}).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Admin verifies shop -> visible publicly
        self.client.force_authenticate(user=self.admin)
        verify_res = self.client.patch(verify_url, {'is_verified': True})
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)
        self.assertTrue(verify_res.data['is_verified'])

        self.client.logout()
        public_after = self.client.get(self.shops_url)
        results = public_after.data.get('results', public_after.data)
        self.assertEqual([s['id'] for s in results], [shop_id])
        self.assertEqual(self.client.get(shop_detail_url).status_code, status.HTTP_200_OK)

    def test_shop_city_and_search_filters(self):
        """Public shop list supports ?city= and ?search= filters cleanly."""
        damak_shop = Shop.objects.create(
            owner=self.seller1,
            name='Damak Bhandar',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        Shop.objects.create(
            owner=self.seller2,
            name='Birtamod Samagri',
            city='Birtamod',
            is_verified=True,
            is_active=True,
        )
        Shop.objects.create(
            owner=self.seller2,
            name='Damak Unverified',
            city='Damak',
            is_verified=False,
            is_active=True,
        )

        res_city = self.client.get(self.shops_url, {'city': 'damak'})
        self.assertEqual(res_city.status_code, status.HTTP_200_OK)
        city_results = res_city.data.get('results', res_city.data)
        self.assertEqual([s['id'] for s in city_results], [damak_shop.id])

        res_search = self.client.get(self.shops_url, {'search': 'Birtamod'})
        self.assertEqual(res_search.status_code, status.HTTP_200_OK)
        search_results = res_search.data.get('results', res_search.data)
        self.assertEqual(len(search_results), 1)
        self.assertEqual(search_results[0]['name'], 'Birtamod Samagri')

    # --- Products Validation, Visibility & Filters ---

    def test_product_validation_rejects_invalid_price_stock_and_discount(self):
        """Reject price <= 0, stock < 0, discount_price <= 0, discount_price >= price."""
        Shop.objects.create(
            owner=self.seller1,
            name='Damak Valid Shop',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        self.client.force_authenticate(user=self.seller1)

        invalid_payloads = [
            {'name_en': 'Zero Price', 'price': '0.00', 'stock': 5},
            {'name_en': 'Neg Price', 'price': '-10.00', 'stock': 5},
            {'name_en': 'Neg Stock', 'price': '100.00', 'stock': -1},
            {'name_en': 'Zero Discount', 'price': '100.00', 'discount_price': '0.00', 'stock': 5},
            {'name_en': 'Equal Discount', 'price': '100.00', 'discount_price': '100.00', 'stock': 5},
            {'name_en': 'Higher Discount', 'price': '100.00', 'discount_price': '120.00', 'stock': 5},
        ]
        for payload in invalid_payloads:
            res = self.client.post(self.products_url, payload)
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST, payload)

        self.assertEqual(Product.objects.count(), 0)

    def test_product_visibility_and_my_products_and_filters(self):
        """
        - Unavailable products or products from inactive/unverified shops are hidden publicly,
          but visible on /api/marketplace/products/my-products/.
        - Filters ?city=, ?category= (id & slug), ?shop=, ?in_stock=true, ?search=, ?ordering=price work.
        """
        shop_damak = Shop.objects.create(
            owner=self.seller1,
            name='Damak Shop',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        shop_itahari = Shop.objects.create(
            owner=self.seller2,
            name='Itahari Shop',
            city='Itahari',
            is_verified=True,
            is_active=True,
        )
        shop_inactive = Shop.objects.create(
            owner=self.seller1,
            name='Inactive Shop',
            city='Damak',
            is_verified=True,
            is_active=False,
        )

        p1 = Product.objects.create(
            shop=shop_damak,
            category=self.category,
            name_en='Copper Kalash',
            price='500.00',
            stock=10,
            is_available=True,
        )
        p2 = Product.objects.create(
            shop=shop_itahari,
            category=self.category_flowers,
            name_en='Marigold Garland',
            price='150.00',
            stock=0,
            is_available=True,
        )
        p_hidden = Product.objects.create(
            shop=shop_damak,
            category=self.category,
            name_en='Unavailable Incense',
            price='80.00',
            stock=5,
            is_available=False,
        )
        p_inactive_shop = Product.objects.create(
            shop=shop_inactive,
            category=self.category,
            name_en='Inactive Shop Diyo',
            price='60.00',
            stock=5,
            is_available=True,
        )

        # Public detail rejects unavailable or inactive-shop products
        self.assertEqual(
            self.client.get(reverse('marketplace:product-detail', kwargs={'pk': p_hidden.id})).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.get(reverse('marketplace:product-detail', kwargs={'pk': p_inactive_shop.id})).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # Public list shows only p1 and p2
        pub_res = self.client.get(self.products_url, {'ordering': 'price'})
        self.assertEqual(pub_res.status_code, status.HTTP_200_OK)
        pub_ids = [p['id'] for p in pub_res.data.get('results', pub_res.data)]
        self.assertEqual(pub_ids, [p2.id, p1.id])

        # Filter by ?city=
        city_res = self.client.get(self.products_url, {'city': 'damak'})
        self.assertEqual([p['id'] for p in city_res.data.get('results', city_res.data)], [p1.id])

        # Filter by ?category= (ID and slug)
        cat_id_res = self.client.get(self.products_url, {'category': self.category_flowers.id})
        self.assertEqual([p['id'] for p in cat_id_res.data.get('results', cat_id_res.data)], [p2.id])

        cat_slug_res = self.client.get(self.products_url, {'category': 'flowers'})
        self.assertEqual([p['id'] for p in cat_slug_res.data.get('results', cat_slug_res.data)], [p2.id])

        # Filter by ?shop=
        shop_res = self.client.get(self.products_url, {'shop': shop_itahari.id})
        self.assertEqual([p['id'] for p in shop_res.data.get('results', shop_res.data)], [p2.id])

        # Filter by ?in_stock=true
        stock_res = self.client.get(self.products_url, {'in_stock': 'true'})
        self.assertEqual([p['id'] for p in stock_res.data.get('results', stock_res.data)], [p1.id])

        # Filter by ?search=
        search_res = self.client.get(self.products_url, {'search': 'Kalash'})
        self.assertEqual([p['id'] for p in search_res.data.get('results', search_res.data)], [p1.id])

        # Seller my-products/ sees all seller1 products (available, unavailable, inactive shop)
        self.client.force_authenticate(user=self.seller1)
        my_res = self.client.get(self.my_products_url)
        self.assertEqual(my_res.status_code, status.HTTP_200_OK)
        my_ids = {p['id'] for p in my_res.data.get('results', my_res.data)}
        self.assertEqual(my_ids, {p1.id, p_hidden.id, p_inactive_shop.id})

        # Unauthenticated cannot access my-products/
        self.client.logout()
        self.assertEqual(self.client.get(self.my_products_url).status_code, status.HTTP_401_UNAUTHORIZED)

    # --- Admin Moderation Queue ---

    def test_admin_shop_moderation_queue_rbac_ordering_and_filters(self):
        """
        GET /api/marketplace/shops/admin-list/ restricts non-admins (401/403),
        orders pending shops first for admins, exposes owner metadata, and
        supports ?is_verified=, ?is_active=, ?city=, and ?search=.
        """
        admin_list_url = reverse('marketplace:shop-admin-list')

        shop_verified = Shop.objects.create(
            owner=self.seller1,
            name='Verified Damak Shop',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        Product.objects.create(
            shop=shop_verified,
            category=self.category,
            name_en='Diyo',
            price='100.00',
            stock=5,
        )
        shop_pending = Shop.objects.create(
            owner=self.seller2,
            name='Pending Birtamod Shop',
            city='Birtamod',
            is_verified=False,
            is_active=True,
        )
        shop_inactive = Shop.objects.create(
            owner=self.seller1,
            name='Inactive Damak Shop',
            city='Damak',
            is_verified=False,
            is_active=False,
        )

        # RBAC: anon -> 401; customer & seller -> 403
        self.client.logout()
        self.assertEqual(self.client.get(admin_list_url).status_code, status.HTTP_401_UNAUTHORIZED)
        for non_admin in (self.customer, self.seller1):
            self.client.force_authenticate(user=non_admin)
            self.assertEqual(self.client.get(admin_list_url).status_code, status.HTTP_403_FORBIDDEN)

        # Admin sees all 3 shops, pending (is_verified=False) ordered before verified
        self.client.force_authenticate(user=self.admin)
        all_res = self.client.get(admin_list_url)
        self.assertEqual(all_res.status_code, status.HTTP_200_OK)
        rows = all_res.data.get('results', all_res.data)
        self.assertEqual([r['id'] for r in rows], [shop_inactive.id, shop_pending.id, shop_verified.id])

        # Verify serialized owner & count fields
        verified_row = next(r for r in rows if r['id'] == shop_verified.id)
        self.assertEqual(verified_row['owner_username'], 'seller1')
        self.assertEqual(verified_row['owner_email'], 'seller1@test.com')
        self.assertTrue(verified_row['is_verified'])
        self.assertTrue(verified_row['is_active'])
        self.assertEqual(verified_row['product_count'], 1)

        # Filters: ?is_verified=false, ?is_verified=true, ?is_active=false, ?city=, ?search=
        res_pending = self.client.get(admin_list_url, {'is_verified': 'false'})
        self.assertEqual(
            {r['id'] for r in res_pending.data.get('results', res_pending.data)},
            {shop_pending.id, shop_inactive.id},
        )

        res_ver = self.client.get(admin_list_url, {'is_verified': 'true'})
        self.assertEqual(
            [r['id'] for r in res_ver.data.get('results', res_ver.data)],
            [shop_verified.id],
        )

        res_inact = self.client.get(admin_list_url, {'is_active': 'false'})
        self.assertEqual(
            [r['id'] for r in res_inact.data.get('results', res_inact.data)],
            [shop_inactive.id],
        )

        res_city = self.client.get(admin_list_url, {'city': 'birtamod'})
        self.assertEqual(
            [r['id'] for r in res_city.data.get('results', res_city.data)],
            [shop_pending.id],
        )

        res_search = self.client.get(admin_list_url, {'search': 'Verified'})
        self.assertEqual(
            [r['id'] for r in res_search.data.get('results', res_search.data)],
            [shop_verified.id],
        )

class MarketplaceSeedTests(APITestCase):
    """Verify seed_data and seed_marketplace are idempotent on a clean database."""

    def test_seed_data_and_seed_marketplace_are_idempotent(self):
        """Running seed_data and seed_marketplace twice leaves zero duplicate rows."""
        call_command('seed_data')
        call_command('seed_marketplace')
        counts_first = (
            Festival.objects.count(),
            RitualStep.objects.count(),
            Category.objects.count(),
            Shop.objects.count(),
            Product.objects.count(),
            PujaItem.objects.filter(product__isnull=False).count(),
            User.objects.filter(username__startswith='seller_').count(),
        )

        call_command('seed_data')
        call_command('seed_marketplace')
        counts_second = (
            Festival.objects.count(),
            RitualStep.objects.count(),
            Category.objects.count(),
            Shop.objects.count(),
            Product.objects.count(),
            PujaItem.objects.filter(product__isnull=False).count(),
            User.objects.filter(username__startswith='seller_').count(),
        )

        self.assertEqual(counts_first, counts_second)
        self.assertEqual(counts_second[2], 10)  # 10 categories
        self.assertEqual(counts_second[3], 3)  # 3 verified shops
        self.assertEqual(counts_second[4], 35)  # 35 products
        self.assertGreaterEqual(counts_second[5], 6)  # PujaItems linked

    def test_seed_marketplace_populates_visual_imagery_and_short_descriptions(self):
        """All 35 seeded products and 3 seeded shops include photo URLs and brief bilingual copy."""
        call_command('seed_data')
        call_command('seed_marketplace')

        shops = Shop.objects.all()
        self.assertEqual(shops.count(), 3)
        for shop in shops:
            self.assertTrue(shop.banner_url.startswith('https://'), f'{shop.name} missing banner_url')

        products = Product.objects.all()
        self.assertEqual(products.count(), 35)
        for product in products:
            self.assertTrue(
                product.image_url.startswith('https://'),
                f'{product.name_en} missing image_url',
            )
            self.assertTrue(
                bool(product.short_description.strip()),
                f'{product.name_en} missing short_description',
            )
            self.assertLessEqual(len(product.short_description), 160)
            self.assertTrue(
                bool(product.short_description_ne.strip()),
                f'{product.name_en} missing short_description_ne',
            )
            self.assertLessEqual(len(product.short_description_ne), 200)


class VisualMarketplaceMetadataTests(APITestCase):
    """Verify product/shop visual URLs, brief descriptions, discount percent, and multipart uploads."""

    def setUp(self):
        self.seller = User.objects.create_user(
            username='visual_seller',
            email='visual_seller@test.com',
            password='Password123!',
            role='seller',
            city='Damak',
        )
        self.category = Category.objects.create(
            name_en='Puja Samagri',
            name_ne='पूजा सामग्री',
            slug='puja-samagri-visual',
        )
        self.shop = Shop.objects.create(
            owner=self.seller,
            name='Visual Puja Store',
            description='Storefront with banner image support.',
            city='Damak',
            banner_url='https://images.unsplash.com/photo-1577083753695-e010191bacb5?w=1200',
            is_verified=True,
            is_active=True,
        )
        self.discounted_product = Product.objects.create(
            shop=self.shop,
            category=self.category,
            name_en='Abir Pack',
            name_ne='अबिर प्याक',
            short_description='Bright vermilion pack.',
            short_description_ne='शुद्ध रातो अबिर प्याक।',
            description_en='Full length description for Abir.',
            description_ne='विस्तृत विवरण।',
            image_url='https://images.unsplash.com/photo-1666818398897-381dd5eb9139?w=800',
            price=Decimal('120.00'),
            discount_price=Decimal('95.00'),
            stock=25,
            is_available=True,
        )
        self.fallback_product = Product.objects.create(
            shop=self.shop,
            category=self.category,
            name_en='Incense Sticks',
            name_ne='अगरबत्ती',
            description_en='Aromatic hand-rolled temple incense sticks for daily morning prayers.',
            description_ne='दैनिक बिहानी पूजाको लागि सुगन्धित हस्तनिर्मित अगरबत्ती।',
            image_url='https://images.unsplash.com/photo-1764013649666-2405bb62b62f?w=800',
            price=Decimal('100.00'),
            discount_price=None,
            stock=50,
            is_available=True,
        )

    @staticmethod
    def _make_png_file(name='sample.png'):
        buf = io.BytesIO()
        Image.new('RGB', (4, 4), color=(212, 42, 42)).save(buf, format='PNG')
        buf.seek(0)
        return SimpleUploadedFile(name, buf.read(), content_type='image/png')

    def test_product_list_and_detail_expose_imagery_short_desc_and_discount_percent(self):
        list_res = self.client.get(reverse('marketplace:product-list'))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        rows = list_res.data.get('results', list_res.data)
        by_id = {row['id']: row for row in rows}

        disc = by_id[self.discounted_product.id]
        self.assertEqual(disc['discount_percent'], 21)
        self.assertEqual(disc['short_description'], 'Bright vermilion pack.')
        self.assertEqual(disc['short_description_ne'], 'शुद्ध रातो अबिर प्याक।')
        self.assertEqual(disc['image_url'], self.discounted_product.image_url)
        self.assertEqual(disc['resolved_image_url'], self.discounted_product.image_url)

        fb = by_id[self.fallback_product.id]
        self.assertEqual(fb['discount_percent'], 0)
        self.assertEqual(fb['short_description'], self.fallback_product.description_en)
        self.assertEqual(fb['short_description_ne'], self.fallback_product.description_ne)

        detail_res = self.client.get(reverse('marketplace:product-detail', args=[self.discounted_product.id]))
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_res.data['discount_percent'], 21)
        self.assertEqual(detail_res.data['resolved_image_url'], self.discounted_product.image_url)

    def test_shop_list_and_detail_expose_banner_url_and_product_count(self):
        list_res = self.client.get(reverse('marketplace:shop-list'))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        rows = list_res.data.get('results', list_res.data)
        shop_row = next(r for r in rows if r['id'] == self.shop.id)
        self.assertEqual(shop_row['banner_url'], self.shop.banner_url)
        self.assertEqual(shop_row['product_count'], 2)

        detail_res = self.client.get(reverse('marketplace:shop-detail', args=[self.shop.id]))
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_res.data['banner_url'], self.shop.banner_url)
        self.assertEqual(detail_res.data['product_count'], 2)

        with tempfile.TemporaryDirectory() as tmpdir:
            with override_settings(MEDIA_ROOT=tmpdir):
                self.client.force_authenticate(user=self.seller)
                patch_res = self.client.patch(
                    reverse('marketplace:shop-detail', args=[self.shop.id]),
                    data={'banner_image': self._make_png_file('shop_banner.png')},
                    format='multipart',
                )
                self.assertEqual(patch_res.status_code, status.HTTP_200_OK)

                updated_detail = self.client.get(reverse('marketplace:shop-detail', args=[self.shop.id]))
                self.assertEqual(updated_detail.status_code, status.HTTP_200_OK)
                self.assertIn('/media/shops/', updated_detail.data['banner_url'])

    def test_seller_multipart_image_upload_overrides_fallback_image_url(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            with override_settings(MEDIA_ROOT=tmpdir):
                self.client.force_authenticate(user=self.seller)
                res = self.client.post(
                    reverse('marketplace:product-list'),
                    data={
                        'shop': self.shop.id,
                        'category': self.category.id,
                        'name_en': 'Uploaded Diyo Photo Item',
                        'short_description': 'Uploaded image test.',
                        'price': '200.00',
                        'discount_price': '150.00',
                        'stock': 10,
                        'image_url': 'https://images.unsplash.com/photo-1577083753695-e010191bacb5?w=800',
                        'image': self._make_png_file('product.png'),
                    },
                    format='multipart',
                )
                self.assertEqual(res.status_code, status.HTTP_201_CREATED)
                created_id = res.data['id']

                detail_res = self.client.get(reverse('marketplace:product-detail', args=[created_id]))
                self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
                self.assertEqual(detail_res.data['discount_percent'], 25)
                self.assertIn('/media/products/', detail_res.data['image_url'])
                self.assertEqual(
                    detail_res.data['resolved_image_url'],
                    detail_res.data['image_url'],
                )
