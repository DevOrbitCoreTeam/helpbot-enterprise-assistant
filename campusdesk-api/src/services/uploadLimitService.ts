import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../security/errors.js";
import { requireSuperAdmin } from "../security/permissions.js";
import type { AuthenticatedUser } from "../security/session.js";
import { recordAuditLog } from "./auditService.js";

export const MIN_UPLOAD_SIZE_MB = 1;
export const MAX_UPLOAD_SIZE_MB = 100;

export type UploadFileCategory = "pdf" | "image" | "other_documents";

export type UploadLimitSettingKey =
  | "library_pdf"
  | "notice_pdf"
  | "course_material_pdf"
  | "assignment_handout_pdf"
  | "assignment_submission_pdf"
  | "profile_photo"
  | "course_material_image"
  | "notice_image"
  | "notice_document";

export interface UploadLimitDefinition {
  settingKey: UploadLimitSettingKey;
  uploadLocation: string;
  module: string;
  fileCategory: UploadFileCategory;
  fileTypeLabel: string;
  acceptedExtensions: string;
  defaultMaxSizeMb: number;
  displayOrder: number;
}

export interface EffectiveUploadLimit {
  settingKey: UploadLimitSettingKey;
  uploadLocation: string;
  module: string;
  fileCategory: UploadFileCategory;
  fileTypeLabel: string;
  acceptedExtensions: string;
  maxSizeMb: number;
  isActive: boolean;
  displayOrder: number;
}

export interface AdminUploadLimitSetting extends EffectiveUploadLimit {
  id: number;
  updatedBy: number | null;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UploadLimitUpdateInput {
  settingKey: string;
  maxSizeMb: unknown;
}

function clampSizeMb(raw: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(MIN_UPLOAD_SIZE_MB, Math.min(MAX_UPLOAD_SIZE_MB, Math.round(num)));
}

/**
 * Canonical catalog of every actual file-upload location in CampusDesk ERP.
 * Preserves the existing environment-based defaults on first initialization.
 */
export function getDefaultUploadLimitCatalog(config: AppConfig): UploadLimitDefinition[] {
  const pdfDefault = clampSizeMb(config.maxPdfMb, 10);
  const profilePhotoDefault = clampSizeMb(config.maxProfilePhotoMb, 5);
  const materialDefault = clampSizeMb(config.maxMaterialMb, 25);
  const assignmentDefault = clampSizeMb(config.maxAssignmentPdfMb, 15);

  return [
    // Group A: PDF Files
    {
      settingKey: "library_pdf",
      uploadLocation: "Academic Library PDF (Upload & Replace)",
      module: "Academic Library",
      fileCategory: "pdf",
      fileTypeLabel: "PDF",
      acceptedExtensions: "PDF",
      defaultMaxSizeMb: pdfDefault,
      displayOrder: 10,
    },
    {
      settingKey: "notice_pdf",
      uploadLocation: "Notice Board PDF Attachments",
      module: "Notice Board",
      fileCategory: "pdf",
      fileTypeLabel: "PDF",
      acceptedExtensions: "PDF",
      defaultMaxSizeMb: pdfDefault,
      displayOrder: 20,
    },
    {
      settingKey: "course_material_pdf",
      uploadLocation: "Course Study Material PDFs",
      module: "Courses & Study Materials",
      fileCategory: "pdf",
      fileTypeLabel: "PDF",
      acceptedExtensions: "PDF",
      defaultMaxSizeMb: materialDefault,
      displayOrder: 30,
    },
    {
      settingKey: "assignment_handout_pdf",
      uploadLocation: "Assignment Handout PDFs",
      module: "Courses & Assignments",
      fileCategory: "pdf",
      fileTypeLabel: "PDF",
      acceptedExtensions: "PDF",
      defaultMaxSizeMb: assignmentDefault,
      displayOrder: 40,
    },
    {
      settingKey: "assignment_submission_pdf",
      uploadLocation: "Student Assignment Submission PDFs",
      module: "Courses & Assignments",
      fileCategory: "pdf",
      fileTypeLabel: "PDF",
      acceptedExtensions: "PDF",
      defaultMaxSizeMb: assignmentDefault,
      displayOrder: 50,
    },

    // Group B: Image Files
    {
      settingKey: "profile_photo",
      uploadLocation: "Profile Photo (Student & Professor)",
      module: "Profile",
      fileCategory: "image",
      fileTypeLabel: "Image",
      acceptedExtensions: "JPG, JPEG, PNG",
      defaultMaxSizeMb: profilePhotoDefault,
      displayOrder: 60,
    },
    {
      settingKey: "course_material_image",
      uploadLocation: "Course Study Material Images",
      module: "Courses & Study Materials",
      fileCategory: "image",
      fileTypeLabel: "Image",
      acceptedExtensions: "JPG, JPEG, PNG, WEBP",
      defaultMaxSizeMb: materialDefault,
      displayOrder: 70,
    },
    {
      settingKey: "notice_image",
      uploadLocation: "Notice Board Image Attachments",
      module: "Notice Board",
      fileCategory: "image",
      fileTypeLabel: "Image",
      acceptedExtensions: "PNG, JPG, JPEG, WEBP",
      defaultMaxSizeMb: pdfDefault,
      displayOrder: 80,
    },

    // Group D: Other Supported Documents
    {
      settingKey: "notice_document",
      uploadLocation: "Notice Board Document Attachments",
      module: "Notice Board",
      fileCategory: "other_documents",
      fileTypeLabel: "Document",
      acceptedExtensions: "DOC, DOCX, TXT",
      defaultMaxSizeMb: pdfDefault,
      displayOrder: 90,
    },
  ];
}

const KNOWN_SETTING_KEYS = new Set<string>([
  "library_pdf",
  "notice_pdf",
  "course_material_pdf",
  "assignment_handout_pdf",
  "assignment_submission_pdf",
  "profile_photo",
  "course_material_image",
  "notice_image",
  "notice_document",
]);

export function resolveNoticeUploadLimitKey(originalName: string): UploadLimitSettingKey {
  const ext = path.extname(originalName || "").toLowerCase();
  if (ext === ".pdf") return "notice_pdf";
  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg" || ext === ".webp") return "notice_image";
  if (ext === ".doc" || ext === ".docx" || ext === ".txt") return "notice_document";
  return "notice_pdf";
}

export function resolveCourseMaterialUploadLimitKey(originalName: string): UploadLimitSettingKey {
  const ext = path.extname(originalName || "").toLowerCase();
  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg" || ext === ".webp") {
    return "course_material_image";
  }
  return "course_material_pdf";
}

