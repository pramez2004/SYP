"""Check both the development HTTP listener and runtime database access."""

import os
from urllib.request import ProxyHandler, build_opener

import django
from django.db import connection


def main():
    loopback = build_opener(ProxyHandler({}))
    with loopback.open('http://127.0.0.1:8000/api/health/', timeout=2) as response:
        if response.status != 200:
            raise SystemExit(1)

    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
    django.setup()
    with connection.cursor() as cursor:
        cursor.execute('SELECT 1 FROM django_migrations LIMIT 1')
        if cursor.fetchone() is None:
            raise SystemExit(1)


if __name__ == '__main__':
    main()
