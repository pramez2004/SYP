"""Historical data checks for reversible-empty and guarded nonempty cutovers."""

from datetime import timedelta

from django.db import connection
from django.db.migrations.exceptions import IrreversibleError
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase
from django.utils import timezone

PREVIOUS = ('authentication', '0005_location_access_revision')
PROTECTION = ('authentication', '0006_authentication_protection')
RETIREMENT = ('authentication', '0007_retire_legacy_reset_otps')


class AuthenticationMigrationTests(TransactionTestCase):
    def migrate(self, target):
        executor = MigrationExecutor(connection)
        executor.migrate([target])
        return executor.loader.project_state([target]).apps

    def tearDown(self):
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())
        super().tearDown()

    def test_retirement_removes_old_verifier_without_fabricating_use_or_attempts(self):
        old = self.migrate(PREVIOUS)
        historical_user = old.get_model('authentication', 'User').objects.create(
            username='historical-example', email='historical@example.invalid', password='synthetic-encoded-history',
        )
        expiry = (timezone.now() + timedelta(minutes=5)).replace(microsecond=0)
        otp = old.get_model('authentication', 'PasswordResetOTP').objects.create(
            user_id=historical_user.pk, code_hash='synthetic-legacy-verifier', expires_at=expiry, attempts=3,
            is_used=False,
        )

        new = self.migrate(RETIREMENT)
        history = new.get_model('authentication', 'PasswordResetOTP').objects.get(pk=otp.pk)
        account = new.get_model('authentication', 'User').objects.get(pk=historical_user.pk)
        self.assertEqual(history.code_hash, '')
        self.assertEqual(history.attempts, 3)
        self.assertEqual(history.expires_at, expiry)
        self.assertFalse(history.is_used)
        self.assertEqual(account.auth_revision, 1)
        self.assertEqual(account.password, 'synthetic-encoded-history')
        self.assertFalse(new.get_model('authentication', 'PasswordResetChallenge').objects.exists())
        with self.assertRaisesMessage(IrreversibleError, 'Retired password reset proof'):
            self.migrate(PROTECTION)

    def test_case_collision_aborts_without_merging_accounts(self):
        old = self.migrate(PREVIOUS)
        users = old.get_model('authentication', 'User').objects
        first = users.create(username='CaseOwner', email='one@example.invalid')
        second = users.create(username='caseowner', email='two@example.invalid')
        try:
            with self.assertRaisesMessage(RuntimeError, 'Case-insensitive username collisions'):
                self.migrate(PROTECTION)
            self.assertEqual(users.filter(pk__in=(first.pk, second.pk)).count(), 2)
        finally:
            users.filter(pk=second.pk).delete()
        current = self.migrate(RETIREMENT)
        self.assertEqual(current.get_model('authentication', 'User').objects.get(pk=first.pk).username, 'CaseOwner')
