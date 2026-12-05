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
import ssl
import urllib.error
import urllib.parse
import urllib.request
import uuid
from decimal import Decimal
from django.conf import settings

try:
    import certifi
except ImportError:
    certifi = None

logger = logging.getLogger(__name__)

MACOS_CA_BUNDLE_PATH = '/etc/ssl/cert.pem'
DEFAULT_USER_AGENT = 'ChaadBaad/1.0'
PAYMENT_HTTP_TIMEOUT_SECONDS = 15


class PaymentConfigurationError(Exception):
    """Raised when required gateway credentials are missing (maps to HTTP 503)."""


class PaymentGatewayError(Exception):
    """Raised when an upstream gateway call fails or returns invalid data."""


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
        decoded_bytes = base64.b64decode(padded)
        payload = json.loads(decoded_bytes.decode('utf-8'))
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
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
    if not signed_field_names or not provided_signature:
        return False

    fields = [f.strip() for f in str(signed_field_names).split(',') if f.strip()]
    if not fields:
        return False

    parts = []
    for field in fields:
        if field not in payload_dict or payload_dict[field] is None:
            return False
        parts.append(f'{field}={payload_dict[field]}')

    message = ','.join(parts)
    expected_signature = generate_esewa_signature(message, secret_key=secret_key)
    if not hmac.compare_digest(expected_signature, str(provided_signature).strip()):
        return False

    target_product_code = (
        str(expected_product_code).strip()
        if expected_product_code is not None
        else str(getattr(settings, 'ESEWA_PRODUCT_CODE', '') or '').strip()
    )
    provided_product_code = str(payload_dict.get('product_code') or '').strip()
    if not target_product_code or not hmac.compare_digest(
        provided_product_code, target_product_code
    ):
        return False

    if expected_amount is not None:
        raw_total = payload_dict.get('total_amount')
        if raw_total is None:
            return False
        try:
            callback_amount = Decimal(str(raw_total).replace(',', '').strip()).quantize(
                Decimal('0.01')
            )
            expected_dec = Decimal(str(expected_amount)).quantize(Decimal('0.01'))
        except Exception:
            return False
        if callback_amount != expected_dec:
            return False

    return True


def _http_json_request(url, method='GET', payload=None, headers=None, timeout=PAYMENT_HTTP_TIMEOUT_SECONDS):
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
        with urllib.request.urlopen(
            request,
            timeout=timeout,
            context=_get_ssl_context(),
        ) as response:
            raw_body = response.read().decode('utf-8')
    except urllib.error.HTTPError as exc:
        error_body = ''
        try:
            error_body = exc.read().decode('utf-8')
        except Exception:
            error_body = ''
        logger.warning('Payment gateway HTTP error %s on %s: %s', exc.code, url, error_body[:300])
        detail = f'Payment gateway returned HTTP {exc.code}.'
        if error_body:
            try:
                parsed_err = json.loads(error_body)
                if isinstance(parsed_err, dict) and parsed_err.get('detail'):
                    detail = str(parsed_err['detail'])
            except json.JSONDecodeError:
                pass
        raise PaymentGatewayError(detail) from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.warning('Payment gateway network error on %s: %s', url, exc)
        raise PaymentGatewayError('Unable to reach payment gateway right now.') from exc

    try:
        data = json.loads(raw_body)
    except json.JSONDecodeError as exc:
        raise PaymentGatewayError('Payment gateway returned invalid JSON.') from exc

    if not isinstance(data, dict):
        raise PaymentGatewayError('Unexpected response format from payment gateway.')
    return data


def check_esewa_status(tx, timeout=PAYMENT_HTTP_TIMEOUT_SECONDS):
    """Query eSewa ePay v2 status endpoint to verify payment state server-to-server."""
    total_amount = format_esewa_amount(tx.amount)
    query = urllib.parse.urlencode(
        {
            'product_code': settings.ESEWA_PRODUCT_CODE,
            'total_amount': total_amount,
            'transaction_uuid': tx.transaction_uuid,
        }
    )
    status_url = f'{settings.ESEWA_STATUS_URL}?{query}'
    data = _http_json_request(status_url, method='GET', timeout=timeout)

    normalized_status = str(data.get('status') or '').strip().upper()
    ref_id = str(data.get('ref_id') or '').strip()
    return {
        'status': normalized_status,
        'ref_id': ref_id,
        'total_amount': data.get('total_amount'),
        'raw': data,
    }


def _require_khalti_secret_key():
    secret_key = (getattr(settings, 'KHALTI_SECRET_KEY', '') or '').strip()
    if not secret_key:
        raise PaymentConfigurationError(
            'Khalti gateway is not configured. Set KHALTI_SECRET_KEY in backend/.env.'
        )
    return secret_key


def initiate_khalti_payment(
    tx,
    return_url,
    website_url,
    customer_info=None,
    purchase_order_name=None,
    timeout=PAYMENT_HTTP_TIMEOUT_SECONDS,
):
    """Initiate a Khalti KPG-2 payment session and return {pidx, payment_url, raw}."""
    secret_key = _require_khalti_secret_key()
    amount_paisa = int((Decimal(str(tx.amount)) * Decimal('100')).quantize(Decimal('1')))

    payload = {
        'return_url': return_url,
        'website_url': website_url,
        'amount': amount_paisa,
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
    )

    pidx = str(data.get('pidx') or '').strip()
    payment_url = str(data.get('payment_url') or '').strip()
    if not pidx or not payment_url:
        raise PaymentGatewayError('Khalti initiate response did not include pidx and payment_url.')

    return {
        'pidx': pidx,
        'payment_url': payment_url,
        'raw': data,
    }


def lookup_khalti_payment(pidx, timeout=PAYMENT_HTTP_TIMEOUT_SECONDS):
    """Verify a Khalti KPG-2 transaction status server-to-server using pidx."""
    secret_key = _require_khalti_secret_key()
    clean_pidx = (pidx or '').strip()
    if not clean_pidx:
        raise PaymentGatewayError('Missing Khalti pidx for verification.')

    url = f'{settings.KHALTI_BASE_URL}/epayment/lookup/'
    data = _http_json_request(
        url,
        method='POST',
        payload={'pidx': clean_pidx},
        headers={'Authorization': f'Key {secret_key}'},
        timeout=timeout,
    )

    return {
        'status': str(data.get('status') or '').strip(),
        'transaction_id': str(data.get('transaction_id') or '').strip(),
        'total_amount': data.get('total_amount'),
        'pidx': str(data.get('pidx') or clean_pidx).strip(),
        'raw': data,
    }
