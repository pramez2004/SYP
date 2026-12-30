from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone as dt_timezone
from io import StringIO
from itertools import chain, product, repeat
from uuid import uuid4
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import connection, transaction
from django.db.models.deletion import ProtectedError
from django.test import TransactionTestCase
from django.test.utils import CaptureQueriesContext
from django.urls import resolve, reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle

from apps.authentication.session_tokens import issue_pair
from apps.festivals.management.commands import seed_data
from apps.festivals.models import (
    LIFE_RITUAL_CATEGORY_LABELS,
    TRADITION_LABELS,
    Festival,
    LifeRitual,
    LifeRitualItem,
    LifeRitualStep,
    PujaItem,
    RitualStep,
        TrackedCelebration,
)
from apps.marketplace.models import Product, Shop
from apps.pandits.models import PanditBooking, PanditProfile

from .test_package_review import import_package, reviewed_package, stop_tracking

User = get_user_model()


class FestivalPublicationTests(APITestCase):
    def publish(self, *args):
        out = StringIO()
        call_command('seed_data', *args, stdout=out, stderr=out)
        return out.getvalue()

    def snapshot(self):
        return {
            model: list(model.objects.order_by('pk').values())
            for model in (Festival, RitualStep, PujaItem, TrackedCelebration, PanditBooking)
        }

    def link_history(self, festival):
        customer = User.objects.create_user(username='planner', email='planner@example.test', role='customer')
        priest = User.objects.create_user(username='guide', email='guide@example.test', role='pandit')
        pandit = PanditProfile.objects.create(user=priest, display_name='Guide', city='Dharan')
        target = festival.date_start - timedelta(days=2)
        booking = PanditBooking.objects.create(
            customer=customer, pandit=pandit, festival=festival, preferred_date_ad=target,
            preferred_date_bs='original BS label', confirmed_date_ad=target, city='Dharan',
            address='Test venue', status='completed', quoted_fee=2500,
        )
        seller = User.objects.create_user(username='vendor', email='vendor@example.test', role='seller')
        shop = Shop.objects.create(owner=seller, name='Test shop', city='Dharan')
        product = Product.objects.create(shop=shop, name_en='Flowers', price=150, stock=20)
        festival.puja_items.update(product=product)
        TrackedCelebration.objects.create(
            user=customer, festival=festival, target_date_ad=target, target_date_bs='preserve verbatim',
            pandit_booking_id=booking.pk, planned_items=[{'product_id': product.pk, 'quantity': 2}],
            final_check_done=True,
        )

    def test_legacy_combined_occurrence_survives_with_every_link(self):
        legacy = Festival.objects.create(
            slug='udhauli-yomari-punhi', name_en='Udhauli / Yomari', name_ne='उधौली / योमरी',
            tradition='kirat', date_start=date(2026, 12, 24), bs_year=2083, bs_month=9, bs_day=9,
        )
        RitualStep.objects.create(festival=legacy, order=1, title_en='Offering', title_ne='अर्पण')
        PujaItem.objects.create(festival=legacy, name_en='Flowers', name_ne='फूल', quantity='2')
        self.link_history(legacy)
        before = self.snapshot()
        self.publish()
        after = self.snapshot()
        for model, rows in before.items():
            self.assertEqual(after[model][:len(rows)], rows, model.__name__)
        self.assertEqual(Festival.objects.count(), 37)

    def test_existing_date_conflict_precedes_any_writes(self):
        Festival.objects.create(
            slug='festival-of-ridvan', name_en='Festival of Ridván', name_ne='रिजवान पर्व',
            tradition='bahai', date_start=date(2026, 4, 21), bs_year=2083, bs_month=1, bs_day=8,
        )
        before = self.snapshot()
        with CaptureQueriesContext(connection) as queries, self.assertRaisesRegex(CommandError, 'festival-of-ridvan'):
            self.publish()
        self.assertFalse(any(q['sql'].startswith(('INSERT', 'UPDATE', 'DELETE')) for q in queries))
        self.assertEqual(self.snapshot(), before)

    def test_fresh_then_repeat_preserves_custom_children_and_annual_editions(self):
        self.publish()
        self.assertEqual((Festival.objects.count(), RitualStep.objects.count(), PujaItem.objects.count()),
                         (36, 117, 146))
        current = Festival.objects.get(slug='christmas-day')
        previous = Festival.objects.create(
            slug='christmas-day-ad-2025', name_en=current.name_en, name_ne=current.name_ne,
            tradition=current.tradition, date_start=date(2025, 12, 25), bs_year=2082, bs_month=9, bs_day=10,
        )
        self.link_history(current)
        current.ritual_steps.filter(order=2).update(title_en='Local service')
        current.puja_items.update(quantity='Local amount')
        current.description_en = 'Reviewed local description'
        current.save()
        before = self.snapshot()
        with CaptureQueriesContext(connection) as queries:
            self.publish()
        self.assertFalse(any(q['sql'].startswith(('INSERT', 'UPDATE', 'DELETE')) for q in queries))
        self.assertEqual(self.snapshot(), before)
        for row in (previous, current):
            response = self.client.get(reverse('festivals:festival-calendar-range'), {
                'from': row.date_start.isoformat(), 'through': row.date_start.isoformat(),
                'tradition': 'christianity',
            })
            self.assertEqual(response.status_code, 200)
            self.assertEqual([(item['id'], item['slug'], len(item)) for item in response.data],
                             [(row.pk, row.slug, 21)])

    def test_existing_identity_and_stale_end_conflicts(self):
        self.publish()
        row = Festival.objects.filter(slug='janai-purnima')
        original = row.values().get()
        for changes in (
            {'name_en': 'Changed'}, {'name_ne': 'अर्को'}, {'tradition': 'kirat'},
            {'bs_day': 13}, {'date_end': date(2026, 8, 29)},
            {'bs_end_year': 2083, 'bs_end_month': 5, 'bs_end_day': 13},
        ):
            with self.subTest(fields=changes):
                row.update(**changes)
                before = self.snapshot()
                with self.assertRaisesRegex(CommandError, 'janai-purnima'):
                    self.publish()
                self.assertEqual(self.snapshot(), before)
                row.update(**{key: original[key] for key in changes})

    def test_invalid_catalogue_fails_before_any_publication(self):
        original = seed_data.FESTIVAL_SEEDS[0]
        for changes in (
            {'slug': ''}, {'slug': 'tracked'}, {'slug': 'renamed'}, {'name_ne': ' '}, {'name_en': ''},
            {'tradition': 'unknown'}, {'date_start': '2026-02-30'}, {'date_start': None},
            {'bs_year': 1999}, {'bs_day': True}, {'bs_month': 13}, {'bs_day': 0},
            {'bs_day': 32}, {'bs_day': 11}, {'bs_end_year': 2083},
            {'date_end': date(2026, 8, 29)},
            {'bs_end_year': 2083, 'bs_end_month': 5, 'bs_end_day': 13},
            {'date_end': date(2026, 8, 27), 'bs_end_year': 2083, 'bs_end_month': 5, 'bs_end_day': 13},
            {'date_end': date(2026, 8, 29), 'bs_end_year': 2083, 'bs_end_month': 5, 'bs_end_day': 11},
            {'date_end': date(2026, 8, 29), 'bs_end_year': 2083, 'bs_end_month': 5, 'bs_end_day': 14},
            {'items': original['items'] * 2}, {'rituals': []}, {'id': 42},
        ):
            with self.subTest(changes=changes), patch.dict(original, changes), self.assertRaises(CommandError):
                self.publish()
        with patch.dict(original), self.assertRaisesRegex(CommandError, 'tradition'):
            del original['tradition']
            self.publish()
        with patch.object(seed_data, 'FESTIVAL_SEEDS', [original, original]):
            with self.assertRaisesRegex(CommandError, 'duplicate slug'):
                self.publish()
        alias = dict(original, slug='another-name')
        with patch.object(seed_data, 'FESTIVAL_SEEDS', [original, alias]):
            with self.assertRaisesRegex(CommandError, 'duplicate occurrence'):
                self.publish()
        self.assertFalse(Festival.objects.exists())

    def test_late_failure_rolls_back_parents_and_children(self):
        save = PujaItem.save

        def fail_at_end(item, *args, **kwargs):
            if item.festival.slug == 'festival-of-ridvan':
                self.assertGreater(RitualStep.objects.count(), 100)
                self.assertGreater(PujaItem.objects.count(), 100)
                raise RuntimeError('late failure')
            return save(item, *args, **kwargs)

        with patch.object(PujaItem, 'save', fail_at_end):
            with self.assertRaisesRegex(RuntimeError, 'late failure'):
                self.publish()
        for model in (Festival, RitualStep, PujaItem):
            self.assertFalse(model.objects.exists())

    def install_previous_copy(self):
        self.publish()
        maghe = Festival.objects.get(slug='maghe-sankranti')
        naw_ruz = Festival.objects.get(slug='naw-ruz')
        self.link_history(naw_ruz)
        maghe.description_en = seed_data.PREVIOUS_MAGHE
        maghe.save()
        step = naw_ruz.ritual_steps.get(order=1)
        RitualStep.objects.filter(pk=step.pk).update(
            image='rituals/local.png', **dict(zip(seed_data.STEP_FIELDS, seed_data.PREVIOUS_NAW_RUZ))
        )
        return maghe, step

    def test_only_explicit_corrections_touch_reviewed_text_and_never_recreate_rows(self):
        maghe, step = self.install_previous_copy()
        before = self.snapshot()
        self.publish()
        self.assertEqual(self.snapshot(), before)
        self.assertIn('corrected 2', self.publish('--corrections-only'))
        maghe.refresh_from_db()
        step.refresh_from_db()
        self.assertIn('first day of Magh', maghe.description_en)
        self.assertNotIn('solstice', maghe.description_en)
        self.assertIn('sunrise to sunset', step.description_en)
        self.assertIn('सूर्योदयदेखि सूर्यास्तसम्म', step.description_ne)
        self.assertNotIn('Sunrise', step.title_en)
        self.assertNotIn('सूर्योदय', step.title_ne)
        after = self.snapshot()
        for model, rows in before.items():
            for old, new in zip(rows, after[model], strict=True):
                changes = {key for key in old if old[key] != new[key]}
                if model == Festival and old['id'] == maghe.pk:
                    self.assertLessEqual(changes, {'description_en', 'updated_at'})
                elif model == RitualStep and old['id'] == step.pk:
                    self.assertEqual(changes, set(seed_data.STEP_FIELDS))
                else:
                    self.assertFalse(changes)
        self.assertIn('corrected 0', self.publish('--corrections-only'))
        self.assertEqual(self.snapshot(), after)

    def test_corrections_reject_partial_custom_copy_and_missing_step_before_writes(self):
        self.publish('--corrections-only')
        self.assertFalse(Festival.objects.exists())
        _, step = self.install_previous_copy()
        RitualStep.objects.filter(pk=step.pk).update(description_ne='स्थानीय विवरण')
        for reason in ('local wording', 'missing'):
            before = self.snapshot()
            with self.assertRaisesRegex(CommandError, reason):
                self.publish('--corrections-only')
            self.assertEqual(self.snapshot(), before)
            if reason == 'local wording':
                step.delete()

    def test_corrections_rollback_if_step_save_fails(self):
        self.install_previous_copy()
        before = self.snapshot()
        with patch.object(RitualStep, 'save', side_effect=RuntimeError('late correction')):
            with self.assertRaisesRegex(RuntimeError, 'late correction'):
                self.publish('--corrections-only')
        self.assertEqual(self.snapshot(), before)


