from datetime import timedelta
from threading import Event
from unittest.mock import MagicMock, patch
import re
import smtplib

from django.contrib.admin.utils import quote
from django.urls import reverse
from django.core import mail
from django.core.management import call_command
from django.db import transaction
from django.test import override_settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken

from .models import AuthRateBucket, PasswordResetChallenge, RecoveryIdentity
from .recovery import (
    INVALID_PROOF, STATE, claim_delivery, dispatch_claim, maintain_dispatch, reserve_retry, schedule_retry,
)
from .session_tokens import lock_accounts, revoke_refresh_tokens

User = get_user_model()


def _extract_otp(body):
    match = re.search(r'Verification Code:\s*(\d{6})', body)
    return match.group(1) if match else ''


class AuthenticationTests(APITestCase):
    def setUp(self):
        from django.core.cache import cache
        from rest_framework.settings import api_settings
        from rest_framework.throttling import SimpleRateThrottle
        cache.clear()
        api_settings.reload()
        SimpleRateThrottle.THROTTLE_RATES = api_settings.DEFAULT_THROTTLE_RATES
        self.register_url = reverse('authentication:register')
        self.login_url = reverse('token_obtain_pair')
        self.refresh_url = reverse('token_refresh')
        self.logout_url = reverse('authentication:logout')
        self.change_password_url = reverse('authentication:change-password')
        self.password_reset_url = reverse('authentication:password-reset')
        self.password_reset_confirm_url = reverse('authentication:password-reset-confirm')

    def test_register_customer_and_seller_success(self):
        """Customer and seller self-registration works."""
        customer_data = {
            'username': 'ram_customer',
            'email': 'ram@test.com',
            'password': 'StrongPassword123!',
            'password2': 'StrongPassword123!',
            'role': 'customer',
            'first_name': 'Ram',
            'last_name': 'Bahadur',
            'city': 'Damak',
        }
        res = self.client.post(self.register_url, customer_data)
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['user']['role'], 'customer')

        seller_data = {
            'username': 'sita_seller',
            'email': 'sita@test.com',
            'password': 'StrongPassword123!',
            'password2': 'StrongPassword123!',
            'role': 'seller',
            'first_name': 'Sita',
            'last_name': 'Devi',
            'city': 'Birtamod',
        }
        res2 = self.client.post(self.register_url, seller_data)
        self.assertEqual(res2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res2.data['user']['role'], 'seller')

    def test_register_admin_role_rejected(self):
        """Self-registration with role='admin' must be rejected (privilege escalation prevention)."""
        admin_data = {
            'username': 'hacker_admin',
            'email': 'admin@test.com',
            'password': 'StrongPassword123!',
            'password2': 'StrongPassword123!',
            'role': 'admin',
        }
        res = self.client.post(self.register_url, admin_data)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(username='hacker_admin').exists())

    def test_duplicate_email_rejected(self):
        """Duplicate email registration is rejected."""
        User.objects.create_user(
            username='existing_user',
            email='duplicate@test.com',
            password='StrongPassword123!',
        )
        data = {
            'username': 'new_user',
            'email': 'duplicate@test.com',
            'password': 'StrongPassword123!',
            'password2': 'StrongPassword123!',
            'role': 'customer',
        }
        res = self.client.post(self.register_url, data)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('email', res.data)

    def test_password_mismatch_rejected(self):
        """Mismatched password and password2 are rejected."""
        data = {
            'username': 'mismatch_user',
            'email': 'mismatch@test.com',
            'password': 'StrongPassword123!',
            'password2': 'DifferentPassword123!',
            'role': 'customer',
        }
        res = self.client.post(self.register_url, data)
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('password2', res.data)

    def test_login_logout_blacklist_and_change_password(self):
        """
        Login returns tokens, logout blacklists the refresh token (refresh afterwards fails),
        and change-password works and rejects a wrong old password.
        """
        user = User.objects.create_user(
            username='test_user',
            email='testuser@test.com',
            password='InitialPassword123!',
            role='customer',
        )

        # 1. Login
        login_res = self.client.post(self.login_url, {
            'username': 'test_user',
            'password': 'InitialPassword123!',
        })
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)
        access_token = login_res.data['access']
        refresh_token = login_res.data['refresh']
        self.assertTrue(access_token)
        self.assertTrue(refresh_token)

        # 2. Token refresh works before logout
        refresh_res = self.client.post(self.refresh_url, {'refresh': refresh_token})
        self.assertEqual(refresh_res.status_code, status.HTTP_200_OK)
        new_refresh_token = refresh_res.data.get('refresh', refresh_token)

        # 3. Change password with wrong old password fails
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {access_token}')
        bad_change = self.client.post(self.change_password_url, {
            'old_password': 'WrongPassword123!',
            'new_password': 'NewStrongPassword456!',
            'new_password2': 'NewStrongPassword456!',
        })
        self.assertEqual(bad_change.status_code, status.HTTP_400_BAD_REQUEST)

        # 4. Change password with correct old password succeeds
        good_change = self.client.post(self.change_password_url, {
            'old_password': 'InitialPassword123!',
            'new_password': 'NewStrongPassword456!',
            'new_password2': 'NewStrongPassword456!',
        })
        self.assertEqual(good_change.status_code, status.HTTP_200_OK)

        # 4b. Verify that outstanding refresh tokens from before change-password are now blacklisted
        stale_refresh_res = self.client.post(self.refresh_url, {'refresh': refresh_token})
        self.assertIn(stale_refresh_res.status_code, [status.HTTP_400_BAD_REQUEST, status.HTTP_401_UNAUTHORIZED])

        # 5. Login with new password succeeds
        new_login = self.client.post(self.login_url, {
            'username': 'test_user',
            'password': 'NewStrongPassword456!',
        })
        self.assertEqual(new_login.status_code, status.HTTP_200_OK)
        active_access = new_login.data['access']
        active_refresh = new_login.data['refresh']

        # 6. Logout blacklists the refresh token
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {active_access}')
        logout_res = self.client.post(self.logout_url, {'refresh': active_refresh})
        self.assertEqual(logout_res.status_code, status.HTTP_200_OK)

        # 7. Refresh with blacklisted token fails
        blacklisted_refresh_res = self.client.post(self.refresh_url, {'refresh': active_refresh})
        self.assertIn(blacklisted_refresh_res.status_code, [status.HTTP_400_BAD_REQUEST, status.HTTP_401_UNAUTHORIZED])

    def test_login_with_username_or_email_and_uniform_errors(self):
        """Login accepts case-insensitive aliases and avoids disclosing account state."""
        User.objects.create_user(
            username='RamShrestha',
            email='Ram.Shrestha@Test.com',
            password='StrongPassword123!',
            role='customer',
        )
        User.objects.create_user(
            username='disabled_user',
            email='disabled@test.com',
            password='StrongPassword123!',
            role='customer',
            is_active=False,
        )

        # 1. Case-insensitive username login succeeds
        res_user = self.client.post(self.login_url, {
            'username': 'ramshrestha',
            'password': 'StrongPassword123!',
        })
        self.assertEqual(res_user.status_code, status.HTTP_200_OK)
        self.assertIn('access', res_user.data)
        self.assertIn('refresh', res_user.data)

        # 2. Case-insensitive email login succeeds
        res_email_lower = self.client.post(self.login_url, {
            'username': 'ram.shrestha@test.com',
            'password': 'StrongPassword123!',
        })
        self.assertEqual(res_email_lower.status_code, status.HTTP_200_OK)
        self.assertIn('access', res_email_lower.data)

        res_email_upper = self.client.post(self.login_url, {
            'username': 'RAM.SHRESTHA@TEST.COM',
            'password': 'StrongPassword123!',
        })
        self.assertEqual(res_email_upper.status_code, status.HTTP_200_OK)

        expected = {'detail': 'The username, email or password is incorrect.', 'code': 'invalid_credentials'}
        for identifier, password in (
            ('ram.shrestha@test.com', 'WrongPassword999!'),
            ('nonexistent@test.com', 'StrongPassword123!'),
            ('disabled_user', 'StrongPassword123!'),
            ('DISABLED@TEST.COM', 'StrongPassword123!'),
        ):
            response = self.client.post(self.login_url, {'username': identifier, 'password': password})
            self.assertEqual(response.status_code, 401)
            self.assertEqual(response.data, expected)

    def test_login_preserves_exact_unicode_username_and_username_precedence(self):
        name_account = User.objects.create_user(
            username='ÉVEREST', email='name-account@example.invalid',
            password='NameAccountPassword123!',
        )
        for identifier in (name_account.username, '  ÉVeReSt  ', 'NAME-ACCOUNT@EXAMPLE.INVALID'):
            with self.subTest(identifier=identifier):
                login = self.client.post(self.login_url, {
                    'username': identifier, 'password': 'NameAccountPassword123!',
                })
                self.assertEqual(login.status_code, 200)
        shared = 'shared-alias@example.invalid'
        User.objects.create_user(username=shared, email='other-name@example.invalid', password='NameAccountPassword123!')
        User.objects.create_user(username='EmailOwner', email=shared, password='EmailAccountPassword123!')
        for identifier, password, expected in (
            (shared.upper(), 'NameAccountPassword123!', 200),
            (shared.upper(), 'EmailAccountPassword123!', 401),
            ('EMAILOWNER', 'EmailAccountPassword123!', 200),
        ):
            with self.subTest(identifier=identifier, expected=expected):
                login = self.client.post(self.login_url, {'username': identifier, 'password': password})
                self.assertEqual(login.status_code, expected)

    def issue(self, email, *, at=None):
        if at is None:
            return self.client.post(self.password_reset_url, {'email': email})
        with patch('apps.authentication.recovery.timezone.now', return_value=at):
            return self.client.post(self.password_reset_url, {'email': email})

    def confirm(self, email, challenge_id, code, *, at=None, password='BrandNewPassword123!', confirmation=None):
        payload = {
            'email': email, 'challenge_id': challenge_id, 'otp': code,
            'new_password': password, 'new_password2': password if confirmation is None else confirmation,
        }
        if at is None:
            return self.client.post(self.password_reset_confirm_url, payload)
        with patch('apps.authentication.recovery.timezone.now', return_value=at):
            return self.client.post(self.password_reset_confirm_url, payload)

    def test_password_reset_request_and_confirm_flow(self):
        user = User.objects.create_user(username='reset_user', email='resetme@test.com', password='OldPassword123!')
        now = timezone.now()

        unknown = self.issue('nobody@test.com', at=now)
        first = self.issue('ResetMe@test.com', at=now)
        self.assertEqual(unknown.status_code, 200)
        self.assertEqual(first.status_code, 200)
        self.assertEqual({**unknown.data, 'challenge_id': first.data['challenge_id']}, first.data)
        self.assertEqual(unknown.headers['Cache-Control'], first.headers['Cache-Control'])
        self.assertEqual(len(mail.outbox), 0)
        call_command('dispatch_reset_email', '--once')
        self.assertEqual(len(mail.outbox), 1)
        first_code = _extract_otp(mail.outbox[0].body)
        self.assertRegex(first_code, r'^[0-9]{6}$')
        first_record = PasswordResetChallenge.objects.get(pk=first.data['challenge_id'])
        self.assertNotEqual(first_record.verifier, first_code)
        self.assertTrue(first_record.active)

        second = self.issue(user.email, at=now + timedelta(seconds=60))
        self.assertEqual(second.status_code, 200)
        self.assertNotEqual(first.data['challenge_id'], second.data['challenge_id'])
        call_command('dispatch_reset_email')
        self.assertEqual(len(mail.outbox), 2)
        first_record.refresh_from_db()
        self.assertFalse(first_record.active)
        code = _extract_otp(mail.outbox[1].body)
        self.assertRegex(code, r'^[0-9]{6}$')
        self.assertNotEqual(first_code, code)
        self.assertEqual(self.confirm(user.email, first_record.pk, first_code).status_code, 400)
        for value, secret, confirmation in (
            ('12ab', 'BrandNewPassword123!', None),
            (code, 'BrandNewPassword123!', 'WrongMatch123!'),
            (code, '123', None),
        ):
            self.assertEqual(self.confirm(
                user.email, second.data['challenge_id'], value, password=secret, confirmation=confirmation,
            ).status_code, 400)
        self.assertEqual(self.confirm(user.email, second.data['challenge_id'], code).status_code, 200)
        self.assertEqual(self.confirm(user.email, second.data['challenge_id'], code).status_code, 400)
        self.assertEqual(self.client.post(self.login_url, {
            'username': user.username, 'password': 'BrandNewPassword123!',
        }).status_code, 200)
        self.assertEqual(self.client.post(self.login_url, {
            'username': user.username, 'password': 'OldPassword123!',
        }).status_code, 401)

    def test_password_reset_otp_lockout_and_expiry(self):
        user = User.objects.create_user(username='lockout', email='lockout@test.com', password='OldPassword123!')
        now = timezone.now()
        issue = self.issue(user.email, at=now)
        record = PasswordResetChallenge.objects.get(pk=issue.data['challenge_id'])
        call_command('dispatch_reset_email')
        valid = _extract_otp(mail.outbox[0].body)
        wrong = '999999' if valid != '999999' else '888888'
        for count in range(1, 6):
            response = self.confirm(user.email, record.pk, wrong)
            self.assertEqual(response.status_code, 400)
            self.assertEqual(response.data, {'detail': INVALID_PROOF})
            record.refresh_from_db()
            self.assertEqual(record.failures, count)
            self.assertEqual(record.active, count < 5)
        self.assertEqual(self.confirm(user.email, record.pk, valid).status_code, 400)

        fresh = self.issue(user.email, at=now + timedelta(seconds=60))
        call_command('dispatch_reset_email')
        new_code = _extract_otp(mail.outbox[-1].body)
        expired_time = now + timedelta(minutes=11)
        self.assertEqual(self.confirm(user.email, fresh.data['challenge_id'], new_code, at=expired_time).status_code, 400)
        user.refresh_from_db()
        self.assertTrue(user.check_password('OldPassword123!'))

    def test_password_reset_email_content_and_smtp_failure_handling(self):
        import ssl
        from config.email_backend import SSLEmailBackend

        user = User.objects.create_user(username='sita_reset', email='sita.reset@test.com')
        now = timezone.now()
        self.assertEqual(self.issue(user.email, at=now).status_code, 200)
        call_command('dispatch_reset_email')
        sent = mail.outbox[0]
        self.assertIn('Password Reset Code', sent.subject)
        self.assertIn(f'Username: {user.username}', sent.body)
        self.assertIn('10 minutes', sent.body)
        otp = _extract_otp(sent.body)
        self.assertRegex(otp, r'^[0-9]{6}$')
        self.assertIn(otp, sent.alternatives[0][0])

        with patch('apps.authentication.recovery.get_connection', side_effect=OSError('private provider diagnostic')):
            second = self.issue(user.email, at=now + timedelta(seconds=60))
            self.assertEqual(second.status_code, 200)
            with self.assertLogs('apps.authentication.recovery', level='WARNING') as logs:
                call_command('dispatch_reset_email')
        record = PasswordResetChallenge.objects.get(pk=second.data['challenge_id'])
        self.assertEqual(record.dispatch_state, STATE.UNCERTAIN)
        self.assertNotIn('private provider diagnostic', '\n'.join(logs.output))
        self.assertEqual(record.delivery_attempts, 1)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIsInstance(SSLEmailBackend(fail_silently=True).ssl_context, ssl.SSLContext)

    def test_tokens_blacklisted_on_change_password_and_reset_confirm(self):
        """
        Verify that all outstanding refresh tokens for a user are blacklisted
        when changing password or confirming a password reset.
        """
        from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken

        user = User.objects.create_user(
            username='token_test_user',
            email='tokentest@example.com',
            password='InitialPassword123!',
        )

        # Login twice to generate two outstanding refresh tokens
        login1 = self.client.post(self.login_url, {'username': 'token_test_user', 'password': 'InitialPassword123!'})
        login2 = self.client.post(self.login_url, {'username': 'token_test_user', 'password': 'InitialPassword123!'})
        refresh1 = login1.data['refresh']
        refresh2 = login2.data['refresh']

        user_outstanding = OutstandingToken.objects.filter(user=user)
        self.assertGreaterEqual(user_outstanding.count(), 2)

        # Change password
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login1.data['access']}")
        change_res = self.client.post(self.change_password_url, {
            'old_password': 'InitialPassword123!',
            'new_password': 'NewPassword456!',
            'new_password2': 'NewPassword456!',
        })
        self.assertEqual(change_res.status_code, status.HTTP_200_OK)

        # Both tokens must now be blacklisted
        self.assertEqual(
            BlacklistedToken.objects.filter(token__user=user).count(),
            user_outstanding.count(),
        )
        self.assertIn(
            self.client.post(self.refresh_url, {'refresh': refresh1}).status_code,
            [status.HTTP_400_BAD_REQUEST, status.HTTP_401_UNAUTHORIZED],
        )
        self.assertIn(
            self.client.post(self.refresh_url, {'refresh': refresh2}).status_code,
            [status.HTTP_400_BAD_REQUEST, status.HTTP_401_UNAUTHORIZED],
        )

        # Now login with new password and reset password via email OTP
        login3 = self.client.post(self.login_url, {'username': 'token_test_user', 'password': 'NewPassword456!'})
        self.assertEqual(login3.status_code, status.HTTP_200_OK)
        refresh3 = login3.data['refresh']

        self.client.credentials()
        issue = self.client.post(self.password_reset_url, {'email': 'tokentest@example.com'})
        call_command('dispatch_reset_email')
        otp = _extract_otp(mail.outbox[-1].body)
        self.assertRegex(otp, r'^\d{6}$')

        reset_confirm_res = self.client.post(self.password_reset_confirm_url, {
            'email': 'tokentest@example.com',
            'challenge_id': issue.data['challenge_id'],
            'otp': otp,
            'new_password': 'FinalPassword789!',
            'new_password2': 'FinalPassword789!',
        })
        self.assertEqual(reset_confirm_res.status_code, status.HTTP_200_OK)

        # Refresh with token3 must now also fail
        self.assertIn(
            self.client.post(self.refresh_url, {'refresh': refresh3}).status_code,
            [status.HTTP_400_BAD_REQUEST, status.HTTP_401_UNAUTHORIZED],
        )

    def test_reset_commit_failure_rolls_back_password_credential_revision_and_consumption(self):
        user = User.objects.create_user(
            username='reset-rollback', email='reset-rollback@example.invalid', password='InitialPassword123!',
        )
        credentials = self.client.post(self.login_url, {
            'username': user.username, 'password': 'InitialPassword123!',
        }).data
        handle = self.issue(user.email).data['challenge_id']
        call_command('dispatch_reset_email')
        code = _extract_otp(mail.outbox[0].body)
        original_revision = user.auth_revision

        def fail_after_blacklist(uid, *, using):
            revoke_refresh_tokens(uid, using=using)
            self.assertTrue(BlacklistedToken.objects.filter(token__user_id=uid).exists())
            raise RuntimeError('Synthetic reset transaction failure')

        with patch('apps.authentication.session_tokens.revoke_refresh_tokens', side_effect=fail_after_blacklist):
            with self.assertRaisesMessage(RuntimeError, 'Synthetic reset transaction failure'):
                self.confirm(user.email, handle, code)

        user.refresh_from_db()
        self.assertTrue(user.check_password('InitialPassword123!'))
        self.assertEqual(user.auth_revision, original_revision)
        challenge = PasswordResetChallenge.objects.get(pk=handle)
        self.assertTrue(challenge.active)
        self.assertIsNone(challenge.consumed_at)
        self.assertEqual(challenge.failures, 0)
        self.assertFalse(BlacklistedToken.objects.filter(token__user=user).exists())
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {credentials['access']}")
        self.assertEqual(self.client.get(reverse('authentication:profile')).status_code, 200)
        self.client.credentials()
        self.assertEqual(self.confirm(user.email, handle, code).status_code, 200)
        self.assertEqual(self.client.post(self.refresh_url, {'refresh': credentials['refresh']}).status_code, 401)

    def test_login_throttling_triggers_429(self):
        for _ in range(30):
            response = self.client.post(self.login_url, {'username': 'throttle-probe', 'password': 'wrong'})
            self.assertEqual(response.status_code, 401)
        blocked = self.client.post(
            self.login_url, {'username': 'other-probe', 'password': 'wrong'},
            HTTP_X_FORWARDED_FOR='192.0.2.50',
        )
        self.assertEqual(blocked.status_code, 429)
        self.assertGreater(int(blocked.headers['Retry-After']), 0)
        self.assertEqual(AuthRateBucket.objects.get(scope='login').count, 30)

    def test_profile_email_freeze_and_authorized_change_revoke_sessions(self):
        user = User.objects.create_user(username='identity', email='identity@test.com', password='InitialPassword123!')
        credentials = self.client.post(self.login_url, {'username': user.username, 'password': 'InitialPassword123!'}).data
        issued = self.issue(user.email)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {credentials['access']}")
        profile_url = reverse('authentication:profile')
        self.assertEqual(self.client.patch(profile_url, {'city': 'Damak'}, format='json').status_code, 200)
        refused = self.client.patch(profile_url, {'email': 'new@test.com'}, format='json')
        self.assertEqual(refused.status_code, 400)
        self.assertIn('email', refused.data)
        user.refresh_from_db()
        self.assertEqual((user.email, user.city, user.auth_revision), ('identity@test.com', 'Damak', 1))
        user.email = 'authorized@test.com'
        user.save(update_fields=['email'])
        self.assertEqual(self.client.get(profile_url).status_code, 401)
        self.assertEqual(self.client.post(self.refresh_url, {'refresh': credentials['refresh']}).status_code, 401)
        challenge = PasswordResetChallenge.objects.get(pk=issued.data['challenge_id'])
        self.assertFalse(challenge.active)

    def test_logout_rejects_foreign_refresh_without_revoking_current_access(self):
        a = User.objects.create_user(username='a', email='a@test.com', password='InitialPassword123!')
        b = User.objects.create_user(username='b', email='b@test.com', password='InitialPassword123!')
        first, second = [
            self.client.post(self.login_url, {'username': u.username, 'password': 'InitialPassword123!'}).data
            for u in (a, b)
        ]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {first['access']}")
        self.assertEqual(self.client.post(self.logout_url, {'refresh': second['refresh']}).status_code, 400)
        self.assertEqual(self.client.post(self.refresh_url, {'refresh': second['refresh']}).status_code, 200)
        self.assertEqual(self.client.post(self.logout_url, {'refresh': first['refresh']}).status_code, 200)
        self.assertEqual(self.client.get(reverse('authentication:profile')).status_code, 200)


