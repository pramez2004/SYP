"""
Sandbox & Production payment gateway service helpers for eSewa ePay v2 and Khalti KPG-2.
Uses Python standard library HTTP + HMAC-SHA256 with a macOS-safe SSL context.
"""

import base64
import hashlib
import hmac
import json
import logging
import os
import re
import ssl
import urllib.error
import urllib.parse
import urllib.request
import uuid
from dataclasses import dataclass
from decimal import Decimal
from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_datetime

try:
    import certifi
except ImportError:
    certifi = None

logger = logging.getLogger(__name__)

MACOS_CA_BUNDLE_PATH = '/etc/ssl/cert.pem'
DEFAULT_USER_AGENT = 'ChaadBaad/1.0'
PAYMENT_HTTP_TIMEOUT_SECONDS = 15
MAX_RECEIVED_PAISA = 10**20 - 1
MAX_RECEIVED_AMOUNT = Decimal('999999999999999999.99')
ESEWA_AMOUNT = re.compile(r'(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]+)?')
ESEWA_SIGNED_FIELDS = {
    'transaction_code', 'status', 'total_amount', 'transaction_uuid',
    'product_code', 'signed_field_names',
}
ESEWA_UNSUCCESSFUL_STATUSES = {'CANCELED', 'FULL_REFUND', 'NOT_FOUND'}
KHALTI_UNSUCCESSFUL_STATUSES = {'User canceled', 'Expired', 'Failed', 'Refunded'}
KHALTI_SESSION_KEY = 'khalti_session'
KHALTI_PAYMENT_HOSTS = {'pay.khalti.com', 'test-pay.khalti.com'}


class PaymentConfigurationError(Exception):
    """Raised when required gateway credentials are missing (maps to HTTP 503)."""


class PaymentGatewayError(Exception):
    """Raised when an upstream gateway call fails or returns invalid data."""


class _JSONDecimal(str):
    """Preserve a decimal's original lexeme for exact comparison and callback HMAC."""