class FestivalPublicationTransactionTests(TransactionTestCase):
    def test_transaction_rollback_and_postgres_contention_then_retry(self):
        def publish():
            call_command('seed_data', stdout=StringIO())

        def contender():
            try:
                with connection.cursor() as cursor:
                    cursor.execute("SET lock_timeout = '3s'")
                publish()
            finally:
                connection.close()

        with transaction.atomic():
            publish()
            self.assertEqual(Festival.objects.count(), 36)
            if connection.vendor == 'postgresql':
                with ThreadPoolExecutor(max_workers=1) as pool:
                    with self.assertRaisesRegex(CommandError, 'already running'):
                        pool.submit(contender).result(timeout=10)
            transaction.set_rollback(True)
        self.assertFalse(Festival.objects.exists())
        publish()
        self.assertEqual(Festival.objects.count(), 36)
        self.assertEqual(PujaItem.objects.count(), 146)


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


class FestivalCalendarRangeTests(APITestCase):
    url = '/api/festivals/calendar/range/'
    day = date(2026, 12, 24)

    def festival(self, slug, start, end=None, **fields):
        return Festival(
            slug=slug, name_en=slug, name_ne='चाड', date_start=start, date_end=end,
            bs_year=2083, bs_month=9, bs_day=9, **fields,
        )

    def read(self, first, last, **params):
        response = self.client.get(self.url, {'from': first, 'through': last, **params})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertIsInstance(response.json(), list)
        return response.json()

    def test_router_preserves_slug_detail_search_calendar_and_tracking(self):
        self.festival('calendar-range', self.day).save()
        self.assertEqual(reverse('festivals:festival-calendar-range'), self.url)
        self.assertEqual(resolve(self.url).func.actions['get'], 'calendar_range')
        detail = reverse('festivals:festival-detail', kwargs={'slug': 'calendar-range'})
        self.assertEqual(detail, '/api/festivals/calendar-range/')
        for path in (detail, detail[:-1] + '.json'):
            self.assertEqual(resolve(path).url_name, 'festival-detail')
            self.assertEqual(self.client.get(path).data['slug'], 'calendar-range')
        self.assertEqual(resolve('/api/festivals/tracked/').url_name, 'tracked-celebration-list-create')
        self.assertEqual(resolve('/api/festivals/calendar/').url_name, 'festival-calendar')
        listing = self.client.get('/api/festivals/', {'search': 'calendar', 'tradition': 'hinduism'})
        self.assertEqual([row['slug'] for row in listing.data['results']], ['calendar-range'])
        query = {'from': self.day, 'through': self.day}
        for path in (self.url, self.url[:-1] + '.json'):
            self.assertEqual(self.client.get(path, query).json()[0]['slug'], 'calendar-range')
        self.assertEqual(self.read(self.day, self.day, format='json')[0]['slug'], 'calendar-range')
        self.assertEqual(self.client.get(self.url, {**query, 'format': 'unknown'}).status_code, 404)

    def test_legacy_start_filters_miss_previous_month_and_year(self):
        self.festival('month', date(2027, 4, 21), date(2027, 5, 2)).save()
        self.festival('year', date(2026, 12, 30), date(2027, 1, 2)).save()
        for month, slug in [(5, 'month'), (1, 'year')]:
            first = date(2027, month, 1)
            legacy = self.client.get('/api/festivals/calendar/', {'year': 2027, 'month': month})
            self.assertEqual(legacy.json(), [])
            self.assertEqual([row['slug'] for row in self.read(first, first)], [slug])
        year = self.client.get('/api/festivals/calendar/', {'year': 2027})
        self.assertEqual([row['slug'] for row in year.json()], ['month'])

    def test_bs_month_and_year_carry_in_using_stored_ad_dates(self):
        # Mangsir → Poush 2083 and Chaitra 2083 → Baisakh 2084.
        for first in (date(2026, 12, 16), date(2027, 4, 14)):
            with self.subTest(first=first):
                self.festival(str(first), first - timedelta(days=1), first + timedelta(days=1)).save()
                rows = self.read(first, first + timedelta(days=6))
                self.assertEqual([row['slug'] for row in rows], [str(first)])

    def test_inclusive_grid_edges_ties_and_repeat_order(self):
        first, last = date(2026, 12, 13), date(2027, 1, 16)
        one = timedelta(days=1)
        Festival.objects.bulk_create([
            self.festival('last', last, last + one),
            self.festival('first', first),
            self.festival('same', first, first),
            self.festival('earlier', date(2026, 11, 30), date(2026, 12, 18)),
            self.festival('spanning', first - one, last + one),
            self.festival('ends-on-first', first - one, first),
            self.festival('contained', first + one, last - one),
            self.festival('before', first - 2 * one, first - one),
            self.festival('point-before', first - one),
            self.festival('after', last + one),
        ])
        for _ in range(2):
            rows = self.read(first, last)
            self.assertEqual([row['slug'] for row in rows], [
                'earlier', 'spanning', 'ends-on-first', 'first', 'same', 'contained', 'last',
            ])
            self.assertEqual(len({row['id'] for row in rows}), len(rows))

    def test_legal_extremes_leap_day_and_empty_ranges(self):
        for value in ('1900-01-01', '2000-02-29', '2024-02-29', '2100-12-31'):
            self.assertEqual(self.read(value, value), [])
        self.festival('leap', date(2024, 2, 29)).save()
        self.assertEqual(self.read('2024-02-29', '2024-02-29')[0]['slug'], 'leap')
        self.assertEqual(self.read('2024-02-29', '2024-02-29', tradition='kirat'), [])

    def test_invalid_boundary_values_are_never_normalized_or_echoed(self):
        for field in ('from', 'through'):
            for invalid in (
                '', '2026-02-29', '2026-02-30', '2026-13-01', '2026-00-10', '2026-2-3',
                '2026-12-24T00:00:00Z', '20261224', '2026-W52-4', '२०२६-१२-२४', '2100-02-29',
                ' 2026-12-24', '2026-12-24\n', '2026-12-24\x00', '9' * 4096,
            ):
                with self.subTest(field=field, invalid=invalid[:24]):
                    params = {'from': self.day, 'through': self.day, field: invalid}
                    with self.assertNumQueries(0):
                        response = self.client.get(self.url, params)
                    self.assertEqual(response.status_code, 400)
                    self.assertEqual(response.json(), {
                        'field': field, 'code': 'invalid_date', 'detail': 'Use a valid YYYY-MM-DD date.',
                    })

    def test_ambiguous_missing_unsupported_and_excessive_queries(self):
        valid = 'from=2026-12-13&through=2027-01-23'
        cases = [
            ('', 'from', 'missing'),
            ('through=2027-01-23', 'from', 'missing'),
            ('from=2026-12-13', 'through', 'missing'),
            ('from=1899-12-31&through=1900-01-01', 'from', 'unsupported_year'),
            ('from=2100-12-31&through=2101-01-01', 'through', 'unsupported_year'),
            ('from=2026-12-14&through=2026-12-13', 'through', 'reversed_range'),
            ('from=2026-12-13&through=2027-01-24', 'through', 'range_too_long'),
            (valid + '&from=2026-12-13', 'from', 'repeated'),
            (valid + '&through=', 'through', 'repeated'),
            (valid + '&tradition=kirat&tradition=bon', 'tradition', 'repeated'),
            (valid + '&format=json&format=json', 'format', 'repeated'),
        ]
        for raw in ('', '++', 'untrusted', '+' * 16 + 'kirat', 'x' * 4096):
            cases.append((valid + '&tradition=' + raw, 'tradition', 'invalid_tradition'))
        for key in (
            'year', 'month', 'page', 'ordering', 'search', 'global_search',
            'is_featured', 'is_national_holiday', 'untrusted',
        ):
            cases.append((valid + '&' + key + '=1', 'query', 'unknown_parameter'))
        for query, field, code in cases:
            with self.subTest(query=query[:100]), self.assertNumQueries(0):
                response = self.client.get(self.url + '?' + query)
                self.assertEqual(response.status_code, 400)
                error = response.json()
                self.assertEqual(set(error), {'field', 'code', 'detail'})
                self.assertEqual((error['field'], error['code']), (field, code))
                self.assertNotIn('untrusted', error['detail'])
                self.assertLess(len(response.content), 200)

    def test_tradition_applies_to_points_and_carry_in(self):
        for key in TRADITION_LABELS:
            self.festival(key, self.day, tradition=key).save()
            self.festival(key + '-span', self.day - timedelta(days=1), self.day, tradition=key).save()
        self.assertEqual(len(self.read(self.day, self.day)), 2 * len(TRADITION_LABELS))
        for key in TRADITION_LABELS:
            with self.subTest(key=key), self.assertNumQueries(1):
                rows = self.read(self.day, self.day, tradition=f' {key.upper()} ')
                self.assertEqual([row['slug'] for row in rows], [key + '-span', key])

    def test_summary_contract_and_one_kathmandu_date_for_entire_response(self):
        span = self.festival(
            'span', self.day, self.day + timedelta(days=2), tradition='kirat',
            image='festivals/sample.png', is_featured=True, is_national_holiday=True,
            bs_end_year=2083, bs_end_month=9, bs_end_day=11,
        )
        span.save()
        tomorrow = self.day + timedelta(days=1)
        self.festival('point', tomorrow).save()
        midnight = datetime(2026, 12, 24, 18, 15, tzinfo=dt_timezone.utc)
        with patch('django.utils.timezone.now', return_value=midnight - timedelta(seconds=1)):
            self.assertEqual([r['days_until'] for r in self.read(tomorrow, tomorrow)], [0, 1])
        with patch('django.utils.timezone.now', return_value=midnight), patch(
            'django.utils.timezone.localdate', wraps=timezone.localdate,
        ) as clock:
            ongoing, point = self.read(tomorrow, tomorrow)
            clock.assert_called_once()
        self.assertEqual(ongoing, {
            'id': span.pk, 'slug': 'span', 'name_en': 'span', 'name_ne': 'चाड', 'tradition': 'kirat',
            'tradition_label_en': 'Kirat', 'tradition_label_ne': 'किरात',
            'date_start': '2026-12-24', 'date_end': '2026-12-26',
            'bs_year': 2083, 'bs_month': 9, 'bs_day': 9,
            'bs_end_year': 2083, 'bs_end_month': 9, 'bs_end_day': 11,
            'date_ad': '2026-12-24 – 2026-12-26',
            'date_bs': {'en': '2083 Poush 9 – 2083 Poush 11', 'ne': '२०८३ पुष ९ – २०८३ पुष ११'},
            'image': 'http://testserver/media/festivals/sample.png',
            'is_national_holiday': True, 'is_featured': True, 'days_until': -1,
        })
        self.assertEqual(point['days_until'], 0)
        for field in ('date_end', 'bs_end_year', 'bs_end_month', 'bs_end_day', 'image'):
            self.assertIsNone(point[field])

    def test_public_and_authenticated_reads_only(self):
        self.festival('public', self.day).save()
        before = list(Festival.objects.values())
        params = {'from': self.day, 'through': self.day}
        self.assertEqual(self.client.head(self.url, params).status_code, 200)
        self.assertEqual(set(self.client.options(self.url)['Allow'].split(', ')), {'GET', 'HEAD', 'OPTIONS'})
        self.assertEqual(self.client.get(self.url, params, HTTP_AUTHORIZATION='Bearer invalid').status_code, 401)
        for role in [None, *User.Role.values]:
            with self.subTest(role=role):
                if role:
                    user = User.objects.create_user(username=role, email=f'{role}@example.invalid', role=role)
                    self.client.credentials(HTTP_AUTHORIZATION='Bearer ' + issue_pair(user)['access'])
                # One festival SELECT, plus the account revision check for supplied tokens.
                with self.assertNumQueries(2 if role else 1):
                    self.assertEqual([row['slug'] for row in self.read(self.day, self.day)], ['public'])
                for method in ('post', 'put', 'patch', 'delete'):
                    response = getattr(self.client, method)(self.url, {'slug': 'edited'}, format='json')
                    self.assertEqual(response.status_code, 405)
        self.assertEqual(list(Festival.objects.values()), before)

    def test_existing_throttles_are_applied(self):
        params = {'from': self.day, 'through': self.day}
        with patch.object(AnonRateThrottle, 'allow_request', return_value=False), patch.object(
            AnonRateThrottle, 'wait', return_value=1,
        ):
            self.assertEqual(self.client.get(self.url, params).status_code, 429)
        self.client.force_authenticate(User.objects.create_user(username='reader', email='reader@example.invalid'))
        with patch.object(UserRateThrottle, 'allow_request', return_value=False), patch.object(
            UserRateThrottle, 'wait', return_value=1,
        ):
            self.assertEqual(self.client.get(self.url, params).status_code, 429)

    def test_malformed_legacy_rows_fail_closed_without_repairs(self):
        self.festival('valid', self.day).save()
        bad = self.festival('bad', self.day, self.day - timedelta(days=1))
        bad.save()
        for changes in ({}, {'date_end': None, 'bs_month': 13}):
            if changes:
                Festival.objects.filter(pk=bad.pk).update(**changes)
            before = Festival.objects.values().get(pk=bad.pk)
            with self.assertLogs('apps.festivals.views', level='ERROR'):
                response = self.client.get(self.url, {'from': self.day, 'through': self.day})
            self.assertEqual(response.status_code, 500)
            self.assertEqual(response.json(), {
                'code': 'calendar_data_unavailable', 'detail': 'Complete calendar data unavailable.',
            })
            self.assertEqual(Festival.objects.values().get(pk=bad.pk), before)

    def test_capacity_is_checked_before_serialization_in_one_bounded_query(self):
        Festival.objects.bulk_create([self.festival(f'point-{n}', self.day) for n in range(256)])
        with self.assertNumQueries(1):
            rows = self.read(self.day, self.day)
        self.assertEqual([row['slug'] for row in rows], [f'point-{n}' for n in range(256)])
        self.festival('extra', self.day, tradition='bon').save()
        with patch('apps.festivals.views.FestivalListSerializer') as serializer, self.assertNumQueries(1) as sql:
            response = self.client.get(self.url, {'from': self.day, 'through': self.day})
            serializer.assert_not_called()
        self.assertIn('LIMIT 257', sql[0]['sql'])
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()['code'], 'result_limit_exceeded')
        self.assertEqual(set(response.json()), {'code', 'detail'})
        self.assertEqual(len(self.read(self.day, self.day, tradition='hinduism')), 256)

    def test_6480_overlaps_against_enumerated_day_sets(self):
        # Nine distinct tradition partitions keep each HTTP request below the cap.
        traditions = iter(TRADITION_LABELS)
        cases = included = earlier = 0
        for first in (date(2026, 12, 13), date(2024, 2, 29), date(2027, 1, 1)):
            for lengths in ((None, 1), (2, 7), (42, 80)):
                key = next(traditions)
                events = []
                days_by_slug = {}
                for offset in range(-70, 50):
                    start = first + timedelta(days=offset)
                    for length in lengths:
                        slug = f'{key}-{offset}-{length}'
                        days = {start + timedelta(days=n) for n in range(length or 1)}
                        days_by_slug[slug] = days
                        events.append(self.festival(slug, start, max(days) if length else None, tradition=key))
                Festival.objects.bulk_create(events)
                for width in (1, 35, 42):
                    window = {first + timedelta(days=n) for n in range(width)}
                    expected = [slug for slug, days in days_by_slug.items() if window & days]
                    rows = self.read(first, max(window), tradition=key)
                    self.assertCountEqual([row['slug'] for row in rows], expected)
                    cases += len(events)
                    included += len(rows)
                    earlier += sum(row['date_start'] < first.isoformat() for row in rows)
        self.assertEqual((cases, included, earlier), (6480, 2466, 1062))


