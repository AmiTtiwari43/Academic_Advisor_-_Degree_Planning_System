"""Shared field validators for accounts serializers and services."""

import re

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email as django_validate_email

NAME_REGEX = re.compile(r"^[A-Za-z][A-Za-z\s.'-]{0,149}$")
PREFERRED_NAME_REGEX = re.compile(r"^[A-Za-z0-9][A-Za-z0-9\s.'-]{0,127}$")
USERNAME_REGEX = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{2,149}$")
REG_NUMBER_REGEX = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$")
PHONE_CHAR_REGEX = re.compile(r"^\+?[\d\s().-]+$")
STRICT_EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")


def validate_person_name(value: str, field_label: str = "Name") -> str:
    """Validate required human first/last name without digits or special symbols."""
    cleaned = (value or "").strip()
    if not cleaned:
        raise DjangoValidationError(f"{field_label} is required.")
    if len(cleaned) > 150:
        raise DjangoValidationError(f"{field_label} cannot exceed 150 characters.")
    if not NAME_REGEX.match(cleaned):
        raise DjangoValidationError(
            f"{field_label} must start with a letter and contain only letters, spaces, '.', apostrophes, or hyphens."
        )
    return cleaned


def validate_preferred_name(value: str) -> str:
    """Validate optional display/preferred name when provided."""
    cleaned = (value or "").strip()
    if not cleaned:
        return ""
    if len(cleaned) > 128:
        raise DjangoValidationError("Preferred name cannot exceed 128 characters.")
    if not PREFERRED_NAME_REGEX.match(cleaned) or not re.search(r"[A-Za-z]", cleaned):
        raise DjangoValidationError(
            "Preferred name must include letters and only contain letters, numbers, spaces, '.', apostrophes, or hyphens."
        )
    return cleaned


def validate_phone_number(value: str) -> str:
    """Validate optional phone number allowing standard formatting and 7-15 digits."""
    cleaned = (value or "").strip()
    if not cleaned:
        return ""
    if len(cleaned) > 32:
        raise DjangoValidationError("Phone number cannot exceed 32 characters.")
    if not PHONE_CHAR_REGEX.match(cleaned):
        raise DjangoValidationError(
            "Phone number may only contain digits, spaces, parentheses (), dots ., hyphens -, and an optional leading +."
        )
    digits = re.sub(r"\D", "", cleaned)
    if len(digits) < 7 or len(digits) > 15:
        raise DjangoValidationError(
            "Enter a valid phone number containing 7 to 15 digits (e.g. +1 (555) 234-5678)."
        )
    return cleaned


def validate_email_address(value: str) -> str:
    """Validate and normalize institutional email address."""
    cleaned = (value or "").strip().lower()
    if not cleaned:
        raise DjangoValidationError("Institutional email is required.")
    try:
        django_validate_email(cleaned)
    except DjangoValidationError as exc:
        raise DjangoValidationError("Enter a valid institutional email address.") from exc
    if not STRICT_EMAIL_REGEX.match(cleaned):
        raise DjangoValidationError("Enter a valid institutional email address.")
    return cleaned


def validate_username_identifier(value: str) -> str:
    """Validate institutional username characters and length."""
    cleaned = (value or "").strip()
    if not cleaned:
        raise DjangoValidationError("Username is required.")
    if not USERNAME_REGEX.match(cleaned):
        raise DjangoValidationError(
            "Username must be 3-150 characters and contain only letters, numbers, '.', '_', or '-'."
        )
    return cleaned


def validate_registration_number(value: str) -> str:
    """Validate optional university registration number format."""
    cleaned = (value or "").strip()
    if not cleaned:
        return ""
    if not REG_NUMBER_REGEX.match(cleaned):
        raise DjangoValidationError(
            "Registration ID must be 3-64 characters (letters, numbers, hyphens, or underscores)."
        )
    return cleaned


def validate_login_identifier(value: str) -> str:
    """Validate sign-in identifier (username, email, or university registration ID)."""
    cleaned = (value or "").strip()
    if len(cleaned) < 3:
        raise DjangoValidationError("Identifier must be at least 3 characters.")
    if len(cleaned) > 150:
        raise DjangoValidationError("Identifier cannot exceed 150 characters.")
    if re.search(r"\s", cleaned):
        raise DjangoValidationError("Identifier cannot contain spaces.")
    if "@" in cleaned:
        return validate_email_address(cleaned)
    if not USERNAME_REGEX.match(cleaned):
        raise DjangoValidationError(
            "Identifier must contain only letters, numbers, '.', '_', or '-'."
        )
    return cleaned
