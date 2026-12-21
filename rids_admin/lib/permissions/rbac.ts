import type { AdminUserSession } from '@/types/admin';

export function hasPermission(
  admin: AdminUserSession | null,
  permission: string,
): boolean {
  if (!admin) return false;
  if (admin.role === 'SUPER_ADMIN' || admin.permissions.includes('*')) {
    return true;
  }
  return admin.permissions.includes(permission);
}

export function hasAnyPermission(
  admin: AdminUserSession | null,
  permissions: string[],
): boolean {
  return permissions.some((p) => hasPermission(admin, p));
}