class LifeRitualAPITests(APITestCase):
    def setUp(self):
        self.admin_user = User.objects.create_user(
            username='admin_ritual',
            email='admin_ritual@test.com',
            password='Password123!',
            role='admin',
        )
        self.customer_user = User.objects.create_user(
            username='cust_ritual',
            email='cust_ritual@test.com',
            password='Password123!',
            role='customer',
        )
        self.seller_user = User.objects.create_user(
            username='sell_ritual',
            email='sell_ritual@test.com',
            password='Password123!',
            role='seller',
        )

        from apps.marketplace.models import Category, Product, Shop

        self.mkt_category = Category.objects.create(
            name_en='Puja Samagri',
            name_ne='पूजा सामग्री',
            slug='puja-ritual-test',
        )
        self.verified_shop = Shop.objects.create(
            owner=self.seller_user,
            name='Damak Rituals Store',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        self.product_doro = Product.objects.create(
            shop=self.verified_shop,
            category=self.mkt_category,
            name_en='Sacred Thread (Doro)',
            name_ne='रक्षा डोरो',
            price='45.00',
            stock=20,
            is_available=True,
        )

        self.nwaran = LifeRitual.objects.create(
            slug='test-nwaran',
            name_en='Nwaran (Naming)',
            name_ne='न्वारन',
            category='sanskar',
            tradition='hinduism',
            timing_note_en='9th or 11th day after birth',
            timing_note_ne='९ औं वा ११ औं दिन',
            description_en='Naming and purification ritual for newborn.',
            description_ne='नवजात शिशुको नामकरण संस्कार।',
            needs_pandit=True,
            is_featured=True,
        )
        LifeRitualStep.objects.create(
            ritual=self.nwaran,
            order=1,
            title_en='Purification Bath',
            title_ne='शुद्धि स्नान',
        )
        self.nwaran_essential = LifeRitualItem.objects.create(
            ritual=self.nwaran,
            name_en='Yellow Sacred Thread',
            name_ne='पहेँलो रक्षा डोरो',
            quantity='2 rolls',
            is_essential=True,
            product=self.product_doro,
        )
        self.nwaran_optional = LifeRitualItem.objects.create(
            ritual=self.nwaran,
            name_en='Fresh Flowers',
            name_ne='ताजा फूल',
            quantity='1 bundle',
            is_essential=False,
        )

        self.daily = LifeRitual.objects.create(
            slug='test-daily-sagun',
            name_en='Daily Puja & Sagun',
            name_ne='दैनिक पूजा र सगुन',
            category='daily_sagun',
            tradition='buddhism',
            timing_note_en='Every morning',
            timing_note_ne='हरेक बिहान',
            needs_pandit=False,
            is_featured=False,
        )

    def test_public_list_filters_and_invalid_params(self):
        url = reverse('rituals:ritual-list')

        res_all = self.client.get(url)
        self.assertEqual(res_all.status_code, status.HTTP_200_OK)
        self.assertEqual(len(res_all.data['results']), 2)

        # ?category=
        res_cat = self.client.get(f'{url}?category=sanskar')
        self.assertEqual(res_cat.status_code, status.HTTP_200_OK)
        self.assertEqual([r['slug'] for r in res_cat.data['results']], ['test-nwaran'])

        # ?tradition=
        res_trad = self.client.get(f'{url}?tradition=buddhism')
        self.assertEqual(res_trad.status_code, status.HTTP_200_OK)
        self.assertEqual([r['slug'] for r in res_trad.data['results']], ['test-daily-sagun'])

        # ?needs_pandit=
        res_pandit = self.client.get(f'{url}?needs_pandit=false')
        self.assertEqual(res_pandit.status_code, status.HTTP_200_OK)
        self.assertEqual([r['slug'] for r in res_pandit.data['results']], ['test-daily-sagun'])

        # ?search=
        res_search = self.client.get(f'{url}?search=Nwaran')
        self.assertEqual(res_search.status_code, status.HTTP_200_OK)
        self.assertEqual([r['slug'] for r in res_search.data['results']], ['test-nwaran'])

        # Invalid ?category= and ?tradition= return 400
        self.assertEqual(
            self.client.get(f'{url}?category=bad_cat').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.get(f'{url}?tradition=bad_trad').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_detail_checklist_and_product_masking(self):
        detail_url = reverse('rituals:ritual-detail', kwargs={'slug': self.nwaran.slug})
        detail_res = self.client.get(detail_url)
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_res.data['category_label_en'], LIFE_RITUAL_CATEGORY_LABELS['sanskar'][0])
        self.assertEqual(detail_res.data['tradition_label_ne'], 'हिन्दु')
        self.assertEqual(len(detail_res.data['steps']), 1)
        self.assertEqual(len(detail_res.data['items']), 2)

        checklist_url = reverse('rituals:ritual-checklist', kwargs={'slug': self.nwaran.slug})
        checklist_res = self.client.get(checklist_url)
        self.assertEqual(checklist_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(checklist_res.data['essential']), 1)
        self.assertEqual(len(checklist_res.data['optional']), 1)
        self.assertEqual(checklist_res.data['essential'][0]['product'], self.product_doro.id)
        self.assertEqual(checklist_res.data['essential'][0]['product_name'], 'Sacred Thread (Doro)')
        self.assertEqual(checklist_res.data['essential'][0]['product_name_ne'], 'रक्षा डोरो')
        self.assertEqual(checklist_res.data['essential'][0]['shop_name'], 'Damak Rituals Store')

        # Unverify shop -> product fields masked to None
        self.verified_shop.is_verified = False
        self.verified_shop.save()
        masked_res = self.client.get(checklist_url)
        self.assertIsNone(masked_res.data['essential'][0]['product'])
        self.assertIsNone(masked_res.data['essential'][0]['product_name'])
        self.assertIsNone(masked_res.data['essential'][0]['product_price'])
        self.assertIsNone(masked_res.data['essential'][0]['shop_name'])

    def test_admin_crud_rbac_for_rituals_steps_and_items(self):
        ritual_list_url = reverse('rituals:ritual-list')
        step_list_url = reverse('ritual-step-list')
        item_list_url = reverse('ritual-item-list')

        payload = {
            'slug': 'admin-ritual',
            'name_en': 'Admin Ritual',
            'name_ne': 'प्रशासक पूजा',
            'category': 'deity',
            'tradition': 'hinduism',
            'needs_pandit': True,
        }

        # Anonymous -> 401
        self.assertEqual(
            self.client.post(ritual_list_url, payload, format='json').status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        # Customer -> 403
        self.client.force_authenticate(user=self.customer_user)
        self.assertEqual(
            self.client.post(ritual_list_url, payload, format='json').status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(
                step_list_url,
                {'ritual': self.nwaran.id, 'order': 2, 'title_en': 'Step 2', 'title_ne': 'चरण २'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Admin -> CRUD across ritual, step, item
        self.client.force_authenticate(user=self.admin_user)
        create_res = self.client.post(ritual_list_url, payload, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        ritual_id = create_res.data['id']

        step_res = self.client.post(
            step_list_url,
            {'ritual': ritual_id, 'order': 1, 'title_en': 'Light Lamp', 'title_ne': 'बत्ती बाल्ने'},
            format='json',
        )
        self.assertEqual(step_res.status_code, status.HTTP_201_CREATED)

        item_res = self.client.post(
            item_list_url,
            {'ritual': ritual_id, 'name_en': 'Incense', 'name_ne': 'धूप', 'quantity': '1 pack', 'is_essential': True},
            format='json',
        )
        self.assertEqual(item_res.status_code, status.HTTP_201_CREATED)

        # Query ?ritual=slug filter
        filtered_steps = self.client.get(f'{step_list_url}?ritual=admin-ritual')
        self.assertEqual(filtered_steps.status_code, status.HTTP_200_OK)
        self.assertEqual(len(filtered_steps.data['results']), 1)

        del_res = self.client.delete(reverse('rituals:ritual-detail', kwargs={'slug': 'admin-ritual'}))
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)

    def test_seed_rituals_creates_14_rituals_and_is_idempotent(self):
        LifeRitual.objects.all().delete()
        call_command('seed_rituals', stdout=StringIO())
        first_count = LifeRitual.objects.count()
        self.assertEqual(first_count, 14)

        step_count_1 = LifeRitualStep.objects.count()
        item_count_1 = LifeRitualItem.objects.count()
        self.assertGreaterEqual(step_count_1, 56)
        self.assertGreaterEqual(item_count_1, 60)

        call_command('seed_rituals', stdout=StringIO())
        self.assertEqual(LifeRitual.objects.count(), 14)
        self.assertEqual(LifeRitualStep.objects.count(), step_count_1)
        self.assertEqual(LifeRitualItem.objects.count(), item_count_1)


class TrackedCelebrationAPITests(APITestCase):
    def setUp(self):
        self.user_a = User.objects.create_user(
            username='tracker_a',
            email='tracker_a@test.com',
            password='Password123!',
            role='customer',
            city='Damak',
        )
        self.user_b = User.objects.create_user(
            username='tracker_b',
            email='tracker_b@test.com',
            password='Password123!',
            role='customer',
            city='Birtamod',
        )
        self.seller = User.objects.create_user(
            username='tracker_seller',
            email='tracker_seller@test.com',
            password='Password123!',
            role='seller',
            city='Damak',
        )

        from apps.marketplace.models import Category, Product, Shop

        self.cat = Category.objects.create(
            name_en='Puja Kits',
            name_ne='पूजा सेट',
            slug='tracked-puja-kits',
        )
        self.shop = Shop.objects.create(
            owner=self.seller,
            name='Damak Celebration Store',
            city='Damak',
            is_verified=True,
            is_active=True,
        )
        self.unverified_shop = Shop.objects.create(
            owner=self.seller,
            name='Unverified Stall',
            city='Damak',
            is_verified=False,
            is_active=True,
        )
        self.prod_kalash = Product.objects.create(
            shop=self.shop,
            category=self.cat,
            name_en='Brass Kalash',
            name_ne='पित्तलको कलश',
            price='450.00',
            stock=10,
            is_available=True,
        )
        self.prod_sagun = Product.objects.create(
            shop=self.shop,
            category=self.cat,
            name_en='Dry Fruits Sagun Pack',
            name_ne='सगुन ड्राइ फ्रुट्स प्याक',
            price='250.00',
            stock=25,
            is_available=True,
        )
        self.prod_oos = Product.objects.create(
            shop=self.shop,
            category=self.cat,
            name_en='Seasonal Prasad Box',
            name_ne='प्रसाद बक्स',
            price='180.00',
            stock=0,
            is_available=True,
        )
        self.prod_unverified = Product.objects.create(
            shop=self.unverified_shop,
            category=self.cat,
            name_en='Hidden Product',
            name_ne='गोप्य सामग्री',
            price='100.00',
            stock=5,
            is_available=True,
        )

        self.fest_19 = Festival.objects.create(
            name_en='Sakela Udhauli',
            name_ne='साकेला उधौली',
            slug='sakela-udhauli-track',
            tradition='kirat',
            date_start=date(2026, 12, 24),
            bs_year=2083,
            bs_month=9,
            bs_day=9,
        )
        self.fest_soon = Festival.objects.create(
            name_en='Yomari Punhi',
            name_ne='योमरी पुन्हि',
            slug='yomari-punhi-track',
            tradition='hinduism',
            date_start=date(2026, 12, 10),
            bs_year=2083,
            bs_month=8,
            bs_day=24,
        )
        self.fest_past = Festival.objects.create(
            name_en='Laxmi Puja',
            name_ne='लक्ष्मी पूजा',
            slug='laxmi-puja-track',
            tradition='hinduism',
            date_start=date(2026, 11, 20),
            bs_year=2083,
            bs_month=8,
            bs_day=4,
        )

    def test_tracked_celebration_crud_upsert_ordering_and_owner_isolation(self):
        list_url = reverse('festivals:tracked-celebration-list-create')

        # Unauthenticated -> 401
        self.assertEqual(self.client.get(list_url).status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(user=self.user_a)

        # Create tracked festival -> auto-populates target_date_ad and target_date_bs
        res1 = self.client.post(
            list_url,
            {
                'festival': self.fest_19.id,
                'guest_count': 20,
                'space_size': 'courtyard',
                'tier': 'standard',
                'city': 'Damak',
            },
            format='json',
        )
        self.assertEqual(res1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res1.data['target_date_ad'], '2026-12-24')
        self.assertEqual(res1.data['target_date_bs'], '2083 Poush 9')
        self.assertEqual(res1.data['title_en'], 'Sakela Udhauli')
        self.assertEqual(res1.data['guest_count'], 20)
        self.assertEqual(len(res1.data['milestones']), 4)

        # Upsert same festival -> 200 OK, updates existing row rather than duplicating
        res_upsert = self.client.post(
            list_url,
            {'festival': self.fest_19.id, 'guest_count': 30, 'tier': 'grand'},
            format='json',
        )
        self.assertEqual(res_upsert.status_code, status.HTTP_200_OK)
        self.assertEqual(res_upsert.data['id'], res1.data['id'])
        self.assertEqual(res_upsert.data['guest_count'], 30)
        self.assertEqual(res_upsert.data['tier'], 'grand')
        self.assertEqual(TrackedCelebration.objects.filter(user=self.user_a).count(), 1)

        # Create sooner and past tracked celebrations to verify list ordering
        self.client.post(
            list_url,
            {'festival': self.fest_past.id, 'guest_count': 6},
            format='json',
        )
        self.client.post(
            list_url,
            {'festival': self.fest_soon.id, 'guest_count': 10},
            format='json',
        )
        self.client.post(
            list_url,
            {
                'custom_title': 'Griha Pravesh Muhurat',
                'target_date_ad': '2026-12-18',
                'guest_count': 15,
            },
            format='json',
        )

        # Mock Nepal time to 2026-12-05 15:00 NPT (09:15 UTC)
        fixed_now = datetime(2026, 12, 5, 9, 15, 0, tzinfo=dt_timezone.utc)
        with patch('django.utils.timezone.now', return_value=fixed_now):
            list_res = self.client.get(list_url)
            self.assertEqual(list_res.status_code, status.HTTP_200_OK)
            titles = [row['title_en'] for row in list_res.data]
            # Upcoming soonest first (Dec 10, Dec 18, Dec 24), then past (Nov 20)
            self.assertEqual(
                titles,
                ['Yomari Punhi', 'Griha Pravesh Muhurat', 'Sakela Udhauli', 'Laxmi Puja'],
            )

        # Owner isolation for user_b -> empty list & 404 on detail / cart action
        self.client.force_authenticate(user=self.user_b)
        self.assertEqual(self.client.get(list_url).data, [])
        detail_url = reverse(
            'festivals:tracked-celebration-detail', kwargs={'pk': res1.data['id']}
        )
        cart_url = reverse(
            'festivals:tracked-celebration-add-package-to-cart',
            kwargs={'pk': res1.data['id']},
        )
        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(detail_url, {'guest_count': 99}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(detail_url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.post(cart_url).status_code, status.HTTP_404_NOT_FOUND)

        # Owner PATCH and DELETE
        self.client.force_authenticate(user=self.user_a)
        patch_res = self.client.patch(
            detail_url,
            {'guest_count': 25, 'pandit_booking_id': 7},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['guest_count'], 25)
        self.assertIsNone(patch_res.data['pandit_booking_id'])
        self.assertIsNone(TrackedCelebration.objects.get(pk=res1.data['id']).pandit_booking_id)

        current = TrackedCelebration.objects.get(pk=res1.data['id'])
        del_res = self.client.delete(stop_tracking(current, patch_res.data['readiness_version']))
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_404_NOT_FOUND)

    def test_dynamic_asia_kathmandu_days_remaining_ticks_down_19_to_18(self):
        self.client.force_authenticate(user=self.user_a)
        list_url = reverse('festivals:tracked-celebration-list-create')
        create_res = self.client.post(
            list_url,
            {'festival': self.fest_19.id, 'guest_count': 12},
            format='json',
        )
        detail_url = reverse(
            'festivals:tracked-celebration-detail', kwargs={'pk': create_res.data['id']}
        )

        # 2026-12-05 NPT -> target 2026-12-24 is 19 days remaining
        day_today_utc = datetime(2026, 12, 5, 9, 15, 0, tzinfo=dt_timezone.utc)  # 2026-12-05 15:00 NPT
        day_tomorrow_utc = datetime(2026, 12, 5, 19, 0, 0, tzinfo=dt_timezone.utc)  # 2026-12-06 00:45 NPT
        event_day_utc = datetime(2026, 12, 24, 6, 0, 0, tzinfo=dt_timezone.utc)  # 2026-12-24 11:45 NPT

        with patch('django.utils.timezone.now', return_value=day_today_utc):
            res_today = self.client.get(detail_url)
            self.assertEqual(res_today.data['days_remaining'], 19)
            self.assertFalse(res_today.data['is_today'])

        with patch('django.utils.timezone.now', return_value=day_tomorrow_utc):
            res_tomorrow = self.client.get(detail_url)
            self.assertEqual(res_tomorrow.data['days_remaining'], 18)
            self.assertFalse(res_tomorrow.data['is_today'])

        with patch('django.utils.timezone.now', return_value=event_day_utc):
            res_event = self.client.get(detail_url)
            self.assertEqual(res_event.data['days_remaining'], 0)
            self.assertTrue(res_event.data['is_today'])

    def test_add_package_to_cart_inserts_exact_quantities_and_skips_unavailable(self):
        from apps.orders.models import CartItem

        self.client.force_authenticate(user=self.user_a)
        celebration = TrackedCelebration.objects.create(
            user=self.user_a,
            festival=self.fest_19,
            guest_count=25,
            space_size='full_home',
            tier='standard',
            planned_items=[
                {
                    'product_id': self.prod_kalash.id,
                    'name': 'Brass Kalash',
                    'scaling_type': 'fixed_sacred',
                    'quantity': 1,
                    'unit_price': 450.0,
                    'line_total': 450.0,
                },
                {
                    'product_id': self.prod_sagun.id,
                    'name': 'Dry Fruits Sagun Pack',
                    'scaling_type': 'consumable_food',
                    'quantity': 4,
                    'unit_price': 250.0,
                    'line_total': 1000.0,
                },
                {
                    'product_id': self.prod_oos.id,
                    'name': 'Seasonal Prasad Box',
                    'scaling_type': 'consumable_food',
                    'quantity': 3,
                },
                {
                    'product_id': self.prod_unverified.id,
                    'name': 'Hidden Product',
                    'scaling_type': 'consumable_food',
                    'quantity': 2,
                },
            ],
        )

        body, _ = reviewed_package(self, celebration)
        res = import_package(self.client, celebration, body)
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['added_count'], 2)
        self.assertEqual(res.data['total_units_added'], 5)
        self.assertEqual(len(res.data['skipped_items']), 2)
        self.assertEqual(res.data['cart']['item_count'], 2)
        self.assertEqual(res.data['cart']['cart_total'], '1450.00')

        kalash_cart = CartItem.objects.get(user=self.user_a, product=self.prod_kalash)
        sagun_cart = CartItem.objects.get(user=self.user_a, product=self.prod_sagun)
        self.assertEqual(kalash_cart.quantity, 1)
        self.assertEqual(sagun_cart.quantity, 4)

    @patch('django.utils.timezone.now', return_value=datetime(2026, 12, 22, 18, 15, tzinfo=dt_timezone.utc))
    def test_toggling_priest_arranged_and_final_check_done_reaches_100_readiness(self, _now):
        self.client.force_authenticate(user=self.user_a)
        list_url = reverse('festivals:tracked-celebration-list-create')
        create_res = self.client.post(
            list_url,
            {
                'festival': self.fest_19.id,
                'guest_count': 12,
                'planned_items': [
                    {
                        'product_id': self.prod_kalash.id,
                        'name': 'Brass Kalash',
                        'quantity': 1,
                    }
                ],
            },
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_res.data['readiness_percent'], 25)
        self.assertFalse(create_res.data['priest_arranged'])
        self.assertFalse(create_res.data['final_check_done'])

        detail_url = reverse(
            'festivals:tracked-celebration-detail',
            kwargs={'pk': create_res.data['id']},
        )
        res_step2 = self.client.patch(
            detail_url,
            {'priest_arranged': True},
            format='json',
        )
        self.assertEqual(res_step2.status_code, status.HTTP_200_OK)
        self.assertEqual(res_step2.data['readiness_percent'], 50)

        res_step3 = self.client.patch(
            detail_url,
            {'supplies_state': 'ready', 'readiness_version': res_step2.data['readiness_version']},
            format='json',
        )
        self.assertEqual(res_step3.status_code, status.HTTP_200_OK)
        self.assertEqual(res_step3.data['readiness_percent'], 75)
        self.assertFalse(res_step3.data['final_check_done'])

        res_step4 = self.client.patch(
            detail_url,
            {'final_check_done': True},
            format='json',
        )
        self.assertEqual(res_step4.status_code, status.HTTP_200_OK)
        self.assertTrue(res_step4.data['priest_arranged'])
        self.assertTrue(res_step4.data['final_check_done'])
        self.assertEqual(res_step4.data['readiness_percent'], 100)
        self.assertTrue(all(m['completed'] for m in res_step4.data['milestones']))

    def _prepared_supplies_celebration_url(self):
        self.client.force_authenticate(user=self.user_a)
        celebration = TrackedCelebration.objects.create(
            user=self.user_a,
            festival=self.fest_19,
            planned_items=[{'product_id': self.prod_kalash.pk, 'quantity': 1}],
            priest_arranged=True,
            is_package_ordered=True,
            supplies_state='ready',
        )
        return reverse('festivals:tracked-celebration-detail', kwargs={'pk': celebration.pk})

    def test_final_check_deadline_changes_without_completing_at_kathmandu_midnight(self):
        detail_url = self._prepared_supplies_celebration_url()
        list_url = reverse('festivals:tracked-celebration-list-create')
        cases = (
            (datetime(2026, 12, 17, 12), 7, 'upcoming'),
            (datetime(2026, 12, 22, 18, 14, 59), 2, 'upcoming'),
            (datetime(2026, 12, 22, 18, 15), 1, 'due_now'),
            (datetime(2026, 12, 24, 12), 0, 'due_now'),
            (datetime(2026, 12, 25, 12), -1, 'overdue'),
            (datetime(2027, 12, 24, 12), -365, 'overdue'),
        )
        for instant, days, expected_status in cases:
            now = instant.replace(tzinfo=dt_timezone.utc)
            with self.subTest(now=now), patch('django.utils.timezone.now', return_value=now):
                self.assertEqual(timezone.localdate(), self.fest_19.date_start - timedelta(days=days))
                with CaptureQueriesContext(connection) as queries:
                    detail = self.client.get(detail_url)
                    listing = self.client.get(list_url)
                for query in queries:
                    self.assertNotRegex(query['sql'], r'(?i)^\s*(INSERT|UPDATE|DELETE)\b')
                self.assertEqual(detail.status_code, status.HTTP_200_OK)
                self.assertEqual(listing.status_code, status.HTTP_200_OK)
                self.assertEqual(listing.data, [detail.data])
                self.assertEqual(detail.data['days_remaining'], days)
                self.assertFalse(detail.data['final_check_done'])
                stored = TrackedCelebration.objects.get(pk=detail.data['id'])
                self.assertFalse(stored.final_check_done)
                self.assertEqual(
                    stored.get_milestones_and_readiness(),
                    (detail.data['milestones'], detail.data['readiness_percent']),
                )
                self.assertEqual(detail.data['readiness_percent'], 75)
                final = next(m for m in detail.data['milestones'] if m['key'] == 'final_fresh_check')
                self.assertFalse(final['completed'])
                self.assertEqual(final['status'], expected_status)

    @patch('django.utils.timezone.now', return_value=datetime(2026, 12, 25, 12, tzinfo=dt_timezone.utc))
    def test_overdue_final_check_is_reversible_and_independent_of_package_order(self, _now):
        detail_url = self._prepared_supplies_celebration_url()
        # Repeat confirmation and reversal, including ignored legacy purchase writes.
        for changes, confirmed, readiness in (
            ({'final_check_done': True}, True, 100),
            ({'final_check_done': True}, True, 100),
            ({'is_package_ordered': False}, True, 100),
            ({'is_package_ordered': True}, True, 100),
            ({'final_check_done': False}, False, 75),
            ({'final_check_done': False}, False, 75),
            ({'is_package_ordered': False}, False, 75),
            ({'is_package_ordered': True}, False, 75),
        ):
            with self.subTest(changes=changes, confirmed=confirmed):
                with CaptureQueriesContext(connection) as queries:
                    response = self.client.patch(detail_url, changes, format='json')
                for query in queries:
                    sql = query['sql'].lstrip()
                    if sql.upper().startswith(('INSERT', 'UPDATE', 'DELETE')):
                        self.assertTrue(sql.startswith(f'UPDATE "{TrackedCelebration._meta.db_table}" '))
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                data = response.data
                stored = TrackedCelebration.objects.get(pk=data['id'])
                self.assertIs(stored.final_check_done, confirmed)
                self.assertTrue(stored.is_package_ordered)
                self.assertFalse(data['is_package_ordered'])
                self.assertIs(data['final_check_done'], confirmed)
                self.assertEqual(data['readiness_percent'], readiness)
                self.assertEqual(stored.get_milestones_and_readiness(), (data['milestones'], readiness))
                final = next(m for m in data['milestones'] if m['key'] == 'final_fresh_check')
                self.assertIs(final['completed'], confirmed)
                self.assertEqual(final['status'], 'completed' if confirmed else 'overdue')

    def _new_custom_plan(self, **values):
        self.client.force_authenticate(user=self.user_a)
        return TrackedCelebration.objects.create(
            user=self.user_a, custom_title='Family celebration', target_date_ad=date(2026, 12, 24),
            **values,
        )

    def _plan_response(self, plan, **changes):
        url = reverse('festivals:tracked-celebration-detail', args=[plan.pk])
        return self.client.patch(url, changes, format='json') if changes else self.client.get(url)

    def _ceremony_booking(self, *, customer=None, booking_type='ceremony', status='confirmed', **values):
        username = str(uuid4())
        priest = User.objects.create_user(username=username, email=f'{username}@example.test', role='pandit')
        pandit = PanditProfile.objects.create(user=priest, display_name='Ceremony guide')
        start = datetime(2026, 12, 24, 6, tzinfo=dt_timezone.utc)
        accepted = status in {'consulted', 'confirmed', 'completed', 'cancelled'}
        confirmed = status in {'confirmed', 'completed', 'cancelled'}
        return PanditBooking.objects.create(
            **{
                'customer': customer or self.user_a, 'pandit': pandit, 'city': 'Damak',
                'preferred_date_ad': date(2026, 12, 24), 'quoted_fee': 2500,
                'request_key': uuid4(), 'request_fingerprint': 'synthetic',
                'scheduled_start_at': start, 'scheduled_end_at': start + timedelta(hours=1),
                'accepted_at': start - timedelta(days=3) if accepted else None,
                'hold_expires_at': start - timedelta(days=1) if accepted else None,
                'customer_confirmed_at': start - timedelta(days=2) if confirmed else None,
                'service_declared_at': start + timedelta(hours=2) if status == 'completed' else None,
                'completed_at': start + timedelta(hours=3) if status == 'completed' else None,
                'booking_type': booking_type, 'status': status,
                **values,
            },
        )

    def test_readiness_permutations_for_unsaved_valid_and_invalid_historical_plans(self):
        day = date(2026, 12, 24)
        plans = {
            'unsaved': TrackedCelebration(target_date_ad=day, custom_title='Gathering'),
            'unsaved_with_id': TrackedCelebration(pk=777777, target_date_ad=day, custom_title='Gathering'),
            'saved': self._new_custom_plan(),
            'saved_incomplete': TrackedCelebration.objects.create(user=self.user_a, target_date_ad=day),
        }
        for kind, lead, supplies, final in product(
            plans, ('pending', 'ready', 'not_required'), ('pending', 'ready', 'not_required'), (False, True),
        ):
            with self.subTest(kind=kind, lead=lead, supplies=supplies, final=final):
                plan = plans[kind]
                plan.priest_arranged = lead == 'ready'
                plan.ceremony_lead_not_required = lead == 'not_required'
                plan.supplies_state = supplies
                plan.final_check_done = final
                milestones, score = plan.get_milestones_and_readiness()
                if kind in ('unsaved', 'unsaved_with_id'):
                    completed = 0
                    self.assertTrue(all(row['source'] is None for row in milestones))
                else:
                    completed = sum((kind == 'saved', lead == 'ready', supplies == 'ready', final))
                total = sum((2, lead != 'not_required', supplies != 'not_required'))
                self.assertEqual(sum(row['completed'] for row in milestones), completed)
                self.assertEqual(sum(row['applicable'] for row in milestones), total)
                self.assertEqual(score, round(100 * completed / total))
                self.assertEqual(score == 100, completed == total)

    def test_historical_claims_can_be_resolved_without_changing_raw_fields(self):
        plan = self._new_custom_plan(
            is_package_ordered=True, pandit_booking_id=271, priest_arranged=True, final_check_done=True,
        )
        old = self._plan_response(plan)
        self.assertIn('private', old.headers['Cache-Control'])
        self.assertEqual((old.data['readiness_percent'], old.data['supplies_state']), (75, 'review_required'))
        self.assertIsNone(old.data['pandit_booking_id'])
        self.assertFalse(old.data['is_package_ordered'])
        self.assertEqual(old.data['milestones'][1]['review_reason'], 'legacy_booking_unverified')
        self.assertEqual(old.data['milestones'][2]['review_reason'], 'legacy_purchase_unverified')
        resolved = self._plan_response(
            plan, supplies_state='ready', ceremony_booking_id=None, readiness_version=1,
            is_package_ordered=False, pandit_booking_id=999, readiness_percent=2, completed_steps=1,
        )
        self.assertEqual(resolved.status_code, 200, resolved.data)
        self.assertEqual(resolved.data['readiness_percent'], 100)
        self.assertIsNone(resolved.data['milestones'][1]['review_reason'])
        self.assertIsNone(resolved.data['milestones'][2]['review_reason'])
        plan.refresh_from_db()
        self.assertEqual((plan.is_package_ordered, plan.pandit_booking_id), (True, 271))

    def test_applicability_and_reversal_have_a_separate_denominator_and_urgency(self):
        plan = self._new_custom_plan(priest_arranged=True)
        excluded = self._plan_response(plan, readiness_version=1, ceremony_lead_not_required=True)
        self.assertEqual(excluded.status_code, 200, excluded.data)
        self.assertEqual((excluded.data['readiness_percent'], excluded.data['applicable_steps']), (33, 3))
        self.assertFalse(excluded.data['priest_arranged'])
        self.assertIsNone(excluded.data['milestones'][1]['urgency'])
        self.assertFalse(excluded.data['milestones'][1]['completed'])
        invalid = self._plan_response(plan, readiness_version=2, priest_arranged=True)
        self.assertEqual(invalid.status_code, 400, invalid.data)
        both = self._plan_response(plan, readiness_version=2, supplies_state='not_required')
        self.assertEqual((both.data['readiness_percent'], both.data['applicable_steps']), (50, 2))
        final = self._plan_response(plan, readiness_version=3, final_check_done=True)
        self.assertEqual((final.data['readiness_percent'], final.data['completed_steps']), (100, 2))
        reopened = self._plan_response(plan, readiness_version=4, supplies_state='pending', ceremony_lead_not_required=False)
        self.assertEqual(reopened.status_code, 200, reopened.data)
        self.assertEqual((reopened.data['readiness_percent'], reopened.data['applicable_steps']), (25, 4))
        self.assertTrue(reopened.data['milestones'][3]['review_required'])

    def test_equivalent_items_preserve_evidence_then_scope_change_fences_replays(self):
        plan = self._new_custom_plan(
            planned_items=[{'product_id': self.prod_kalash.pk, 'quantity': 2}],
            priest_arranged=True, supplies_state='ready', final_check_done=True,
        )
        same = self._plan_response(
            plan, readiness_version=1, notes='New notes',
            planned_items=[{'product_id': self.prod_kalash.pk, 'quantity': 1, 'unit_price': '50'}] * 2,
        )
        self.assertEqual(same.data['readiness_percent'], 100)
        denied = self._plan_response(plan, readiness_version=2, tier='grand', final_check_done=True)
        self.assertEqual((denied.status_code, denied.data['code']), (409, 'preparation_scope_changed'))
        stale_edit = self._plan_response(plan, tier='grand')
        self.assertEqual((stale_edit.status_code, stale_edit.data['code']), (409, 'readiness_version_required'))
        changed = self._plan_response(plan, readiness_version=2, tier='grand')
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual(changed.data['readiness_percent'], 50)
        self.assertTrue(changed.data['priest_arranged'])
        self.assertTrue(changed.data['milestones'][3]['review_required'])
        self.assertEqual(changed.data['supplies_state'], 'review_required')
        cleared = self._plan_response(plan, final_check_done=False)
        self.assertTrue(cleared.data['milestones'][3]['review_required'])
        for old_version in (None, 2):
            fields = {'readiness_version': old_version} if old_version is not None else {}
            stale = self._plan_response(plan, final_check_done=True, **fields)
            self.assertEqual(stale.status_code, 409, stale.data)
        reconfirmed = self._plan_response(plan, readiness_version=3, final_check_done=True, supplies_state='ready')
        self.assertEqual(reconfirmed.data['readiness_percent'], 100)
        undo = self._plan_response(plan, readiness_version=4, final_check_done=False)
        self.assertEqual(undo.data['readiness_percent'], 75)
        self.assertEqual(self._plan_response(plan, final_check_done=True).status_code, 409)

    def test_occurrence_change_reopens_lead_and_stale_unversioned_confirmation_cannot_restore_it(self):
        plan = self._new_custom_plan(priest_arranged=True, final_check_done=True, supplies_state='ready')
        changed = self._plan_response(plan, readiness_version=1, target_date_ad='2026-12-25', priest_arranged=False)
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertFalse(changed.data['priest_arranged'])
        self.assertEqual(changed.data['milestones'][1]['review_reason'], 'scope_changed')
        self.assertEqual(self._plan_response(plan, priest_arranged=False).status_code, 200)
        self.assertEqual(self._plan_response(plan, priest_arranged=True).status_code, 409)
        fresh = self._plan_response(plan, readiness_version=2, priest_arranged=True)
        self.assertTrue(fresh.data['priest_arranged'])
        self.assertFalse(fresh.data['milestones'][1]['review_required'])
        self.assertEqual(self._plan_response(plan, priest_arranged=True).status_code, 409)

    @patch('django.utils.timezone.now', return_value=datetime(2026, 12, 22, 12, tzinfo=dt_timezone.utc))
    def test_canonical_booking_states_and_cancellation_preserve_independent_evidence(self, _now):
        for status_name, completion in (
            ('requested', False), ('consulted', False), ('confirmed', True),
            ('completed', True), ('cancelled', False), ('declined', False),
        ):
            with self.subTest(booking=status_name):
                plan = self._new_custom_plan()
                booking = self._ceremony_booking(status=status_name)
                linked = self._plan_response(plan, readiness_version=1, ceremony_booking_id=booking.pk)
                self.assertEqual(linked.status_code, 200, linked.data)
                self.assertEqual(linked.data['milestones'][1]['completed'], completion)
                if status_name != 'confirmed':
                    continue
                competing_plan = self._new_custom_plan()
                conflict = self._plan_response(competing_plan, readiness_version=1, ceremony_booking_id=booking.pk)
                self.assertEqual((conflict.status_code, conflict.data['code']), (409, 'ceremony_booking_already_linked'))
                manual = self._plan_response(plan, priest_arranged=True)
                self.assertEqual(manual.data['milestones'][1]['source'], 'manual')
                PanditBooking.objects.filter(pk=booking.pk).update(status='cancelled')
                cancelled = self._plan_response(plan)
                self.assertEqual(cancelled.data['ceremony_booking_state'], 'cancelled')
                self.assertTrue(cancelled.data['milestones'][1]['completed'])
                reverted = self._plan_response(plan, priest_arranged=False)
                self.assertFalse(reverted.data['milestones'][1]['completed'])
                self.assertEqual(reverted.data['ceremony_booking_id'], booking.pk)

    def test_booking_links_reject_wrong_owner_consultation_and_incompatible_occurrence(self):
        plan = self._new_custom_plan()
        fixtures = (
            self._ceremony_booking(customer=self.user_b),
            self._ceremony_booking(booking_type='consultation'),
            self._ceremony_booking(festival=self.fest_19),
        )
        for booking_id in (10**9, *(booking.pk for booking in fixtures)):
            response = self._plan_response(plan, readiness_version=1, ceremony_booking_id=booking_id)
            self.assertEqual(response.status_code, 400, response.data)
        self.assertIsNone(self._plan_response(plan).data['ceremony_booking_id'])

    def test_package_cap_top_up_and_clear_do_not_change_preparation(self):
        from apps.orders.models import CartItem, Order

        plan = self._new_custom_plan(planned_items=[
            {'product_id': self.prod_kalash.pk, 'quantity': 6},
            {'product_id': self.prod_kalash.pk, 'quantity': 6},
        ])
        CartItem.objects.create(user=self.user_a, product=self.prod_kalash, quantity=3)
        body, lines = reviewed_package(self, plan)
        self.assertEqual([line['requested_quantity'] for line in lines], [12])
        result = import_package(self.client, plan, body)
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual((result.data['outcome'], result.data['total_units_added']), ('partial', 7))
        line = result.data['lines'][0]
        self.assertEqual((line['requested_quantity'], line['covered_quantity'], line['shortfall_quantity']), (12, 10, 2))
        self.assertEqual(line['reason'], 'stock_capped')
        fresh, _ = reviewed_package(self, plan)
        second = import_package(self.client, plan, fresh)
        self.assertEqual(second.data['outcome'], 'none_added')
        self.assertEqual(second.data['cart']['cart_revision'], result.data['cart']['cart_revision'])
        clear = self.client.delete(reverse('orders:cart-clear'))
        self.assertEqual(clear.status_code, 204)
        self.assertFalse(Order.objects.exists())
        plan.refresh_from_db()
        self.assertFalse(plan.is_package_ordered)
        self.assertEqual(self._plan_response(plan).data['readiness_percent'], 25)
        self.assertEqual(plan.readiness_version, 1)

    def test_ambiguous_duplicate_festival_save_requires_exact_plan(self):
        self.client.force_authenticate(user=self.user_a)
        first, second = [
            TrackedCelebration.objects.create(user=self.user_a, festival=self.fest_19)
            for _ in range(2)
        ]
        response = self.client.post(
            reverse('festivals:tracked-celebration-list-create'),
            {'festival': self.fest_19.pk, 'notes': 'Pick the plan'}, format='json',
        )
        self.assertEqual((response.status_code, response.data['code']), (409, 'multiple_saved_plans'))
        self.assertEqual(self._plan_response(first, notes='First').data['notes'], 'First')
        second.refresh_from_db()
        self.assertEqual(second.notes, '')

    def test_untrusted_display_prices_cannot_break_plan_response(self):
        malformed = [{'product_id': self.prod_kalash.pk, 'quantity': 2, 'unit_price': '1e9999999'}]
        plan = self._new_custom_plan(planned_items=malformed)
        self.assertEqual(self._plan_response(plan).data['planned_total_amount'], '0.00')
        result = self._plan_response(
            plan, planned_items=[{**malformed[0], 'unit_price': 'NaN', 'line_total': '-Infinity'}],
        )
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data['planned_total_amount'], '0.00')

    @patch('django.utils.timezone.now', return_value=datetime(2026, 12, 24, 18, 15, tzinfo=dt_timezone.utc))
    def test_kathmandu_deadline_and_list_agree_under_foreign_timezone(self, _now):
        plan = self._new_custom_plan(final_check_done=True)
        with timezone.override(dt_timezone.utc):
            detail = self._plan_response(plan)
            listing = self.client.get(reverse('festivals:tracked-celebration-list-create'))
        self.assertEqual(listing.data, [detail.data])
        self.assertEqual(detail.data['days_remaining'], -1)
        final = detail.data['milestones'][3]
        self.assertEqual((final['completed'], final['status'], final['urgency']), (True, 'completed', 'overdue'))

    @patch('django.utils.timezone.now', return_value=datetime(2026, 12, 24, 12, tzinfo=dt_timezone.utc))
    def test_expired_and_review_held_bookings_do_not_earn_credit(self, _now):
        for booking, state in (
            (self._ceremony_booking(status='requested'), 'expired'),
            (self._ceremony_booking(status='consulted'), 'expired'),
            (self._ceremony_booking(review_required_at=datetime(2026, 12, 23, tzinfo=dt_timezone.utc)),
             'review_required'),
        ):
            with self.subTest(state=state):
                plan = self._new_custom_plan()
                response = self._plan_response(plan, readiness_version=1, ceremony_booking_id=booking.pk)
                self.assertEqual(response.status_code, 200, response.data)
                self.assertEqual(response.data['ceremony_booking_state'], state)
                self.assertFalse(response.data['milestones'][1]['completed'])

    def test_import_full_and_zero_delta_then_rolls_back_on_response_failure(self):
        from apps.orders.models import CartItem

        plan = self._new_custom_plan(planned_items=[{'product_id': self.prod_kalash.pk, 'quantity': 3}])
        body, _ = reviewed_package(self, plan)
        with patch('apps.festivals.views.serialize_cart', side_effect=RuntimeError('synthetic failure')):
            with self.assertRaisesRegex(RuntimeError, 'synthetic failure'):
                import_package(self.client, plan, body)
        self.assertFalse(CartItem.objects.exists())
        response = import_package(self.client, plan, body)
        self.assertEqual((response.data['outcome'], response.data['total_units_added']), ('full', 3))
        fresh, _ = reviewed_package(self, plan)
        repeated = import_package(self.client, plan, fresh)
        self.assertEqual((repeated.data['outcome'], repeated.data['total_units_added']), ('already_sufficient', 0))
        self.assertEqual(repeated.data['cart']['cart_revision'], response.data['cart']['cart_revision'])

    def test_festival_assignment_does_not_create_a_new_duplicate_or_block_exact_legacy_edits(self):
        custom = self._new_custom_plan()
        old, inherited = [
            TrackedCelebration.objects.create(user=self.user_a, festival=self.fest_19)
            for _ in range(2)
        ]
        denied = self._plan_response(custom, festival=self.fest_19.pk, readiness_version=1)
        self.assertEqual((denied.status_code, denied.data['code']), (409, 'festival_already_tracked'))
        custom.refresh_from_db()
        self.assertIsNone(custom.festival_id)
        self.assertEqual(custom.readiness_version, 1)
        renamed = self._plan_response(old, festival=self.fest_19.pk, notes='Exact plan')
        self.assertEqual(renamed.status_code, 200, renamed.data)
        inherited.refresh_from_db()
        self.assertEqual(inherited.notes, '')
        moved = self._plan_response(custom, festival=self.fest_soon.pk, readiness_version=1)
        self.assertEqual(moved.status_code, 200, moved.data)
        self.assertEqual(moved.data['festival'], self.fest_soon.pk)

    def test_catalog_deletion_cannot_detach_confirmed_plan_occurrence(self):
        ritual = LifeRitual.objects.create(slug='tracked-event', name_en='Ceremony')
        plan = self._new_custom_plan(festival=self.fest_19, life_ritual=ritual, supplies_state='ready', final_check_done=True)
        admin = User.objects.create_user(username='planner-admin', email='planner-admin@example.test', role='admin')
        self.client.force_authenticate(user=admin)
        for instance, route in ((self.fest_19, 'festivals:festival-detail'), (ritual, 'rituals:ritual-detail')):
            with self.subTest(route=route):
                with self.assertRaises(ProtectedError):
                    instance.delete()
                response = self.client.delete(reverse(route, args=[instance.slug]))
                self.assertEqual((response.status_code, response.data['code']), (409, 'occasion_has_saved_plans'))
        response = self.client.delete(reverse('festivals:festival-detail', args=[self.fest_soon.slug]))
        self.assertEqual(response.status_code, 204)
        plan.refresh_from_db()
        self.assertEqual((plan.festival_id, plan.life_ritual_id), (self.fest_19.pk, ritual.pk))
        self.assertEqual((plan.supplies_state, plan.final_check_done, plan.readiness_version), ('ready', True, 1))

    def test_versioned_positive_evidence_rejects_legacy_reversals_and_material_changes(self):
        plan = self._new_custom_plan()
        prepared = self._plan_response(plan, readiness_version=1, priest_arranged=True, final_check_done=True)
        self.assertEqual(prepared.status_code, 200, prepared.data)
        for legacy in (
            {'priest_arranged': False}, {'final_check_done': False},
            {'target_date_ad': '2026-12-25'}, {'tier': 'grand'},
        ):
            denied = self._plan_response(plan, **legacy)
            self.assertEqual((denied.status_code, denied.data['code']), (409, 'readiness_version_required'))
        note = self._plan_response(plan, notes='Cosmetic change')
        self.assertEqual(note.status_code, 200, note.data)
        self.assertTrue(note.data['priest_arranged'])
        self.assertTrue(note.data['final_check_done'])
        undone = self._plan_response(plan, readiness_version=3, priest_arranged=False, final_check_done=False)
        self.assertEqual(undone.status_code, 200, undone.data)
        same = self._plan_response(plan, priest_arranged=False, final_check_done=False)
        self.assertEqual(same.status_code, 200, same.data)
        self.assertEqual(same.data['readiness_version'], undone.data['readiness_version'])

    def test_material_occurrence_edit_requires_version_for_canonical_booking_or_explicit_exclusion(self):
        booking = self._ceremony_booking()
        for evidence in ({'ceremony_booking_id': booking.pk}, {'ceremony_lead_not_required': True}):
            with self.subTest(evidence=evidence):
                plan = self._new_custom_plan(**evidence)
                denied = self._plan_response(plan, target_date_ad='2026-12-25')
                self.assertEqual((denied.status_code, denied.data['code']), (409, 'readiness_version_required'))
                accepted = self._plan_response(plan, readiness_version=1, target_date_ad='2026-12-25')
                self.assertEqual(accepted.status_code, 200, accepted.data)
                self.assertTrue(accepted.data['milestones'][1]['review_required'])
                self.assertIsNone(accepted.data['ceremony_booking_id'])

    def test_list_uses_one_observation_across_kathmandu_midnight(self):
        same_day = self._new_custom_plan()
        other_day = self._new_custom_plan()
        TrackedCelebration.objects.filter(pk=other_day.pk).update(target_date_ad=date(2026, 12, 25))
        before = datetime(2026, 12, 24, 18, 14, 59, tzinfo=dt_timezone.utc)
        after = before + timedelta(seconds=1)
        with patch('django.utils.timezone.now', side_effect=chain((before,), repeat(after))):
            response = self.client.get(reverse('festivals:tracked-celebration-list-create'))
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(
            [(row['id'], row['days_remaining'], row['is_today'], row['is_past']) for row in response.data],
            [(same_day.pk, 0, True, False), (other_day.pk, 1, False, False)],
        )
        self.assertEqual(response.data[0]['milestones'][3]['urgency'], 'due_now')

    def test_versioned_reversal_and_same_value_takeover_fence_delayed_legacy_toggles(self):
        for field in ('priest_arranged', 'final_check_done'):
            for value in (False, True):
                with self.subTest(field=field, value=value):
                    plan = self._new_custom_plan(**{field: True})
                    changed = self._plan_response(plan, readiness_version=1, **{field: value})
                    self.assertEqual(changed.status_code, 200, changed.data)
                    self.assertIs(changed.data[field], value)
                    self.assertEqual(changed.data['readiness_version'], 2)
                    repeated = self._plan_response(plan, readiness_version=2, **{field: value})
                    self.assertEqual(repeated.status_code, 200, repeated.data)
                    self.assertEqual(repeated.data['readiness_version'], 2)
                    stale = self._plan_response(plan, **{field: not value})
                    self.assertEqual((stale.status_code, stale.data['code']), (409, 'readiness_version_required'))
                    notes = self._plan_response(plan, notes='Cosmetic')
                    self.assertEqual(notes.status_code, 200, notes.data)
                    self.assertIs(notes.data[field], value)
                    self.assertEqual(notes.data['readiness_version'], 3)
                    if not value:
                        unchanged = self._plan_response(plan, **{field: False})
                        self.assertEqual(unchanged.status_code, 200, unchanged.data)
                        self.assertEqual(unchanged.data['readiness_version'], 3)

    @patch('django.utils.timezone.now', return_value=datetime(2026, 12, 24, 12, tzinfo=dt_timezone.utc))
    def test_list_reads_each_plan_once_and_preserves_both_groups_order(self, _now):
        dates = (26, 22, 24, 21, 22, 26)
        plans = [self._new_custom_plan() for _ in dates]
        for plan, day in zip(plans, dates, strict=True):
            TrackedCelebration.objects.filter(pk=plan.pk).update(target_date_ad=date(2026, 12, day))
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(reverse('festivals:tracked-celebration-list-create'))
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([row['id'] for row in response.data], [plans[i].pk for i in (2, 0, 5, 4, 1, 3)])
        table = TrackedCelebration._meta.db_table
        self.assertEqual(sum(f'FROM "{table}"' in query['sql'] for query in queries), 1)
