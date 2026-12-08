import base64
import hashlib
import hmac
import json
import time
import uuid
from typing import Any

from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework import authentication
from rest_framework.exceptions import AuthenticationFailed

from accounts.models import InstitutionMembership, UserProfile

User = get_user_model()

ACCESS_TOKEN_TTL_SECONDS = getattr(settings, "JWT_ACCESS_TTL_SECONDS", 3600)
REFRESH_TOKEN_TTL_SECONDS = getattr(settings, "JWT_REFRESH_TTL_SECONDS", 7 * 24 * 3600)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def _get_signing_key() -> bytes:
    key = getattr(settings, "JWT_SIGNING_KEY", None) or settings.SECRET_KEY
    return key.encode("utf-8") if isinstance(key, str) else key


def _get_token_version(user) -> int:
    profile = getattr(user, "profile", None)
    if profile is not None:
        return int(profile.token_version)
    profile, _ = UserProfile.objects.get_or_create(user=user)
    return int(profile.token_version)


def encode_jwt(payload: dict[str, Any]) -> str:
    header = {"alg": "HS256", "typ": "JWT"}
    header_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    signature = hmac.new(_get_signing_key(), signing_input, hashlib.sha256).digest()
    sig_b64 = _b64url_encode(signature)
    return f"{header_b64}.{payload_b64}.{sig_b64}"


def decode_jwt_raw(token: str) -> dict[str, Any]:
    parts = token.split(".")
    if len(parts) != 3:
        raise AuthenticationFailed("Invalid JWT token format.")

    header_b64, payload_b64, sig_b64 = parts
    try:
        header = json.loads(_b64url_decode(header_b64))
        if header.get("alg") != "HS256":
            raise AuthenticationFailed("Unsupported JWT signing algorithm.")
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(_get_signing_key(), signing_input, hashlib.sha256).digest()
        actual_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, actual_sig):
            raise AuthenticationFailed("Invalid JWT signature.")
        payload = json.loads(_b64url_decode(payload_b64))
    except AuthenticationFailed:
        raise
    except Exception as exc:
        raise AuthenticationFailed("Malformed JWT token.") from exc

    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or time.time() >= exp:
        raise AuthenticationFailed("JWT token has expired.")

    return payload


def create_jwt_token(user, token_type: str, ttl_seconds: int) -> str:
    now = int(time.time())
    roles = list(
        InstitutionMembership.objects.filter(user=user, is_active=True).values_list(
            "role", flat=True
        )
    )
    payload = {
        "token_type": token_type,
        "jti": str(uuid.uuid4()),
        "user_id": user.pk,
        "username": user.username,
        "roles": roles,
        "tv": _get_token_version(user),
        "iat": now,
        "exp": now + ttl_seconds,
    }
    return encode_jwt(payload)


def create_jwt_pair(user) -> dict[str, str]:
    return {
        "access": create_jwt_token(user, "access", ACCESS_TOKEN_TTL_SECONDS),
        "refresh": create_jwt_token(user, "refresh", REFRESH_TOKEN_TTL_SECONDS),
    }


def validate_jwt_and_get_user(token: str, expected_type: str = "access"):
    payload = decode_jwt_raw(token)
    if payload.get("token_type") != expected_type:
        raise AuthenticationFailed(f"Invalid token type; expected '{expected_type}'.")

    user_id = payload.get("user_id")
    if user_id is None:
        raise AuthenticationFailed("Token missing user identifier.")

    user = User.objects.filter(pk=user_id).select_related("profile").first()
    if not user or not user.is_active:
        raise AuthenticationFailed("User account is inactive or does not exist.")

    if not user.is_superuser and not InstitutionMembership.objects.filter(
        user=user, is_active=True
    ).exists():
        raise AuthenticationFailed("User has no active institutional membership.")

    if int(payload.get("tv", -1)) != _get_token_version(user):
        raise AuthenticationFailed("Token has been revoked.")

    return user, payload


def refresh_jwt_pair(refresh_token: str) -> dict[str, str]:
    user, _ = validate_jwt_and_get_user(refresh_token, expected_type="refresh")
    return create_jwt_pair(user)


class JWTAuthentication(authentication.BaseAuthentication):
    """
    DRF Authentication backend validating HS256 Bearer JWT tokens.
    Returns None when no Authorization Bearer header is present so SessionAuthentication can run.
    """

    keyword = "Bearer"

    def authenticate(self, request):
        auth_header = authentication.get_authorization_header(request).decode("utf-8", errors="ignore")
        if not auth_header:
            return None

        parts = auth_header.split()
        if len(parts) == 0 or parts[0].lower() != self.keyword.lower():
            return None

        if len(parts) != 2:
            raise AuthenticationFailed("Invalid Authorization header format.")

        return validate_jwt_and_get_user(parts[1], expected_type="access")

    def authenticate_header(self, request) -> str:
        return self.keyword