class RoleBasedAccessTests(APITestCase):
    """Role-based access control: customer, seller and admin."""

    def setUp(self):
        self.customer = User.objects.create_user(
            username='cust', email='cust@example.com', password='Fest!val2083x', role='customer')
        self.seller = User.objects.create_user(
            username='sell', email='sell@example.com', password='Fest!val2083x', role='seller')
        self.admin = User.objects.create_user(
            username='boss', email='boss@example.com', password='Fest!val2083x', role='admin')

    def _as(self, user):
        self.client.force_authenticate(user=user)

    def test_anonymous_is_rejected(self):
        for name in ('authentication:user-list', 'authentication:my-permissions',
                     'authentication:demo-customer'):
            self.assertEqual(self.client.get(reverse(name)).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_demo_areas_allow_only_matching_role(self):
        matrix = {
            'authentication:demo-customer': {self.customer: 200, self.seller: 403, self.admin: 403},
            'authentication:demo-seller': {self.customer: 403, self.seller: 200, self.admin: 403},
            'authentication:demo-admin': {self.customer: 403, self.seller: 403, self.admin: 200},
        }
        for url_name, expectations in matrix.items():
            for user, expected in expectations.items():
                self._as(user)
                response = self.client.get(reverse(url_name))
                self.assertEqual(response.status_code, expected, f'{url_name} as {user.role}')

    def test_my_permissions_reports_role_and_permissions(self):
        self._as(self.customer)
        data = self.client.get(reverse('authentication:my-permissions')).json()
        self.assertEqual(data['role'], 'customer')
        self.assertNotIn('users.list', data['permissions'])
        self._as(self.admin)
        data = self.client.get(reverse('authentication:my-permissions')).json()
        self.assertIn('users.change_role', data['permissions'])

    def test_only_admin_can_list_and_view_users(self):
        self._as(self.customer)
        self.assertEqual(self.client.get(reverse('authentication:user-list')).status_code, 403)
        self._as(self.seller)
        self.assertEqual(
            self.client.get(reverse('authentication:user-detail', args=[self.customer.pk])).status_code, 403)
        self._as(self.admin)
        response = self.client.get(reverse('authentication:user-list'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['count'], 3)

    def test_admin_can_change_role_and_deactivate_user(self):
        self._as(self.admin)
        url = reverse('authentication:user-detail', args=[self.customer.pk])
        response = self.client.patch(url, {'role': 'seller'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.role, 'seller')

        response = self.client.patch(url, {'is_active': False}, format='json')
        self.assertEqual(response.status_code, 200)
        # a deactivated user can no longer log in
        self.client.force_authenticate(user=None)
        login = self.client.post(reverse('token_obtain_pair'),
                                 {'username': 'cust', 'password': 'Fest!val2083x'}, format='json')
        self.assertEqual(login.status_code, 401)

    def test_admin_cannot_change_own_role_or_status(self):
        self._as(self.admin)
        url = reverse('authentication:user-detail', args=[self.admin.pk])
        self.assertEqual(self.client.patch(url, {'role': 'customer'}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(url, {'is_active': False}, format='json').status_code, 400)

    def test_admin_cannot_edit_other_user_fields(self):
        self._as(self.admin)
        url = reverse('authentication:user-detail', args=[self.customer.pk])
        self.client.patch(url, {'email': 'hacked@example.com', 'username': 'hacked'}, format='json')
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.email, 'cust@example.com')
        self.assertEqual(self.customer.username, 'cust')

    def test_superuser_gets_admin_role(self):
        su = User.objects.create_superuser(username='root', email='root@example.com', password='Fest!val2083x')
        self.assertEqual(su.role, 'admin')

    def test_django_admin_post_preserves_handling_of_malformed_account_ids(self):
        actor = User.objects.create_superuser(
            username='operator', email='operator@example.invalid', password='Synthetic-Operator-123!',
        )
        self.client.force_login(actor)
        malformed = 'not-an-account'
        with patch('apps.authentication.admin.lock_accounts', wraps=lock_accounts) as locked:
            change = self.client.post(reverse('admin:authentication_user_change', args=[malformed]), {})
            locked.assert_called_once_with([actor.pk])
            locked.reset_mock()
            password = self.client.post(reverse('admin:auth_user_password_change', args=[malformed]), {})
            locked.assert_called_once_with([actor.pk])
        self.assertRedirects(change, reverse('admin:index'), fetch_redirect_response=False)
        self.assertEqual(password.status_code, 404)

    def test_django_admin_post_unquotes_and_locks_the_password_change_target(self):
        actor = User.objects.create_superuser(
            username='operator', email='operator@example.invalid', password='Synthetic-Operator-123!',
        )
        self.client.force_login(actor)
        target = self.customer
        encoded_id = quote(f'+{target.pk}')
        password = 'Synthetic-Updated-Password-458!'
        with patch('apps.authentication.admin.lock_accounts', wraps=lock_accounts) as locked:
            response = self.client.post(reverse('admin:auth_user_password_change', args=[encoded_id]), {
                'usable_password': 'true', 'password1': password, 'password2': password,
            })
            locked.assert_called_once_with([actor.pk, target.pk])
        self.assertRedirects(
            response, reverse('admin:authentication_user_change', args=[target.pk]), fetch_redirect_response=False,
        )
        original_revision = target.auth_revision
        target.refresh_from_db()
        self.assertTrue(target.check_password(password))
        self.assertEqual(target.auth_revision, original_revision + 1)


class SecurityHardeningAuthTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username='sec_user',
            email='sec@test.com',
            password='StrongPassword123!',
            role='customer',
        )
        self.reset_url = reverse('authentication:password-reset')
        self.confirm_url = reverse('authentication:password-reset-confirm')

    def test_otp_60s_cooldown_and_no_enumeration_for_unknown_email(self):
        now = timezone.now()
        for address in (self.user.email, 'missing@test.com'):
            with patch('apps.authentication.recovery.timezone.now', return_value=now):
                initial = self.client.post(self.reset_url, {'email': address})
            with patch('apps.authentication.recovery.timezone.now', return_value=now + timedelta(seconds=59)):
                suppressed = self.client.post(self.reset_url, {'email': address})
            self.assertEqual(initial.status_code, 200)
            self.assertEqual(suppressed.status_code, 200)
            self.assertEqual(initial.data, suppressed.data)
            with patch('apps.authentication.recovery.timezone.now', return_value=now + timedelta(seconds=60)):
                after = self.client.post(self.reset_url, {'email': address})
            self.assertEqual(after.status_code, 200)
            self.assertNotEqual(after.data['challenge_id'], initial.data['challenge_id'])

    def test_otp_lockout_logs_to_security_without_exposing_otp(self):
        result = self.client.post(self.reset_url, {'email': self.user.email})
        call_command('dispatch_reset_email')
        code = _extract_otp(mail.outbox[-1].body)
        wrong = '000000' if code != '000000' else '111111'
        payload = {
            'email': self.user.email, 'challenge_id': result.data['challenge_id'], 'otp': wrong,
            'new_password': 'AnotherPassword123!', 'new_password2': 'AnotherPassword123!',
        }
        for _ in range(4):
            self.assertEqual(self.client.post(self.confirm_url, payload).status_code, 400)
        with self.assertLogs('security', level='WARNING') as logs:
            response = self.client.post(self.confirm_url, payload)
        self.assertEqual(response.status_code, 400)
        joined = '\n'.join(logs.output)
        self.assertIn('OTP lockout triggered', joined)
        self.assertNotIn(code, joined)
        self.assertNotIn(wrong, joined)
        self.assertNotIn(self.user.email, joined)

    def test_rolling_otp_failures_cross_resends_and_recover_one_slot(self):
        start = timezone.now()
        address = self.user.email
        for issue_offset in (0, 5):
            with patch('apps.authentication.recovery.timezone.now', return_value=start + timedelta(minutes=issue_offset)):
                issue = self.client.post(self.reset_url, {'email': address})
            payload = {
                'email': address, 'challenge_id': issue.data['challenge_id'], 'otp': '123456',
                'new_password': 'AnotherPassword123!', 'new_password2': 'AnotherPassword123!',
            }
            for offset in range(5):
                with patch('apps.authentication.recovery.timezone.now', return_value=start + timedelta(minutes=issue_offset + offset)):
                    self.assertEqual(self.client.post(self.confirm_url, payload).status_code, 400)

        identity = RecoveryIdentity.objects.get()
        self.assertEqual(len(identity.failure_times), 10)
        with patch('apps.authentication.recovery.timezone.now', return_value=start + timedelta(minutes=29, seconds=59)):
            blocked = self.client.post(self.reset_url, {'email': address})
        self.assertEqual(blocked.data['challenge_id'], issue.data['challenge_id'])
        with patch('apps.authentication.recovery.timezone.now', return_value=start + timedelta(minutes=30)):
            resumed = self.client.post(self.reset_url, {'email': address})
        self.assertNotEqual(resumed.data['challenge_id'], issue.data['challenge_id'])
        identity.refresh_from_db()
        self.assertEqual(len(identity.failure_times), 9)

    def test_same_execution_retry_and_uncertain_send_are_fenced(self):
        start = timezone.now()
        issued = self.client.post(self.reset_url, {'email': self.user.email})
        code_mint = 'apps.authentication.recovery.secrets.randbelow'
        with patch(code_mint, return_value=17) as rng:
            delivery = claim_delivery(issued.data['challenge_id'], self.user.pk)
            self.assertIsNotNone(delivery)
            self.assertIsNone(claim_delivery(issued.data['challenge_id'], self.user.pk))
            initial = PasswordResetChallenge.objects.get(pk=delivery.challenge_id)
            connection_one, connection_two = MagicMock(), MagicMock()
            connection_one.open.side_effect = TimeoutError()
            connection_two.send_messages.return_value = 1
            stop = MagicMock(spec=Event)
            stop.wait.return_value = False
            current_time = [start + timedelta(seconds=1)]
            def advance(seconds):
                self.assertEqual(seconds, 30)
                current_time[0] += timedelta(seconds=seconds)
                return False
            stop.wait.side_effect = advance
            with (
                patch('apps.authentication.recovery.timezone.now', side_effect=lambda: current_time[0]),
                patch('apps.authentication.recovery.get_connection', side_effect=[connection_one, connection_two]),
            ):
                dispatch_claim(delivery, stop)
            rng.assert_called_once()
        connection_one.send_messages.assert_not_called()
        delivered = connection_two.send_messages.call_args.args[0][0]
        self.assertEqual(_extract_otp(delivered.body), '000017')
        record = PasswordResetChallenge.objects.get(pk=delivery.challenge_id)
        self.assertEqual(record.delivery_attempts, 2)
        self.assertEqual(record.dispatch_state, STATE.SENT)
        self.assertNotEqual(record.verifier, '000017')
        connection_two.send_messages.assert_called_once()
        self.assertEqual((record.claim, record.verifier, record.expires_at), (
            initial.claim, initial.verifier, initial.expires_at,
        ))

        with patch('apps.authentication.recovery.timezone.now', return_value=start + timedelta(seconds=61)):
            new = self.client.post(self.reset_url, {'email': self.user.email})
        crashed = claim_delivery(new.data['challenge_id'], self.user.pk)
        connection = MagicMock()
        connection.send_messages.side_effect = TimeoutError()
        with patch('apps.authentication.recovery.get_connection', return_value=connection) as provider:
            dispatch_claim(crashed, Event())
            provider.assert_called_once()
        self.assertIsNone(claim_delivery(new.data['challenge_id'], self.user.pk))
        unknown = PasswordResetChallenge.objects.get(pk=crashed.challenge_id)
        self.assertEqual(unknown.dispatch_state, STATE.UNCERTAIN)
        self.assertEqual(unknown.delivery_attempts, 1)

    def test_permanent_smtp_setup_failure_does_not_retry_or_submit(self):
        handle = self.client.post(self.reset_url, {'email': self.user.email}).data['challenge_id']
        delivery = claim_delivery(handle, self.user.pk)
        connection = MagicMock()
        connection.open.side_effect = smtplib.SMTPAuthenticationError(535, b'private provider diagnostic')
        stop = MagicMock(spec=Event)
        with (
            patch('apps.authentication.recovery.get_connection', return_value=connection) as transport,
            self.assertLogs('apps.authentication.recovery', level='WARNING') as logs,
        ):
            dispatch_claim(delivery, stop)
        transport.assert_called_once()
        stop.wait.assert_not_called()
        connection.send_messages.assert_not_called()
        row = PasswordResetChallenge.objects.get(pk=handle)
        self.assertEqual((row.dispatch_state, row.delivery_attempts, row.retry_at), (STATE.FAILED, 1, None))
        self.assertNotIn('private provider diagnostic', '\n'.join(logs.output))

    def test_retry_reservation_rejects_both_early_and_expired_attempts(self):
        handle = self.client.post(self.reset_url, {'email': self.user.email}).data['challenge_id']
        delivery = claim_delivery(handle, self.user.pk)
        initial = PasswordResetChallenge.objects.get(pk=handle)
        start = initial.issued_at
        with patch('apps.authentication.recovery.timezone.now', return_value=start):
            self.assertTrue(schedule_retry(delivery))
        for time in (start + timedelta(seconds=30, microseconds=-1), initial.expires_at):
            with self.subTest(time=time), patch('apps.authentication.recovery.timezone.now', return_value=time):
                self.assertFalse(reserve_retry(delivery))
            row = PasswordResetChallenge.objects.get(pk=handle)
            self.assertEqual(row.delivery_attempts, 1)
            self.assertEqual(row.dispatch_state, STATE.RETRY_WAIT)
            self.assertEqual((row.claim, row.verifier, row.expires_at), (
                initial.claim, initial.verifier, initial.expires_at,
            ))

    def test_dispatch_remains_claimable_when_worker_exits_before_claim_commit(self):
        handle = self.client.post(self.reset_url, {'email': self.user.email}).data['challenge_id']
        pending = PasswordResetChallenge.objects.get(pk=handle)
        self.assertEqual((pending.dispatch_state, pending.claim, pending.verifier), (STATE.PENDING, None, ''))
        with self.assertRaisesMessage(RuntimeError, 'Synthetic interruption before claim commit'):
            with transaction.atomic():
                self.assertIsNotNone(claim_delivery(handle, self.user.pk))
                raise RuntimeError('Synthetic interruption before claim commit')
        pending.refresh_from_db()
        self.assertEqual(
            (pending.dispatch_state, pending.claim, pending.verifier, pending.delivery_attempts),
            (STATE.PENDING, None, '', 0),
        )
        call_command('dispatch_reset_email')
        self.assertEqual(len(mail.outbox), 1)
        pending.refresh_from_db()
        self.assertEqual((pending.dispatch_state, pending.delivery_attempts), (STATE.SENT, 1))

    def test_worker_loss_during_retry_wait_does_not_resume_or_mint_another_code(self):
        handle = self.client.post(self.reset_url, {'email': self.user.email}).data['challenge_id']
        delivery = claim_delivery(handle, self.user.pk)
        self.assertTrue(schedule_retry(delivery))
        row = PasswordResetChallenge.objects.get(pk=handle)
        with (
            patch('apps.authentication.recovery.timezone.now', return_value=row.retry_at),
            patch('apps.authentication.recovery.secrets.randbelow') as rng,
            patch('apps.authentication.recovery.get_connection') as provider,
        ):
            call_command('dispatch_reset_email')
        rng.assert_not_called()
        provider.assert_not_called()
        row.refresh_from_db()
        self.assertEqual((row.dispatch_state, row.delivery_attempts), (STATE.RETRY_WAIT, 1))
        with patch('apps.authentication.recovery.timezone.now', return_value=row.expires_at):
            maintain_dispatch()
        row.refresh_from_db()
        self.assertEqual((row.dispatch_state, row.delivery_attempts, row.verifier), (STATE.FAILED, 1, ''))

    def test_worker_loss_after_smtp_acceptance_before_outcome_does_not_redispatch(self):
        handle = self.client.post(self.reset_url, {'email': self.user.email}).data['challenge_id']
        delivery = claim_delivery(handle, self.user.pk)
        connection = MagicMock()
        connection.send_messages.return_value = 1
        with (
            patch('apps.authentication.recovery.get_connection', return_value=connection),
            patch('apps.authentication.recovery.record_delivery', side_effect=RuntimeError('Synthetic worker exit')),
            self.assertRaisesMessage(RuntimeError, 'Synthetic worker exit'),
        ):
            dispatch_claim(delivery, Event())
        connection.send_messages.assert_called_once()
        row = PasswordResetChallenge.objects.get(pk=handle)
        self.assertEqual((row.dispatch_state, row.delivery_attempts, row.claim), (STATE.SENDING, 1, delivery.fence))
        with (
            patch('apps.authentication.recovery.get_connection') as provider,
            patch('apps.authentication.recovery.secrets.randbelow') as rng,
        ):
            call_command('dispatch_reset_email')
        provider.assert_not_called()
        rng.assert_not_called()
        with patch('apps.authentication.recovery.timezone.now', return_value=row.expires_at):
            maintain_dispatch()
        row.refresh_from_db()
        self.assertEqual((row.dispatch_state, row.delivery_attempts, row.verifier), (STATE.UNCERTAIN, 1, ''))

    def test_lost_worker_does_not_resume_committed_claim_and_cleanup_settles(self):
        response = self.client.post(self.reset_url, {'email': self.user.email})
        handle = response.data['challenge_id']
        self.assertIsNotNone(claim_delivery(handle, self.user.pk))
        with patch('apps.authentication.recovery.get_connection') as provider:
            call_command('dispatch_reset_email')
            provider.assert_not_called()
        record = PasswordResetChallenge.objects.get(pk=handle)
        self.assertEqual(record.dispatch_state, STATE.SENDING)
        with patch('apps.authentication.recovery.timezone.now', return_value=record.expires_at):
            maintain_dispatch()
        record.refresh_from_db()
        self.assertEqual(record.dispatch_state, STATE.UNCERTAIN)
        self.assertEqual(record.verifier, '')
        self.assertEqual(record.delivery_attempts, 1)

    @override_settings(ISOLATED_DEMO=False)
    def test_demo_seed_command_refuses_non_demo_process(self):
        from django.core.management.base import CommandError
        with self.assertRaises(CommandError):
            call_command('seed_riders')


    def test_legacy_tokens_and_token_model_admin_are_unavailable(self):
        from django.contrib import admin
        from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
        from rest_framework_simplejwt.tokens import RefreshToken

        legacy = RefreshToken.for_user(self.user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {legacy.access_token}')
        self.assertEqual(self.client.get(reverse('authentication:profile')).status_code, 401)
        self.assertEqual(self.client.post(reverse('token_refresh'), {'refresh': str(legacy)}).status_code, 401)
        self.assertTrue(OutstandingToken.objects.filter(user=self.user).exists())
        for token_model in (OutstandingToken, BlacklistedToken):
            self.assertFalse(admin.site.is_registered(token_model))

    def test_recovery_disabled_configuration_does_not_dispatch_or_print(self):
        for overrides in (
            {'OTP_VERIFIER_KEY': ''},
            {'EMAIL_BACKEND': 'django.core.mail.backends.console.EmailBackend', 'OTP_TEST_MAIL': False},
        ):
            with self.settings(**overrides), patch('apps.authentication.recovery.get_connection') as provider:
                self.assertEqual(self.client.post(self.reset_url, {'email': self.user.email}).status_code, 200)
                from django.core.management.base import CommandError
                with self.assertRaises(CommandError):
                    call_command('dispatch_reset_email')
                provider.assert_not_called()
        self.assertFalse(PasswordResetChallenge.objects.filter(dispatch_state=STATE.PENDING).exists())


    def test_watch_mode_stops_gracefully_after_bounded_idle_wait(self):
        import signal

        class StoppingEvent(Event):
            def wait(self, timeout=None):
                self.set()
                observed_waits.append(timeout)
                return True

        observed_waits = []
        stop = StoppingEvent()
        module = 'apps.authentication.management.commands.dispatch_reset_email'
        with (
            patch(f'{module}.Event', return_value=stop),
            patch(f'{module}.signal.signal', return_value=signal.SIG_DFL) as register,
            patch(f'{module}.close_old_connections') as close_connections,
            patch(f'{module}.maintain_dispatch') as cleanup,
            patch(f'{module}.dispatch_batch', return_value=0) as batch,
        ):
            call_command('dispatch_reset_email', '--watch')
        close_connections.assert_called_once_with()
        cleanup.assert_called_once_with()
        batch.assert_called_once_with(stop)
        self.assertEqual(observed_waits, [2])
        self.assertIs(register.call_args_list[-2].args[1], signal.SIG_DFL)
        self.assertIs(register.call_args_list[-1].args[1], signal.SIG_DFL)
