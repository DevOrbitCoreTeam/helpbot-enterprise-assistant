import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../security/errors.js";
import type { AuthenticatedUser } from "../security/session.js";
import {
  deleteAttachmentsForRecord,
  findAttachmentByRecord,
  generateAttachmentStorageKey,
  replaceAttachmentForRecord,
  validateAttachmentFile,
} from "./attachmentService.js";
import { recordAuditLog } from "./auditService.js";
import { getEffectiveUploadLimitMb } from "./uploadLimitService.js";

const libraryUpdateSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  subject: z.string().trim().max(120).optional(),
});

export async function listLibraryBooks(
  prisma: PrismaClient,
  filters: { subject?: string | null; search?: string | null }
) {
  const subject = filters.subject?.trim();
  const search = filters.search?.trim();

  const where: Prisma.LibraryBookWhereInput = {
    ...(subject ? { subject: { equals: subject } } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search } },
            { description: { contains: search } },
            { subject: { contains: search } },
          ],
        }
      : {}),
  };

  const rows = await prisma.libraryBook.findMany({
    where,
    include: {
      uploader: { select: { fullName: true } },
      department: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((b) => ({
    id: b.id,
    title: b.title,
    description: b.description,
    subject: b.subject,
    departmentId: b.departmentId,
    departmentName: b.department?.name ?? null,
    fileName: b.fileName,
    fileSizeBytes: b.fileSizeBytes,
    mimeType: b.mimeType,
    uploadedBy: b.uploadedBy,
    uploadedByName: b.uploader.fullName,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  }));
}

export async function storeUploadedLibraryPdf(
  prisma: PrismaClient,
  config: AppConfig,
  actor: AuthenticatedUser,
  params: {
    title: string;
    description: string;
    subject: string;
    originalName: string;
    buffer: Buffer;
  }
) {
  const cleanTitle = params.title.trim();
  if (cleanTitle.length < 2) {
    throw new AppError("BAD_USER_INPUT", "Title must be at least 2 characters.");
  }
  const maxSizeMb = await getEffectiveUploadLimitMb(prisma, config, "library_pdf");
  const validated = validateAttachmentFile({
    originalName: params.originalName,
    buffer: params.buffer,
    allowedExtensions: [".pdf"],
    maxSizeMb,
    label: "Library PDF",
  });

  const storageKey = generateAttachmentStorageKey("library", validated.fileExtension);

  const created = await prisma.$transaction(async (tx) => {
    const book = await tx.libraryBook.create({
      data: {
        title: cleanTitle,
        description: params.description.trim(),
        subject: params.subject.trim() || "General",
        departmentId: actor.departmentId ?? null,
        fileName: validated.fileName,
        storedPath: storageKey,
        fileSizeBytes: validated.fileSizeBytes,
        mimeType: validated.mimeType,
        uploadedBy: actor.id,
      },
      include: {
        uploader: { select: { fullName: true } },
        department: { select: { name: true } },
      },
    });
    await replaceAttachmentForRecord(tx, {
      module: "library",
      recordId: book.id,
      storageKey,
      fileName: validated.fileName,
      fileExtension: validated.fileExtension,
      mimeType: validated.mimeType,
      buffer: validated.buffer,
      uploadedBy: actor.id,
    });
    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "LIBRARY_BOOK_UPLOADED",
      entity: "library_book",
      entityId: book.id,
      metadata: { title: book.title, fileSizeBytes: book.fileSizeBytes },
    });
    return book;
  });

  return {
    id: created.id,
    title: created.title,
    description: created.description,
    subject: created.subject,
    departmentId: created.departmentId,
    departmentName: created.department?.name ?? null,
    fileName: created.fileName,
    fileSizeBytes: created.fileSizeBytes,
    mimeType: created.mimeType,
    uploadedBy: created.uploadedBy,
    uploadedByName: created.uploader.fullName,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateLibraryBook(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  bookId: number,
  rawInput: unknown
) {
  const parsed = libraryUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid book update.");
  }
  const existing = await prisma.libraryBook.findUnique({ where: { id: bookId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Library material not found.");
  }
  if (actor.role === "professor" && existing.uploadedBy !== actor.id) {
    throw new AppError("FORBIDDEN", "You can only edit materials you uploaded.");
  }

  const updated = await prisma.libraryBook.update({
    where: { id: bookId },
    data: {
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
      ...(parsed.data.subject !== undefined ? { subject: parsed.data.subject } : {}),
    },
    include: {
      uploader: { select: { fullName: true } },
      department: { select: { name: true } },
    },
  });

  return {
    id: updated.id,
    title: updated.title,
    description: updated.description,
    subject: updated.subject,
    departmentId: updated.departmentId,
    departmentName: updated.department?.name ?? null,
    fileName: updated.fileName,
    fileSizeBytes: updated.fileSizeBytes,
    mimeType: updated.mimeType,
    uploadedBy: updated.uploadedBy,
    uploadedByName: updated.uploader.fullName,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function replaceLibraryBookFile(
  prisma: PrismaClient,
  config: AppConfig,
  actor: AuthenticatedUser,
  bookId: number,
  params: {
    originalName: string;
    mimeType?: string;
    buffer: Buffer;
  }
) {
  const existing = await prisma.libraryBook.findUnique({ where: { id: bookId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Library material not found.");
  }
  if (actor.role === "student") {
    throw new AppError("FORBIDDEN", "Students cannot modify library materials.");
  }
  if (actor.role === "professor" && existing.uploadedBy !== actor.id) {
    throw new AppError("FORBIDDEN", "You can only replace files for materials you uploaded.");
  }

  const maxSizeMb = await getEffectiveUploadLimitMb(prisma, config, "library_pdf");
  const validated = validateAttachmentFile({
    originalName: params.originalName,
    mimeType: params.mimeType,
    buffer: params.buffer,
    allowedExtensions: [".pdf"],
    maxSizeMb,
    label: "Library PDF",
  });

  const storageKey = generateAttachmentStorageKey(`library-${bookId}`, validated.fileExtension);

  const updated = await prisma.$transaction(async (tx) => {
    await replaceAttachmentForRecord(tx, {
      module: "library",
      recordId: bookId,
      storageKey,
      fileName: validated.fileName,
      fileExtension: validated.fileExtension,
      mimeType: validated.mimeType,
      buffer: validated.buffer,
      uploadedBy: actor.id,
    });

    const book = await tx.libraryBook.update({
      where: { id: bookId },
      data: {
        fileName: validated.fileName,
        storedPath: storageKey,
        fileSizeBytes: validated.fileSizeBytes,
        mimeType: validated.mimeType,
      },
      include: {
        uploader: { select: { fullName: true } },
        department: { select: { name: true } },
      },
    });

    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "LIBRARY_BOOK_FILE_REPLACED",
      entity: "library_book",
      entityId: book.id,
      metadata: { title: book.title, fileName: book.fileName, fileSizeBytes: book.fileSizeBytes },
    });

    return book;
  });

  return {
    id: updated.id,
    title: updated.title,
    description: updated.description,
    subject: updated.subject,
    departmentId: updated.departmentId,
    departmentName: updated.department?.name ?? null,
    fileName: updated.fileName,
    fileSizeBytes: updated.fileSizeBytes,
    mimeType: updated.mimeType,
    uploadedBy: updated.uploadedBy,
    uploadedByName: updated.uploader.fullName,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function deleteLibraryBook(
  prisma: PrismaClient,
  config: AppConfig,
  actor: AuthenticatedUser,
  bookId: number
) {
  const existing = await prisma.libraryBook.findUnique({ where: { id: bookId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Library material not found.");
  }
  if (actor.role === "professor" && existing.uploadedBy !== actor.id) {
    throw new AppError("FORBIDDEN", "You can only delete materials you uploaded.");
  }

  await prisma.$transaction(async (tx) => {
    await deleteAttachmentsForRecord(tx, "library", bookId);
    await tx.libraryBook.delete({ where: { id: bookId } });
    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "LIBRARY_BOOK_DELETED",
      entity: "library_book",
      entityId: bookId,
      metadata: { title: existing.title },
    });
  });

  return { deleted: true, id: bookId };
}

export async function resolveLibraryBookFile(
  prisma: PrismaClient,
  config: AppConfig,
  bookId: number
): Promise<{ buffer: Buffer; fileName: string; mimeType: string }> {
  const existing = await prisma.libraryBook.findUnique({ where: { id: bookId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Library material not found.");
  }

  const stored = await findAttachmentByRecord(prisma, "library", bookId);
  if (stored) {
    return {
      buffer: stored.buffer,
      fileName: stored.fileName || existing.fileName,
      mimeType: stored.mimeType || existing.mimeType || "application/pdf",
    };
  }

  // Read-only fallback for pre-migration legacy files if still present on disk
  if (existing.storedPath && !existing.storedPath.startsWith("db:")) {
    const baseDir = path.resolve(config.libraryUploadsDir);
    const filePath = path.resolve(baseDir, existing.storedPath);
    if (filePath.startsWith(baseDir + path.sep)) {
      try {
        const buffer = await fs.readFile(filePath);
        return {
          buffer,
          fileName: existing.fileName,
          mimeType: existing.mimeType || "application/pdf",
        };
      } catch {
        // Fall through to NOT_FOUND
      }
    }
  }

  throw new AppError("NOT_FOUND", "Stored PDF file is not available.");
}
