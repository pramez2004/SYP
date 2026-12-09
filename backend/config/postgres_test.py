"""Validate and use one separately authorized disposable PostgreSQL 16 cluster."""

import os
from pathlib import Path
import re
import stat
from uuid import uuid4

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.db import connections
from django.test.runner import DiscoverRunner

_CLUSTER_NAME = 'chaadbaad-disposable-test'
_DEFAULT_DATABASES = {'postgres', 'template0', 'template1'}


def _private_directory(path):
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) != 0o700:
        raise ImproperlyConfigured('PostgreSQL test directories must be owned by this user with mode 0700.')


def _metadata(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid():
        raise ImproperlyConfigured('PostgreSQL test cluster metadata must be a file owned by this user.')
    return path.read_text().splitlines()


def postgres_database():
    if os.name != 'posix' or os.environ.get('CB_TEST_PG_DISPOSABLE') != '1':
        raise ImproperlyConfigured('PostgreSQL tests require explicit authorization for a disposable local cluster.')

    directory = Path(os.environ.get('CB_TEST_PG_ROOT', ''))
    user = os.environ.get('CB_TEST_PG_USER', '')
    port = os.environ.get('CB_TEST_PG_PORT', '')
    if not directory.is_absolute() or ',' in str(directory) or not re.fullmatch(r'[a-z_][a-z0-9_]{0,62}', user):
        raise ImproperlyConfigured('Set CB_TEST_PG_ROOT to the private cluster root and CB_TEST_PG_USER to its test role.')
    if not re.fullmatch(r'[1-9][0-9]{0,4}', port) or int(port) > 65535:
        raise ImproperlyConfigured('Set CB_TEST_PG_PORT to the disposable cluster socket port.')

    data = directory / 'data'
    socket_dir = directory / 'socket'
    try:
        if directory != directory.resolve(strict=True):
            raise ImproperlyConfigured('Use the canonical PostgreSQL test root without symlinks.')
        for path in (directory, data, socket_dir):
            _private_directory(path)
        version = _metadata(data / 'PG_VERSION')
        pid_file = _metadata(data / 'postmaster.pid')
        port_and_socket = [port, str(socket_dir), '']
        if version != ['16'] or pid_file[1:2] != [str(data)] or pid_file[3:6] != port_and_socket:
            raise ImproperlyConfigured('The test root must contain a running PostgreSQL 16 cluster without TCP listeners.')
        socket = socket_dir / f'.s.PGSQL.{port}'
        socket_info = socket.lstat()
        if not stat.S_ISSOCK(socket_info.st_mode) or socket_info.st_uid != os.geteuid():
            raise ImproperlyConfigured('The PostgreSQL test socket must be owned by this user.')
        # PostgreSQL writes the same first five fields to both lock files.
        if _metadata(socket_dir / f'{socket.name}.lock')[:5] != pid_file[:5]:
            raise ImproperlyConfigured('The PostgreSQL test socket does not match its data directory.')
    except (OSError, UnicodeError, RuntimeError):
        raise ImproperlyConfigured('The disposable PostgreSQL 16 data directory and private socket are required.') from None

    # libpq reads PG* independently of Django. Remove failover, overrides, and credential lookups.
    for name in tuple(os.environ):
        if name.startswith('PG'):
            del os.environ[name]
    name = f'cb_test_{uuid4().hex}'
    return {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': name,
        'TEST': {'NAME': name},
        'HOST': str(socket_dir),
        'PORT': port,
        'USER': user,
        'PASSWORD': os.environ.get('CB_TEST_PG_PASSWORD', ''),
        'OPTIONS': {
            'connect_timeout': 5,
            'passfile': os.devnull,
            'sslmode': 'disable',
            'gssencmode': 'disable',
        },
    }


def _verify_target(connection, database):
    socket_dir = Path(database['HOST'])
    expected = (str(socket_dir.parent / 'data'), str(socket_dir), '', _CLUSTER_NAME, True, False)
    with connection.transaction():
        connection.execute('SET TRANSACTION READ ONLY')
        identity = connection.execute("""
            SELECT current_setting('data_directory'), current_setting('unix_socket_directories'),
                   current_setting('listen_addresses'), current_setting('cluster_name'),
                   inet_server_addr() IS NULL, pg_is_in_recovery()
        """).fetchone()
        if not 160000 <= connection.info.server_version < 170000 or identity != expected:
            raise ImproperlyConfigured('PostgreSQL test server identity did not match the disposable cluster.')
        locked, = connection.execute('SELECT pg_try_advisory_lock(252582001)').fetchone()
        if not locked:
            raise ImproperlyConfigured('The disposable PostgreSQL test cluster is already in use.')
        databases = {name for name, in connection.execute('SELECT datname FROM pg_database')}
        role_can_create, = connection.execute("""
            SELECT rolcreatedb OR rolsuper FROM pg_roles WHERE rolname = current_user
        """).fetchone()
        if databases != _DEFAULT_DATABASES or not role_can_create:
            raise ImproperlyConfigured('Use a fresh PostgreSQL test cluster with a test role that can create databases.')


class DisposablePostgresRunner(DiscoverRunner):
    """Give Django a fresh database and remove it through the verified connection."""

    def __init__(self, *, keepdb=False, parallel=0, **kwargs):
        if keepdb or parallel > 1:
            raise ImproperlyConfigured('PostgreSQL tests require a fresh database and --parallel 1 or the default.')
        # The runner owns create and drop. Django owns migrations and test isolation.
        super().__init__(keepdb=True, parallel=1, **kwargs)

    def run_tests(self, test_labels, **kwargs):
        import psycopg
        from psycopg import sql

        database = settings.DATABASES['default']
        try:
            control = psycopg.connect(
                dbname='postgres', host=database['HOST'], port=database['PORT'],
                user=database['USER'], password=database['PASSWORD'], autocommit=True, **database['OPTIONS'],
            )
        except psycopg.Error:
            raise ImproperlyConfigured('Could not open the disposable PostgreSQL test socket.') from None

        with control:
            _verify_target(control, database)
            target = sql.Identifier(database['NAME'])
            control.execute(sql.SQL('CREATE DATABASE {}').format(target))
            try:
                return super().run_tests(test_labels, **kwargs)
            finally:
                try:
                    connections.close_all()
                finally:
                    control.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(target))
