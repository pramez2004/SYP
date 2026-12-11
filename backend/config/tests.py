"""Regression evidence for the isolated backend test entrypoint and safeguards."""

from decimal import Decimal
import json
import os
from pathlib import Path
import shutil
import smtplib
import subprocess
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import skipUnless
from unittest.mock import MagicMock, patch

from django.conf import settings
from django.core import mail
from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase, override_settings

from apps.ai_assistant import groq_client
from apps.orders import payments

from .postgres_test import DisposablePostgresRunner, postgres_database
from .test_environment import UnexpectedNetworkCall

_BACKEND = Path(__file__).resolve().parent.parent

_FIXTURE_LAUNCHER = """
import os
from pathlib import Path
import runpy
import sys

def forbid_runtime_config(event, args):
    if event == 'open' and isinstance(args[0], (str, bytes)):
        if Path(os.fsdecode(args[0])).name in {'.env', 'settings.ini'}:
            raise AssertionError('Test settings opened a real or synthetic environment file')

class NoRuntimeSettings:
    def find_spec(self, fullname, *args):
        if fullname == 'config.settings':
            raise AssertionError('Test command imported runtime settings')

sys.addaudithook(forbid_runtime_config)
sys.meta_path.insert(0, NoRuntimeSettings())
sys.path.insert(1, sys.argv.pop(1))
sys.argv[0] = 'manage.py'
runpy.run_path('manage.py', run_name='__main__')
"""

_SETTINGS_PROBE = """
import os
from pathlib import Path

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.test import SimpleTestCase

class SettingsProbe(SimpleTestCase):
    def test_configuration_and_storage(self):
        self.assertEqual(settings.SETTINGS_MODULE, 'config.settings_test')
        self.assertEqual(settings.DATABASES['default']['ENGINE'], 'django.db.backends.sqlite3')
        self.assertEqual(settings.DATABASES['default']['NAME'], ':memory:')
        self.assertTrue(settings.SECRET_KEY.startswith('synthetic-'))
        self.assertTrue(settings.SIMPLE_JWT['SIGNING_KEY'].startswith('synthetic-'))
        self.assertTrue(settings.ESEWA_SECRET_KEY.startswith('synthetic-'))
        self.assertTrue(settings.KHALTI_SECRET_KEY.startswith('synthetic-'))
        self.assertTrue(settings.EMAIL_HOST_PASSWORD.startswith('synthetic-'))
        self.assertTrue(settings.ESEWA_STATUS_URL.startswith('https://esewa.chaadbaad.invalid/'))
        self.assertTrue(settings.KHALTI_BASE_URL.startswith('https://khalti.chaadbaad.invalid/'))
        self.assertEqual(settings.GROQ_API_KEY, '')
        self.assertEqual(settings.EMAIL_BACKEND, 'django.core.mail.backends.locmem.EmailBackend')
        self.assertTrue(settings.OTP_VERIFIER_KEY.startswith('synthetic-'))
        self.assertNotEqual(settings.OTP_VERIFIER_KEY, settings.SECRET_KEY)
        self.assertTrue(settings.OTP_TEST_MAIL)
        self.assertEqual(settings.CACHES['default']['BACKEND'], 'django.core.cache.backends.locmem.LocMemCache')
        media = Path(settings.MEDIA_ROOT)
        parent = media.parent
        self.assertEqual(Path(settings.STATIC_ROOT).parent, parent)
        self.assertEqual(Path(settings.FILE_UPLOAD_TEMP_DIR).parent, parent)
        inherited_temp = Path(os.environ['TMPDIR']).resolve()
        if os.name == 'posix':
            self.assertNotEqual(parent.parent.resolve(), inherited_temp)
            self.assertEqual(parent.parent.resolve(), Path('/tmp').resolve())
        else:
            self.assertEqual(parent.parent.resolve(), inherited_temp)
        self.assertTrue(parent.name.startswith('chaadbaad-test-'))
        name = default_storage.save('fixture.txt', ContentFile(b'synthetic fixture'))
        self.assertTrue((media / name).is_file())
        print('STORAGE_ROOT=' + str(parent), flush=True)
"""


