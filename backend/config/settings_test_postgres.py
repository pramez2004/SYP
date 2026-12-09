"""Opt-in PostgreSQL 16 test settings for the disposable-cluster runner."""

from django.core.exceptions import ImproperlyConfigured

from .test_environment import postgres_selected_for_test_command

if not postgres_selected_for_test_command():
    raise ImproperlyConfigured('Use manage.py test --settings=config.settings_test_postgres.')

from .settings_test import *
from .postgres_test import postgres_database

DATABASES = {'default': postgres_database()}
TEST_RUNNER = 'config.postgres_test.DisposablePostgresRunner'
