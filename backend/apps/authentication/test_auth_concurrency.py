"""Independent PostgreSQL sessions exercise authentication transaction fences."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Event, local
from time import monotonic
from unittest import skipUnless
from unittest.mock import MagicMock, patch

from django.contrib.auth import get_user_model
from django.db import connection, connections, transaction
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from .models import AuthRateBucket, PasswordResetChallenge, RecoveryIdentity
from .rate_limits import admit_source
from .recovery import STATE, claim_delivery, dispatch_claim

TIMEOUT = 8
INITIAL_PASSWORD = 'Synthetic-Auth-Old-Password-931!'
NEW_PASSWORD = 'Synthetic-Auth-New-Password-473!'


def in_session(callback):
    database = connections['default']
    try:
        with database.cursor() as cursor:
            cursor.execute("SET lock_timeout TO '8s'")
            cursor.execute("SET statement_timeout TO '10s'")
            cursor.execute('SELECT pg_backend_pid()')
            pid = cursor.fetchone()[0]
        return callback(pid)
    finally:
        database.close()


@skipUnless(connection.vendor == 'postgresql', 'Requires independent PostgreSQL row locks')
class AuthenticationPostgresTests(TransactionTestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username='auth-isolated', email='auth-isolated@example.invalid', password=INITIAL_PASSWORD,
        )
        self.issue_url = reverse('authentication:password-reset')
        self.confirm_url = reverse('authentication:password-reset-confirm')
        self.refresh_url = reverse('token_refresh')

    def race(self, model, first, contender):
        holding, started, release = Event(), Event(), Event()
        owner = local()
        pids = {}
        original_save = model.save

        def save(instance, *args, **kwargs):
            result = original_save(instance, *args, **kwargs)
            if owner.first and not holding.is_set():
                holding.set()
                if not release.wait(TIMEOUT):
                    raise RuntimeError('Timed out waiting to release the held write.')
            return result

        def run(pid, is_first, operation):
            owner.first = is_first
            pids[is_first] = pid
            if not is_first:
                started.set()
            return operation()

        with patch.object(model, 'save', save), ThreadPoolExecutor(max_workers=2) as pool:
            left = pool.submit(in_session, lambda pid: run(pid, True, first))
            try:
                self.assertTrue(holding.wait(TIMEOUT))
                right = pool.submit(in_session, lambda pid: run(pid, False, contender))
                self.assertTrue(started.wait(TIMEOUT))
                self.assertNotEqual(pids[True], pids[False])
                deadline = monotonic() + TIMEOUT
                while monotonic() < deadline:
                    with connection.cursor() as cursor:
                        cursor.execute('SELECT pg_blocking_pids(%s)', [pids[False]])
                        if pids[True] in cursor.fetchone()[0]:
                            break
                    Event().wait(0.02)
                else:
                    self.fail('The independent contender did not wait on the held DB write.')
            finally:
                release.set()
            return left.result(TIMEOUT), right.result(TIMEOUT)

    def issue(self):
        return APIClient().post(self.issue_url, {'email': self.user.email}, format='json').data

    def confirm(self, handle, code):
        return APIClient().post(self.confirm_url, {
            'email': self.user.email, 'challenge_id': handle, 'otp': code,
            'new_password': NEW_PASSWORD, 'new_password2': NEW_PASSWORD,
        }, format='json').status_code

    def prepared_delivery(self):
        data = self.issue()
        delivery = claim_delivery(data['challenge_id'], self.user.pk)
        self.assertIsNotNone(delivery)
        return str(delivery.challenge_id), delivery.code

    def test_concurrent_registration_reports_an_exact_unicode_username_collision(self):
        username = 'ÉCHO'
        url = reverse('authentication:register')

        def register(email, peer):
            return APIClient().post(url, {
                'username': username, 'email': email,
                'password': INITIAL_PASSWORD, 'password2': INITIAL_PASSWORD,
            }, format='json', REMOTE_ADDR=peer)

        first, contender = self.race(
            get_user_model(),
            lambda: register('first-registration@example.invalid', '192.0.2.30'),
            lambda: register('other-registration@example.invalid', '192.0.2.31'),
        )
        self.assertEqual(first.status_code, 201)
        self.assertEqual(contender.status_code, 400)
        self.assertEqual(set(contender.data), {'username'})
        self.assertEqual(list(get_user_model().objects.filter(username=username).values_list('email', flat=True)), [
            'first-registration@example.invalid',
        ])

    def test_issue_and_resend_races_share_a_handle_and_dispatch_intent(self):
        first, second = self.race(RecoveryIdentity, self.issue, self.issue)
        self.assertEqual(first, second)
        self.assertEqual(PasswordResetChallenge.objects.filter(active=True, dispatch_state=STATE.PENDING).count(), 1)
        with patch('apps.authentication.recovery.timezone.now', return_value=timezone.now() + timedelta(seconds=61)):
            newer, simultaneous = self.race(RecoveryIdentity, self.issue, self.issue)
        self.assertEqual(newer, simultaneous)
        self.assertNotEqual(newer['challenge_id'], first['challenge_id'])
        self.assertEqual(PasswordResetChallenge.objects.filter(active=True).count(), 1)
        self.assertEqual(PasswordResetChallenge.objects.get(pk=first['challenge_id']).dispatch_state, STATE.CANCELLED)

    def test_claim_race_has_one_owner_and_one_minted_code(self):
        challenge_id = self.issue()['challenge_id']
        with patch('apps.authentication.recovery.secrets.randbelow', return_value=31) as rng:
            left, right = self.race(
                PasswordResetChallenge,
                lambda: claim_delivery(challenge_id, self.user.pk),
                lambda: claim_delivery(challenge_id, self.user.pk),
            )
        rng.assert_called_once()
        self.assertIsNotNone(left)
        self.assertIsNone(right)
        row = PasswordResetChallenge.objects.get(pk=challenge_id)
        self.assertEqual(row.delivery_attempts, 1)
        self.assertEqual(row.claim, left.fence)

    def test_confirmation_race_consumes_proof_once(self):
        handle, code = self.prepared_delivery()
        left, right = self.race(
            PasswordResetChallenge, lambda: self.confirm(handle, code), lambda: self.confirm(handle, code),
        )
        self.assertEqual((left, right), (200, 400))
        self.user.refresh_from_db()
        self.assertEqual(self.user.auth_revision, 2)
        self.assertTrue(self.user.check_password(NEW_PASSWORD))
        self.assertIsNotNone(PasswordResetChallenge.objects.get(pk=handle).consumed_at)

    def test_resend_wins_against_confirmation_of_superseded_handle(self):
        handle, code = self.prepared_delivery()
        with patch('apps.authentication.recovery.timezone.now', return_value=timezone.now() + timedelta(seconds=61)):
            latest, rejected = self.race(PasswordResetChallenge, self.issue, lambda: self.confirm(handle, code))
        self.assertNotEqual(latest['challenge_id'], handle)
        self.assertEqual(rejected, 400)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password(INITIAL_PASSWORD))

    def test_confirmation_wins_against_resend_without_interleaving_state(self):
        handle, code = self.prepared_delivery()
        with patch('apps.authentication.recovery.timezone.now', return_value=timezone.now() + timedelta(seconds=61)):
            accepted, later = self.race(PasswordResetChallenge, lambda: self.confirm(handle, code), self.issue)
        self.assertEqual(accepted, 200)
        self.assertNotEqual(later['challenge_id'], handle)
        self.assertFalse(PasswordResetChallenge.objects.get(pk=handle).active)
        self.assertEqual(PasswordResetChallenge.objects.get(pk=later['challenge_id']).revision, 2)

    def test_incorrect_verifications_durably_stop_at_last_shared_attempt(self):
        handle, code = self.prepared_delivery()
        wrong = '111111' if code != '111111' else '222222'
        for _ in range(4):
            self.assertEqual(self.confirm(handle, wrong), 400)
        self.assertEqual(self.race(
            PasswordResetChallenge, lambda: self.confirm(handle, wrong), lambda: self.confirm(handle, code),
        ), (400, 400))
        row = PasswordResetChallenge.objects.get(pk=handle)
        self.assertEqual(row.failures, 5)
        self.assertFalse(row.active)
        self.assertEqual(len(row.identity.failure_times), 5)

    def test_last_authorized_source_admission_is_serialized(self):
        for _ in range(29):
            self.assertIsNone(admit_source('otp_request', '192.0.2.29'))
        left, right = self.race(
            AuthRateBucket,
            lambda: admit_source('otp_request', '192.0.2.29'),
            lambda: admit_source('otp_request', '192.0.2.29'),
        )
        self.assertIsNone(left)
        self.assertGreater(right, 0)
        self.assertEqual(AuthRateBucket.objects.get(scope='otp_request').count, 30)

    def test_refresh_rotation_reuses_a_submitted_token_at_most_once(self):
        auth = APIClient().post(reverse('token_obtain_pair'), {
            'username': self.user.username, 'password': INITIAL_PASSWORD,
        }, format='json').data

        def rotate():
            return APIClient().post(self.refresh_url, {'refresh': auth['refresh']}, format='json').status_code

        from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken
        self.assertEqual(self.race(BlacklistedToken, rotate, rotate), (200, 401))

    def test_account_deactivation_wins_against_rotating_previous_revision(self):
        auth = APIClient().post(reverse('token_obtain_pair'), {
            'username': self.user.username, 'password': INITIAL_PASSWORD,
        }, format='json').data

        def deactivate():
            with transaction.atomic():
                user = get_user_model().objects.get(pk=self.user.pk)
                user.is_active = False
                user.save(update_fields=['is_active'])
                return user.auth_revision

        def rotate():
            return APIClient().post(self.refresh_url, {'refresh': auth['refresh']}, format='json').status_code

        self.assertEqual(self.race(get_user_model(), deactivate, rotate), (2, 401))
        user = get_user_model().objects.get(pk=self.user.pk)
        user.is_active = True
        user.save(update_fields=['is_active'])
        self.assertEqual(rotate(), 401)

    def test_password_change_wins_against_rotating_previous_revision(self):
        from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

        auth = APIClient().post(reverse('token_obtain_pair'), {
            'username': self.user.username, 'password': INITIAL_PASSWORD,
        }, format='json').data
        outstanding = OutstandingToken.objects.filter(user=self.user).get()

        def change_password():
            client = APIClient()
            client.credentials(HTTP_AUTHORIZATION=f"Bearer {auth['access']}")
            return client.post(reverse('authentication:change-password'), {
                'old_password': INITIAL_PASSWORD, 'new_password': NEW_PASSWORD, 'new_password2': NEW_PASSWORD,
            }, format='json').status_code

        def rotate():
            return APIClient().post(self.refresh_url, {'refresh': auth['refresh']}, format='json').status_code

        self.assertEqual(self.race(get_user_model(), change_password, rotate), (200, 401))
        self.user.refresh_from_db()
        self.assertEqual(self.user.auth_revision, 2)
        self.assertTrue(self.user.check_password(NEW_PASSWORD))
        self.assertTrue(BlacklistedToken.objects.filter(token=outstanding).exists())
        self.assertEqual(OutstandingToken.objects.filter(user=self.user).count(), 1)
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {auth['access']}")
        self.assertEqual(client.get(reverse('authentication:profile')).status_code, 401)

    def test_slow_mocked_submission_releases_user_lock_and_cannot_revive_old_challenge(self):
        old = self.issue()['challenge_id']
        delivery = claim_delivery(old, self.user.pk)
        entered, release = Event(), Event()
        transport = MagicMock()

        def send(_):
            entered.set()
            if not release.wait(TIMEOUT):
                raise AssertionError('Timed out waiting to release mock provider.')
            return 1

        transport.send_messages.side_effect = send
        fixed = timezone.now() + timedelta(seconds=61)
        with (
            patch('apps.authentication.recovery.get_connection', return_value=transport),
            patch('apps.authentication.recovery.timezone.now', return_value=fixed),
            ThreadPoolExecutor(max_workers=2) as pool,
        ):
            sender = pool.submit(in_session, lambda _pid: dispatch_claim(delivery, Event()))
            try:
                self.assertTrue(entered.wait(TIMEOUT))
                replacement = pool.submit(in_session, lambda _pid: self.issue()).result(3)
                self.assertNotEqual(replacement['challenge_id'], old)
            finally:
                release.set()
            sender.result(TIMEOUT)
        self.assertEqual(PasswordResetChallenge.objects.get(pk=old).dispatch_state, STATE.CANCELLED)
        self.assertEqual(self.confirm(old, delivery.code), 400)
