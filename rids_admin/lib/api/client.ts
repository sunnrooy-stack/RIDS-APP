import { ADMIN_CONFIG } from '@/lib/config/env';
import {
  clearAdminSession,
  getAdminSession,
  saveAdminSession,
} from '@/lib/auth/session';

export class AdminApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function refreshAdminSession(): Promise<boolean> {
  const { refreshToken } = getAdminSession();
  if (!refreshToken) return false;
  try {
    const res = await fetch(`${ADMIN_CONFIG.apiBaseUrl}/admin/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    saveAdminSession(data.accessToken, data.refreshToken, data.admin);
    return true;
  } catch {
    return false;
  }
}

export async function adminFetch<T = Record<string, unknown>>(
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<T> {
  const { accessToken } = getAdminSession();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const res = await fetch(`${ADMIN_CONFIG.apiBaseUrl}${path}`, {
    ...init,
    headers,
  });

  if (res.status === 401 && retry && !path.includes('/admin/auth/')) {
    const refreshed = await refreshAdminSession();
    if (refreshed) {
      return adminFetch<T>(path, init, false);
    }
    clearAdminSession();
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      window.location.href = '/login';
    }
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const errJson = await res.json().catch(() => ({}));
      if (Array.isArray(errJson.message)) msg = errJson.message[0];
      else if (typeof errJson.message === 'string') msg = errJson.message;
    }
    throw new AdminApiError(msg, res.status);
  }

  if (contentType.includes('text/csv')) {
    return (await res.text()) as unknown as T;
  }
  return (await res.json()) as T;
}