function hasUploadLimitDelegate(prisma: PrismaClient): boolean {
  const candidate = (prisma as unknown as { uploadLimitSetting?: { findMany?: unknown; upsert?: unknown } })
    .uploadLimitSetting;
  return Boolean(candidate && typeof candidate.findMany === "function" && typeof candidate.upsert === "function");
}

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { code?: unknown; message?: unknown; meta?: { code?: unknown; message?: unknown } };
  const code = typeof rec.code === "string" ? rec.code : "";
  const metaCode = typeof rec.meta?.code === "string" ? rec.meta.code : "";
  const msg = `${typeof rec.message === "string" ? rec.message : ""} ${typeof rec.meta?.message === "string" ? rec.meta.message : ""}`;
  return (
    code === "P2021" ||
    metaCode === "1146" ||
    /doesn't exist|does not exist|ER_NO_SUCH_TABLE|1146/i.test(msg)
  );
}

/**
 * Idempotently initializes any missing upload limit rows in MySQL using the
 * existing environment-based defaults without overwriting saved Super Admin values.
 */
export async function ensureDefaultUploadLimitSettings(
  prisma: PrismaClient,
  config: AppConfig
): Promise<void> {
  if (!hasUploadLimitDelegate(prisma)) return;
  const catalog = getDefaultUploadLimitCatalog(config);

  try {
    const existing = await prisma.uploadLimitSetting.findMany({
      select: { settingKey: true },
    });
    const existingKeys = new Set(existing.map((r) => r.settingKey));
    const missing = catalog.filter((item) => !existingKeys.has(item.settingKey));
    if (missing.length === 0) return;

    await prisma.uploadLimitSetting.createMany({
      data: missing.map((item) => ({
        settingKey: item.settingKey,
        uploadLocation: item.uploadLocation,
        module: item.module,
        fileCategory: item.fileCategory,
        fileTypeLabel: item.fileTypeLabel,
        acceptedExtensions: item.acceptedExtensions,
        maxSizeMb: item.defaultMaxSizeMb,
        isActive: true,
        displayOrder: item.displayOrder,
      })),
      skipDuplicates: true,
    });
  } catch (err) {
    if (isMissingTableError(err)) {
      return;
    }
    throw err;
  }
}

function defaultAsEffective(def: UploadLimitDefinition): EffectiveUploadLimit {
  return {
    settingKey: def.settingKey,
    uploadLocation: def.uploadLocation,
    module: def.module,
    fileCategory: def.fileCategory,
    fileTypeLabel: def.fileTypeLabel,
    acceptedExtensions: def.acceptedExtensions,
    maxSizeMb: def.defaultMaxSizeMb,
    isActive: true,
    displayOrder: def.displayOrder,
  };
}