def _unique_json_object(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError('Duplicate payment fields.')
    return obj


def _reject_json_constant(value):
    raise ValueError('Invalid payment number.')


def _decode_payment_json(body):
    return json.loads(
        body, parse_float=_JSONDecimal, parse_constant=_reject_json_constant,
        object_pairs_hook=_unique_json_object,
    )


def valid_provider_identifier(value, *, max_length=120):
    """Validate an opaque identifier without removing significant whitespace or case."""
    return (
        type(value) is str and 0 < len(value) <= max_length and not value.isspace()
        and re.search(r'[\x00\ud800-\udfff]', value) is None
    )


def _esewa_amount(value):
    if type(value) is int:
        value = str(value)
    if not isinstance(value, str) or not ESEWA_AMOUNT.fullmatch(value):
        return None
    amount = Decimal(value.replace(',', ''))
    if not 0 < amount <= MAX_RECEIVED_AMOUNT or amount != amount.quantize(Decimal('0.01')):
        return None
    return amount


@dataclass(frozen=True)
class WalletObservation:
    status: str
    failed: bool
    amount: Decimal | None
    evidence: dict


def interpret_esewa_status(tx, data, product_code):
    """Bind the ePay status response to the requested merchant and payment."""
    if (
        not valid_provider_identifier(data.get('product_code'))
        or data['product_code'] != product_code
        or not valid_provider_identifier(data.get('transaction_uuid'), max_length=64)
        or data['transaction_uuid'] != tx.transaction_uuid
    ):
        raise PaymentGatewayError('eSewa returned an inconsistent payment identity.')
    status = data.get('status')
    if type(status) is not str or status not in (
        ESEWA_UNSUCCESSFUL_STATUSES | {'COMPLETE', 'PENDING', 'AMBIGUOUS', 'PARTIAL_REFUND'}
    ):
        raise PaymentGatewayError('eSewa returned an unrecognized payment status.')
    evidence = {'status': status, 'provider_payment_id': tx.transaction_uuid, 'product_code': product_code}
    if status != 'COMPLETE':
        return WalletObservation(status, status in ESEWA_UNSUCCESSFUL_STATUSES, None, evidence)
    amount = _esewa_amount(data.get('total_amount'))
    reference = data.get('ref_id')
    if amount is None or not valid_provider_identifier(reference):
        raise PaymentGatewayError('eSewa returned an invalid payment amount or reference.')
    evidence.update(provider_reference=reference, amount=format(amount, '.2f'))
    return WalletObservation(status, False, amount, evidence)


def interpret_khalti_lookup(pidx, data):
    """Bind the KPG-2 response to the assigned pidx and validate positive exact paisa."""
    if not valid_provider_identifier(data.get('pidx')) or data['pidx'] != pidx:
        raise PaymentGatewayError('Khalti returned an inconsistent payment identity.')
    status = data.get('status')
    if type(status) is not str or status not in (
        KHALTI_UNSUCCESSFUL_STATUSES | {'Completed', 'Pending', 'Initiated', 'Partially Refunded'}
    ):
        raise PaymentGatewayError('Khalti returned an unrecognized payment status.')
    evidence = {'status': status, 'provider_payment_id': pidx}
    if status != 'Completed':
        return WalletObservation(status, status in KHALTI_UNSUCCESSFUL_STATUSES, None, evidence)
    paisa = data.get('total_amount')
    reference = data.get('transaction_id')
    if (
        type(paisa) is not int or not 0 < paisa <= MAX_RECEIVED_PAISA
        or not valid_provider_identifier(reference) or data.get('refunded', False) is not False
    ):
        raise PaymentGatewayError('Khalti returned an invalid payment amount, reference, or refund state.')
    amount = Decimal(paisa).scaleb(-2)
    evidence.update(provider_reference=reference, amount=format(amount, '.2f'), total_amount_paisa=paisa)
    return WalletObservation(status, False, amount, evidence)


def khalti_session_url(session, pidx):
    """Check a provider-issued URL and expiry without reconstructing the URL."""
    if not isinstance(session, dict):
        return None
    url = session.get('payment_url')
    expiry = session.get('expires_at')
    if (
        type(url) is not str or not url or len(url) > 2048
        or any(character.isspace() or ord(character) < 32 for character in url)
        or type(expiry) is not str or len(expiry) > 64
    ):
        return None
    try:
        parsed = urllib.parse.urlsplit(url)
        cutoff = parse_datetime(expiry)
        pidx_values = urllib.parse.parse_qs(
            parsed.query, keep_blank_values=True, max_num_fields=32, errors='strict',
        ).get('pidx')
    except (ValueError, OverflowError):
        return None
    if (
        parsed.scheme != 'https' or parsed.netloc.lower() not in KHALTI_PAYMENT_HOSTS
        or '#' in url or '\\' in url or pidx_values != [pidx]
        or not cutoff or timezone.is_naive(cutoff) or cutoff <= timezone.now()
    ):
        return None
    return url


def khalti_lookup_allows_resume(data, expected_amount):
    """Require the documented unpaid shape as well as R2 lookup identity binding."""
    paisa = data.get('total_amount')
    return (
        data['status'] == 'Initiated' and type(paisa) is int and paisa > 0
        and paisa == expected_amount * 100 and 'transaction_id' in data
        and data['transaction_id'] is None and data.get('refunded') is False
    )


def _get_ssl_context():
    """Return an SSL context with an explicit CA bundle when available (fixes macOS Python certs)."""
    if certifi is not None:
        return ssl.create_default_context(cafile=certifi.where())
    if os.path.exists(MACOS_CA_BUNDLE_PATH):
        return ssl.create_default_context(cafile=MACOS_CA_BUNDLE_PATH)
    return ssl.create_default_context()


def generate_transaction_uuid():
    """Return a URL-safe alphanumeric + hyphen transaction identifier."""
    return f'cb-{uuid.uuid4().hex[:16]}'


def get_public_base_url(request):
    """
    Resolve the public backend base URL for browser redirects and callbacks.
    Prefers PUBLIC_BASE_URL when set; otherwise derives dynamically from request host
    so Expo Go on physical phones works automatically over LAN.
    """
    configured = (getattr(settings, 'PUBLIC_BASE_URL', '') or '').strip().rstrip('/')
    if configured:
        return configured
    return request.build_absolute_uri('/').rstrip('/')


def format_esewa_amount(amount):
    """Return a clean two-decimal amount string without thousands commas."""
    quantized = Decimal(str(amount)).quantize(Decimal('0.01'))
    return f'{quantized}'


def generate_esewa_signature(message, secret_key=None):
    """Compute eSewa ePay v2 Base64-encoded HMAC-SHA256 signature."""
    key = secret_key if secret_key is not None else settings.ESEWA_SECRET_KEY
    digest = hmac.new(
        key.encode('utf-8'),
        message.encode('utf-8'),
        hashlib.sha256,
    ).digest()
    return base64.b64encode(digest).decode('utf-8')


def build_esewa_form_fields(tx, success_url, failure_url):
    """Build signed HTML form payload fields for eSewa ePay v2."""
    total_amount = format_esewa_amount(tx.amount)
    product_code = settings.ESEWA_PRODUCT_CODE
    signed_field_names = 'total_amount,transaction_uuid,product_code'
    signature_message = (
        f'total_amount={total_amount},'
        f'transaction_uuid={tx.transaction_uuid},'
        f'product_code={product_code}'
    )
    signature = generate_esewa_signature(signature_message)

    return {
        'amount': total_amount,
        'tax_amount': '0',
        'total_amount': total_amount,
        'transaction_uuid': tx.transaction_uuid,
        'product_code': product_code,
        'product_service_charge': '0',
        'product_delivery_charge': '0',
        'success_url': success_url,
        'failure_url': failure_url,
        'signed_field_names': signed_field_names,
        'signature': signature,
    }


def decode_esewa_callback_data(encoded_data):
    """Base64-decode eSewa callback ?data= payload into a dictionary."""
    if not encoded_data or not isinstance(encoded_data, str):
        raise PaymentGatewayError('Missing eSewa callback data parameter.')

    padded = encoded_data.strip()
    missing_padding = len(padded) % 4
    if missing_padding:
        padded += '=' * (4 - missing_padding)

    try:
        decoded_bytes = base64.b64decode(padded, validate=True)
        payload = _decode_payment_json(decoded_bytes.decode('utf-8'))
    except ValueError as exc:
        raise PaymentGatewayError('Invalid eSewa callback payload.') from exc

    if not isinstance(payload, dict):
        raise PaymentGatewayError('Malformed eSewa callback payload.')
    return payload


def verify_esewa_callback_signature(
    payload_dict,
    secret_key=None,
    *,
    expected_amount=None,
    expected_product_code=None,
):
    """
    Verify Base64 HMAC-SHA256 over eSewa's signed_field_names using constant-time
    comparison, validate product_code against settings.ESEWA_PRODUCT_CODE, and
    optionally enforce exact Decimal amount match against expected_amount.
    """
    if not isinstance(payload_dict, dict):
        return False

    signed_field_names = payload_dict.get('signed_field_names')
    provided_signature = payload_dict.get('signature')
    if type(signed_field_names) is not str or type(provided_signature) is not str:
        return False

    fields = signed_field_names.split(',')
    if len(fields) != len(ESEWA_SIGNED_FIELDS) or set(fields) != ESEWA_SIGNED_FIELDS:
        return False
    if not (
        payload_dict.get('status') == 'COMPLETE'
        and valid_provider_identifier(payload_dict.get('transaction_code'))
        and valid_provider_identifier(payload_dict.get('transaction_uuid'), max_length=64)
        and valid_provider_identifier(payload_dict.get('product_code'))
        and provided_signature.isascii()
    ):
        return False

    callback_amount = _esewa_amount(payload_dict.get('total_amount'))
    if callback_amount is None:
        return False
    parts = []
    for field in fields:
        parts.append(f'{field}={payload_dict[field]}')

    message = ','.join(parts)
    expected_signature = generate_esewa_signature(message, secret_key=secret_key)
    if not hmac.compare_digest(expected_signature, provided_signature):
        return False

    target_product_code = (
        expected_product_code
        if expected_product_code is not None
        else settings.ESEWA_PRODUCT_CODE
    )
    if not target_product_code or payload_dict['product_code'] != target_product_code:
        return False

    return expected_amount is None or callback_amount == Decimal(str(expected_amount))


class _NoPaymentRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _http_json_request(
    url, method='GET', payload=None, headers=None, timeout=PAYMENT_HTTP_TIMEOUT_SECONDS, *, allow_redirects=True,
):
    """Perform an HTTPS JSON request using urllib.request and the macOS-safe SSL context."""
    req_headers = {
        'Accept': 'application/json',
        'User-Agent': DEFAULT_USER_AGENT,
    }
    if headers:
        req_headers.update(headers)

    body_bytes = None
    if payload is not None:
        body_bytes = json.dumps(payload).encode('utf-8')
        req_headers.setdefault('Content-Type', 'application/json')

    request = urllib.request.Request(
        url,
        data=body_bytes,
        headers=req_headers,
        method=method,
    )

    try:
        context = _get_ssl_context()
        if allow_redirects:
            opened = urllib.request.urlopen(request, timeout=timeout, context=context)
        else:
            opener = urllib.request.build_opener(urllib.request.HTTPSHandler(context=context), _NoPaymentRedirect())
            opened = opener.open(request, timeout=timeout)
        with opened as response:
            raw_body = response.read().decode('utf-8')
    except urllib.error.HTTPError as exc:
        logger.warning('Payment gateway returned HTTP %s.', exc.code)
        raise PaymentGatewayError('Payment gateway returned an error.') from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.warning('Payment gateway network request failed.')
        raise PaymentGatewayError('Unable to reach payment gateway right now.') from exc
    except UnicodeDecodeError as exc:
        raise PaymentGatewayError('Payment gateway returned invalid JSON.') from exc

    try:
        data = _decode_payment_json(raw_body)
    except ValueError as exc:
        raise PaymentGatewayError('Payment gateway returned invalid JSON.') from exc

    if not isinstance(data, dict):
        raise PaymentGatewayError('Unexpected response format from payment gateway.')
    return data


def check_esewa_status(tx, timeout=PAYMENT_HTTP_TIMEOUT_SECONDS, *, product_code=None):
    """Query eSewa ePay v2 status endpoint to verify payment state server-to-server."""
    total_amount = format_esewa_amount(tx.amount)
    query = urllib.parse.urlencode(
        {
            'product_code': settings.ESEWA_PRODUCT_CODE if product_code is None else product_code,
            'total_amount': total_amount,
            'transaction_uuid': tx.transaction_uuid,
        }
    )
    status_url = f'{settings.ESEWA_STATUS_URL}?{query}'
    return _http_json_request(status_url, method='GET', timeout=timeout)


def _require_khalti_secret_key():
    secret_key = (getattr(settings, 'KHALTI_SECRET_KEY', '') or '').strip()
    if not secret_key:
        raise PaymentConfigurationError(
            'Khalti gateway is not configured. Set KHALTI_SECRET_KEY in backend/.env.'
        )
    return secret_key


def validate_khalti_initiation(amount):
    """Reject known local failures before acquiring a dispatch claim."""
    _require_khalti_secret_key()
    paisa = amount * 100
    if paisa <= 0 or paisa != paisa.to_integral_value():
        raise PaymentGatewayError('Invalid amount for Khalti payment.')


def initiate_khalti_payment(
    tx,
    return_url,
    website_url,
    customer_info=None,
    purchase_order_name=None,
    timeout=PAYMENT_HTTP_TIMEOUT_SECONDS,
):
    """Initiate a Khalti KPG-2 payment session and return {pidx, payment_url, raw}."""
    validate_khalti_initiation(tx.amount)
    secret_key = _require_khalti_secret_key()

    payload = {
        'return_url': return_url,
        'website_url': website_url,
        'amount': int(tx.amount * 100),
        'purchase_order_id': tx.transaction_uuid,
        'purchase_order_name': purchase_order_name or f'Chaad Baad Order {tx.transaction_uuid}',
    }
    if customer_info:
        payload['customer_info'] = customer_info

    url = f'{settings.KHALTI_BASE_URL}/epayment/initiate/'
    data = _http_json_request(
        url,
        method='POST',
        payload=payload,
        headers={'Authorization': f'Key {secret_key}'},
        timeout=timeout,
        allow_redirects=False,
    )

    pidx = data.get('pidx')
    session = {'payment_url': data.get('payment_url'), 'expires_at': data.get('expires_at')}
    if not valid_provider_identifier(pidx) or not khalti_session_url(session, pidx):
        raise PaymentGatewayError('Khalti did not return a valid payment session.')

    return {'pidx': pidx, KHALTI_SESSION_KEY: session}


def lookup_khalti_payment(pidx, timeout=PAYMENT_HTTP_TIMEOUT_SECONDS):
    """Verify a Khalti KPG-2 transaction status server-to-server using pidx."""
    secret_key = _require_khalti_secret_key()
    if not valid_provider_identifier(pidx):
        raise PaymentGatewayError('Missing Khalti pidx for verification.')

    url = f'{settings.KHALTI_BASE_URL}/epayment/lookup/'
    return _http_json_request(
        url,
        method='POST',
        payload={'pidx': pidx},
        headers={'Authorization': f'Key {secret_key}'},
        timeout=timeout,
    )
