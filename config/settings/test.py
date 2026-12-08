"""
Test settings for Academic Advisor & Degree Planning System.
Enforces real PostgreSQL and fast password hashing.
"""

from .base import *  # noqa: F403

DEBUG = False
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "testserver", "*"]

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.MD5PasswordHasher",
]

EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"

# Ensure test runners don't require HTTPS
SECURE_SSL_REDIRECT = False
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False

# Expand throttle rates for fast automated test execution
REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["assistant"] = "5000/minute"  # noqa: F405
REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["signup"] = "500/minute"  # noqa: F405

# Unit tests default to deterministic engine unless mocked
GEMINI_API_KEY = ""
SECONDARY_AI_API_KEY = ""

