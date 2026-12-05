import type { ApiEnvelope } from '@/types/api';

function getApiBase(): string {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;
  if (typeof window !== 'undefined') {
    const { protocol, hostname } = window.location;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return `${protocol}//${hostname}:4000/api/v1`;
    }
    return '/api/v1';
  }
  return 'http://localhost:4000/api/v1';
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: unknown[];

  constructor(status: number, code: string, message: string, details: unknown[] = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('ss_access_token');
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('ss_refresh_token');
}

export function setStoredSession(accessToken: string | null, refreshToken: string | null): void {
  if (typeof window === 'undefined') return;
  if (accessToken) window.localStorage.setItem('ss_access_token', accessToken);
  else window.localStorage.removeItem('ss_access_token');

  if (refreshToken) window.localStorage.setItem('ss_refresh_token', refreshToken);
  else window.localStorage.removeItem('ss_refresh_token');
}

let inFlightRefresh: Promise<string | null> | null = null;

async function refreshAccessTokenOnce(): Promise<string | null> {
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    const refreshToken = getStoredRefreshToken();
    if (!refreshToken) return null;

    try {
      const res = await fetch(`${getApiBase()}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        credentials: 'include',
      });
      if (!res.ok) {
        setStoredSession(null, null);
        return null;
      }
      const payload = (await res.json()) as ApiEnvelope<{ accessToken: string; refreshToken: string }>;
      if (!payload.success || !payload.data?.accessToken) {
        setStoredSession(null, null);
        return null;
      }
      setStoredSession(payload.data.accessToken, payload.data.refreshToken);
      return payload.data.accessToken;
    } catch {
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { token?: string | null; _retried?: boolean } = {},
): Promise<ApiEnvelope<T>> {
  const token = options.token !== undefined ? options.token : getStoredAccessToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (
    res.status === 401 &&
    !options._retried &&
    options.token === undefined &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/refresh')
  ) {
    const nextToken = await refreshAccessTokenOnce();
    if (nextToken) {
      return apiRequest<T>(path, { ...options, token: nextToken, _retried: true });
    }
  }

  const payload = (await res.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!res.ok || !payload?.success) {
    throw new ApiClientError(
      res.status,
      payload?.error?.code ?? 'HTTP_ERROR',
      payload?.message ?? `Request failed (${res.status})`,
      payload?.error?.details ?? [],
    );
  }

  return payload;
}
