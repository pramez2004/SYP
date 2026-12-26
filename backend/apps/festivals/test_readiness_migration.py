from datetime import date

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


BASE = ('festivals', '0006_trackedcelebration_final_check_done_and_more')
CANDIDATE = ('festivals', '0007_readiness_evidence')


class ReadinessMigrationTests(TransactionTestCase):
    def test_additive_round_trip_preserves_legacy_claims_and_duplicate_festival_plans(self):
        self.addCleanup(self._migrate, CANDIDATE)
        old_apps = self._migrate(BASE)
        Customer = old_apps.get_model('authentication', 'User')
        Festival = old_apps.get_model('festivals', 'Festival')
        LegacyPlan = old_apps.get_model('festivals', 'TrackedCelebration')
        customer = Customer.objects.create(
            username='legacy-planner', email='legacy-planner@example.test', role='customer',
        )
        event = Festival.objects.create(
            slug='legacy-fixture', name_en='Legacy fixture', date_start=date(2026, 12, 24),
            bs_year=2083, bs_month=9, bs_day=9,
        )
        ids = [
            LegacyPlan.objects.create(
                user_id=customer.pk, festival_id=event.pk, target_date_ad=event.date_start,
                planned_items=[{'product_id': 7, 'quantity': 3}],
                is_package_ordered=True, pandit_booking_id=raw_id, priest_arranged=True, final_check_done=True,
            ).pk
            for raw_id in (999999, None)
        ]
        preserved_fields = (
            'id', 'user_id', 'festival_id', 'target_date_ad', 'planned_items',
            'is_package_ordered', 'pandit_booking_id', 'priest_arranged', 'final_check_done',
        )
        original = list(LegacyPlan.objects.filter(pk__in=ids).order_by('pk').values(*preserved_fields))
        current = self._migrate(CANDIDATE).get_model('festivals', 'TrackedCelebration')
        self.assertEqual(list(current.objects.filter(pk__in=ids).order_by('pk').values(*preserved_fields)), original)
        self.assertEqual(
            list(current.objects.filter(pk__in=ids).values_list('supplies_state', 'ceremony_booking_id', 'readiness_version')),
            [(None, None, 1), (None, None, 1)],
        )
        # The old ORM can still insert a row after the additive migration.
        old_writer = LegacyPlan.objects.create(
            user_id=customer.pk, custom_title='Rolling compatibility', target_date_ad=event.date_start,
        )
        self.assertEqual(current.objects.get(pk=old_writer.pk).readiness_version, 1)
        rolled_back = self._migrate(BASE).get_model('festivals', 'TrackedCelebration')
        self.assertEqual(list(rolled_back.objects.filter(pk__in=ids).order_by('pk').values(*preserved_fields)), original)
        self.assertTrue(rolled_back.objects.filter(pk=old_writer.pk).exists())

    @staticmethod
    def _migrate(target):
        executor = MigrationExecutor(connection)
        executor.migrate([target])
        return executor.loader.project_state([target]).apps
