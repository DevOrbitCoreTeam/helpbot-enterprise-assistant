import crypto from "node:crypto";
import type { PrismaClient, UserRole } from "@prisma/client";
import type { Request, Response } from "express";
import type { AppConfig } from "../config/env.js";
import { AppError } from "./errors.js";

export const SESSION_COOKIE_NAME = "campusdesk_session";

export interface AuthenticatedUser {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  fullName: string;
  departmentId: number | null;
  departmentName: string | null;
  departmentCode: string | null;
  isActive: boolean;
  rawToken: string;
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
        include: { department: true },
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

  return {
    id: session.user.id,
    username: session.user.username,
    email: session.user.email,
    role: session.user.role,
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
