export const NAME_REGEX = /^[A-Za-z][A-Za-z\s.'-]{0,149}$/;
export const PREFERRED_NAME_REGEX = /^[A-Za-z0-9][A-Za-z0-9\s.'-]{0,127}$/;
export const USERNAME_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{2,149}$/;
export const REG_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/;
export const PHONE_CHAR_REGEX = /^\+?[\d\s().-]+$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validatePersonName(value: string, label: string): string | null {
  const cleaned = value.trim();
  if (!cleaned) return `${label} is required.`;
  if (cleaned.length > 150) return `${label} cannot exceed 150 characters.`;
  if (!NAME_REGEX.test(cleaned)) {
    return `${label} must start with a letter and contain only letters, spaces, ., apostrophes, or hyphens.`;
  }
  return null;
}

export function validatePreferredName(value: string): string | null {
  const cleaned = value.trim();
  if (!cleaned) return null;
  if (cleaned.length > 128) return 'Preferred name cannot exceed 128 characters.';
  if (!PREFERRED_NAME_REGEX.test(cleaned) || !/[A-Za-z]/.test(cleaned)) {
    return 'Preferred name must include letters and only contain letters, numbers, spaces, ., apostrophes, or hyphens.';
  }
  return null;
}

export function validateEmail(value: string): string | null {
  const cleaned = value.trim();
  if (!cleaned) return 'Institutional email is required.';
  if (!EMAIL_REGEX.test(cleaned)) return 'Please enter a valid institutional email address.';
  return null;
}

export function validatePhoneNumber(value: string): string | null {
  const cleaned = value.trim();
  if (!cleaned) return null;
  if (cleaned.length > 32) return 'Phone number cannot exceed 32 characters.';
  if (!PHONE_CHAR_REGEX.test(cleaned)) {
    return 'Phone number may only contain digits, spaces, (), ., -, and an optional leading +.';
  }
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return 'Enter a valid phone number containing 7 to 15 digits (e.g. +1 (555) 234-5678).';
  }
  return null;
}

export function validateUsername(value: string): string | null {
  const cleaned = value.trim();
  if (!USERNAME_REGEX.test(cleaned)) {
    return 'Username must be 3-150 characters and contain only letters, numbers, ., _, or -.';
  }
  return null;
}

export function validateRegistrationNumber(value: string): string | null {
  const cleaned = value.trim();
  if (!cleaned) return null;
  if (!REG_ID_REGEX.test(cleaned)) {
    return 'Registration ID must be 3-64 characters (letters, numbers, hyphens, or underscores).';
  }
  return null;
}

export function validateSignUpPassword(password: string): string | null {
  if (!password) return 'Password is required.';
  if (password.length < 12) return 'Password must be at least 12 characters long.';
  if (/^\d+$/.test(password)) return 'Password cannot be entirely numeric.';
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include uppercase, lowercase, and numeric characters.';
  }
  return null;
}

export function validateLoginIdentifier(value: string): string | null {
  const cleaned = value.trim();
  if (!cleaned) return 'Username, institutional email, or registration ID is required.';
  if (cleaned.length < 3) return 'Identifier must be at least 3 characters.';
  if (cleaned.length > 150) return 'Identifier cannot exceed 150 characters.';
  if (/\s/.test(cleaned)) return 'Identifier cannot contain spaces.';
  if (cleaned.includes('@')) {
    return EMAIL_REGEX.test(cleaned) ? null : 'Please enter a valid institutional email address.';
  }
  if (!USERNAME_REGEX.test(cleaned)) {
    return 'Identifier may only contain letters, numbers, ., _, or -.';
  }
  return null;
}

export function validateLoginPassword(value: string): string | null {
  if (!value) return 'Password is required.';
  if (!value.trim()) return 'Password cannot contain only whitespace.';
  if (value.length < 6) return 'Password must be at least 6 characters.';
  return null;
}

export interface ProfileFieldErrors {
  firstName?: string;
  lastName?: string;
  preferredName?: string;
  email?: string;
  phoneNumber?: string;
}

export function validateProfileFields(fields: {
  firstName: string;
  lastName: string;
  preferredName: string;
  email: string;
  phoneNumber: string;
}): ProfileFieldErrors {
  const errors: ProfileFieldErrors = {};
  const firstErr = validatePersonName(fields.firstName, 'First name');
  if (firstErr) errors.firstName = firstErr;
  const lastErr = validatePersonName(fields.lastName, 'Last name');
  if (lastErr) errors.lastName = lastErr;
  const prefErr = validatePreferredName(fields.preferredName);
  if (prefErr) errors.preferredName = prefErr;
  const emailErr = validateEmail(fields.email);
  if (emailErr) errors.email = emailErr;
  const phoneErr = validatePhoneNumber(fields.phoneNumber);
  if (phoneErr) errors.phoneNumber = phoneErr;
  return errors;
}

export function extractApiError(
  err: unknown,
  fallback: string
): { message: string; fieldErrors: Record<string, string> } {
  const rawPayload =
    err && typeof err === 'object' && 'payload' in err
      ? (err as { payload: unknown }).payload
      : err &&
        typeof err === 'object' &&
        'response' in err &&
        (err as { response?: { data?: unknown } }).response?.data
      ? (err as { response: { data: unknown } }).response.data
      : null;

  if (!rawPayload || typeof rawPayload !== 'object') {
    return { message: fallback, fieldErrors: {} };
  }

  const record = rawPayload as Record<string, unknown>;
  const fieldErrors: Record<string, string> = {};
  const parts: string[] = [];

  for (const [key, val] of Object.entries(record)) {
    const text = Array.isArray(val)
      ? val.map(String).join(' ')
      : typeof val === 'string'
      ? val
      : '';
    if (!text) continue;
    if (key === 'detail' || key === 'message' || key === 'error' || key === 'non_field_errors') {
      parts.push(text);
    } else {
      fieldErrors[key] = text;
      parts.push(text);
    }
  }

  return {
    message: parts.join(' ') || fallback,
    fieldErrors,
  };
}