/**
 * Returns the live effective upload limits for all upload locations.
 * Safe for any authenticated user so upload forms can show accurate limits.
 */
export async function listEffectiveUploadLimits(
  prisma: PrismaClient,
  config: AppConfig
): Promise<EffectiveUploadLimit[]> {
  const catalog = getDefaultUploadLimitCatalog(config);
  if (!hasUploadLimitDelegate(prisma)) {
    return catalog.map(defaultAsEffective);
  }

  try {
    await ensureDefaultUploadLimitSettings(prisma, config);
    const rows = await prisma.uploadLimitSetting.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: "asc" }, { id: "asc" }],
    });

    const rowMap = new Map(rows.map((r) => [r.settingKey, r]));
    return catalog.map((def) => {
      const row = rowMap.get(def.settingKey);
      if (!row) return defaultAsEffective(def);
      return {
        settingKey: def.settingKey,
        uploadLocation: row.uploadLocation,
        module: row.module,
        fileCategory: row.fileCategory as UploadFileCategory,
        fileTypeLabel: row.fileTypeLabel,
        acceptedExtensions: row.acceptedExtensions,
        maxSizeMb: row.maxSizeMb,
        isActive: row.isActive,
        displayOrder: row.displayOrder,
      };
    });
  } catch (err) {
    if (isMissingTableError(err)) {
      return catalog.map(defaultAsEffective);
    }
    throw err;
  }
}

/**
 * Super Admin-only view with audit metadata (updatedByName, timestamps).
 */
