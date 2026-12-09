"""Process-local safeguards for the backend test profiles."""

import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

SQLITE_SETTINGS = 'config.settings_test'
POSTGRES_SETTINGS = 'config.settings_test_postgres'

_postgres_selected = False
_guard_installed = False
_network_events = frozenset({
    'urllib.Request',
    'socket.connect',
    'socket.getaddrinfo',
    'socket.gethostbyname',
    'socket.gethostbyname_ex',
    'socket.gethostbyaddr',
    'socket.getnameinfo',
    'socket.sendto',
    'socket.sendmsg',
    'chaadbaad.test.verify_network_guard',
})


class UnexpectedNetworkCall(BaseException):
    """Fail the test even when application code catches ordinary exceptions."""


def _block_network(event, args):
    if event in _network_events:
        raise UnexpectedNetworkCall(f'Backend test blocked {event}. Mock the provider request.')


def install_network_guard():
    global _guard_installed
    if _guard_installed:
        return
    sys.addaudithook(_block_network)
    try:
        sys.audit('chaadbaad.test.verify_network_guard')
    except UnexpectedNetworkCall:
        _guard_installed = True
    else:
        raise RuntimeError('Backend test network guard did not install.')


def use_test_mail_hostname():
    # Locmem builds Message-ID headers too. Use a fixed name without DNS.
    from django.core.mail.utils import DNS_NAME
    DNS_NAME._fqdn = 'mail.chaadbaad.invalid'


def make_test_storage():
    # POSIX temporary storage stays outside the checkout even with inherited TMPDIR.
    return TemporaryDirectory(prefix='chaadbaad-test-', dir=Path('/tmp') if os.name == 'posix' else None)


def select_postgres_for_test_command():
    global _postgres_selected
    _postgres_selected = True


def postgres_selected_for_test_command():
    return _postgres_selected
