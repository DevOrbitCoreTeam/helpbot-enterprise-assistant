import crypto from "node:crypto";
import type { PrismaClient, UserRole } from "@prisma/client";
import type { Request, Response } from "express";
import type { AppConfig } from "../config/env.js";
import { AppError } from "./errors.js";
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_SYSTEM_PERMISSIONS,
} from "./permissionCatalog.js";

export const SESSION_COOKIE_NAME = "campusdesk_session";

export interface AuthenticatedUser {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  baseRole?: UserRole;
  userTypeId: number | null;
  userTypeCode: string;
  userTypeName: string;
  isSuperAdmin: boolean;
  permissions: string[];
  fullName: string;
  departmentId: number | null;
  departmentName: string | null;
  departmentCode: string | null;
  isActive: boolean;
  rawToken: string;
}

const SYSTEM_TYPE_DISPLAY_NAMES: Record<string, string> = {
  super_admin: "Super Admin",
  hod: "HOD",
  professor: "Professor",
  student: "Student",
  custom: "Custom User",
};

/**
 * Resolves the authoritative set of enabled permission keys for a user record
 * loaded with its `userType` and `userType.permissions` relation.
 *
 * Security invariants:
 * - Super Admin is determined ONLY by `userType.isSuperAdmin === true` or `role === "super_admin"`.
 * - A custom user type named "Administrator" has `isSuperAdmin === false` and gets only
 *   its explicitly enabled database permissions.
 * - Unknown / unconfigured permissions default to OFF (deny-by-default).
 */
export function resolveUserPermissionsAndType(user: {
  role: UserRole;
  userTypeId: number | null;
  userType?: {
    id: number;
    code: string;
    name: string;
    baseRole?: UserRole;
    isSuperAdmin: boolean;
    permissions?: Array<{
      isEnabled: boolean;
      permission: { permissionKey: string; isActive: boolean };
    }>;
  } | null;
}): {
  userTypeId: number | null;
  userTypeCode: string;
  userTypeName: string;
  baseRole: UserRole;
  isSuperAdmin: boolean;
  permissions: string[];
} {
  const isSuperAdmin = Boolean(user.userType?.isSuperAdmin || user.role === "super_admin");
  const userTypeId = user.userType?.id ?? user.userTypeId ?? null;
  const userTypeCode = user.userType?.code ?? user.role;
  const userTypeName =
    user.userType?.name ?? SYSTEM_TYPE_DISPLAY_NAMES[user.role] ?? "User";
  const baseRole: UserRole = isSuperAdmin ? "super_admin" : (user.userType?.baseRole ?? user.role);

  if (isSuperAdmin) {
    return {
      userTypeId,
      userTypeCode,
      userTypeName,
      baseRole,
      isSuperAdmin: true,
      permissions: [...ALL_PERMISSION_KEYS],
    };
  }

  if (user.userType && Array.isArray(user.userType.permissions)) {
    const enabled = user.userType.permissions
      .filter((entry) => entry.isEnabled && entry.permission?.isActive)
      .map((entry) => entry.permission.permissionKey);
    return {
      userTypeId,
      userTypeCode,
      userTypeName,
      baseRole,
      isSuperAdmin: false,
      permissions: enabled,
    };
  }

  // Fallback only if a legacy row has not yet been backfilled to a UserType record
  if (user.role === "hod" || user.role === "professor" || user.role === "student") {
    return {
      userTypeId,
      userTypeCode,
      userTypeName,
      baseRole,
      isSuperAdmin: false,
      permissions: [...DEFAULT_SYSTEM_PERMISSIONS[user.role]],
    };
  }

  return {
    userTypeId,
    userTypeCode,
    userTypeName,
    baseRole,
    isSuperAdmin: false,
    permissions: [],
  };
}

export function hashSessionToken(rawToken: string, secretKey: string): string {
  return crypto.createHmac("sha256", secretKey).update(rawToken).digest("hex");
}

export async function createSession(
  prisma: PrismaClient,
  userId: number,
  config: AppConfig
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(36).toString("base64url");
  const tokenHash = hashSessionToken(rawToken, config.secretKey);
  const expiresAt = new Date(Date.now() + config.sessionTtlHours * 3600 * 1000);
  await prisma.userSession.create({
    data: {
      tokenHash,
      userId,
      expiresAt,
    },
  });
  return { rawToken, expiresAt };
}

