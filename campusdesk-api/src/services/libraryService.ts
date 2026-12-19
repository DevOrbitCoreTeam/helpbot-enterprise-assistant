import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../security/errors.js";
import type { AuthenticatedUser } from "../security/session.js";
import { recordAuditLog } from "./auditService.js";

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
  const safeBaseName = path.basename(params.originalName || "document.pdf");
  if (!safeBaseName.toLowerCase().endsWith(".pdf")) {
    throw new AppError("BAD_USER_INPUT", "Only PDF (.pdf) documents are allowed in the Academic Library.");
  }
  if (!params.buffer || params.buffer.length === 0) {
    throw new AppError("BAD_USER_INPUT", "Uploaded PDF file is empty.");
  }
  const maxBytes = config.maxPdfMb * 1024 * 1024;
  if (params.buffer.length > maxBytes) {
    throw new AppError("BAD_USER_INPUT", `PDF file exceeds maximum size of ${config.maxPdfMb} MB.`, 413);
  }
  if (!params.buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    throw new AppError("BAD_USER_INPUT", "Invalid PDF file content. File signature must begin with %PDF-.");
  }

  await fs.mkdir(config.libraryUploadsDir, { recursive: true });
  const storedFileName = `${crypto.randomBytes(16).toString("hex")}.pdf`;
  const targetPath = path.resolve(config.libraryUploadsDir, storedFileName);
  if (!targetPath.startsWith(path.resolve(config.libraryUploadsDir) + path.sep)) {
    throw new AppError("BAD_USER_INPUT", "Invalid storage path.");
  }
  await fs.writeFile(targetPath, params.buffer);

  const created = await prisma.$transaction(async (tx) => {
    const book = await tx.libraryBook.create({
      data: {
        title: cleanTitle,
        description: params.description.trim(),
        subject: params.subject.trim() || "General",
        departmentId: actor.departmentId ?? null,
        fileName: safeBaseName,
        storedPath: storedFileName,
        fileSizeBytes: params.buffer.length,
        mimeType: "application/pdf",
        uploadedBy: actor.id,
      },
      include: {
        uploader: { select: { fullName: true } },
        department: { select: { name: true } },
      },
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
    await tx.libraryBook.delete({ where: { id: bookId } });
    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "LIBRARY_BOOK_DELETED",
      entity: "library_book",
      entityId: bookId,
      metadata: { title: existing.title },
    });
  });

  const baseDir = path.resolve(config.libraryUploadsDir);
  const filePath = path.resolve(baseDir, existing.storedPath);
  if (filePath.startsWith(baseDir + path.sep)) {
    await fs.unlink(filePath).catch(() => undefined);
  }

  return { deleted: true, id: bookId };
}

export async function resolveLibraryBookFile(
  prisma: PrismaClient,
  config: AppConfig,
  bookId: number
): Promise<{ filePath: string; fileName: string }> {
  const existing = await prisma.libraryBook.findUnique({ where: { id: bookId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Library material not found.");
  }
  const baseDir = path.resolve(config.libraryUploadsDir);
  const filePath = path.resolve(baseDir, existing.storedPath);
  if (!filePath.startsWith(baseDir + path.sep)) {
    throw new AppError("FORBIDDEN", "Invalid file path.");
  }
  try {
    await fs.access(filePath);
  } catch {
    throw new AppError("NOT_FOUND", "Stored PDF file is missing on server.");
  }
  return { filePath, fileName: existing.fileName };
}
