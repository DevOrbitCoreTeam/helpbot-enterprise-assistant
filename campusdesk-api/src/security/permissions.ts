import { AppError } from "./errors.js";
import type { AuthenticatedUser } from "./session.js";
import { ALL_PERMISSION_KEYS, type PermissionKey } from "./permissionCatalog.js";

/**
 * Centralized backend permission enforcement (deny-by-default).
 *
 * Security invariants:
 * 1. Super Admin status is determined strictly by internal `isSuperAdmin === true`
 *    (backed by `user_types.is_super_admin` or `role === "super_admin"`), NEVER by display name.
 * 2. Unknown or unconfigured permissions always evaluate to `false`.
 * 3. Frontend-supplied roles or permissions are never trusted.
 */

export function isSuperAdminUser(user: AuthenticatedUser | null): boolean {
  if (!user) return false;
  return Boolean(user.isSuperAdmin || user.role === "super_admin");
}

export function hasPermission(
  user: AuthenticatedUser | null,
  permissionKey: PermissionKey | string
): boolean {
  if (!user) return false;
  if (isSuperAdminUser(user)) {
    return ALL_PERMISSION_KEYS.includes(permissionKey);
  }
  return user.permissions.includes(permissionKey);
}

export function hasAnyPermission(
  user: AuthenticatedUser | null,
  permissionKeys: readonly (PermissionKey | string)[]
): boolean {
  if (!user) return false;
  return permissionKeys.some((key) => hasPermission(user, key));
}

export function requirePermission(
  user: AuthenticatedUser | null,
  permissionKey: PermissionKey | string
): AuthenticatedUser {
  if (!user) {
    throw new AppError("UNAUTHENTICATED", "Authentication required.");
  }
  if (!hasPermission(user, permissionKey)) {
    throw new AppError(
      "FORBIDDEN",
      `Access denied. Missing required permission: ${permissionKey}.`
    );
  }
  return user;
}

export function requireAnyPermission(
  user: AuthenticatedUser | null,
  ...permissionKeys: (PermissionKey | string)[]
): AuthenticatedUser {
  if (!user) {
    throw new AppError("UNAUTHENTICATED", "Authentication required.");
  }
  if (!hasAnyPermission(user, permissionKeys)) {
    throw new AppError(
      "FORBIDDEN",
      `Access denied. Requires one of: ${permissionKeys.join(", ")}.`
    );
  }
  return user;
}

export function requireSuperAdmin(user: AuthenticatedUser | null): AuthenticatedUser {
  if (!user) {
    throw new AppError("UNAUTHENTICATED", "Authentication required.");
  }
  if (!isSuperAdminUser(user)) {
    throw new AppError(
      "FORBIDDEN",
      "Access denied. Only Super Admin can perform this action."
    );
  }
  return user;
}

/**
 * Determines whether the authenticated user is permitted to access records across
 * multiple departments based on the User Access Matrix.
 *
 * - Super Admin: always unrestricted across all departments.
 * - Built-in Student, Professor, and HOD accounts: strictly scoped to their assigned department.
 * - Custom / other user types: controlled by the `departments.view_all` permission in the matrix.
 */
export function canAccessAllDepartments(user: AuthenticatedUser | null): boolean {
  if (!user) return false;
  if (isSuperAdminUser(user)) return true;
  if (user.role === "student" || user.role === "professor" || user.role === "hod") {
    return false;
  }
  return hasPermission(user, "departments.view_all");
}