export async function revokeSession(
  prisma: PrismaClient,
  rawToken: string,
  config: AppConfig
): Promise<void> {
  const tokenHash = hashSessionToken(rawToken, config.secretKey);
  await prisma.userSession.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export function setSessionCookie(res: Response, rawToken: string, config: AppConfig): void {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    domain: config.cookieDomain,
    maxAge: config.sessionTtlHours * 3600 * 1000,
    path: "/",
  });
}

export function clearSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    domain: config.cookieDomain,
    path: "/",
  });
}

/**
 * Extract session token ONLY from Authorization Bearer header or HttpOnly cookie.
 * Never reads `?token=` query strings (remediates AUDIT-003).
 */
export function extractSessionToken(req: Request): { token: string | null; fromCookie: boolean } {
  const authHeader = req.headers.authorization || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, fromCookie: false };
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.trim()) {
    return { token: cookieToken.trim(), fromCookie: true };
  }
  return { token: null, fromCookie: false };
}

export function validateCsrfOrigin(req: Request, config: AppConfig): void {
  const origin = req.headers.origin;
  if (!origin) return;
  if (!config.corsOrigins.includes(origin)) {
    throw new AppError("FORBIDDEN", "Origin is not allowed for cookie-authenticated requests.");
  }
}

export async function resolveUserFromRequest(
  req: Request,
  prisma: PrismaClient,
  config: AppConfig
): Promise<AuthenticatedUser | null> {
  const { token, fromCookie } = extractSessionToken(req);
  if (!token) return null;

  if (fromCookie && req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
    validateCsrfOrigin(req, config);
  }

  const tokenHash = hashSessionToken(token, config.secretKey);
  const session = await prisma.userSession.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          department: true,
          userType: {
            include: {
              permissions: {
                where: { isEnabled: true },
                include: {
                  permission: {
                    select: { permissionKey: true, isActive: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!session || session.revokedAt !== null) {
    return null;
  }
  if (session.expiresAt.getTime() < Date.now()) {
    return null;
  }
  if (!session.user.isActive) {
    throw new AppError("FORBIDDEN", "User account is deactivated.");
  }

  const resolved = resolveUserPermissionsAndType(session.user);

  return {
    id: session.user.id,
    username: session.user.username,
    email: session.user.email,
    role: session.user.role,
    userTypeId: resolved.userTypeId,
    userTypeCode: resolved.userTypeCode,
    userTypeName: resolved.userTypeName,
    baseRole: resolved.baseRole,
    isSuperAdmin: resolved.isSuperAdmin,
    permissions: resolved.permissions,
    fullName: session.user.fullName,
    departmentId: session.user.departmentId,
    departmentName: session.user.department?.name ?? null,
    departmentCode: session.user.department?.code ?? null,
    isActive: session.user.isActive,
    rawToken: token,
  };
}

export function requireAuth(user: AuthenticatedUser | null): AuthenticatedUser {
  if (!user) {
    throw new AppError("UNAUTHENTICATED", "Authentication required.");
  }
  return user;
}

export function requireRoles(user: AuthenticatedUser | null, ...roles: UserRole[]): AuthenticatedUser {
  const authed = requireAuth(user);
  if (authed.isSuperAdmin || authed.role === "super_admin") {
    return authed;
  }
  if (!roles.includes(authed.role)) {
    throw new AppError("FORBIDDEN", `Access denied. Permitted roles: ${roles.join(", ")}.`);
  }
  return authed;
}

export class LoginRateLimiter {
  private readonly attempts = new Map<string, number[]>();

  constructor(private readonly maxAttempts: number, private readonly windowMs: number) {}

  check(key: string): void {
    const now = Date.now();
    const recent = (this.attempts.get(key) ?? []).filter((ts) => now - ts < this.windowMs);
    if (recent.length >= this.maxAttempts) {
      throw new AppError("TOO_MANY_REQUESTS", "Too many failed login attempts. Please try again later.");
    }
    this.attempts.set(key, recent);
  }

  recordFailure(key: string): void {
    const now = Date.now();
    const recent = (this.attempts.get(key) ?? []).filter((ts) => now - ts < this.windowMs);
    recent.push(now);
    this.attempts.set(key, recent);
  }

  clear(key: string): void {
    this.attempts.delete(key);
  }
}
