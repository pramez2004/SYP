"""Private historical development service. No migration or provisioning path."""

import os
import re
import sys
from pathlib import Path


def require(condition):
    if not condition:
        raise SystemExit('Historical runtime verification failed')


def verify():
    from django.db import connection
    from django.db.migrations.executor import MigrationExecutor

    project, system, pair = (os.environ[k] for k in ('CB_CLUSTER', 'CB_SYSTEM', 'CB_PAIR'))
    identity = f'{project} {system} {pair}\n'
    require(re.fullmatch(r'cbhist-[a-f0-9]{24} [1-9][0-9]{18} [a-f0-9]{64}\n', identity))
    marker = Path('/storage/.cb-pair')
    uploads = Path('/storage/uploads')
    require(not marker.is_symlink() and marker.is_file() and marker.read_bytes() == identity.encode())
    require(not uploads.is_symlink() and uploads.is_dir() and uploads.samefile('/app/media'))
    require(os.access('/app/media', os.R_OK | os.W_OK | os.X_OK))
    with connection.cursor() as cursor:
        cursor.execute("""
            SELECT current_database(), current_user, current_setting('cluster_name'),
                   current_setting('listen_addresses'), inet_server_addr() IS NULL,
                   current_setting('server_version_num'), pg_is_in_recovery()
        """)
        require(cursor.fetchone() == (
            'chaadbaad', 'cb_app', f'{project}-{system}', '', True, '190000', False,
        ))
        cursor.execute('SELECT app, name FROM public.django_migrations')
        applied = cursor.fetchall()
    executor = MigrationExecutor(connection)
    executor.loader.check_consistent_history(connection)
    require(len(applied) == 56 and set(applied) == set(executor.loader.disk_migrations))
    require(not executor.migration_plan(executor.loader.graph.leaf_nodes()))


def serve():
    """Drain this development listener on Docker stop, including keep-alive clients."""
    import signal

    from django.core.management import call_command
    from django.core.servers.basehttp import (
        ThreadedWSGIServer, WSGIRequestHandler, get_internal_wsgi_application,
    )
    from django.db import connections

    draining = False

    def request_stop(signum, frame):
        nonlocal draining
        draining = True

    signal.signal(signal.SIGTERM, request_stop)
    signal.signal(signal.SIGINT, request_stop)
    call_command('check')
    connections.close_all()
    application = get_internal_wsgi_application()

    def admit(environ, start_response):
        if draining:
            start_response('503 Service Unavailable', [('Content-Length', '0')])
            return []
        return application(environ, start_response)

    class Handler(WSGIRequestHandler):
        timeout = 5  # Bound inactive socket reads, including idle keep-alive waits.

        def handle_one_request(self):
            super().handle_one_request()
            if draining:
                self.close_connection = True

    # Leaving the context closes the listener, then joins non-daemon workers.
    with ThreadedWSGIServer(('127.0.0.1', 8000), Handler) as server:
        server.daemon_threads = False
        server.timeout = 0.1
        server.set_app(admit)
        while not draining:
            server.handle_request()


def main():
    keys = Path('/run/runtime-keys').read_bytes()
    require(re.fullmatch(rb'([a-f0-9]{64}\n){3}', keys))
    password, secret, signing = keys.decode('ascii').splitlines()
    require(len({password, secret, signing}) == 3)
    os.environ.update(
        DJANGO_SETTINGS_MODULE='config.settings', DEBUG='False', SECURE_SSL_REDIRECT='False',
        DB_NAME='chaadbaad', DB_USER='cb_app', DB_HOST='/var/run/postgresql', DB_PORT='5432',
        DB_PASSWORD=password, SECRET_KEY=secret, JWT_SIGNING_KEY=signing,
        PGCONNECT_TIMEOUT='3', PGREQUIREAUTH='scram-sha-256',
        EMAIL_BACKEND='django.core.mail.backends.dummy.EmailBackend',
        ESEWA_FORM_URL='https://payments.invalid/', ESEWA_STATUS_URL='https://payments.invalid/',
        KHALTI_BASE_URL='https://payments.invalid/', KHALTI_SECRET_KEY='', GROQ_API_KEY='',
    )
    sys.path.insert(0, '/app')
    import django
    django.setup()
    verify()
    if sys.argv[1:] == ['health']:
        from container.healthcheck import main as health
        health()
    else:
        require(len(sys.argv) == 1)
        serve()


if __name__ == '__main__':
    main()
