from datetime import date, timedelta
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.festivals.models import Festival, LifeRitual
from apps.marketplace.models import Category, Product, Shop
from apps.orders.models import Order
from apps.pandits.models import PanditBooking, PanditProfile

User = get_user_model()


@override_settings(ALLOWED_HOSTS=['testserver'])
class ListPaginationTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        for username, role in (
            ('seller', User.Role.SELLER), ('other_seller', User.Role.SELLER),
            ('customer', User.Role.CUSTOMER), ('other_customer', User.Role.CUSTOMER), ('admin', User.Role.ADMIN),
        ):
            setattr(cls, username, User.objects.create_user(
                username=username, email=f'{username}@fixture.invalid', role=role,
            ))
        cls.shop = Shop.objects.create(
            owner=cls.seller, name='Fixture Shop', description='Festival supply', city='Damak', is_verified=True,
        )
        cls.other_shop = Shop.objects.create(
            owner=cls.other_seller, name='Fixture Private Shop', description='Festival supply', city='Damak',
        )
        cls.category = Category.objects.create(name_en='Festival materials', slug='festival-materials')
        cls.ritual = LifeRitual.objects.create(
            name_en='Naming ceremony', name_ne='न्वारान', category='sanskar', slug='page-ritual',
            timing_note_ne='बिहान',
        )

    def get_list(self, name, **params):
        return self.client.get(reverse(name), params)

    def get_link(self, link):
        parts = urlsplit(link)
        return self.client.get(parts.path + '?' + parts.query)

    def assert_page(self, response, total, ids):
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(set(response.data), {'count', 'next', 'previous', 'results'})
        self.assertEqual(response.data['count'], total)
        self.assertEqual([row['id'] for row in response.data['results']], ids)

    def make_products(self, count, shop):
        return Product.objects.bulk_create([
            Product(shop=shop, category=self.category, name_en='Lamp', name_ne='दियो', price=15, stock=2)
            for _ in range(count)
        ])

    def make_pandits(self, count, **profile_fields):
        names = [f'page-pandit-{uuid4().hex}' for _ in range(count)]
        users = User.objects.bulk_create([
            User(username=name, email=f'{name}@fixture.invalid', role=User.Role.PANDIT) for name in names
        ])
        return PanditProfile.objects.bulk_create([
            PanditProfile(user=user, display_name='Fixture Pandit', **profile_fields) for user in users
        ])

    def test_conventional_page_boundaries_bilingual_query_and_repeated_sort_values(self):
        name = 'marketplace:product-list'
        options = {
            'search': '  दियो  ', 'ordering': 'price', 'city': 'Damak',
            'shop': self.shop.pk, 'category': self.category.slug, 'in_stock': 'true', 'page_size': 500,
        }
        self.assert_page(self.get_list(name, **options), 0, [])
        self.make_products(22, self.other_shop)
        products = self.make_products(1, self.shop)
        self.assert_page(self.get_list(name, **options), 1, [products[0].pk])
        products += self.make_products(19, self.shop)
        one_page = self.get_list(name, **options)
        self.assert_page(one_page, 20, [product.pk for product in products])
        self.assertIsNone(one_page.data['next'])
        products += self.make_products(25, self.shop)
        ids = [product.pk for product in products]
        first = self.get_list(name, **options)
        self.assert_page(first, 45, ids[:20])
        self.assertIsNone(first.data['previous'])
        self.assertEqual(
            parse_qs(urlsplit(first.data['next']).query),
            {key: [str(value)] for key, value in options.items()} | {'page': ['2']},
        )
        second = self.get_link(first.data['next'])
        self.assert_page(second, 45, ids[20:40])
        last = self.get_link(second.data['next'])
        self.assert_page(last, 45, ids[40:])
        self.assertIsNone(last.data['next'])
        self.assert_page(self.get_link(last.data['previous']), 45, ids[20:40])
        self.assertEqual(self.get_list(name, **options, page=4).status_code, 404)
        Product.objects.update(created_at=timezone.now())
        self.assert_page(self.get_list(name), 45, ids[:20])
        self.assert_page(self.get_list(name, page=2), 45, ids[20:40])

    def test_global_marketplace_matches_visible_fields_and_keeps_public_scope(self):
        eligible = self.make_products(22, self.shop)
        self.make_products(22, self.other_shop)
        hidden = eligible.pop()
        Product.objects.filter(pk=hidden.pk).update(is_available=False)
        catalog = self.get_list(
            'marketplace:product-list', global_search=' दियो materials DAMAK ', ordering='price', page=2,
        )
        self.assert_page(catalog, 21, [eligible[-1].pk])
        self.assert_page(
            self.get_list('marketplace:shop-list', global_search='Supply DAMAK'), 1, [self.shop.pk],
        )
        self.assert_page(self.get_list('marketplace:shop-list', global_search='supply missing'), 0, [])
        self.assertEqual(self.get_list('marketplace:shop-list', global_search='x' * 257).status_code, 400)

    def test_global_culture_search_matches_labels_bilingual_dates_and_ritual_fields(self):
        festivals = Festival.objects.bulk_create([
            Festival(
                name_en='Fixture Festival', name_ne='पर्व', slug=f'page-festival-{index}',
                date_start=date(2026, 4, 14), date_end=date(2026, 4, 15),
                bs_year=2083, bs_month=1, bs_day=1, bs_end_year=2083, bs_end_month=1, bs_end_day=2,
            )
            for index in range(21)
        ])
        query = 'हिन्दु २०८३ बैशाख 2026-04-15 Baisakh –'
        first = self.get_list('festivals:festival-list', global_search=query, ordering='-date_start')
        self.assert_page(first, 21, [festival.pk for festival in festivals[:20]])
        self.assert_page(self.get_link(first.data['next']), 21, [festivals[-1].pk])
        self.assert_page(
            self.get_list('rituals:ritual-list', global_search='न्वारान बिहान sanskar', category='sanskar'),
            1, [self.ritual.pk],
        )
        self.assert_page(self.get_list('rituals:ritual-list', global_search='   '), 1, [self.ritual.pk])

    def test_scoped_next_pages_in_seller_inventory_and_order_histories(self):
        products = self.make_products(21, self.shop)
        self.make_products(24, self.other_shop)
        orders = Order.objects.bulk_create([
            Order(customer=self.customer, shop=self.shop, subtotal=15, total=15) for _ in range(21)
        ])
        Order.objects.bulk_create([
            Order(customer=self.other_customer, shop=self.other_shop, subtotal=15, total=15) for _ in range(24)
        ])
        Order.objects.update(placed_at=timezone.now())
        self.client.force_authenticate(self.seller)
        self.assert_page(
            self.get_list('marketplace:product-my-products', ordering='price', page=2), 21, [products[-1].pk],
        )
        self.assert_page(self.get_list('orders:order-seller-orders', page=2), 21, [orders[0].pk])
        self.client.force_authenticate(self.customer)
        self.assert_page(self.get_list('orders:order-list', page=2), 21, [orders[0].pk])
        self.assertEqual(self.get_list('marketplace:shop-admin-list', page=2).status_code, 403)
        self.assertEqual(self.get_list('authentication:user-list', page=2).status_code, 403)
        self.client.force_authenticate(self.admin)
        shops = Shop.objects.bulk_create([
            Shop(owner=self.seller, name='Pending Fixture', city='Damak') for _ in range(21)
        ])
        self.assert_page(
            self.get_list('marketplace:shop-admin-list', is_verified='false', ordering='name', page=2),
            22, [shops[-2].pk, shops[-1].pk],
        )
        users = list(User.objects.order_by('pk').values_list('pk', flat=True))
        users += [user.pk for user in User.objects.bulk_create([
            User(username=f'page-admin-fixture-{i}', email=f'page-admin-fixture-{i}@fixture.invalid')
            for i in range(20)
        ])]
        self.assert_page(self.get_list('authentication:user-list', page=2), len(users), users[20:])

    def test_pandit_directory_keeps_ranking_and_legacy_shape_across_opt_in_pages(self):
        eligible = self.make_pandits(21, is_verified=True, is_available=True, service_areas=['Damak'])
        self.make_pandits(1, is_verified=False, is_available=True, service_areas=['Damak'])
        for pandit in eligible:
            pandit.specialties.add(self.ritual)
        name = 'pandits:pandit-list'
        filters = {'city': 'Damak', 'global_search': 'पुरोहित न्वारान Damak', 'available': 'true'}
        legacy = self.get_list(name, **filters)
        self.assertEqual([row['id'] for row in legacy.data], [pandit.pk for pandit in eligible])
        first = self.get_list(name, **filters, page=1)
        second = self.get_link(first.data['next'])
        self.assert_page(second, 21, [eligible[-1].pk])
        self.assertEqual(legacy.data, first.data['results'] + second.data['results'])
        self.assertEqual(parse_qs(urlsplit(second.data['previous']).query)['page'], ['1'])
        self.assertEqual(self.get_link(second.data['previous']).data, first.data)
        self.assertEqual(self.get_list(name, ritual_id='missing').data, [])
        self.assert_page(self.get_list(name, ritual_id='missing', page=1), 0, [])

    def test_pandit_booking_pages_count_only_authorized_rows_and_keep_fields(self):
        owner, other = self.make_pandits(2, is_verified=True)
        scheduled = timezone.now() + timedelta(days=1)
        bookings = PanditBooking.objects.bulk_create([
            PanditBooking(
                booking_code=f'page-booking-{index}', customer=self.customer, pandit=owner,
                preferred_date_ad=scheduled.date(), scheduled_start_at=scheduled,
                scheduled_end_at=scheduled + timedelta(hours=1), quoted_fee=100,
                request_key=uuid4(), request_fingerprint='synthetic-page-test',
            )
            for index in range(21)
        ])
        PanditBooking.objects.create(customer=self.other_customer, pandit=other, preferred_date_ad=date(2026, 4, 14))
        PanditBooking.objects.update(created_at=timezone.now())
        name = 'pandits:booking-list-create'
        for viewer in (self.customer, owner.user):
            with self.subTest(role=viewer.role):
                self.client.force_authenticate(viewer)
                legacy = self.get_list(name, status='requested').data
                first = self.get_list(name, status='requested', group='active', page=1)
                second = self.get_link(first.data['next'])
                self.assert_page(second, 21, [bookings[0].pk])
                self.assertEqual(legacy, first.data['results'] + second.data['results'])
                self.assertNotIn('messages', second.data['results'][0])
                self.assertIn(
                    'cancel' if viewer.role == User.Role.CUSTOMER else 'propose',
                    second.data['results'][0]['allowed_actions'],
                )
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.get_list(name, group='active', page=2).data['count'], 22)
        self.client.force_authenticate(self.seller)
        self.assert_page(self.get_list(name, page=1), 0, [])
        self.assertEqual(self.get_list(name, group='invalid', page=1).status_code, 400)

    def test_booking_groups_match_legacy_lifecycle_and_expiry_boundary(self):
        pandit = self.make_pandits(1)[0]
        now = timezone.now()
        base = {
            'customer': self.customer, 'pandit': pandit, 'preferred_date_ad': now.date(),
            'status': PanditBooking.Status.CONSULTED,
        }
        canonical = {
            'scheduled_start_at': now + timedelta(days=1), 'scheduled_end_at': now + timedelta(days=2),
            'accepted_at': now - timedelta(days=1), 'hold_expires_at': now, 'quoted_fee': 100,
            'request_fingerprint': 'synthetic-page-test',
        }
        expired = PanditBooking.objects.create(**base, **canonical, request_key=uuid4())
        held_for_review = PanditBooking.objects.create(
            **base, **canonical, request_key=uuid4(), review_required_at=now - timedelta(seconds=1),
        )
        legacy = PanditBooking.objects.create(**base)
        self.client.force_authenticate(self.customer)
        name = 'pandits:booking-list-create'
        with patch('apps.pandits.views.timezone.now', return_value=now):
            history = self.get_list(name, status='consulted', group='history', page=1)
            active = self.get_list(name, status='consulted', group='active', page=1)
        self.assert_page(history, 1, [expired.pk])
        self.assertEqual(history.data['results'][0]['lifecycle_state'], 'expired')
        self.assert_page(active, 2, [legacy.pk, held_for_review.pk])
        self.assertEqual([row['lifecycle_state'] for row in active.data['results']], ['consulted', 'accepted'])
