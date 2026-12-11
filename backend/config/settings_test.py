"""Fast in-memory SQLite profile, independent of runtime configuration."""

from datetime import timedelta

from .test_environment import install_network_guard, make_test_storage, use_test_mail_hostname

install_network_guard()

from .settings_common import *

DEBUG = True
ISOLATED_DEMO = True
DEMO_SEED_PASSWORD = 'synthetic-seed-password-for-isolated-tests'
OTP_VERIFIER_KEY = 'synthetic-only-recovery-key-material-for-isolated-tests'
OTP_TEST_MAIL = True
ALLOWED_HOSTS = ['testserver', 'localhost', '127.0.0.1']
SECRET_KEY = 'synthetic-chaadbaad-test-only-application-signing-key'
JWT_SIGNING_KEY = 'synthetic-chaadbaad-test-only-jwt-signing-key'
SIMPLE_JWT = {
    'SIGNING_KEY': JWT_SIGNING_KEY,
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=60),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
    'ROTATE_REFRESH_TOKENS': True,
    'BLACKLIST_AFTER_ROTATION': True,
    'AUTH_HEADER_TYPES': ('Bearer',),
}

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': ':memory:',
    }
}
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        'LOCATION': 'chaadbaad-tests',
    }
}
PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    'DEFAULT_THROTTLE_RATES': dict.fromkeys(REST_FRAMEWORK['DEFAULT_THROTTLE_RATES'], '10000/day'),
}

_storage = make_test_storage()
_storage_root = Path(_storage.name)
MEDIA_URL = '/media/'
MEDIA_ROOT = _storage_root / 'media'
STATIC_URL = '/static/'
STATIC_ROOT = _storage_root / 'static'
FILE_UPLOAD_TEMP_DIR = _storage_root / 'uploads'
for _directory in (MEDIA_ROOT, STATIC_ROOT, FILE_UPLOAD_TEMP_DIR):
    _directory.mkdir()

use_test_mail_hostname()
EMAIL_BACKEND = 'django.core.mail.backends.locmem.EmailBackend'
EMAIL_HOST = 'smtp.chaadbaad.invalid'
EMAIL_HOST_USER = 'synthetic-test-mail-user'
EMAIL_HOST_PASSWORD = 'synthetic-test-mail-password'
EMAIL_PORT = 2525
EMAIL_USE_TLS = False
DEFAULT_FROM_EMAIL = 'test@chaadbaad.invalid'

CORS_ALLOWED_ORIGINS = ['http://localhost:8081', 'http://localhost:19006']
CORS_ALLOW_ALL_ORIGINS = True
GROQ_API_KEY = ''
GROQ_TEXT_MODEL = 'openai/gpt-oss-120b'
GROQ_VISION_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct'
ESEWA_PRODUCT_CODE = 'TESTPRODUCT'
ESEWA_SECRET_KEY = 'synthetic-test-esewa-key'
ESEWA_FORM_URL = 'https://esewa.chaadbaad.invalid/form'
ESEWA_STATUS_URL = 'https://esewa.chaadbaad.invalid/status/'
KHALTI_BASE_URL = 'https://khalti.chaadbaad.invalid/api/v2'
KHALTI_SECRET_KEY = 'synthetic-test-khalti-key'
PUBLIC_BASE_URL = ''
