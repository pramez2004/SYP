"""Run the dedicated password recovery mail dispatcher."""

import signal
from threading import Event

from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections

from apps.authentication.recovery import dispatch_batch, maintain_dispatch, recovery_available

POLL_SECONDS = 2


class Command(BaseCommand):
    help = 'Process a bounded reset delivery batch, or watch for pending dispatches.'

    def add_arguments(self, parser):
        mode = parser.add_mutually_exclusive_group()
        mode.add_argument('--watch', action='store_true', help='Poll until terminated.')
        mode.add_argument('--once', action='store_true', help='Process one batch and exit (default).')

    def handle(self, *args, **options):
        if not recovery_available():
            raise CommandError('Password recovery mail is not configured safely.')
        stop = Event()
        if not options['watch']:
            maintain_dispatch()
            dispatch_batch(stop)
            return
        previous = {}

        def request_stop(*_):
            stop.set()

        try:
            for signum in (signal.SIGINT, signal.SIGTERM):
                previous[signum] = signal.signal(signum, request_stop)
            while not stop.is_set():
                close_old_connections()
                maintain_dispatch()
                dispatch_batch(stop)
                stop.wait(POLL_SECONDS)
        finally:
            for signum, handler in previous.items():
                signal.signal(signum, handler)
