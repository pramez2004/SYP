"""
Lightweight REST client for Groq's OpenAI-compatible Chat Completions API.
Uses Python's standard library urllib.request to avoid heavy SDK dependencies.
"""

import json
import logging
import re
import urllib.error
import urllib.request
from django.conf import settings

logger = logging.getLogger(__name__)

GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions'


def _strip_markdown_fences(raw_text):
    cleaned = (raw_text or '').strip()
    if cleaned.startswith('```'):
        cleaned = re.sub(r'^```(?:json)?\s*', '', cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r'\s*```$', '', cleaned)
    return cleaned.strip()


def call_groq_chat(messages, *, model=None, expect_json=True, timeout=15):
    """
    Send a chat/multimodal request to Groq REST API.
    Returns parsed JSON dict when expect_json=True, or None when key is missing
    or any network/parsing failure occurs so callers fall back safely.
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

    req = urllib.request.Request(
        GROQ_CHAT_COMPLETIONS_URL,
        data=json.dumps(payload).encode('utf-8'),
        headers={
            'Authorization': f'Bearer {api_key}',
            'Content-Type': 'application/json',
            'User-Agent': 'ChaadBaad-API/1.0',
        },
        method='POST',
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = json.loads(resp.read().decode('utf-8'))
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError, ValueError) as exc:
        logger.warning('Groq API call failed (%s); falling back locally.', exc)
        return None

    try:
        content = body['choices'][0]['message']['content']
    except (KeyError, IndexError, TypeError):
        return None

    if not expect_json:
        return content

    try:
        parsed = json.loads(_strip_markdown_fences(content))
    except (TypeError, json.JSONDecodeError):
        return None

    return parsed if isinstance(parsed, dict) else None
