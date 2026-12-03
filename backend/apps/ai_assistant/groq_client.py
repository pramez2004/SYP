"""
Lightweight REST client for Groq's OpenAI-compatible Chat Completions API.
Uses Python's standard library urllib.request to avoid heavy SDK dependencies.
"""

import json
import logging
import os
import re
import ssl
import urllib.error
import urllib.request
from django.conf import settings

try:
    import certifi
except ImportError:
    certifi = None

logger = logging.getLogger(__name__)

GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions'
DEFAULT_USER_AGENT = 'ChaadBaad/1.0'
MACOS_CA_BUNDLE_PATH = '/etc/ssl/cert.pem'


def _get_ssl_context():
    """Return an SSL context with an explicit CA bundle when available (fixes macOS Python certs)."""
    if certifi is not None:
        return ssl.create_default_context(cafile=certifi.where())
    if os.path.exists(MACOS_CA_BUNDLE_PATH):
        return ssl.create_default_context(cafile=MACOS_CA_BUNDLE_PATH)
    return ssl.create_default_context()


def _strip_markdown_fences(raw_text):
    cleaned = (raw_text or '').strip()
    if cleaned.startswith('```'):
        cleaned = re.sub(r'^```(?:json)?\s*', '', cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r'\s*```$', '', cleaned)
    return cleaned.strip()


def _extract_json_dict(raw_text):
    """Attempt to parse a JSON object cleanly, tolerating markdown fences or surrounding text."""
    cleaned = _strip_markdown_fences(raw_text)
    if not cleaned:
        return None
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except (TypeError, json.JSONDecodeError):
        pass

    start = cleaned.find('{')
    end = cleaned.rfind('}')
    if start != -1 and end > start:
        try:
            parsed = json.loads(cleaned[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except (TypeError, json.JSONDecodeError):
            pass
    return None


def _post_groq_request(payload, api_key, timeout):
    req = urllib.request.Request(
        GROQ_CHAT_COMPLETIONS_URL,
        data=json.dumps(payload).encode('utf-8'),
        headers={
            'Authorization': f'Bearer {api_key}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': DEFAULT_USER_AGENT,
        },
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=timeout, context=_get_ssl_context()) as resp:
        return json.loads(resp.read().decode('utf-8'))


def call_groq_chat(
    messages,
    *,
    model=None,
    expect_json=True,
    allow_text_fallback=False,
    timeout=25,
):
    """
    Send a chat/multimodal request to Groq REST API.
    Returns parsed JSON dict when expect_json=True (or {'reply': text} when
    allow_text_fallback=True and model returned plain text), or None when key is
    missing or any network failure occurs so callers fall back safely.
    Never logs GROQ_API_KEY.
    """
    api_key = getattr(settings, 'GROQ_API_KEY', '') or ''
    api_key = api_key.strip()
    if not api_key:
        return None

    target_model = model or getattr(settings, 'GROQ_TEXT_MODEL', 'openai/gpt-oss-120b')
    payload = {
        'model': target_model,
        'messages': messages,
        'temperature': 0.2,
    }
    if expect_json:
        payload['response_format'] = {'type': 'json_object'}

    body = None
    try:
        body = _post_groq_request(payload, api_key, timeout)
    except urllib.error.HTTPError as exc:
        err_body = ''
        try:
            err_body = exc.read().decode('utf-8', errors='replace')[:500]
        except Exception:
            err_body = '<unreadable error body>'
        logger.warning(
            'Groq API HTTP error status=%s model=%s body=%s',
            exc.code,
            target_model,
            err_body,
        )
        # Retry once without response_format if the model rejects json_object with HTTP 400
        if exc.code == 400 and expect_json and 'response_format' in payload:
            retry_payload = dict(payload)
            retry_payload.pop('response_format', None)
            try:
                body = _post_groq_request(retry_payload, api_key, timeout)
            except urllib.error.HTTPError as retry_exc:
                retry_body = ''
                try:
                    retry_body = retry_exc.read().decode('utf-8', errors='replace')[:500]
                except Exception:
                    retry_body = '<unreadable error body>'
                logger.warning(
                    'Groq API retry HTTP error status=%s model=%s body=%s',
                    retry_exc.code,
                    target_model,
                    retry_body,
                )
                return None
            except (urllib.error.URLError, TimeoutError, OSError, ValueError) as retry_exc:
                logger.warning('Groq API retry failed (%s); falling back locally.', retry_exc)
                return None
        else:
            return None
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        logger.warning('Groq API call failed (%s); falling back locally.', exc)
        return None

    try:
        content = body['choices'][0]['message']['content']
    except (KeyError, IndexError, TypeError):
        logger.warning('Groq API returned unexpected choice payload shape.')
        return None

    if not expect_json:
        return content

    parsed = _extract_json_dict(content)
    if parsed is not None:
        return parsed

    cleaned_plain = _strip_markdown_fences(content)
    if allow_text_fallback and cleaned_plain:
        return {'reply': cleaned_plain, 'product_ids': []}

    logger.warning('Groq API returned non-JSON content for model=%s', target_model)
    return None
