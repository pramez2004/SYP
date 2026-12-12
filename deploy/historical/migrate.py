"""Offline checks and explicit forward migration for one verified historical restore."""

import os
import re
import secrets
import sys
from hashlib import sha256
from importlib import import_module

# SHA-256 of the sorted 47 CB-INT-002C-R app.name entries, LF-separated without final LF.
LEDGER = '5f8998ca5d3d06b5acc5175798f008f9dc32030512d97f4a3daa6531997aa05b'
PENDING = [
    'authentication.0005_location_access_revision',
    'authentication.0006_authentication_protection',
    'authentication.0007_retire_legacy_reset_otps',
    'orders.0005_wallet_verification_integrity',
    'orders.0006_fulfillment_reservation_integrity',
    'orders.0007_checkout_identity',
    'orders.0008_order_rider_location',
    'orders.0009_delivery_pin_attempts',
    'pandits.0002_booking_integrity',
]


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def verify(connection, cluster, after):
    from django.db.migrations.executor import MigrationExecutor

    with connection.cursor() as cursor:
        cursor.execute("""
            SELECT current_database(), current_user, current_setting('cluster_name'),
                   current_setting('server_version_num'), current_setting('listen_addresses'),
                   inet_server_addr() IS NULL, pg_encoding_to_char(encoding), datlocprovider,
                   datcollate, datctype, datcollversion, pg_database_collation_actual_version(oid),
                   has_database_privilege('cb_app', oid, 'CONNECT'),
                   has_table_privilege('cb_app', 'public.django_migrations', 'INSERT,UPDATE,DELETE'),
                   has_sequence_privilege('cb_app', 'public.django_migrations_id_seq', 'USAGE')
            FROM pg_database WHERE datname = current_database()
        """)
        require(cursor.fetchone() == (
            'chaadbaad', 'cb_migrate', cluster, '190000', '', True, 'UTF8', 'c',
            'en_US.UTF-8', 'en_US.UTF-8', '2.41', '2.41', False, False, False,
        ), 'Wrong cluster, locale or privileges')
        cursor.execute('SELECT app, name FROM public.django_migrations')
        rows = [f'{app}.{name}' for app, name in cursor.fetchall()]
    previous = set(rows) - set(PENDING)
    require(len(rows) == (56 if after else 47) and len(previous) == 47
            and sha256('\n'.join(sorted(previous)).encode()).hexdigest() == LEDGER
            and set(rows) == (previous | set(PENDING) if after else previous), 'Unexpected ledger')
    executor = MigrationExecutor(connection)
    executor.loader.check_consistent_history(connection)
    plan = executor.migration_plan(executor.loader.graph.leaf_nodes())
    require(not any(reverse for _, reverse in plan)
            and [f'{node.app_label}.{node.name}' for node, _ in plan] == ([] if after else PENDING),
            'Unexpected migration plan')
    # Run the exact frozen checks, including the assigned-Khalti regex and PostgreSQL lock.
    from django.apps import apps
    with connection.schema_editor() as editor:
        import_module('apps.authentication.migrations.0006_authentication_protection').reject_identity_collisions(
            apps, editor)
        import_module('apps.orders.migrations.0005_wallet_verification_integrity').check_khalti_identities(
            apps, editor)
    print(f'{len(rows)} applied, {len(plan)} pending, four collision checks clear')


def main():
    phase, cluster = sys.argv[1:]
    require(phase in ('check', 'apply') and re.fullmatch(r'cbhist-[a-f0-9]{24}', cluster), 'Invalid stage')
    password = sys.stdin.readline().rstrip('\n')
    require(re.fullmatch(r'[a-f0-9]{64}', password), 'Invalid credential input')
    os.environ.update(
        DJANGO_SETTINGS_MODULE='config.settings', SECRET_KEY=secrets.token_hex(48), DEBUG='False',
        DB_HOST='/var/run/postgresql', DB_PORT='5432', DB_NAME='chaadbaad', DB_USER='cb_migrate',
        DB_PASSWORD=password, PGPASSFILE='/dev/null/deny-passfile', PGCONNECT_TIMEOUT='5',
        PGOPTIONS='-c lock_timeout=3000 -c statement_timeout=60000',
        EMAIL_BACKEND='django.core.mail.backends.dummy.EmailBackend',
    )
    sys.path.insert(0, '/app')
    import django
    django.setup()
    from django.db import connection
    verify(connection, cluster, after=False)
    if phase == 'apply':
        from container.migrate import main as migrate
        migrate()
        verify(connection, cluster, after=True)


if __name__ == '__main__':
    main()
