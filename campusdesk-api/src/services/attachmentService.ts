import crypto from "node:crypto";
import path from "node:path";
import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../security/errors.js";

export type AttachmentModule =
  | "notice"
  | "library"
  | "course_material"
  | "assignment_handout"
  | "assignment_submission"
  | "profile_photo";

export type PrismaDbClient = PrismaClient | Prisma.TransactionClient;

export interface ValidatedAttachment {
  fileName: string;
  fileExtension: string; // e.g. ".pdf"
  mimeType: string;
  fileSizeBytes: number;
  buffer: Buffer;
}

export interface StoredAttachmentContent {
  id: number;
  storageKey: string;
  fileName: string;
  fileExtension: string;
  mimeType: string;
  fileSizeBytes: number;
  buffer: Buffer;
  createdAt: Date;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain; charset=utf-8",
};

function hasPdfSignature(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  // PDF spec allows %PDF- header within the first 1024 bytes
  return buffer.subarray(0, Math.min(buffer.length, 1024)).includes(Buffer.from("%PDF-"));
}

function hasPngSignature(buffer: Buffer): boolean {
  return (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  );
}

function hasJpegSignature(buffer: Buffer): boolean {
  return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

function hasWebpSignature(buffer: Buffer): boolean {
  return (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

function hasZipSignature(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
    (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08)
  );
}

function hasOleOrRtfDocSignature(buffer: Buffer): boolean {
  const isOle2 =
    buffer.length >= 8 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0 &&
    buffer[4] === 0xa1 &&
    buffer[5] === 0xb1 &&
    buffer[6] === 0x1a &&
    buffer[7] === 0xe1;
  const isRtf = buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "{\\rtf";
  return isOle2 || isRtf;
}

function isLikelyPlainText(buffer: Buffer): boolean {
  const sampleLen = Math.min(buffer.length, 4096);
  for (let i = 0; i < sampleLen; i += 1) {
    if (buffer[i] === 0x00) {
      return false;
    }
  }
  return true;
}

export function sanitizeOriginalFileName(originalName: string, fallbackName: string): string {
  const base = path
    .basename((originalName || "").trim() || fallbackName)
    .replace(/[\r\n\0<>:"/\\|?*]+/g, "_")
    .trim();
  const safe = base || fallbackName;
  return safe.slice(0, 250);
}

export function validateAttachmentFile(params: {
  originalName: string;
  mimeType?: string;
  buffer: Buffer;
  allowedExtensions: readonly string[];
  maxSizeMb: number;
  label?: string;
}): ValidatedAttachment {
  const label = params.label || "Attachment";
  if (!params.buffer || params.buffer.length === 0) {
    throw new AppError("BAD_USER_INPUT", `${label} file is empty.`);
  }

  const maxBytes = params.maxSizeMb * 1024 * 1024;
  if (params.buffer.length > maxBytes) {
    throw new AppError(
      "PAYLOAD_TOO_LARGE",
      `${label} exceeds maximum size of ${params.maxSizeMb} MB.`,
      413
    );
  }

  const defaultExt = params.allowedExtensions[0] || ".bin";
  const fileName = sanitizeOriginalFileName(params.originalName, `attachment${defaultExt}`);
  const ext = path.extname(fileName).toLowerCase();

  if (!params.allowedExtensions.includes(ext)) {
    const formatted = params.allowedExtensions.map((e) => e.replace(/^\./, "").toUpperCase()).join(", ");
    throw new AppError(
      "BAD_USER_INPUT",
      `Unsupported file type for ${label.toLowerCase()}. Allowed formats: ${formatted}.`
    );
  }

  const canonicalMime = MIME_BY_EXTENSION[ext];
  if (!canonicalMime) {
    throw new AppError("BAD_USER_INPUT", `Unsupported file extension: ${ext}`);
  }

  // Verify binary signature matches the declared extension
  if (ext === ".pdf" && !hasPdfSignature(params.buffer)) {
    throw new AppError("BAD_USER_INPUT", "Invalid PDF file content. File signature must begin with %PDF-.");
  }
  if (ext === ".png" && !hasPngSignature(params.buffer)) {
    throw new AppError("BAD_USER_INPUT", "Invalid PNG image file content.");
  }
  if ((ext === ".jpg" || ext === ".jpeg") && !hasJpegSignature(params.buffer)) {
    throw new AppError("BAD_USER_INPUT", "Invalid JPEG image file content.");
  }
  if (ext === ".webp" && !hasWebpSignature(params.buffer)) {
    throw new AppError("BAD_USER_INPUT", "Invalid WEBP image file content.");
  }
  if (ext === ".docx" && !hasZipSignature(params.buffer)) {
    throw new AppError("BAD_USER_INPUT", "Invalid DOCX document file content.");
  }
  if (ext === ".doc" && !hasOleOrRtfDocSignature(params.buffer)) {
    throw new AppError("BAD_USER_INPUT", "Invalid DOC document file content.");
  }
  if (ext === ".txt" && !isLikelyPlainText(params.buffer)) {
    throw new AppError("BAD_USER_INPUT", "Invalid plain text file content.");
  }

  return {
    fileName,
    fileExtension: ext,
    mimeType: canonicalMime,
    fileSizeBytes: params.buffer.length,
    buffer: params.buffer,
  };
}

export function generateAttachmentStorageKey(prefix: string, ext: string): string {
  const cleanExt = ext.startsWith(".") ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
  return `${prefix}-${crypto.randomBytes(12).toString("hex")}${cleanExt}`;
}

/**
 * Creates or updates the attachment record for (module, recordId) in-place.
 * Updating in-place preserves the original attachment ID & createdAt while
 * eliminating duplicate or orphaned rows.
 */
function hasAttachmentDelegate(db: PrismaDbClient): boolean {
  const candidate = (db as unknown as { attachment?: { deleteMany?: unknown; findFirst?: unknown } }).attachment;
  return Boolean(candidate && typeof candidate.deleteMany === "function" && typeof candidate.findFirst === "function");
}

function isMissingAttachmentsTableError(err: unknown): boolean {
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

interface RawAttachmentRow {
  id: number | bigint;
  storageKey: string;
  fileName: string;
  fileExtension: string;
  mimeType: string;
  fileSizeBytes: number | bigint;
  content: Buffer | Uint8Array;
  createdAt: Date | string;
}

function mapRawAttachmentRow(row: RawAttachmentRow): StoredAttachmentContent {
  return {
    id: Number(row.id),
    storageKey: row.storageKey,
    fileName: row.fileName,
    fileExtension: row.fileExtension,
    mimeType: row.mimeType,
    fileSizeBytes: Number(row.fileSizeBytes),
    buffer: Buffer.isBuffer(row.content) ? row.content : Buffer.from(row.content),
    createdAt: row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt),
  };
}

export async function replaceAttachmentForRecord(
  db: PrismaDbClient,
  params: {
    module: AttachmentModule;
    recordId: number;
    storageKey?: string;
    fileName: string;
    fileExtension: string;
    mimeType: string;
    buffer: Buffer;
    uploadedBy?: number | null;
  }
): Promise<{ id: number; storageKey: string; fileSizeBytes: number }> {
  if (!hasAttachmentDelegate(db)) {
    throw new AppError(
      "SERVICE_UNAVAILABLE",
      "Database attachment client is out of date. Run 'npx prisma generate && npx prisma migrate deploy' in campusdesk-api and restart the server."
    );
  }

  const storageKey =
    params.storageKey || generateAttachmentStorageKey(`${params.module}-${params.recordId}`, params.fileExtension);

  const existingRows = await db.attachment.findMany({
    where: {
      module: params.module,
      recordId: params.recordId,
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });

  if (existingRows.length > 0) {
    const primaryId = existingRows[0].id;
    if (existingRows.length > 1) {
      await db.attachment.deleteMany({
        where: {
          id: { in: existingRows.slice(1).map((r) => r.id) },
        },
      });
    }

    const updated = await db.attachment.update({
      where: { id: primaryId },
      data: {
        storageKey,
        fileName: params.fileName.slice(0, 250),
        fileExtension: params.fileExtension.slice(0, 20),
        mimeType: params.mimeType.slice(0, 120),
        fileSizeBytes: params.buffer.length,
        content: params.buffer,
        uploadedBy: params.uploadedBy ?? null,
      },
      select: {
        id: true,
        storageKey: true,
        fileSizeBytes: true,
      },
    });
    return updated;
  }

  const created = await db.attachment.create({
    data: {
      module: params.module,
      recordId: params.recordId,
      storageKey,
      fileName: params.fileName.slice(0, 250),
      fileExtension: params.fileExtension.slice(0, 20),
      mimeType: params.mimeType.slice(0, 120),
      fileSizeBytes: params.buffer.length,
      content: params.buffer,
      uploadedBy: params.uploadedBy ?? null,
    },
    select: {
      id: true,
      storageKey: true,
      fileSizeBytes: true,
    },
  });

  return created;
}

export async function findAttachmentByRecord(
  db: PrismaDbClient,
  module: AttachmentModule,
  recordId: number
): Promise<StoredAttachmentContent | null> {
  try {
    if (hasAttachmentDelegate(db)) {
      const row = await db.attachment.findFirst({
        where: { module, recordId },
        orderBy: { id: "desc" },
      });
      if (!row) return null;
      return {
        id: row.id,
        storageKey: row.storageKey,
        fileName: row.fileName,
        fileExtension: row.fileExtension,
        mimeType: row.mimeType,
        fileSizeBytes: row.fileSizeBytes,
        buffer: Buffer.isBuffer(row.content) ? row.content : Buffer.from(row.content),
        createdAt: row.createdAt,
      };
    }

    const rows = await db.$queryRaw<RawAttachmentRow[]>`
      SELECT
        id,
        storage_key AS storageKey,
        file_name AS fileName,
        file_extension AS fileExtension,
        mime_type AS mimeType,
        file_size_bytes AS fileSizeBytes,
        content,
        created_at AS createdAt
      FROM attachments
      WHERE module = ${module} AND record_id = ${recordId}
      ORDER BY id DESC
      LIMIT 1
    `;
    return rows.length > 0 ? mapRawAttachmentRow(rows[0]) : null;
  } catch (err) {
    if (isMissingAttachmentsTableError(err)) {
      return null;
    }
    throw err;
  }
}

export async function findAttachmentByStorageKey(
  db: PrismaDbClient,
  module: AttachmentModule,
  storageKey: string
): Promise<StoredAttachmentContent | null> {
  try {
    if (hasAttachmentDelegate(db)) {
      const row = await db.attachment.findFirst({
        where: { module, storageKey },
      });
      if (!row) return null;
      return {
        id: row.id,
        storageKey: row.storageKey,
        fileName: row.fileName,
        fileExtension: row.fileExtension,
        mimeType: row.mimeType,
        fileSizeBytes: row.fileSizeBytes,
        buffer: Buffer.isBuffer(row.content) ? row.content : Buffer.from(row.content),
        createdAt: row.createdAt,
      };
    }

    const rows = await db.$queryRaw<RawAttachmentRow[]>`
      SELECT
        id,
        storage_key AS storageKey,
        file_name AS fileName,
        file_extension AS fileExtension,
        mime_type AS mimeType,
        file_size_bytes AS fileSizeBytes,
        content,
        created_at AS createdAt
      FROM attachments
      WHERE module = ${module} AND storage_key = ${storageKey}
      LIMIT 1
    `;
    return rows.length > 0 ? mapRawAttachmentRow(rows[0]) : null;
  } catch (err) {
    if (isMissingAttachmentsTableError(err)) {
      return null;
    }
    throw err;
  }
}

export async function deleteAttachmentsForRecord(
  db: PrismaDbClient,
  module: AttachmentModule,
  recordId: number
): Promise<void> {
  try {
    if (hasAttachmentDelegate(db)) {
      await db.attachment.deleteMany({
        where: { module, recordId },
      });
      return;
    }
    await db.$executeRaw`DELETE FROM attachments WHERE module = ${module} AND record_id = ${recordId}`;
  } catch (err) {
    if (isMissingAttachmentsTableError(err)) {
      console.warn(`[Attachments] Skipping attachment cleanup for ${module}#${recordId}: attachments table not migrated yet.`);
      return;
    }
    throw err;
  }
}

export async function deleteAttachmentsForRecords(
  db: PrismaDbClient,
  module: AttachmentModule,
  recordIds: number[]
): Promise<void> {
  if (recordIds.length === 0) return;
  try {
    if (hasAttachmentDelegate(db)) {
      await db.attachment.deleteMany({
        where: {
          module,
          recordId: { in: recordIds },
        },
      });
      return;
    }
    await db.$executeRaw`DELETE FROM attachments WHERE module = ${module} AND record_id IN (${Prisma.join(recordIds)})`;
  } catch (err) {
    if (isMissingAttachmentsTableError(err)) {
      console.warn(`[Attachments] Skipping batch attachment cleanup for ${module}: attachments table not migrated yet.`);
      return;
    }
    throw err;
  }
}
