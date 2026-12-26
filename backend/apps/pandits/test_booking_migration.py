from datetime import timedelta
from decimal import Decimal
from uuid import uuid4

from django.db import connection
from django.db.migrations.exceptions import IrreversibleError
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.recorder import MigrationRecorder
from django.test import TransactionTestCase
from django.utils import timezone

PREVIOUS = ('pandits', '0001_initial')
INTEGRITY = ('pandits', '0002_booking_integrity')


class BookingMigrationTests(TransactionTestCase):
    def setUp(self):
        engine = MigrationExecutor(connection)
        self.addCleanup(self.restore_latest_migrations)
        engine.migrate([PREVIOUS])
        previous = engine.loader.project_state([PREVIOUS]).apps
        user_model = previous.get_model('authentication', 'User')
        profile_model = previous.get_model('pandits', 'PanditProfile')
        booking_model = previous.get_model('pandits', 'PanditBooking')

        self.customer = user_model.objects.create(username='legacy-puja-buyer', email='legacy-buyer@example.invalid')
        owner = user_model.objects.create(username='legacy-puja-pandit', email='legacy-pandit@example.invalid', role='pandit')
        self.profile = profile_model.objects.create(user=owner, display_name='Synthetic Pandit', city='Damak')
        self.claim = booking_model.objects.create(
            customer=self.customer, pandit=self.profile, booking_code='CB-LEGACY-001',
            preferred_date_ad=timezone.localdate() + timedelta(days=2), preferred_date_bs='2083-08-25',
            city='Damak', status='confirmed', is_paid=True, payment_method='esewa',
            quoted_fee=Decimal('2501.00'), platform_commission_rate=Decimal('7.25'),
            platform_commission_amount=Decimal('181.32'), pandit_payout_amount=Decimal('2319.68'),
            advance_amount=Decimal('728.12'),
        )

    def restore_latest_migrations(self):
        engine = MigrationExecutor(connection)
        engine.migrate(engine.loader.graph.leaf_nodes())

    def turn_on(self):
        engine = MigrationExecutor(connection)
        engine.migrate([INTEGRITY])
        return engine.loader.project_state([INTEGRITY]).apps.get_model('pandits', 'PanditBooking')

    def test_legacy_values_survive_forwards_and_empty_canonical_reversal(self):
        booking_model = self.turn_on()
        migrated = booking_model.objects.get(pk=self.claim.pk)
        for field in (
            'preferred_date_ad', 'preferred_date_bs', 'confirmed_date_ad', 'status', 'is_paid', 'payment_method',
            'quoted_fee', 'platform_commission_rate', 'platform_commission_amount', 'pandit_payout_amount', 'advance_amount',
        ):
            self.assertEqual(getattr(migrated, field), getattr(self.claim, field), field)
        self.assertIsNone(migrated.scheduled_start_at)
        self.assertIsNone(migrated.scheduled_end_at)
        self.assertIsNone(migrated.review_required_at)
        self.assertIsNone(migrated.customer_confirmed_at)
        self.assertIsNone(migrated.service_declared_at)
        MigrationExecutor(connection).migrate([PREVIOUS])
        self.assertNotIn(INTEGRITY, MigrationRecorder(connection).applied_migrations())
        booking_model = self.turn_on()
        self.assertTrue(booking_model.objects.get(pk=self.claim.pk).is_paid)

    def test_reversal_refuses_canonical_appointment_or_review_history(self):
        booking_model = self.turn_on()
        start_at = timezone.now() + timedelta(days=2)
        canonical = booking_model.objects.create(
            customer_id=self.customer.pk, pandit_id=self.profile.pk, city='Damak',
            preferred_date_ad=start_at.date(), scheduled_start_at=start_at, scheduled_end_at=start_at + timedelta(hours=1),
            request_key=uuid4(), request_fingerprint='a' * 64, booking_code='CB-CANONICAL-001',
            quoted_fee=Decimal('2500.00'),
        )
        with self.assertRaisesRegex(IrreversibleError, 'forward migration'):
            MigrationExecutor(connection).migrate([PREVIOUS])
        self.assertIn(INTEGRITY, MigrationRecorder(connection).applied_migrations())
        self.assertIsNotNone(booking_model.objects.get(pk=canonical.pk).scheduled_start_at)
        canonical.delete()
        booking_model.objects.filter(pk=self.claim.pk).update(review_required_at=timezone.now())
        with self.assertRaisesRegex(IrreversibleError, 'forward migration'):
            MigrationExecutor(connection).migrate([PREVIOUS])
        self.assertTrue(booking_model.objects.get(pk=self.claim.pk).is_paid)
