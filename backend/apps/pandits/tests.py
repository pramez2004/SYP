from datetime import datetime, time, timedelta
from decimal import Decimal
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.contrib.admin.models import LogEntry
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.festivals.models import LifeRitual
from apps.pandits.booking_lifecycle import NEPAL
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

        # 1. Customer creates a request and receives the base fee projection.
        self.client.force_authenticate(user=self.customer)
        create_res = self.client.post(
            reverse('pandits:booking-list-create'),
            {
                'pandit': self.pandit_damak.id,
                'life_ritual': self.nwaran.id,
                'booking_type': 'ceremony',
                'service_mode': 'home_visit',
                'preferred_date_ad': future_date,
                'start_time': '08:15',
                'end_time': '09:30',
                'preferred_date_bs': '2083-08-25',
                'time_slot': 'morning',
                'notes': 'Baby naming puja at home.',
            },
            format='json',
            HTTP_IDEMPOTENCY_KEY=str(uuid4()),
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        booking_id = create_res.data['id']
        self.assertTrue(create_res.data['booking_code'].startswith('CB-PND-'))
        self.assertEqual(create_res.data['status'], PanditBooking.Status.REQUESTED)
        self.assertEqual(create_res.data['quoted_fee'], '2500.00')
        self.assertEqual(create_res.data['platform_commission_rate'], '10.00')
        self.assertEqual(create_res.data['platform_commission_amount'], '250.00')
        self.assertEqual(create_res.data['estimated_pandit_entitlement'], '2250.00')
        self.assertIsNone(create_res.data['advance_amount'])
        self.assertIsNone(create_res.data['agreed_service_fee'])

        # Unverified pandit cannot be booked
        bad_book = self.client.post(
            reverse('pandits:booking-list-create'),
            {
                'pandit': self.unverified_pandit.id,
                'booking_type': 'consultation',
                'service_mode': 'online',
                'preferred_date_ad': future_date,
                'start_time': '08:15',
                'end_time': '09:30',
                'time_slot': 'morning',
            },
            format='json',
            HTTP_IDEMPOTENCY_KEY=str(uuid4()),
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
        self.assertEqual(propose_res.data['estimated_pandit_entitlement'], '2880.00')
        self.assertIsNone(propose_res.data['advance_amount'])
        self.assertEqual(propose_res.data['lifecycle_state'], 'accepted')
        self.assertEqual(propose_res.data['confirmed_date_ad'], future_date)
        self.assertEqual(len(propose_res.data['messages']), 2)

        # Review blocked prior to completion
        self.client.force_authenticate(user=self.customer)
        early_rev = self.client.post(
            reverse('pandits:booking-review', args=[booking_id]),
            {'rating': 5, 'comment': 'Too early'},
            format='json',
        )
        self.assertEqual(early_rev.status_code, status.HTTP_400_BAD_REQUEST)

        # Scheduling confirmation cannot consume a payment method or claim.
        confirm_url = reverse('pandits:booking-confirm', args=[booking_id])
        unsupported = self.client.post(confirm_url, {'payment_method': 'esewa', 'is_paid': True}, format='json')
        self.assertEqual(unsupported.status_code, status.HTTP_400_BAD_REQUEST)
        confirm_res = self.client.post(confirm_url, {}, format='json')
        self.assertEqual(confirm_res.status_code, status.HTTP_200_OK)
        self.assertEqual(confirm_res.data['status'], PanditBooking.Status.CONFIRMED)
        self.assertEqual(confirm_res.data['agreed_service_fee'], '3200.00')
        self.assertEqual(confirm_res.data['financial_status'], 'unavailable')

        # Only the Pandit declares after the end, and only the customer acknowledges.
        end_at = datetime.fromisoformat(confirm_res.data['scheduled_end_at'])
        complete_url = reverse('pandits:booking-complete', args=[booking_id])
        acknowledge_url = reverse('pandits:booking-acknowledge', args=[booking_id])
        self.assertEqual(self.client.post(acknowledge_url).status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(self.client.post(complete_url).status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_authenticate(user=self.pandit_user_damak)
        self.assertEqual(self.client.post(complete_url).status_code, status.HTTP_409_CONFLICT)
        with patch('apps.pandits.booking_lifecycle.timezone.now', return_value=end_at):
            declared = self.client.post(complete_url)
            self.assertEqual(declared.status_code, status.HTTP_200_OK)
            self.assertEqual(declared.data['status'], PanditBooking.Status.CONFIRMED)
            self.assertEqual(declared.data['lifecycle_state'], 'awaiting_acknowledgement')
            self.assertEqual(self.client.post(acknowledge_url).status_code, status.HTTP_403_FORBIDDEN)
            self.client.force_authenticate(user=self.customer)
            complete_res = self.client.post(acknowledge_url)
            self.assertEqual(complete_res.status_code, status.HTTP_200_OK)
            self.assertEqual(complete_res.data['status'], PanditBooking.Status.COMPLETED)
            self.assertIsNone(complete_res.data['is_paid'])
            self.assertIsNone(complete_res.data['verified_collections'])
            self.assertIsNone(complete_res.data['actual_payouts'])
            self.assertIsNotNone(complete_res.data['completed_at'])
        self.assertFalse(PanditBooking.objects.get(pk=booking_id).is_paid)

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
        self.assertEqual(my_prof.data['earnings_summary']['completed_booking_value'], '3200.00')
        self.assertEqual(my_prof.data['earnings_summary']['estimated_pandit_entitlement'], '2880.00')
        self.assertEqual(my_prof.data['earnings_summary']['estimated_platform_commission'], '320.00')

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
        self.assertEqual(pm['completed_booking_value'], '3200.00')
        self.assertEqual(pm['estimated_platform_commission'], '320.00')
        self.assertEqual(pm['estimated_pandit_entitlement'], '2880.00')
        self.assertIsNone(pm['verified_collections'])
        self.assertIsNone(pm['actual_payouts'])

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
                'start_time': '08:15',
                'end_time': '09:30',
                'time_slot': 'evening',
            },
            format='json',
            HTTP_IDEMPOTENCY_KEY=str(uuid4()),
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
                'start_time': '08:15',
                'end_time': '09:30',
                'time_slot': 'midday',
            },
            format='json',
            HTTP_IDEMPOTENCY_KEY=str(uuid4()),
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


    def request_appointment(self, *, actor=None, pandit=None, day=None, request_key=None, **changes):
        self.client.force_authenticate(actor or self.customer)
        payload = {
            'pandit': (pandit or self.pandit_damak).pk,
            'preferred_date_ad': (day or (timezone.localdate() + timedelta(days=3))).isoformat(),
            'start_time': '09:00',
            'end_time': '10:30',
            **changes,
        }
        return self.client.post(
            reverse('pandits:booking-list-create'), payload, format='json',
            HTTP_IDEMPOTENCY_KEY=request_key or str(uuid4()),
        )

    def act(self, action, booking_id, actor, data=None):
        self.client.force_authenticate(actor)
        return self.client.post(reverse(f'pandits:booking-{action}', args=[booking_id]), data or {}, format='json')

    def test_discovery_and_history_when_intake_closes(self):
        booking = self.request_appointment()
        pk = booking.data['id']
        self.act('cancel', pk, self.customer)
        profile = self.pandit_damak
        detail = reverse('pandits:pandit-detail', args=[profile.pk])
        history = reverse('pandits:booking-list-create')
        record = reverse('pandits:booking-detail', args=[pk])
        for target, field, value in (
            (profile, 'is_available', False), (profile, 'is_verified', False),
            (self.pandit_user_damak, 'is_active', False),
            (self.pandit_user_damak, 'role', User.Role.CUSTOMER),
        ):
            original = getattr(target, field)
            setattr(target, field, value)
            target.save(update_fields=[field])
            self.client.force_authenticate(self.customer)
            for route in ('pandit-list', 'pandit-recommended'):
                rows = self.client.get(reverse('pandits:' + route)).data
                self.assertNotIn(profile.pk, [row['id'] for row in rows])
            self.assertEqual(self.client.get(detail).status_code, 404)
            self.assertEqual(self.request_appointment().status_code, 400)
            self.assertEqual(self.client.get(record).data['id'], pk)
            self.assertEqual(self.client.get(history, {'group': 'history'}).data[0]['id'], pk)
            self.client.force_authenticate(self.admin)
            self.assertEqual(self.client.get(record).status_code, 200)
            self.client.force_authenticate(self.other_customer)
            self.assertEqual(self.client.get(record).status_code, 403)
            self.assertEqual(self.client.get(history).data, [])
            setattr(target, field, original)
            target.save(update_fields=[field])

    def test_unanswered_request_expires_at_nepal_start_for_both_parties(self):
        key = str(uuid4())
        day = timezone.localdate() + timedelta(days=3)
        args = dict(request_key=key, day=day, start_time='00:00', end_time='00:30')
        pk = self.request_appointment(**args).data['id']
        start = datetime.combine(day, time.min, tzinfo=NEPAL)
        listing = reverse('pandits:booking-list-create')
        detail = reverse('pandits:booking-detail', args=[pk])
        for delta in (timedelta(microseconds=-1), timedelta(), timedelta(days=1)):
            expired = delta >= timedelta()
            with timezone.override('America/New_York'), patch('django.utils.timezone.now', return_value=start + delta):
                for actor in (self.customer, self.pandit_user_damak):
                    self.client.force_authenticate(actor)
                    for group, included in (('history', expired), ('active', not expired)):
                        rows = self.client.get(listing, {'group': group}).data
                        self.assertEqual([row['id'] for row in rows], [pk] if included else [])
                    data = self.client.get(detail).data
                    self.assertEqual(data['lifecycle_state'], 'expired' if expired else 'requested')
                    self.assertEqual(data['can_rebook'], expired and actor == self.customer)
                    self.assertEqual(bool(data['allowed_actions']), not expired)
                summary = self.client.get(reverse('pandits:pandit-my-profile')).data['earnings_summary']
                self.assertEqual(summary['pending_bookings'], int(not expired))
                if expired:
                    result = self.act('propose', pk, self.pandit_user_damak)
                    self.assertEqual(result.data['code'], 'booking_request_expired')
                    self.assertEqual(self.request_appointment(**args).data['id'], pk)
        self.assertEqual(PanditBooking.objects.get().status, 'requested')
        PanditBooking.objects.filter(pk=pk).update(review_required_at=start - timedelta(hours=1))
        with patch('django.utils.timezone.now', return_value=start):
            self.assertTrue(self.client.get(detail).data['review_required'])
            self.assertEqual(self.client.get(listing, {'group': 'history'}).data, [])

    def test_intervals_validate_nepal_wall_time_and_reject_invalid_input(self):
        tokyo = 'Asia/Tokyo'
        with timezone.override(tokyo):
            response = self.request_appointment(preferred_date_bs='2083-08-25', start_time='00:30')
        self.assertEqual(response.status_code, 201, response.data)
        booking = PanditBooking.objects.get(pk=response.data['id'])
        self.assertEqual(booking.scheduled_start_at.astimezone(NEPAL).time(), time(0, 30))
        self.assertEqual(booking.scheduled_start_at.astimezone(NEPAL).date(), booking.preferred_date_ad)
        self.assertEqual(booking.scheduled_start_at.utcoffset(), timedelta(0))
        self.assertEqual(booking.preferred_date_bs, '2083-08-25')
        for invalid in (
            {'end_time': '09:00'}, {'end_time': '07:00'}, {'start_time': '09:00+05:45'},
            {'start_time': '09:00:00'}, {'start_time': '٠٩:٠٠'}, {'end_time': '24:00'},
            {'end_time': None}, {'preferred_date_ad': '2030-02-30'}, {'is_paid': True},
            {'payment_method': 'khalti'}, {'life_ritual': 99999}, {'service_mode': 'unknown'},
            {'day': timezone.localdate() - timedelta(days=1)},
        ):
            with self.subTest(invalid=invalid):
                self.assertEqual(self.request_appointment(**invalid).status_code, 400)
        self.assertEqual(PanditBooking.objects.count(), 1)

    def test_request_idempotency_and_acceptance_preserve_exact_fee_and_deadline(self):
        key = str(uuid4())
        requested = self.request_appointment(request_key=key)
        self.assertEqual(requested.status_code, 201, requested.data)
        booking_id = requested.data['id']
        self.assertEqual(self.act('confirm', booking_id, self.customer).status_code, 409)
        replay = self.request_appointment(request_key=key)
        self.assertEqual((replay.status_code, replay.data['id']), (200, booking_id))
        self.assertEqual(self.request_appointment(request_key=key, end_time='10:45').status_code, 409)
        self.assertEqual(self.request_appointment(actor=self.other_customer, request_key=key).status_code, 201)

        accepted = self.act('propose', booking_id, self.pandit_user_damak, {'quoted_fee': '99.95', 'message': 'Timing agreed.'})
        self.assertEqual(accepted.status_code, 200, accepted.data)
        start_at = datetime.fromisoformat(accepted.data['scheduled_start_at'])
        accepted_at = datetime.fromisoformat(accepted.data['accepted_at'])
        deadline = datetime.fromisoformat(accepted.data['hold_expires_at'])
        self.assertEqual(deadline, min(start_at, accepted_at + timedelta(hours=24)))
        with patch('apps.pandits.booking_lifecycle.timezone.now', return_value=accepted_at + timedelta(hours=2)):
            replay = self.act('propose', booking_id, self.pandit_user_damak, {'quoted_fee': '99.95', 'message': 'Timing agreed.'})
            self.assertEqual(replay.data['hold_expires_at'], accepted.data['hold_expires_at'])
            self.assertEqual(len(replay.data['messages']), 1)
            self.assertEqual(self.act('propose', booking_id, self.pandit_user_damak, {'quoted_fee': '1.00'}).status_code, 409)
            self.assertEqual(self.act('confirm', booking_id, self.customer).status_code, 200)
        self.client.force_authenticate(self.pandit_user_damak)
        self.assertEqual(self.client.patch(reverse('pandits:pandit-my-profile'), {'ceremony_base_fee': '5000.00'}).status_code, 200)
        booking = PanditBooking.objects.get(pk=booking_id)
        self.assertEqual(booking.quoted_fee, Decimal('99.95'))
        self.assertEqual(booking.platform_commission_amount, Decimal('10.00'))
        self.assertEqual(booking.pandit_payout_amount, Decimal('89.95'))
        self.assertEqual(booking.advance_amount, Decimal('0.00'))
        with self.assertRaises(IntegrityError), transaction.atomic():
            PanditBooking.objects.filter(pk=booking_id).update(is_paid=True)
        booking.refresh_from_db()
        self.assertFalse(booking.is_paid)

    def test_overlap_adjacency_and_expiry_share_availability_predicate(self):
        first = self.request_appointment()
        second = self.request_appointment(actor=self.other_customer, start_time='10:00', end_time='10:30')
        adjacent = self.request_appointment(start_time='10:30', end_time='11:30')
        independent = self.request_appointment(pandit=self.pandit_itahari)
        ids = [response.data['id'] for response in [first, second, adjacent, independent]]
        query = {
            'preferred_date_ad': first.data['preferred_date_ad'],
            'start_time': '09:00',
            'end_time': '10:30',
        }
        detail_url = reverse('pandits:pandit-detail', args=[self.pandit_damak.pk])
        self.client.force_authenticate(self.customer)
        self.assertTrue(self.client.get(detail_url, query).data['interval_available'])
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(detail_url, query).status_code, 403)
        accepted = self.act('propose', ids[0], self.pandit_user_damak)
        self.assertEqual(accepted.status_code, 200)
        deadline = datetime.fromisoformat(accepted.data['hold_expires_at'])
        self.assertEqual(self.act('propose', ids[1], self.pandit_user_damak).data['code'], 'booking_overlap')
        self.assertEqual(self.act('propose', ids[2], self.pandit_user_damak).status_code, 200)
        self.assertEqual(self.act('propose', ids[3], self.pandit_user_itahari).status_code, 200)

        self.client.force_authenticate(self.other_customer)
        self.assertFalse(self.client.get(detail_url, query).data['interval_available'])
        with patch('apps.pandits.booking_lifecycle.timezone.now', return_value=deadline):
            self.assertTrue(self.client.get(detail_url, query).data['interval_available'])
            self.assertEqual(self.act('confirm', ids[0], self.customer).data['code'], 'booking_hold_expired')
            detail = self.client.get(reverse('pandits:booking-detail', args=[ids[0]]))
            self.assertEqual(detail.data['lifecycle_state'], 'expired')
            self.assertEqual(detail.data['allowed_actions'], [])
            self.assertEqual(self.act('propose', ids[0], self.pandit_user_damak).data['hold_expires_at'], accepted.data['hold_expires_at'])
            self.assertEqual(self.act('propose', ids[1], self.pandit_user_damak).status_code, 200)

    def test_same_day_hold_caps_at_start_and_confirmed_survives_cutoff(self):
        day = timezone.localdate() + timedelta(days=3)
        start_at = datetime.combine(day, time(9), tzinfo=NEPAL)
        earlier = start_at - timedelta(hours=1)
        requested = self.request_appointment(day=day)
        competing = self.request_appointment(day=day, actor=self.other_customer)
        with patch('apps.pandits.booking_lifecycle.timezone.now', return_value=earlier):
            response = self.act('propose', requested.data['id'], self.pandit_user_damak)
            self.assertEqual(datetime.fromisoformat(response.data['hold_expires_at']), start_at)
        with patch('apps.pandits.booking_lifecycle.timezone.now', return_value=start_at - timedelta(microseconds=1)):
            self.assertEqual(self.act('confirm', requested.data['id'], self.customer).status_code, 200)
        with patch('apps.pandits.booking_lifecycle.timezone.now', return_value=start_at):
            self.assertEqual(self.act('cancel', requested.data['id'], self.pandit_user_damak).status_code, 409)
            self.client.force_authenticate(self.customer)
            detail = self.client.get(reverse('pandits:booking-detail', args=[requested.data['id']]))
            self.assertEqual(detail.data['lifecycle_state'], 'confirmed')
            self.assertEqual(self.act('propose', competing.data['id'], self.pandit_user_damak).status_code, 409)

    def test_operator_hold_preserves_paid_claims_and_cannot_reopen_expired_hold(self):
        day = timezone.localdate() + timedelta(days=3)
        first = self.request_appointment(day=day)
        second = self.request_appointment(day=day, start_time='11:00', end_time='12:00')
        overlapping = self.request_appointment(day=day, actor=self.other_customer, start_time='11:00', end_time='12:00')
        first_id, second_id = first.data['id'], second.data['id']
        self.assertEqual(self.act('propose', first_id, self.pandit_user_damak).status_code, 200)
        self.assertEqual(self.act('propose', second_id, self.pandit_user_damak).status_code, 200)
        deadline = PanditBooking.objects.get(pk=second_id).hold_expires_at
        path = reverse('admin:pandits_panditbooking_changelist')
        self.client.force_login(self.admin)
        hold = {'action': 'flag_for_review', '_selected_action': [first_id]}
        self.assertEqual(self.client.post(path, hold).status_code, 403)
        self.admin.user_permissions.add(*Permission.objects.filter(codename__in=['view_panditbooking', 'place_booking_review_hold']))

        historical = PanditBooking.objects.create(
            customer=self.customer, pandit=self.pandit_damak, city='Damak', preferred_date_ad=day,
            status=PanditBooking.Status.COMPLETED, payment_method=PanditBooking.PaymentMethod.ESEWA,
            is_paid=True, quoted_fee=Decimal('4321.00'),
        )
        changelist = self.client.get(path)
        for heading in (
            'Estimated platform commission', 'Estimated Pandit entitlement', 'Legacy paid claim (unverified)',
            'By legacy paid claim (unverified)', 'By legacy payment preference (unverified)',
        ):
            self.assertContains(changelist, heading)
        self.assertNotContains(changelist, 'Pandit payout amount')
        self.assertNotContains(changelist, 'By is paid')
        self.assertNotContains(changelist, 'By payment method')
        for filters in ({'legacy_paid_claim': 'recorded'}, {'legacy_payment_preference': 'esewa'}):
            filtered = self.client.get(path, filters)
            self.assertEqual(list(filtered.context['cl'].result_list), [historical])

        historical_detail = self.client.get(reverse('admin:pandits_panditbooking_change', args=[historical.pk]))
        for text in (
            'Legacy paid claim (unverified)', 'Recorded claim', 'Legacy payment preference (unverified)',
            'eSewa', 'Legacy advance estimate (unverified)', '864.20', 'Estimated Pandit entitlement',
            '3888.90', 'Verified collections', 'Actual payouts', 'Unavailable',
        ):
            self.assertContains(historical_detail, text)
        self.assertNotContains(historical_detail, 'Pandit payout amount')
        self.assertNotContains(historical_detail, 'Is paid')
        current_detail = self.client.get(reverse('admin:pandits_panditbooking_change', args=[first_id]))
        self.assertContains(current_detail, 'Unavailable')
        self.assertNotContains(current_detail, 'Cash on Delivery / Ceremony')
        historical.refresh_from_db()
        self.assertTrue(historical.is_paid)
        self.assertEqual(historical.payment_method, PanditBooking.PaymentMethod.ESEWA)
        self.assertEqual(historical.advance_amount, Decimal('864.20'))
        self.assertEqual(historical.pandit_payout_amount, Decimal('3888.90'))

        self.assertEqual(self.client.post(path, hold).status_code, 302)
        self.assertEqual(self.client.post(path, hold).status_code, 302)
        self.assertEqual(LogEntry.objects.filter(object_id=str(first_id), user=self.admin).count(), 1)
        self.assertNotEqual(self.client.post(
            reverse('admin:pandits_panditbooking_change', args=[first_id]),
            {'status': 'cancelled', 'is_paid': True},
        ).status_code, 302)
        self.assertEqual(self.act('cancel', first_id, self.customer).data['code'], 'booking_review_required')
        with patch('apps.pandits.booking_lifecycle.timezone.now', return_value=deadline + timedelta(seconds=1)):
            late_hold = {'action': 'flag_for_review', '_selected_action': [second_id]}
            self.assertEqual(self.client.post(path, late_hold).status_code, 302)
            self.assertEqual(self.act('propose', overlapping.data['id'], self.pandit_user_damak).status_code, 200)
        self.assertFalse(PanditBooking.objects.get(pk=first_id).is_paid)

    def test_legacy_hold_protects_local_dates_without_rewriting_history(self):
        today = timezone.localdate()
        legacy = PanditBooking.objects.create(
            customer=self.customer, pandit=self.pandit_damak, city='Damak',
            preferred_date_ad=today + timedelta(days=3), confirmed_date_ad=today + timedelta(days=4),
            is_paid=True, payment_method=PanditBooking.PaymentMethod.ESEWA, status=PanditBooking.Status.CONFIRMED,
        )
        for day in (legacy.preferred_date_ad, legacy.confirmed_date_ad):
            created = self.request_appointment(actor=self.other_customer, day=day)
            refused = self.act('propose', created.data['id'], self.pandit_user_damak)
            self.assertEqual(refused.data['code'], 'booking_overlap')
        unrelated = self.request_appointment(day=today + timedelta(days=5))
        self.assertEqual(self.act('propose', unrelated.data['id'], self.pandit_user_damak).status_code, 200)
        self.assertEqual(self.act('cancel', legacy.pk, self.customer).data['code'], 'booking_review_required')
        detail = self.client.get(reverse('pandits:booking-detail', args=[legacy.pk]))
        self.assertEqual(detail.data['financial_status'], 'unverified_legacy')
        self.assertIsNone(detail.data['is_paid'])
        self.assertIsNone(detail.data['advance_amount'])
        legacy.refresh_from_db()
        self.assertTrue(legacy.is_paid)
        self.assertEqual(legacy.payment_method, PanditBooking.PaymentMethod.ESEWA)
        self.assertIsNone(legacy.scheduled_start_at)
        with self.assertRaises(ProtectedError):
            self.customer.delete()
        with self.assertRaises(ProtectedError):
            self.pandit_damak.delete()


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
