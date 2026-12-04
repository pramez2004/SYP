import os
import ssl

from django.core.mail.backends.smtp import EmailBackend
from django.utils.functional import cached_property

try:
    import certifi
except ImportError:
    certifi = None

MACOS_CA_BUNDLE_PATH = '/etc/ssl/cert.pem'


def _get_cafile():
    """Return an explicit CA bundle path when available (fixes macOS Python SSL certs)."""
    if certifi is not None:
        return certifi.where()
    if os.path.exists(MACOS_CA_BUNDLE_PATH):
        return MACOS_CA_BUNDLE_PATH
    return None


class SSLEmailBackend(EmailBackend):
    """SMTP backend using an explicit CA bundle for STARTTLS/SSL on macOS."""

    @cached_property
    def ssl_context(self):
        cafile = _get_cafile()
        if self.ssl_certfile or self.ssl_keyfile:
            ssl_context = (
                ssl.create_default_context(cafile=cafile)
                if cafile
                else ssl.SSLContext(protocol=ssl.PROTOCOL_TLS_CLIENT)
            )
            ssl_context.load_cert_chain(self.ssl_certfile, self.ssl_keyfile)
            return ssl_context
        return ssl.create_default_context(cafile=cafile) if cafile else ssl.create_default_context()
