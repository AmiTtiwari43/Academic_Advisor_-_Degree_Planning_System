import { ApiErrorPayload, HealthResponse } from '../types';

export class ApiError extends Error {
  public status: number;
  public payload: ApiErrorPayload;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message || payload.detail || `API request failed with status ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

const ACCESS_TOKEN_KEY = 'academic_advisor_access_token';
const REFRESH_TOKEN_KEY = 'academic_advisor_refresh_token';

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setJwtTokens(access?: string | null, refresh?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (access) window.localStorage.setItem(ACCESS_TOKEN_KEY, access);
    if (refresh) window.localStorage.setItem(REFRESH_TOKEN_KEY, refresh);
  } catch {
    // ignore storage errors
  }
}

export function clearJwtTokens(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ACCESS_TOKEN_KEY);
    window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

function getCsrfToken(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}

interface RequestOptions extends RequestInit {
  params?: Record<string, string | number | boolean>;
  _retried?: boolean;
}

async function tryRefreshJwt(): Promise<string | null> {
  const refresh = getRefreshToken();
  if (!refresh) return null;
  try {
    const res = await fetch('/api/auth/token/refresh/', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ refresh }),
    });
    if (!res.ok) {
      clearJwtTokens();
      return null;
    }
    const data = (await res.json()) as { access?: string; refresh?: string };
    if (data.access) {
      setJwtTokens(data.access, data.refresh || refresh);
      return data.access;
    }
  } catch {
    // ignore network failure
  }
  return null;
}

async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { params, headers: customHeaders, _retried, ...customOptions } = options;

  let url = endpoint;
  if (params) {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        searchParams.append(key, String(value));
      }
    });
    const qs = searchParams.toString();
    if (qs) {
      url += `?${qs}`;
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const accessToken = getAccessToken();
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  const method = (customOptions.method || 'GET').toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      headers['X-CSRFToken'] = csrfToken;
    }
  }

  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      ...headers,
      ...(customHeaders as Record<string, string>),
    },
    ...customOptions,
  });

  if (
    response.status === 401 &&
    !_retried &&
    !endpoint.includes('/api/auth/login') &&
    !endpoint.includes('/api/auth/register') &&
    !endpoint.includes('/api/auth/token/refresh')
  ) {
    const refreshedAccess = await tryRefreshJwt();
    if (refreshedAccess) {
      return request<T>(endpoint, { ...options, _retried: true });
    }
  }

  if (!response.ok) {
    let payload: ApiErrorPayload;
    try {
      payload = await response.json();
    } catch {
      payload = {
        message: response.statusText || 'An unexpected server error occurred',
      };
    }
    throw new ApiError(response.status, payload);
  }

  if (response.status === 204) {
    return {} as T;
  }

  const data = await response.json();
  if (
    data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    'results' in data &&
    Array.isArray((data as Record<string, unknown>).results) &&
    'count' in data &&
    typeof (data as Record<string, unknown>).count === 'number' &&
    ('next' in data || 'previous' in data)
  ) {
    return (data as { results: unknown }).results as T;
  }

  return data as T;
}

export const apiClient = {
  get: <T>(url: string, options?: RequestOptions) =>
    request<T>(url, { ...options, method: 'GET' }),
  post: <T>(url: string, body?: unknown, options?: RequestOptions) =>
    request<T>(url, {
      ...options,
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    }),
  put: <T>(url: string, body?: unknown, options?: RequestOptions) =>
    request<T>(url, {
      ...options,
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    }),
  patch: <T>(url: string, body?: unknown, options?: RequestOptions) =>
    request<T>(url, {
      ...options,
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    }),
  delete: <T>(url: string, options?: RequestOptions) =>
    request<T>(url, { ...options, method: 'DELETE' }),

  // Service Endpoints
  checkHealth: () => request<HealthResponse>('/api/health/'),
};
