"""Apply the development schema as its owner before starting runtime services."""

import os

import django
from django.core.management import call_command
from django.db import connection


def main():
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
    django.setup()
    call_command('migrate', interactive=False, skip_checks=False)
    with connection.cursor() as cursor:
        cursor.execute('REVOKE INSERT, UPDATE, DELETE ON TABLE public.django_migrations FROM cb_app')
        cursor.execute('REVOKE USAGE ON SEQUENCE public.django_migrations_id_seq FROM cb_app')


if __name__ == '__main__':
    main()