export async function listAdminUploadLimitSettings(
  prisma: PrismaClient,
  config: AppConfig,
  actor: AuthenticatedUser | null
): Promise<AdminUploadLimitSetting[]> {
  requireSuperAdmin(actor);
  if (!hasUploadLimitDelegate(prisma)) {
    throw new AppError(
      "SERVICE_UNAVAILABLE",
      "Prisma client is out of date. Run 'npx prisma generate && npx prisma migrate deploy' in campusdesk-api and restart the server."
    );
  }

  await ensureDefaultUploadLimitSettings(prisma, config);
  const rows = await prisma.uploadLimitSetting.findMany({
    where: { isActive: true },
    include: {
      updater: { select: { fullName: true } },
    },
    orderBy: [{ displayOrder: "asc" }, { id: "asc" }],
  });

  return rows.map((row) => ({
    id: row.id,
    settingKey: row.settingKey as UploadLimitSettingKey,
    uploadLocation: row.uploadLocation,
    module: row.module,
    fileCategory: row.fileCategory as UploadFileCategory,
    fileTypeLabel: row.fileTypeLabel,
    acceptedExtensions: row.acceptedExtensions,
    maxSizeMb: row.maxSizeMb,
    isActive: row.isActive,
    displayOrder: row.displayOrder,
    updatedBy: row.updatedBy,
    updatedByName: row.updater?.fullName ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/**
 * Resolves the latest saved maximum file size (in MB) for a single upload location directly from MySQL.
 */
export async function getEffectiveUploadLimitMb(
  prisma: PrismaClient,
  config: AppConfig,
  settingKey: UploadLimitSettingKey
): Promise<number> {
  const catalog = getDefaultUploadLimitCatalog(config);
  const def = catalog.find((item) => item.settingKey === settingKey);
  const fallbackMb = def ? def.defaultMaxSizeMb : 10;

  if (!hasUploadLimitDelegate(prisma)) {
    return fallbackMb;
  }

  try {
    const row = await prisma.uploadLimitSetting.findUnique({
      where: { settingKey },
      select: { maxSizeMb: true, isActive: true },
    });
    if (row && row.isActive && Number.isInteger(row.maxSizeMb) && row.maxSizeMb >= MIN_UPLOAD_SIZE_MB) {
      return row.maxSizeMb;
    }
    await ensureDefaultUploadLimitSettings(prisma, config);
    const initialized = await prisma.uploadLimitSetting.findUnique({
      where: { settingKey },
      select: { maxSizeMb: true, isActive: true },
    });
    if (initialized && initialized.isActive) {
      return initialized.maxSizeMb;
    }
    return fallbackMb;
  } catch (err) {
    if (isMissingTableError(err)) {
      return fallbackMb;
    }
    throw err;
  }
}

/**
 * Resolves the highest effective limit (in MB) across one or more upload keys.
 * Used by Multer middleware so multi-format endpoints accept up to the largest permitted category
 * before the service validates the exact per-category limit.
 */
export async function getMaxUploadLimitMbForKeys(
  prisma: PrismaClient,
  config: AppConfig,
  settingKeys: UploadLimitSettingKey[]
): Promise<number> {
  if (settingKeys.length === 0) return MIN_UPLOAD_SIZE_MB;
  const values = await Promise.all(
    settingKeys.map((key) => getEffectiveUploadLimitMb(prisma, config, key))
  );
  return Math.max(...values);
}

export function parseValidatedMaxSizeMb(raw: unknown, label: string): number {
  if (raw === null || raw === undefined || raw === "") {
    throw new AppError("BAD_USER_INPUT", `${label}: Maximum size is required.`);
  }
  const num = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(num) || !Number.isInteger(num)) {
    throw new AppError("BAD_USER_INPUT", `${label}: Maximum size must be a whole number in MB.`);
  }
  if (num < MIN_UPLOAD_SIZE_MB || num > MAX_UPLOAD_SIZE_MB) {
    throw new AppError(
      "BAD_USER_INPUT",
      `${label}: Maximum size must be between ${MIN_UPLOAD_SIZE_MB} MB and ${MAX_UPLOAD_SIZE_MB} MB.`
    );
  }
  return num;
}

/**
 * Super Admin-only transactional update of one or more upload limit settings.
 */
export async function updateUploadLimitSettings(
  prisma: PrismaClient,
  config: AppConfig,
  actor: AuthenticatedUser | null,
  updates: UploadLimitUpdateInput[]
): Promise<AdminUploadLimitSetting[]> {
  const superAdmin = requireSuperAdmin(actor);
  if (!hasUploadLimitDelegate(prisma)) {
    throw new AppError(
      "SERVICE_UNAVAILABLE",
      "Prisma client is out of date. Run 'npx prisma generate && npx prisma migrate deploy' in campusdesk-api and restart the server."
    );
  }

  if (!Array.isArray(updates) || updates.length === 0) {
    throw new AppError("BAD_USER_INPUT", "At least one file size setting update is required.");
  }

  await ensureDefaultUploadLimitSettings(prisma, config);

  const catalogByKey = new Map(
    getDefaultUploadLimitCatalog(config).map((item) => [item.settingKey, item])
  );

  // Deduplicate by settingKey (last wins) and validate all inputs before writing
  const validatedMap = new Map<UploadLimitSettingKey, number>();
  for (const item of updates) {
    const key = typeof item?.settingKey === "string" ? item.settingKey.trim() : "";
    if (!KNOWN_SETTING_KEYS.has(key)) {
      throw new AppError("BAD_USER_INPUT", `Unknown upload location setting key: "${key}".`);
    }
    const typedKey = key as UploadLimitSettingKey;
    const def = catalogByKey.get(typedKey)!;
    const maxSizeMb = parseValidatedMaxSizeMb(item.maxSizeMb, def.uploadLocation);
    validatedMap.set(typedKey, maxSizeMb);
  }

  await prisma.$transaction(async (tx) => {
    const changedSummary: Array<{ settingKey: string; previousMb: number; nextMb: number }> = [];

    for (const [settingKey, maxSizeMb] of validatedMap.entries()) {
      const existing = await tx.uploadLimitSetting.findUnique({
        where: { settingKey },
        select: { id: true, maxSizeMb: true },
      });
      if (!existing) {
        const def = catalogByKey.get(settingKey)!;
        await tx.uploadLimitSetting.create({
          data: {
            settingKey: def.settingKey,
            uploadLocation: def.uploadLocation,
            module: def.module,
            fileCategory: def.fileCategory,
            fileTypeLabel: def.fileTypeLabel,
            acceptedExtensions: def.acceptedExtensions,
            maxSizeMb,
            isActive: true,
            displayOrder: def.displayOrder,
            updatedBy: superAdmin.id,
          },
        });
        changedSummary.push({ settingKey, previousMb: def.defaultMaxSizeMb, nextMb: maxSizeMb });
      } else if (existing.maxSizeMb !== maxSizeMb) {
        await tx.uploadLimitSetting.update({
          where: { id: existing.id },
          data: {
            maxSizeMb,
            updatedBy: superAdmin.id,
          },
        });
        changedSummary.push({ settingKey, previousMb: existing.maxSizeMb, nextMb: maxSizeMb });
      }
    }

    if (changedSummary.length > 0) {
      await recordAuditLog(tx, {
        actorUserId: superAdmin.id,
        action: "UPLOAD_LIMITS_UPDATED",
        entity: "upload_limit_setting",
        entityId: changedSummary.map((c) => c.settingKey).join(",").slice(0, 64),
        metadata: { changes: changedSummary },
      });
    }
  });

  return listAdminUploadLimitSettings(prisma, config, superAdmin);
}
