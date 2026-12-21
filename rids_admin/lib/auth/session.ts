import type { AdminUserSession } from '@/types/admin';

const ACCESS_KEY = 'rids_admin_access_token';
const REFRESH_KEY = 'rids_admin_refresh_token';
const USER_KEY = 'rids_admin_user';

export function getAdminSession(): {
  accessToken: string | null;
  refreshToken: string | null;
  admin: AdminUserSession | null;
} {
  if (typeof window === 'undefined') {
    return { accessToken: null, refreshToken: null, admin: null };
  }
  const accessToken = localStorage.getItem(ACCESS_KEY);
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  const rawUser = localStorage.getItem(USER_KEY);
  let admin: AdminUserSession | null = null;
  if (rawUser) {
    try {
      admin = JSON.parse(rawUser) as AdminUserSession;
    } catch {
      admin = null;
    }
  }
  return { accessToken, refreshToken, admin };
}

export function saveAdminSession(
  accessToken: string,
  refreshToken: string,
  admin: AdminUserSession,
) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ACCESS_KEY, accessToken);
  localStorage.setItem(REFRESH_KEY, refreshToken);
  localStorage.setItem(USER_KEY, JSON.stringify(admin));
}

export function clearAdminSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}
