/**
 * Frontend permission helpers.
 *
 * IMPORTANT: Frontend permission checks control UI visibility (navigation, routes,
 * buttons) for a clean user experience. Security is ALWAYS enforced authoritatively
 * on the backend (`campusdesk-api`).
 */

export type ErpUserRole = "super_admin" | "hod" | "professor" | "student" | "custom";

export interface PermissionSubject {
  role?: ErpUserRole | string;
  isSuperAdmin?: boolean;
  permissions?: readonly string[];
}

export function isSuperAdminSubject(user: PermissionSubject | null | undefined): boolean {
  if (!user) return false;
  return Boolean(user.isSuperAdmin || user.role === "super_admin");
}

export function userHasPermission(
  user: PermissionSubject | null | undefined,
  permissionKey: string
): boolean {
  if (!user) return false;
  if (isSuperAdminSubject(user)) return true;
  if (!Array.isArray(user.permissions)) {
    // Fallback for legacy test mocks that omit `permissions`
    return false;
  }
  return user.permissions.includes(permissionKey);
}

export function userHasAnyPermission(
  user: PermissionSubject | null | undefined,
  permissionKeys: readonly string[]
): boolean {
  if (!user) return false;
  if (isSuperAdminSubject(user)) return true;
  return permissionKeys.some((key) => userHasPermission(user, key));
}
