import path from "node:path";
import dotenv from "dotenv";

dotenv.config();

export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  host: string;
  databaseUrl: string;
  secretKey: string;
  sessionTtlHours: number;
  cookieSecure: boolean;
  cookieSameSite: "lax" | "strict" | "none";
  cookieDomain?: string;
  corsOrigins: string[];
  tenantId: string;
  helpbotInternalUrl: string;
  helpbotPublicBridgeUrl: string;
  libraryUploadsDir: string;
  profilePhotosDir: string;
  courseMaterialsDir: string;
  assignmentsDir: string;
  maxPdfMb: number;
  maxProfilePhotoMb: number;
  maxMaterialMb: number;
  maxAssignmentPdfMb: number;
  loginRateLimitMax: number;
  loginRateLimitWindowMs: number;
}

const DEFAULT_DEV_SECRET = "campusdesk-local-dev-secret-change-in-production-32chars";

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const isProduction = nodeEnv === "production";
  const rawSecret = overrides.secretKey ?? process.env.ERP_SECRET_KEY ?? "";

  if (isProduction && (!rawSecret || rawSecret.length < 32 || rawSecret.includes("replace-with"))) {
    throw new Error("ERP_SECRET_KEY must be set to a strong secret (>= 32 chars) in production.");
  }

  const secretKey = rawSecret || DEFAULT_DEV_SECRET;
  const corsRaw = process.env.CORS_ORIGINS ?? "http://127.0.0.1:5173,http://localhost:5173";
  const corsOrigins =
    overrides.corsOrigins ??
    corsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

  const sameSiteRaw = (process.env.COOKIE_SAME_SITE ?? "lax").toLowerCase();
  const cookieSameSite: "lax" | "strict" | "none" =
    sameSiteRaw === "strict" || sameSiteRaw === "none" ? sameSiteRaw : "lax";

  return {
    nodeEnv,
    isProduction,
    port: overrides.port ?? Number(process.env.PORT ?? 4000),
    host: overrides.host ?? process.env.HOST ?? "127.0.0.1",
    databaseUrl: overrides.databaseUrl ?? process.env.DATABASE_URL ?? "",
    secretKey,
    sessionTtlHours: overrides.sessionTtlHours ?? Number(process.env.SESSION_TTL_HOURS ?? 12),
    cookieSecure:
      overrides.cookieSecure ??
      (process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : isProduction),
    cookieSameSite: overrides.cookieSameSite ?? cookieSameSite,
    cookieDomain: overrides.cookieDomain ?? (process.env.COOKIE_DOMAIN || undefined),
    corsOrigins,
    tenantId: overrides.tenantId ?? process.env.TENANT_ID ?? "campusdesk-dev",
    helpbotInternalUrl: (
      overrides.helpbotInternalUrl ??
      process.env.HELPBOT_INTERNAL_URL ??
      "http://127.0.0.1:8200"
    ).replace(/\/+$/, ""),
    helpbotPublicBridgeUrl: (
      overrides.helpbotPublicBridgeUrl ??
      process.env.HELPBOT_PUBLIC_BRIDGE_URL ??
      "http://127.0.0.1:4000/helpbot"
    ).replace(/\/+$/, ""),
    libraryUploadsDir: path.resolve(
      overrides.libraryUploadsDir ?? process.env.LIBRARY_UPLOADS_DIR ?? "./data/library_pdfs"
    ),
    profilePhotosDir: path.resolve(
      overrides.profilePhotosDir ??
        process.env.PROFILE_PHOTOS_DIR ??
        path.join(
          overrides.libraryUploadsDir ?? process.env.LIBRARY_UPLOADS_DIR ?? "./data/library_pdfs",
          "profile_photos"
        )
    ),
    courseMaterialsDir: path.resolve(
      overrides.courseMaterialsDir ??
        process.env.COURSE_MATERIALS_DIR ??
        path.join(
          overrides.libraryUploadsDir ?? process.env.LIBRARY_UPLOADS_DIR ?? "./data/library_pdfs",
          "course_materials"
        )
    ),
    assignmentsDir: path.resolve(
      overrides.assignmentsDir ??
        process.env.ASSIGNMENTS_DIR ??
        path.join(
          overrides.libraryUploadsDir ?? process.env.LIBRARY_UPLOADS_DIR ?? "./data/library_pdfs",
          "assignments"
        )
    ),
    maxPdfMb: overrides.maxPdfMb ?? Number(process.env.MAX_PDF_MB ?? 10),
    maxProfilePhotoMb: overrides.maxProfilePhotoMb ?? Number(process.env.MAX_PROFILE_PHOTO_MB ?? 5),
    maxMaterialMb: overrides.maxMaterialMb ?? Number(process.env.MAX_MATERIAL_MB ?? 25),
    maxAssignmentPdfMb: overrides.maxAssignmentPdfMb ?? Number(process.env.MAX_ASSIGNMENT_PDF_MB ?? 15),
    loginRateLimitMax: overrides.loginRateLimitMax ?? Number(process.env.LOGIN_RATE_LIMIT_MAX ?? 10),
    loginRateLimitWindowMs:
      overrides.loginRateLimitWindowMs ?? Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MS ?? 15 * 60 * 1000),
  };
}
