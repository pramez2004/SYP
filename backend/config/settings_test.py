from .settings import *
import tempfile

# In-memory SQLite for fast testing without PostgreSQL
DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': ':memory:',
    }
}

# Faster password hasher for test speed
PASSWORD_HASHERS = [
    'django.contrib.auth.hashers.MD5PasswordHasher',
]

# Temporary directory for media files during tests
MEDIA_ROOT = tempfile.mkdtemp()

# In-memory email backend for testing
EMAIL_BACKEND = 'django.core.mail.backends.locmem.EmailBackend'

# High throttle limits so test suites don't get throttled
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    'DEFAULT_THROTTLE_RATES': {
        'anon': '10000/day',
        'user': '10000/day',
        'login': '10000/day',
        'register': '10000/day',
        'otp_request': '10000/day',
        'otp_verify': '10000/day',
        'ai': '10000/day',
        'ai_chat': '10000/day',
        'ai_vision': '10000/day',
        'payment_init': '10000/day',
    },
}