class EntrypointTests(SimpleTestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.fixture = Path(temporary.name).resolve()
        inherited_temp = self.fixture / 'inherited-temp'
        inherited_temp.mkdir()
        self.env = {
            'DJANGO_SETTINGS_MODULE': 'config.settings',
            'DATABASE_URL': 'postgresql://fixture@fixture.invalid/development',
            'DB_NAME': 'development_fixture',
            'DB_HOST': 'fixture.invalid',
            'PGHOSTADDR': '192.0.2.10',
            'PGSERVICE': 'development-fixture',
            'SECRET_KEY': 'development-fixture',
            'JWT_SIGNING_KEY': 'development-fixture',
            'DEBUG': 'false',
            'ESEWA_SECRET_KEY': 'development-fixture',
            'ESEWA_STATUS_URL': 'https://fixture.invalid',
            'KHALTI_SECRET_KEY': 'development-fixture',
            'KHALTI_BASE_URL': 'https://fixture.invalid',
            'GROQ_API_KEY': 'development-fixture',
            'EMAIL_HOST_PASSWORD': 'development-fixture',
            'EMAIL_BACKEND': 'django.core.mail.backends.smtp.EmailBackend',
            'TMPDIR': str(inherited_temp),
        }
        # Windows child processes can need SystemRoot to load their assemblies.
        if os.name == 'nt' and 'SystemRoot' in os.environ:
            self.env['SystemRoot'] = os.environ['SystemRoot']
        shutil.copyfile(_BACKEND / 'manage.py', self.fixture / 'manage.py')
        config = self.fixture / 'config'
        config.mkdir()
        for name in ('__init__.py', 'settings.py', 'settings_common.py', 'settings_test.py',
                     'settings_test_postgres.py', 'test_environment.py', 'postgres_test.py',
                     'urls.py', 'list_queries.py'):
            shutil.copyfile(_BACKEND / 'config' / name, config / name)
        (config / 'settings.ini').write_text('[settings]\nSECRET_KEY = discovery-marker\n')
        (self.fixture / '.env').write_text('SECRET_KEY=discovery-marker\n')

    def run_fixture(self, *args):
        return subprocess.run(
            [sys.executable, '-E', '-B', '-c', _FIXTURE_LAUNCHER, str(_BACKEND), 'test', *args],
            cwd=self.fixture, env=self.env, timeout=15, capture_output=True, text=True, check=False,
        )

    def assert_storage_cleaned(self, result):
        paths = [line.partition('=')[2] for line in result.stdout.splitlines() if line.startswith('STORAGE_ROOT=')]
        self.assertEqual(len(paths), 1, result.stderr)
        storage_root = Path(paths[0])
        self.assertFalse(storage_root.exists())
        return storage_root

    def test_default_sqlite_ignores_inherited_runtime_settings_and_discovery_files(self):
        (self.fixture / 'settings_probe.py').write_text(_SETTINGS_PROBE)
        storage_roots = set()
        for _ in range(2):
            result = self.run_fixture('settings_probe', '--noinput')
            self.assertEqual(result.returncode, 0, result.stderr)
            storage_roots.add(self.assert_storage_cleaned(result))
        self.assertEqual(len(storage_roots), 2)

    def test_storage_is_removed_after_failed_test_with_explicit_sqlite_profile(self):
        (self.fixture / 'settings_probe.py').write_text(_SETTINGS_PROBE + "        self.fail('synthetic failure')\n")
        result = self.run_fixture('settings_probe', '--noinput', '--settings=config.settings_test')
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('AssertionError: synthetic failure', result.stderr)
        self.assert_storage_cleaned(result)

    def test_runtime_settings_and_runner_overrides_are_rejected(self):
        for flag in ('--settings=config.settings', '--settin=config.settings',
                     '--testr=django.test.runner.DiscoverRunner', '--pythonpath=.'):
            with self.subTest(flag=flag):
                result = self.run_fixture(flag)
                self.assertEqual(result.returncode, 2, result.stderr)
                self.assertIn('error:', result.stderr)

    def test_postgres_requires_explicit_independent_configuration(self):
        result = self.run_fixture('--settings=config.settings_test_postgres')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('require explicit authorization for a disposable local cluster', result.stderr)


class ProviderSafetyTests(SimpleTestCase):
    @override_settings(GROQ_API_KEY='synthetic-groq-test-key')
    def test_unmocked_provider_http_is_blocked_before_transport(self):
        tx = SimpleNamespace(amount=Decimal('100'), transaction_uuid='synthetic-order')
        with patch.object(groq_client, 'GROQ_CHAT_COMPLETIONS_URL', 'https://groq.chaadbaad.invalid/'):
            with patch('socket.getaddrinfo', side_effect=AssertionError('HTTP reached transport')):
                for request, args in (
                    (groq_client.call_groq_chat, ([{'role': 'user', 'content': 'test'}],)),
                    (payments.check_esewa_status, (tx,)),
                    (payments.lookup_khalti_payment, ('synthetic-pidx',)),
                ):
                    with self.subTest(provider=request.__name__):
                        with self.assertRaisesRegex(UnexpectedNetworkCall, 'urllib.Request'):
                            request(*args)

    def test_unmocked_smtp_is_blocked_before_creating_a_socket(self):
        with patch('socket.socket', side_effect=AssertionError('SMTP reached transport')):
            with self.assertRaisesRegex(UnexpectedNetworkCall, 'socket.getaddrinfo'):
                smtplib.SMTP('127.0.0.1', port=1, timeout=1)

    def test_provider_mock_can_inspect_request_and_return_json(self):
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b'{"status": "Completed"}'
        with patch('apps.orders.payments.urllib.request.urlopen', return_value=response) as urlopen:
            result = payments.lookup_khalti_payment('synthetic-pidx')

        request = urlopen.call_args.args[0]
        self.assertEqual(request.full_url, settings.KHALTI_BASE_URL + '/epayment/lookup/')
        self.assertEqual(request.method, 'POST')
        self.assertEqual(json.loads(request.data), {'pidx': 'synthetic-pidx'})
        self.assertEqual(result['status'], 'Completed')

    def test_email_stays_in_memory(self):
        with patch('smtplib.SMTP', side_effect=AssertionError('SMTP was used')):
            self.assertEqual(mail.send_mail('Synthetic subject', 'Test message', None, ['test@example.invalid']), 1)
        message, = mail.outbox
        self.assertEqual(message.to, ['test@example.invalid'])
        self.assertIn('@mail.chaadbaad.invalid', message.message()['Message-ID'])


class PostgresSafetyTests(SimpleTestCase):
    @skipUnless(os.name == 'posix', 'Private PostgreSQL socket checks require POSIX.')
    def test_postgres_requires_local_socket_root(self):
        with patch.dict(os.environ, {'CB_TEST_PG_DISPOSABLE': '1', 'CB_TEST_PG_ROOT': 'localhost'}, clear=True):
            with self.assertRaisesMessage(ImproperlyConfigured, 'private cluster root'):
                postgres_database()

    @skipUnless(os.name == 'posix', 'Private PostgreSQL socket checks require POSIX.')
    def test_postgres_does_not_reuse_database_or_fall_back_to_libpq_environment(self):
        with TemporaryDirectory() as name:
            root = Path(name).resolve()
            data = root / 'data'
            socket = root / 'socket'
            data.mkdir(mode=0o700)
            socket.mkdir(mode=0o700)
            (data / 'PG_VERSION').write_text('16\n')
            metadata = f'123\n{data}\n12345\n65432\n{socket}\n'
            (data / 'postmaster.pid').write_text(metadata + '\n')
            (socket / '.s.PGSQL.65432').touch()
            (socket / '.s.PGSQL.65432.lock').write_text(metadata)
            env = {
                'CB_TEST_PG_DISPOSABLE': '1',
                'CB_TEST_PG_ROOT': str(root),
                'CB_TEST_PG_PORT': '65432',
                'CB_TEST_PG_USER': 'synthetic_test_role',
                'DB_NAME': 'development_fixture',
                'PGHOSTADDR': '192.0.2.10',
                'PGSERVICEFILE': 'synthetic-service.conf',
            }
            with patch.dict(os.environ, env, clear=True):
                with patch('config.postgres_test.stat.S_ISSOCK', return_value=True):
                    database = postgres_database()
                    another = postgres_database()
                self.assertNotIn('PGHOSTADDR', os.environ)
                self.assertNotIn('PGSERVICEFILE', os.environ)

            self.assertEqual(database['HOST'], str(socket))
            self.assertEqual(database['USER'], 'synthetic_test_role')
            self.assertEqual(database['TEST']['NAME'], database['NAME'])
            self.assertRegex(database['NAME'], r'^cb_test_[0-9a-f]{32}$')
            self.assertNotEqual(database['NAME'], another['NAME'])
            self.assertEqual(database['OPTIONS']['passfile'], os.devnull)

    def test_postgres_rejects_non_posix_before_inspecting_target(self):
        platform = SimpleNamespace(name='nt', environ={'CB_TEST_PG_DISPOSABLE': '1'})
        with patch('config.postgres_test.os', platform):
            with patch('config.postgres_test.Path', side_effect=AssertionError('Target was inspected')):
                with self.assertRaisesMessage(ImproperlyConfigured, 'require explicit authorization'):
                    postgres_database()

    def test_postgres_runner_rejects_reuse_and_database_clones(self):
        with self.assertRaises(ImproperlyConfigured):
            DisposablePostgresRunner(keepdb=True)
        with self.assertRaises(ImproperlyConfigured):
            DisposablePostgresRunner(parallel=2)

    def _mock_control(self, *, version=160005, databases=('postgres', 'template0', 'template1')):
        database = {
            'HOST': '/synthetic/cluster/socket', 'PORT': '65432', 'USER': 'synthetic_test_role',
            'PASSWORD': '', 'NAME': 'cb_test_synthetic', 'OPTIONS': {},
        }
        control = MagicMock()
        control.info.server_version = version
        control.execute.side_effect = [
            None,  # SET TRANSACTION READ ONLY
            SimpleNamespace(fetchone=lambda: (
                '/synthetic/cluster/data', '/synthetic/cluster/socket', '',
                'chaadbaad-disposable-test', True, False,
            )),
            SimpleNamespace(fetchone=lambda: (True,)),
            [(name,) for name in databases],
            SimpleNamespace(fetchone=lambda: (True,)),
            None,  # CREATE DATABASE
            None,  # DROP DATABASE
        ]
        return database, control

    def test_postgres_runner_checks_identity_and_freshness_before_mutation(self):
        for args in ({'version': 190000}, {'databases': ('development_fixture', 'postgres')}):
            with self.subTest(args=args):
                database, control = self._mock_control(**args)
                with patch('config.postgres_test.settings', SimpleNamespace(DATABASES={'default': database})):
                    with patch('psycopg.connect', return_value=control):
                        with self.assertRaises(ImproperlyConfigured):
                            DisposablePostgresRunner().run_tests(())
                statements = [call.args[0] for call in control.execute.call_args_list]
                self.assertTrue(all(statement.lstrip().startswith(('SELECT', 'SET TRANSACTION'))
                                    for statement in statements))

    def test_postgres_runner_drops_its_database_after_test_setup_fails(self):
        database, control = self._mock_control()
        with patch('config.postgres_test.settings', SimpleNamespace(DATABASES={'default': database})):
            with patch('psycopg.connect', return_value=control):
                with patch('config.postgres_test.connections.close_all') as close:
                    with patch('django.test.runner.DiscoverRunner.run_tests', side_effect=ValueError('setup failed')):
                        with self.assertRaisesRegex(ValueError, 'setup failed'):
                            DisposablePostgresRunner().run_tests(())
        close.assert_called_once_with()
        create, drop = [call.args[0].as_string() for call in control.execute.call_args_list[-2:]]
        self.assertEqual(create, 'CREATE DATABASE "cb_test_synthetic"')
        self.assertEqual(drop, 'DROP DATABASE "cb_test_synthetic" WITH (FORCE)')
