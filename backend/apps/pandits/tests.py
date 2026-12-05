from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.festivals.models import LifeRitual
from apps.pandits.models import BookingMessage, PanditBooking, PanditProfile, PanditReview

User = get_user_model()


class PanditMediationBackendTests(APITestCase):
    def setUp(self):
        self.customer = User.objects.create_user(
            username='cust_pandit',
            email='cust_pandit@test.com',
            password='Password123!',
            role=User.Role.CUSTOMER,
            city='Damak',
            phone_number='9842000011',
            address='Chowk-6, Damak',
        )
        self.other_customer = User.objects.create_user(
            username='other_cust',
            email='other_cust@test.com',
            password='Password123!',
            role=User.Role.CUSTOMER,
            city='Itahari',
        )
        self.admin = User.objects.create_user(
            username='admin_pandit',
            email='admin_pandit@test.com',
            password='Password123!',
            role=User.Role.ADMIN,
            is_staff=True,
        )

        self.pandit_user_damak = User.objects.create_user(
            username='pnd_damak',
            email='pnd_damak@test.com',
            password='Password123!',
            role=User.Role.PANDIT,
            city='Damak',
        )
        self.pandit_user_itahari = User.objects.create_user(
            username='pnd_itahari',
            email='pnd_itahari@test.com',
            password='Password123!',
            role=User.Role.PANDIT,
            city='Itahari',
        )
        self.unverified_pandit_user = User.objects.create_user(
            username='pnd_unverified',
            email='pnd_unverified@test.com',
            password='Password123!',
            role=User.Role.PANDIT,
            city='Damak',
        )

        self.nwaran = LifeRitual.objects.create(
            slug='nwaran',
            name_en='Nwaran (Naming Ceremony)',
            name_ne='न्वारन',
            category='birth_childhood',
            tradition='hinduism',
        )
        self.griha_pravesh = LifeRitual.objects.create(
            slug='griha-pravesh',
            name_en='Griha Pravesh',
            name_ne='गृह प्रवेश',
            category='home_property',
            tradition='hinduism',
        )

        self.pandit_damak = PanditProfile.objects.create(
            user=self.pandit_user_damak,
            display_name='Pt. Hari Acharya',
            display_name_ne='पं. हरि आचार्य',
            tradition='hinduism',
            city='Damak',
            address='Ganesh Chowk, Damak',
            service_areas=['Damak', 'Birtamod'],
            latitude=Decimal('26.658600'),
            longitude=Decimal('87.700000'),
            phone='9842610101',
            years_experience=18,
            qualification='Shastri',
            languages=['Nepali', 'Sanskrit'],
            consultation_fee=Decimal('300.00'),
            ceremony_base_fee=Decimal('2500.00'),
            is_verified=True,
            is_available=True,
        )
        self.pandit_damak.specialties.add(self.nwaran, self.griha_pravesh)

        self.pandit_itahari = PanditProfile.objects.create(
            user=self.pandit_user_itahari,
            display_name='Pt. Keshav Ghimire',
            tradition='hinduism',
            city='Itahari',
            service_areas=['Itahari', 'Dharan'],
            latitude=Decimal('26.664600'),
            longitude=Decimal('87.271800'),
            phone='9842610202',
            years_experience=14,
            qualification='Acharya',
            languages=['Nepali', 'Sanskrit'],
            consultation_fee=Decimal('350.00'),
            ceremony_base_fee=Decimal('2800.00'),
            is_verified=True,
            is_available=True,
        )
        self.pandit_itahari.specialties.add(self.griha_pravesh)

        self.unverified_pandit = PanditProfile.objects.create(
            user=self.unverified_pandit_user,
            display_name='Pending Priest',
            tradition='hinduism',
            city='Damak',
            is_verified=False,
            is_available=True,
        )

    def test_public_registration_rejects_pandit_role(self):
        res = self.client.post(
            reverse('authentication:register'),
            {
                'username': 'self_pandit',
                'email': 'self_pandit@test.com',
                'password': 'StrongPassword123!',
                'password2': 'StrongPassword123!',
                'role': 'pandit',
                'city': 'Damak',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(username='self_pandit').exists())

    def test_public_directory_filtering_haversine_and_recommendations(self):
        # Verified-only directory with lat/lng in Damak
        list_res = self.client.get(
            reverse('pandits:pandit-list'),
            {'lat': '26.6590', 'lng': '87.7010'},
        )
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        ids = [row['id'] for row in list_res.data]
        self.assertEqual(ids, [self.pandit_damak.id, self.pandit_itahari.id])
        self.assertNotIn(self.unverified_pandit.id, ids)
        self.assertIsNotNone(list_res.data[0]['distance_km'])
        self.assertLess(list_res.data[0]['distance_km'], 1.0)

        # Filter by ritual_id
        nwaran_res = self.client.get(
            reverse('pandits:pandit-list'),
            {'ritual_id': self.nwaran.id},
        )
        self.assertEqual(nwaran_res.status_code, status.HTTP_200_OK)
        self.assertEqual([row['id'] for row in nwaran_res.data], [self.pandit_damak.id])

        # Recommended endpoint returns concise match_reason with nearest/specialty first
        rec_res = self.client.get(
            reverse('pandits:pandit-recommended'),
            {
                'ritual_id': self.nwaran.id,
                'city': 'Damak',
                'lat': '26.6590',
                'lng': '87.7010',
            },
        )
        self.assertEqual(rec_res.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(rec_res.data), 1)
        top = rec_res.data[0]
        self.assertEqual(top['id'], self.pandit_damak.id)
        self.assertIn('Specialist in', top['match_reason'])
        self.assertIn('Damak', top['match_reason'])

        # Detail includes specialties and reviews
        detail_res = self.client.get(reverse('pandits:pandit-detail', args=[self.pandit_damak.id]))
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(detail_res.data['specialties']), 2)
        self.assertEqual(detail_res.data['reviews'], [])

    def test_booking_mediation_lifecycle_commission_ledger_reviews_and_admin_summary(self):
        future_date = (timezone.localdate() + timedelta(days=5)).isoformat()
        confirmed_date = (timezone.localdate() + timedelta(days=6)).isoformat()

        # 1. Customer creates booking (auto-computes 10% / 90% / 20% over base ceremony fee)
        self.client.force_authenticate(user=self.customer)
        create_res = self.client.post(
            reverse('pandits:booking-list-create'),
            {
                'pandit': self.pandit_damak.id,
                'life_ritual': self.nwaran.id,
                'booking_type': 'ceremony',
                'service_mode': 'home_visit',
                'preferred_date_ad': future_date,
                'preferred_date_bs': '2083-08-25',
                'time_slot': 'morning',
                'notes': 'Baby naming puja at home.',
            },
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        booking_id = create_res.data['id']
        self.assertTrue(create_res.data['booking_code'].startswith('CB-PND-'))
        self.assertEqual(create_res.data['status'], PanditBooking.Status.REQUESTED)
        self.assertEqual(create_res.data['quoted_fee'], '2500.00')
        self.assertEqual(create_res.data['platform_commission_rate'], '10.00')
        self.assertEqual(create_res.data['platform_commission_amount'], '250.00')
        self.assertEqual(create_res.data['pandit_payout_amount'], '2250.00')
        self.assertEqual(create_res.data['advance_amount'], '500.00')

        # Unverified pandit cannot be booked
        bad_book = self.client.post(
            reverse('pandits:booking-list-create'),
            {
                'pandit': self.unverified_pandit.id,
                'booking_type': 'consultation',
                'service_mode': 'online',
                'preferred_date_ad': future_date,
                'time_slot': 'morning',
            },
            format='json',
        )
        self.assertEqual(bad_book.status_code, status.HTTP_400_BAD_REQUEST)

        # 2. Consultation messages + unauthorized user check
        msg1 = self.client.post(
            reverse('pandits:booking-messages', args=[booking_id]),
            {'message': 'Namaste Guruji, please advise auspicious Sait timing.'},
            format='json',
        )
        self.assertEqual(msg1.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(user=self.other_customer)
        self.assertEqual(
            self.client.post(
                reverse('pandits:booking-messages', args=[booking_id]),
                {'message': 'Unauthorized message'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(reverse('pandits:booking-detail', args=[booking_id])).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # 3. Assigned Pandit proposes Sait note & revised fee -> 'consulted', recalculates ledger
        self.client.force_authenticate(user=self.pandit_user_itahari)
        self.assertEqual(
            self.client.post(
                reverse('pandits:booking-propose', args=[booking_id]),
                {'quoted_fee': '3200.00'},
                format='json',
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=self.pandit_user_damak)
        propose_res = self.client.post(
            reverse('pandits:booking-propose', args=[booking_id]),
            {
                'confirmed_date_ad': confirmed_date,
                'confirmed_sait_note': 'Subha Sait 8:15 AM – 9:30 AM',
                'quoted_fee': '3200.00',
                'message': 'Subha Sait confirmed; Dakshina covers full Samagri recitation.',
            },
            format='json',
        )
        self.assertEqual(propose_res.status_code, status.HTTP_200_OK)
        self.assertEqual(propose_res.data['status'], PanditBooking.Status.CONSULTED)
        self.assertEqual(propose_res.data['confirmed_sait_note'], 'Subha Sait 8:15 AM – 9:30 AM')
        self.assertEqual(propose_res.data['quoted_fee'], '3200.00')
        self.assertEqual(propose_res.data['platform_commission_amount'], '320.00')
        self.assertEqual(propose_res.data['pandit_payout_amount'], '2880.00')
        self.assertEqual(propose_res.data['advance_amount'], '640.00')
        self.assertEqual(len(propose_res.data['messages']), 2)

        # Review blocked prior to completion
        self.client.force_authenticate(user=self.customer)
        early_rev = self.client.post(
            reverse('pandits:booking-review', args=[booking_id]),
            {'rating': 5, 'comment': 'Too early'},
            format='json',
        )
        self.assertEqual(early_rev.status_code, status.HTTP_400_BAD_REQUEST)

        # 4. Customer confirms booking with eSewa
        confirm_res = self.client.post(
            reverse('pandits:booking-confirm', args=[booking_id]),
            {'payment_method': 'esewa'},
            format='json',
        )
        self.assertEqual(confirm_res.status_code, status.HTTP_200_OK)
        self.assertEqual(confirm_res.data['status'], PanditBooking.Status.CONFIRMED)
        self.assertEqual(confirm_res.data['payment_method'], 'esewa')

        # 5. Complete booking (by Pandit) -> sets completed_at and is_paid=True
        self.client.force_authenticate(user=self.pandit_user_damak)
        complete_res = self.client.post(reverse('pandits:booking-complete', args=[booking_id]))
        self.assertEqual(complete_res.status_code, status.HTTP_200_OK)
        self.assertEqual(complete_res.data['status'], PanditBooking.Status.COMPLETED)
        self.assertTrue(complete_res.data['is_paid'])
        self.assertIsNotNone(complete_res.data['completed_at'])

        # 6. Post-completion verified review updates Pandit rating
        self.client.force_authenticate(user=self.customer)
        review_res = self.client.post(
            reverse('pandits:booking-review', args=[booking_id]),
            {'rating': 5, 'comment': 'Very peaceful and authentic Nwaran ceremony.'},
            format='json',
        )
        self.assertEqual(review_res.status_code, status.HTTP_201_CREATED)
        self.pandit_damak.refresh_from_db()
        self.assertEqual(self.pandit_damak.average_rating, Decimal('5.00'))
        self.assertEqual(self.pandit_damak.total_reviews, 1)

        # Duplicate review blocked
        dup_rev = self.client.post(
            reverse('pandits:booking-review', args=[booking_id]),
            {'rating': 4},
            format='json',
        )
        self.assertEqual(dup_rev.status_code, status.HTTP_400_BAD_REQUEST)

        # 7. Pandit my-profile earnings & availability toggle
        self.client.force_authenticate(user=self.pandit_user_damak)
        my_prof = self.client.get(reverse('pandits:pandit-my-profile'))
        self.assertEqual(my_prof.status_code, status.HTTP_200_OK)
        self.assertEqual(my_prof.data['earnings_summary']['completed_bookings'], 1)
        self.assertEqual(my_prof.data['earnings_summary']['gross_booking_volume'], '3200.00')
        self.assertEqual(my_prof.data['earnings_summary']['total_payout'], '2880.00')
        self.assertEqual(my_prof.data['earnings_summary']['platform_commission_total'], '320.00')

        toggle_res = self.client.patch(
            reverse('pandits:pandit-my-profile'),
            {'is_available': False},
            format='json',
        )
        self.assertEqual(toggle_res.status_code, status.HTTP_200_OK)
        self.assertFalse(toggle_res.data['is_available'])

        # 8. Admin summary includes accurate pandit_mediation commission block
        self.client.force_authenticate(user=self.admin)
        admin_res = self.client.get(reverse('orders:order-admin-summary'))
        self.assertEqual(admin_res.status_code, status.HTTP_200_OK)
        pm = admin_res.data['pandit_mediation']
        self.assertEqual(pm['total_bookings'], 1)
        self.assertEqual(pm['completed_bookings'], 1)
        self.assertEqual(pm['gross_booking_volume'], '3200.00')
        self.assertEqual(pm['pandit_commission_earned'], '320.00')
        self.assertEqual(pm['total_pandit_payouts'], '2880.00')

    def test_booking_cancel_and_decline_flows(self):
        future_date = (timezone.localdate() + timedelta(days=3)).isoformat()
        self.client.force_authenticate(user=self.customer)
        b1 = self.client.post(
            reverse('pandits:booking-list-create'),
            {
                'pandit': self.pandit_damak.id,
                'booking_type': 'consultation',
                'service_mode': 'online',
                'preferred_date_ad': future_date,
                'time_slot': 'evening',
            },
            format='json',
        )
        self.assertEqual(b1.status_code, status.HTTP_201_CREATED)
        cancel_res = self.client.post(reverse('pandits:booking-cancel', args=[b1.data['id']]))
        self.assertEqual(cancel_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cancel_res.data['status'], PanditBooking.Status.CANCELLED)

        b2 = self.client.post(
            reverse('pandits:booking-list-create'),
            {
                'pandit': self.pandit_itahari.id,
                'booking_type': 'ceremony',
                'service_mode': 'home_visit',
                'preferred_date_ad': future_date,
                'time_slot': 'midday',
            },
            format='json',
        )
        self.assertEqual(b2.status_code, status.HTTP_201_CREATED)
        self.client.force_authenticate(user=self.pandit_user_itahari)
        dec_res = self.client.post(
            reverse('pandits:booking-decline', args=[b2.data['id']]),
            {'reason': 'Already booked for a Vivah ceremony on that date.'},
            format='json',
        )
        self.assertEqual(dec_res.status_code, status.HTTP_200_OK)
        self.assertEqual(dec_res.data['status'], PanditBooking.Status.DECLINED)
        self.assertEqual(BookingMessage.objects.filter(booking_id=b2.data['id']).count(), 1)


class SeedPanditsCommandTests(APITestCase):
    def test_seed_pandits_is_idempotent_with_5_verified_priests(self):
        call_command('seed_rituals')
        call_command('seed_pandits')
        first_count = PanditProfile.objects.filter(is_verified=True).count()
        self.assertEqual(first_count, 5)

        call_command('seed_pandits')
        self.assertEqual(PanditProfile.objects.filter(is_verified=True).count(), 5)
        self.assertEqual(User.objects.filter(role=User.Role.PANDIT).count(), 5)

        damak_pt = PanditProfile.objects.get(user__username='pandit_damak')
        self.assertGreaterEqual(damak_pt.specialties.count(), 5)
        self.assertTrue(PanditProfile.objects.filter(tradition='buddhism').exists())
        self.assertTrue(PanditProfile.objects.filter(tradition='kirat').exists())
