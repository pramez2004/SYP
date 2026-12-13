"""Django half of the 56-only pre-grant gate. Run with -I -B on a verified stage."""
import os
import re
import secrets
import sys


def exact_history(rows, disk_nodes):
    # Preserve tuple boundaries even when an unexpected name contains a dot.
    if len(rows) != 56 or set(rows) != set(disk_nodes):
        raise SystemExit('Unexpected recovery history')


def main():
    if len(sys.argv) != 2 or not re.fullmatch(r'cbhist-[a-f0-9]{24}', sys.argv[1]):
        raise SystemExit('Invalid recovery project')
    password = sys.stdin.buffer.read(66)
    if not re.fullmatch(rb'[a-f0-9]{64}\n', password):
        raise SystemExit('Invalid credential input')

    os.environ.clear()
    os.environ.update(
        DJANGO_SETTINGS_MODULE='config.settings', SECRET_KEY=secrets.token_hex(48), DEBUG='False',
        DB_HOST='/var/run/postgresql', DB_PORT='5432', DB_NAME='chaadbaad', DB_USER='cb_migrate',
        DB_PASSWORD=password[:-1].decode('ascii'), PGPASSFILE='/dev/null/deny-passfile',
        PGREQUIREAUTH='scram-sha-256', PGCONNECT_TIMEOUT='5',
        PGOPTIONS='-c lock_timeout=3000 -c statement_timeout=60000',
        EMAIL_BACKEND='django.core.mail.backends.dummy.EmailBackend',
    )
    sys.path[:0] = ['/stage', '/app']
    import django
    import migrate

    django.setup()
    from django.db import connection, transaction
    from django.db.migrations.loader import MigrationLoader

    # The frozen Khalti check takes SHARE ROW EXCLUSIVE. Allow that lock, then roll back.
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
            cursor.execute('SELECT app, name FROM public.django_migrations')
            exact_history(cursor.fetchall(), MigrationLoader(connection).disk_migrations)
        migrate.verify(connection, sys.argv[1], after=True)
        transaction.set_rollback(True)
    connection.close()


if __name__ == '__main__':
    main()
