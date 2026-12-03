from datetime import date, datetime, timedelta, timezone as dt_timezone
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.festivals.models import TRADITION_LABELS, Festival, PujaItem, RitualStep

User = get_user_model()


class FestivalAPITests(APITestCase):
    def setUp(self):
        self.today = timezone.localdate()
        self.tomorrow = self.today + timedelta(days=1)
        self.yesterday = self.today - timedelta(days=1)

        # Users for RBAC tests
        self.admin_user = User.objects.create_user(
            username='admin_fest',
            email='admin_fest@test.com',
            password='Password123!',
            role='admin',
        )
        self.customer_user = User.objects.create_user(
            username='cust_fest',
            email='cust_fest@test.com',
            password='Password123!',
            role='customer',
        )
        self.seller_user = User.objects.create_user(
            username='sell_fest',
            email='sell_fest@test.com',
            password='Password123!',
            role='seller',
        )

        # 1. Past festival
        self.past_festival = Festival.objects.create(
            name_en='Past Festival',
            name_ne='विगत चाड',
            slug='past-festival',
            date_start=self.yesterday - timedelta(days=5),
            date_end=self.yesterday,
            bs_year=2083,
            bs_month=5,
            bs_day=1,
        )

        # 2. Today festival
        self.today_festival = Festival.objects.create(
            name_en='Today Festival',
            name_ne='आजको चाड',
            slug='today-festival',
            date_start=self.today,
            date_end=self.tomorrow,
            bs_year=2083,
            bs_month=7,
            bs_day=29,
            bs_end_year=2083,
            bs_end_month=7,
            bs_end_day=30,
            is_national_holiday=True,
            is_featured=True,
        )

        # 3. Upcoming festival
        self.upcoming_festival = Festival.objects.create(
            name_en='Upcoming Festival',
            name_ne='आगामी चाड',
            slug='upcoming-festival',
            date_start=self.today + timedelta(days=10),
            date_end=self.today + timedelta(days=12),
            bs_year=2083,
            bs_month=8,
            bs_day=10,
        )

        # Ritual steps (created out of order to verify ordering)
        self.step2 = RitualStep.objects.create(
            festival=self.today_festival,
            order=2,
            title_en='Diyo Baalne',
            title_ne='दियो बाल्ने',
            description_en='Light the brass oil lamp.',
            description_ne='पित्तलको दियो बाल्ने।',
        )
        self.step1 = RitualStep.objects.create(
            festival=self.today_festival,
            order=1,
            title_en='Morning Snan',
            title_ne='बिहानी स्नान',
            description_en='Take holy bath before sunrise.',
            description_ne='सूर्योदय अघि पवित्र स्नान गर्ने।',
        )

        # Puja items (essential + optional)
        self.item1 = PujaItem.objects.create(
            festival=self.today_festival,
            name_en='Red Sindoor',
            name_ne='रातो सिन्दुर',
            quantity='1 packet',
            is_essential=True,
        )
        self.item2 = PujaItem.objects.create(
            festival=self.today_festival,
            name_en='Agarbatti',
            name_ne='अगरबत्ती',
            quantity='1 box',
            is_essential=False,
        )

    def _valid_festival_payload(self, slug='new-festival'):
        return {
            'name_en': 'New Festival',
            'name_ne': 'नयाँ चाड',
            'slug': slug,
            'description_en': 'Desc EN',
            'description_ne': 'Desc NE',
            'date_start': '2026-11-20',
            'date_end': '2026-11-21',
            'bs_year': 2083,
            'bs_month': 8,
            'bs_day': 4,
            'bs_end_year': 2083,
            'bs_end_month': 8,
            'bs_end_day': 5,
            'is_national_holiday': True,
            'is_featured': False,
        }

    # --- Public Read Endpoints ---

    def test_list_festivals_and_query_filters(self):
        """GET /api/festivals/ lists all festivals and supports manual boolean filters."""
        url = reverse('festivals:festival-list')
        res = self.client.get(url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        results = res.data.get('results', res.data)
        self.assertEqual(len(results), 3)

        # Filter by is_featured=true
        res_feat = self.client.get(f'{url}?is_featured=true')
        self.assertEqual(res_feat.status_code, status.HTTP_200_OK)
        feat_results = res_feat.data.get('results', res_feat.data)
        self.assertEqual(len(feat_results), 1)
        self.assertEqual(feat_results[0]['slug'], 'today-festival')

        # Filter by is_national_holiday=false
        res_hol = self.client.get(f'{url}?is_national_holiday=false')
        self.assertEqual(res_hol.status_code, status.HTTP_200_OK)
        hol_results = res_hol.data.get('results', res_hol.data)
        self.assertEqual(len(hol_results), 2)

    def test_detail_festival_includes_bs_ad_dates_rituals_and_puja_items(self):
        """GET /api/festivals/{slug}/ returns structured BS/AD dates, rituals, and puja items."""
        url = reverse('festivals:festival-detail', kwargs={'slug': self.today_festival.slug})
        res = self.client.get(url)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['slug'], 'today-festival')
        self.assertEqual(res.data['date_ad'], f'{self.today.isoformat()} – {self.tomorrow.isoformat()}')
        self.assertEqual(
            res.data['date_bs'],
            {'en': '2083 Kartik 29 – 2083 Kartik 30', 'ne': '२०८३ कार्तिक २९ – २०८३ कार्तिक ३०'},
        )
        self.assertEqual(res.data['days_until'], 0)
        self.assertEqual(len(res.data['ritual_steps']), 2)
        self.assertEqual(res.data['ritual_steps'][0]['title_en'], 'Morning Snan')
        self.assertEqual(len(res.data['puja_items']), 2)

    def test_upcoming_and_today_festivals(self):
        """GET /api/festivals/upcoming/ and /today/ return expected subsets."""
        res_up = self.client.get(reverse('festivals:festival-upcoming'))
        self.assertEqual(res_up.status_code, status.HTTP_200_OK)
        up_slugs = [f['slug'] for f in res_up.data]
        self.assertIn('today-festival', up_slugs)
        self.assertIn('upcoming-festival', up_slugs)
        self.assertNotIn('past-festival', up_slugs)

        res_today = self.client.get(reverse('festivals:festival-today'))
        self.assertEqual(res_today.status_code, status.HTTP_200_OK)
        today_slugs = [f['slug'] for f in res_today.data]
        self.assertEqual(today_slugs, ['today-festival'])

    def test_calendar_year_and_month_validation(self):
        """GET /api/festivals/calendar/ filters by year/month and returns 400 on bad input."""
        url = reverse('festivals:festival-calendar')
        current_year = self.today.year
        current_month = self.today.month

        res = self.client.get(f'{url}?year={current_year}')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(res.data), 1)

        res_month = self.client.get(f'{url}?year={current_year}&month={current_month}')
        self.assertEqual(res_month.status_code, status.HTTP_200_OK)
        self.assertTrue(any(f['slug'] == 'today-festival' for f in res_month.data))

        res_empty = self.client.get(f'{url}?year=2099')
        self.assertEqual(res_empty.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_empty.data), 0)

        for bad_query in ['?year=abc', '?year=99999', '?year=1800', f'?year={current_year}&month=13', f'?year={current_year}&month=abc']:
            bad_res = self.client.get(f'{url}{bad_query}')
            self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST, bad_query)

    def test_rituals_and_checklist_endpoints(self):
        """GET /rituals/ returns ordered steps; /checklist/ splits essential & optional."""
        rituals_url = reverse('festivals:festival-rituals', kwargs={'slug': self.today_festival.slug})
        res_r = self.client.get(rituals_url)
        self.assertEqual(res_r.status_code, status.HTTP_200_OK)
        self.assertEqual([s['order'] for s in res_r.data], [1, 2])
        self.assertEqual(res_r.data[0]['title_en'], 'Morning Snan')

        checklist_url = reverse('festivals:festival-checklist', kwargs={'slug': self.today_festival.slug})
        res_c = self.client.get(checklist_url)
        self.assertEqual(res_c.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_c.data['essential']), 1)
        self.assertEqual(res_c.data['essential'][0]['name_en'], 'Red Sindoor')
        self.assertEqual(res_c.data['essential'][0]['quantity'], '1 packet')
        self.assertEqual(len(res_c.data['optional']), 1)
        self.assertEqual(res_c.data['optional'][0]['name_en'], 'Agarbatti')

    # --- RBAC & CRUD ---

    def test_anonymous_cannot_write_festivals_rituals_or_items(self):
        """Anonymous users receive 401 on all write endpoints."""
        fest_list = reverse('festivals:festival-list')
        fest_detail = reverse('festivals:festival-detail', kwargs={'slug': self.today_festival.slug})
        rit_list = reverse('festival-ritual-list')
        item_list = reverse('festival-item-list')

        self.assertEqual(self.client.post(fest_list, self._valid_festival_payload()).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.patch(fest_detail, {'name_en': 'X'}).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.delete(fest_detail).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.post(rit_list, {}).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.post(item_list, {}).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_customer_and_seller_get_403_on_writes(self):
        """Customer and seller roles receive 403 Forbidden on write operations."""
        fest_list = reverse('festivals:festival-list')
        fest_detail = reverse('festivals:festival-detail', kwargs={'slug': self.today_festival.slug})
        rit_list = reverse('festival-ritual-list')
        item_detail = reverse('festival-item-detail', kwargs={'pk': self.item1.pk})

        for user in (self.customer_user, self.seller_user):
            self.client.force_authenticate(user=user)
            self.assertEqual(self.client.post(fest_list, self._valid_festival_payload()).status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(self.client.patch(fest_detail, {'name_en': 'X'}).status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(self.client.delete(fest_detail).status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(self.client.post(rit_list, {'festival': self.today_festival.id, 'order': 3, 'title_en': 'A', 'title_ne': 'अ'}).status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(self.client.delete(item_detail).status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_crud_for_festival_ritual_and_puja_item(self):
        """Admin can create, update, and delete festivals, ritual steps, and puja items."""
        self.client.force_authenticate(user=self.admin_user)

        # Create festival
        fest_list = reverse('festivals:festival-list')
        res_create = self.client.post(fest_list, self._valid_festival_payload('admin-fest'), format='json')
        self.assertEqual(res_create.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res_create.data['date_bs']['en'], '2083 Mangsir 4 – 2083 Mangsir 5')

        # Update festival
        fest_detail = reverse('festivals:festival-detail', kwargs={'slug': 'admin-fest'})
        res_patch = self.client.patch(fest_detail, {'is_featured': True}, format='json')
        self.assertEqual(res_patch.status_code, status.HTTP_200_OK)
        self.assertTrue(res_patch.data['is_featured'])

        # Create, update, delete RitualStep
        fest_id = res_create.data['id']
        rit_list = reverse('festival-ritual-list')
        res_rit = self.client.post(rit_list, {
            'festival': fest_id,
            'order': 1,
            'title_en': 'Light Lamp',
            'title_ne': 'दियो बाल्ने',
        }, format='json')
        self.assertEqual(res_rit.status_code, status.HTTP_201_CREATED)
        rit_detail = reverse('festival-ritual-detail', kwargs={'pk': res_rit.data['id']})
        self.assertEqual(self.client.patch(rit_detail, {'title_en': 'Light Brass Lamp'}, format='json').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.delete(rit_detail).status_code, status.HTTP_204_NO_CONTENT)

        # Create, update, delete PujaItem
        item_list = reverse('festival-item-list')
        res_item = self.client.post(item_list, {
            'festival': fest_id,
            'name_en': 'Kalash',
            'name_ne': 'कलश',
            'quantity': '1 piece',
            'is_essential': True,
        }, format='json')
        self.assertEqual(res_item.status_code, status.HTTP_201_CREATED)
        item_detail = reverse('festival-item-detail', kwargs={'pk': res_item.data['id']})
        self.assertEqual(self.client.patch(item_detail, {'quantity': '2 pieces'}, format='json').status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.delete(item_detail).status_code, status.HTTP_204_NO_CONTENT)

        # Delete festival
        self.assertEqual(self.client.delete(fest_detail).status_code, status.HTTP_204_NO_CONTENT)

    # --- Validation Rules ---

    def test_validation_errors_dates_slug_order_and_quantity(self):
        """Verify date_end >= date_start, BS range, partial bs_end, unique slug/order, and non-empty quantity."""
        self.client.force_authenticate(user=self.admin_user)
        fest_list = reverse('festivals:festival-list')

        # date_end < date_start
        p1 = self._valid_festival_payload('bad-end-date')
        p1['date_end'] = '2026-11-10'
        self.assertEqual(self.client.post(fest_list, p1, format='json').status_code, status.HTTP_400_BAD_REQUEST)

        # BS out-of-range
        p2 = self._valid_festival_payload('bad-bs-year')
        p2['bs_year'] = 1999
        self.assertEqual(self.client.post(fest_list, p2, format='json').status_code, status.HTTP_400_BAD_REQUEST)

        p3 = self._valid_festival_payload('bad-bs-month')
        p3['bs_month'] = 13
        self.assertEqual(self.client.post(fest_list, p3, format='json').status_code, status.HTTP_400_BAD_REQUEST)

        # Partial bs_end_*
        p4 = self._valid_festival_payload('partial-bs-end')
        p4['bs_end_day'] = None
        self.assertEqual(self.client.post(fest_list, p4, format='json').status_code, status.HTTP_400_BAD_REQUEST)

        # Duplicate slug
        p5 = self._valid_festival_payload('today-festival')
        self.assertEqual(self.client.post(fest_list, p5, format='json').status_code, status.HTTP_400_BAD_REQUEST)

        # Duplicate ritual order per festival
        rit_list = reverse('festival-ritual-list')
        self.assertEqual(
            self.client.post(rit_list, {
                'festival': self.today_festival.id,
                'order': 1,
                'title_en': 'Dup',
                'title_ne': 'दोहोरिएको',
            }, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Empty / whitespace quantity
        item_list = reverse('festival-item-list')
        self.assertEqual(
            self.client.post(item_list, {
                'festival': self.today_festival.id,
                'name_en': 'Lamp',
                'name_ne': 'दियो',
                'quantity': '   ',
                'is_essential': True,
            }, format='json').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_festival_with_date_end_but_no_bs_end_is_accepted_and_documented(self):
        """
        Documented behavior: bs_end_* fields are optional even when date_end is set.
        date_ad renders the AD range, while date_bs renders the BS start date.
        """
        self.client.force_authenticate(user=self.admin_user)
        payload = {
            'name_en': 'AD Range Only BS Start',
            'name_ne': 'परीक्षण चाड',
            'slug': 'ad-range-bs-start',
            'date_start': '2026-12-01',
            'date_end': '2026-12-03',
            'bs_year': 2083,
            'bs_month': 8,
            'bs_day': 15,
        }
        res = self.client.post(reverse('festivals:festival-list'), payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['date_ad'], '2026-12-01 – 2026-12-03')
        self.assertEqual(res.data['date_bs'], {'en': '2083 Mangsir 15', 'ne': '२०८३ मंसिर १५'})

    # --- Seed Command Idempotency ---

    def test_seed_data_command_runs_twice_without_duplicates(self):
        """seed_data is idempotent and seeds all 36 festivals across 10 traditions."""
        out = StringIO()
        call_command('seed_data', stdout=out)
        count_fest_1 = Festival.objects.count()
        count_rit_1 = RitualStep.objects.count()
        count_item_1 = PujaItem.objects.count()

        call_command('seed_data', stdout=out)
        self.assertEqual(Festival.objects.count(), count_fest_1)
        self.assertEqual(RitualStep.objects.count(), count_rit_1)
        self.assertEqual(PujaItem.objects.count(), count_item_1)
        # 3 setup festivals + 36 seeded festivals across 10 traditions = 39 total
        self.assertEqual(Festival.objects.count(), 39)
        self.assertEqual(RitualStep.objects.filter(festival__slug='dashain').count(), 5)
        self.assertEqual(PujaItem.objects.filter(festival__slug='dashain').count(), 7)
        for tradition_key in TRADITION_LABELS:
            self.assertGreaterEqual(
                Festival.objects.filter(tradition=tradition_key).count(),
                1,
                f'Expected seeded festivals for tradition {tradition_key}',
            )

    def test_tradition_filtering_and_admin_write(self):
        """?tradition= filters list/upcoming/calendar, rejects invalid values, and allows admin writes."""
        kirat_fest = Festival.objects.create(
            name_en='Kirat Sample',
            name_ne='किरात नमूना',
            slug='kirat-sample',
            tradition='kirat',
            date_start=self.today + timedelta(days=5),
            bs_year=2083,
            bs_month=9,
            bs_day=9,
        )

        # Serializer exposes tradition + bilingual labels on list & detail
        detail_res = self.client.get(
            reverse('festivals:festival-detail', kwargs={'slug': kirat_fest.slug})
        )
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_res.data['tradition'], 'kirat')
        self.assertEqual(detail_res.data['tradition_label_en'], 'Kirat')
        self.assertEqual(detail_res.data['tradition_label_ne'], 'किरात')

        # Valid ?tradition= filter on list, upcoming, calendar
        list_url = reverse('festivals:festival-list')
        up_url = reverse('festivals:festival-upcoming')
        cal_url = reverse('festivals:festival-calendar')
        sample_year = kirat_fest.date_start.year
        sample_month = kirat_fest.date_start.month

        list_res = self.client.get(f'{list_url}?tradition=kirat')
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        list_slugs = [f['slug'] for f in list_res.data['results']]
        self.assertEqual(list_slugs, ['kirat-sample'])

        up_res = self.client.get(f'{up_url}?tradition=kirat')
        self.assertEqual(up_res.status_code, status.HTTP_200_OK)
        self.assertEqual([f['slug'] for f in up_res.data], ['kirat-sample'])

        cal_res = self.client.get(
            f'{cal_url}?year={sample_year}&month={sample_month}&tradition=kirat'
        )
        self.assertEqual(cal_res.status_code, status.HTTP_200_OK)
        self.assertEqual([f['slug'] for f in cal_res.data], ['kirat-sample'])

        # Invalid ?tradition= returns 400 on list, upcoming, calendar
        for endpoint in (
            f'{list_url}?tradition=unknown_faith',
            f'{up_url}?tradition=unknown_faith',
            f'{cal_url}?year={sample_year}&tradition=unknown_faith',
        ):
            bad_res = self.client.get(endpoint)
            self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST, endpoint)

        # Admin write supports setting & updating tradition
        self.client.force_authenticate(user=self.admin_user)
        payload = self._valid_festival_payload(slug='admin-bahai-fest')
        payload['tradition'] = 'bahai'
        create_res = self.client.post(list_url, payload, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_res.data['tradition'], 'bahai')
        self.assertEqual(create_res.data['tradition_label_en'], "Bahá'í Faith")

        patch_res = self.client.patch(
            reverse('festivals:festival-detail', kwargs={'slug': 'admin-bahai-fest'}),
            {'tradition': 'bon'},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['tradition'], 'bon')
        self.assertEqual(patch_res.data['tradition_label_ne'], 'बोन')

    # --- Timezone Regression ---

    def test_asia_kathmandu_local_date_after_midnight_before_utc_midnight(self):
        """
        Regression: at 2026-11-28 20:00 UTC (2026-11-29 01:45 Asia/Kathmandu),
        a festival on 2026-11-29 is today (days_until == 0) and one on 2026-11-28 is past.
        """
        ktm_today_fest = Festival.objects.create(
            name_en='KTM Today',
            name_ne='काठमाडौं आज',
            slug='ktm-today',
            date_start=date(2026, 11, 29),
            bs_year=2083,
            bs_month=8,
            bs_day=13,
        )
        ktm_past_fest = Festival.objects.create(
            name_en='KTM Yesterday',
            name_ne='काठमाडौं हिजो',
            slug='ktm-yesterday',
            date_start=date(2026, 11, 28),
            bs_year=2083,
            bs_month=8,
            bs_day=12,
        )

        mock_now = datetime(2026, 11, 28, 20, 0, 0, tzinfo=dt_timezone.utc)
        with patch('django.utils.timezone.now', return_value=mock_now):
            detail_today = self.client.get(
                reverse('festivals:festival-detail', kwargs={'slug': ktm_today_fest.slug})
            )
            self.assertEqual(detail_today.status_code, status.HTTP_200_OK)
            self.assertEqual(detail_today.data['days_until'], 0)

            detail_past = self.client.get(
                reverse('festivals:festival-detail', kwargs={'slug': ktm_past_fest.slug})
            )
            self.assertEqual(detail_past.status_code, status.HTTP_200_OK)
            self.assertEqual(detail_past.data['days_until'], -1)

            today_res = self.client.get(reverse('festivals:festival-today'))
            self.assertEqual(today_res.status_code, status.HTTP_200_OK)
            today_slugs = [f['slug'] for f in today_res.data]
            self.assertIn('ktm-today', today_slugs)
            self.assertNotIn('ktm-yesterday', today_slugs)

            upcoming_res = self.client.get(reverse('festivals:festival-upcoming'))
            self.assertEqual(upcoming_res.status_code, status.HTTP_200_OK)
            upcoming_slugs = [f['slug'] for f in upcoming_res.data]
            self.assertIn('ktm-today', upcoming_slugs)
            self.assertNotIn('ktm-yesterday', upcoming_slugs)

    # --- PujaItem <-> Product Linking ---

    def test_checklist_exposes_linked_product_only_when_available_and_shop_verified_active(self):
        """
        GET /api/festivals/{slug}/checklist/ returns product, product_name,
        product_price, and shop_name only when the linked product is available
        and belongs to an active, verified shop; otherwise all four are null.
        """
        from apps.marketplace.models import Category, Shop, Product

        seller = User.objects.create_user(
            username='checklist_seller',
            email='checklist_seller@test.com',
            password='Password123!',
            role='seller',
            city='Damak',
        )
        category = Category.objects.create(
            name_en='Puja',
            name_ne='पूजा',
            slug='puja-link-test',
        )
        shop = Shop.objects.create(
            owner=seller,
            name='Damak Samagri',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        product = Product.objects.create(
            shop=shop,
            category=category,
            name_en='Pure Sindoor',
            name_ne='शुद्ध सिन्दूर',
            price='120.00',
            discount_price='95.00',
            stock=15,
            is_available=True,
        )
        self.item1.product = product
        self.item1.save()

        checklist_url = reverse('festivals:festival-checklist', kwargs={'slug': self.today_festival.slug})

        # 1. Public product in active, verified shop -> exposed
        res_ok = self.client.get(checklist_url)
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)
        item_data = res_ok.data['essential'][0]
        self.assertEqual(item_data['product'], product.id)
        self.assertEqual(item_data['product_name'], 'Pure Sindoor')
        self.assertEqual(item_data['product_name_ne'], 'शुद्ध सिन्दूर')
        self.assertEqual(item_data['product_price'], '95.00')
        self.assertEqual(item_data['shop_name'], 'Damak Samagri')

        # 2. Product becomes unavailable -> all 5 product fields become null
        product.is_available = False
        product.save()
        res_unavail = self.client.get(checklist_url)
        item_unavail = res_unavail.data['essential'][0]
        self.assertIsNone(item_unavail['product'])
        self.assertIsNone(item_unavail['product_name'])
        self.assertIsNone(item_unavail['product_name_ne'])
        self.assertIsNone(item_unavail['product_price'])
        self.assertIsNone(item_unavail['shop_name'])

        # 3. Restore product, unverify shop -> all 5 product fields become null
        product.is_available = True
        product.save()
        shop.is_verified = False
        shop.save()
        res_unverified = self.client.get(checklist_url)
        item_unverified = res_unverified.data['essential'][0]
        self.assertIsNone(item_unverified['product'])
        self.assertIsNone(item_unverified['product_name'])
        self.assertIsNone(item_unverified['product_name_ne'])
        self.assertIsNone(item_unverified['product_price'])
        self.assertIsNone(item_unverified['shop_name'])

        # 4. Verify shop but deactivate it -> all 5 product fields become null
        shop.is_verified = True
        shop.is_active = False
        shop.save()
        res_inactive = self.client.get(checklist_url)
        item_inactive = res_inactive.data['essential'][0]
        self.assertIsNone(item_inactive['product'])
        self.assertIsNone(item_inactive['product_name'])
        self.assertIsNone(item_inactive['product_name_ne'])
        self.assertIsNone(item_inactive['product_price'])
        self.assertIsNone(item_inactive['shop_name'])
