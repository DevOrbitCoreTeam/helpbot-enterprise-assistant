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
  baseRole?: ErpUserRole | string;
  isSuperAdmin?: boolean;
  permissions?: readonly string[];
  departmentId?: number | null;
  departmentName?: string | null;
  departmentCode?: string | null;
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

/**
 * Determines whether the user's effective permissions allow accessing multiple
 * departments (and therefore displaying department filters / selectors).
 *
 * - Super Admin: allowed across all departments.
 * - Student, Professor, and HOD: strictly scoped to their assigned department.
 * - Custom / other user types: governed by the `departments.view_all` permission
 *   in the User Access Matrix.
 */
export function canAccessAllDepartments(
  user: PermissionSubject | null | undefined
): boolean {
  if (!user) return false;
  if (isSuperAdminSubject(user)) return true;
  if (user.role === "student" || user.role === "professor" || user.role === "hod") {
    return false;
  }
  return userHasPermission(user, "departments.view_all");
}

export function formatAssignedDepartmentLabel(
  user: PermissionSubject | null | undefined
): string {
  if (!user) return "Unassigned";
  if (user.departmentCode && user.departmentName) {
    return `${user.departmentCode} — ${user.departmentName}`;
  }
  return user.departmentName || "Unassigned";
}
