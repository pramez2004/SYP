#!/usr/bin/env python
"""Django's command-line utility for administrative tasks."""
from argparse import ArgumentParser
import os
import sys


def select_test_settings(argv):
    from config.test_environment import (
        POSTGRES_SETTINGS,
        SQLITE_SETTINGS,
        select_postgres_for_test_command,
    )

    # Reject overrides before Django's early parser or its command parser can use them.
    parser = ArgumentParser(prog='manage.py test', add_help=False, allow_abbrev=False)
    for arg in argv[2:]:
        if arg == '--':
            break
        option = arg.partition('=')[0]
        if option.startswith('--') and any(
            reserved.startswith(option) and reserved != option
            for reserved in ('--settings', '--pythonpath', '--testrunner')
        ):
            parser.error('Spell backend test settings and runner options in full.')
    parser.add_argument('--settings')
    parser.add_argument('--pythonpath')
    parser.add_argument('--testrunner')
    parser.add_argument('args', nargs='*')
    options, _ = parser.parse_known_args(argv[2:])

    profile = options.settings or SQLITE_SETTINGS
    if options.settings is not None and options.settings not in (SQLITE_SETTINGS, POSTGRES_SETTINGS):
        parser.error('Backend tests require config.settings_test or config.settings_test_postgres.')
    if options.pythonpath is not None or options.testrunner is not None:
        parser.error('Backend tests use the project import path and configured test runner.')
    os.environ['DJANGO_SETTINGS_MODULE'] = profile
    if profile == POSTGRES_SETTINGS:
        select_postgres_for_test_command()


def main():
    """Run administrative tasks."""
    if sys.argv[1:2] == ['test']:
        select_test_settings(sys.argv)
    else:
        os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
    try:
        from django.core.management import execute_from_command_line
    except ImportError as exc:
        raise ImportError(
            "Couldn't import Django. Are you sure it's installed and "
            "available on your PYTHONPATH environment variable? Did you "
            "forget to activate a virtual environment?"
        ) from exc
    execute_from_command_line(sys.argv)


if __name__ == '__main__':
    main()
