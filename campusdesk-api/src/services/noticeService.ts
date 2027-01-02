import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../security/errors.js";
import { canAccessAllDepartments } from "../security/permissions.js";
import type { AuthenticatedUser } from "../security/session.js";
import {
  deleteAttachmentsForRecord,
  findAttachmentByRecord,
  generateAttachmentStorageKey,
  replaceAttachmentForRecord,
  validateAttachmentFile,
} from "./attachmentService.js";
import { recordAuditLog } from "./auditService.js";
import { getEffectiveUploadLimitMb, resolveNoticeUploadLimitKey } from "./uploadLimitService.js";

export const NOTICE_CATEGORIES = [
  "Examination Updates",
  "Results Published",
  "Academic Announcements",
  "College Events",
  "Holidays",
  "Assignment Updates",
  "General Notices",
] as const;

export const NOTICE_AUDIENCES = ["ALL", "STUDENTS", "PROFESSORS", "HOD"] as const;

const NOTICE_ALLOWED_EXTENSIONS = [
  ".pdf",
  ".doc",
  ".docx",
  ".txt",
  ".png",
  ".jpg",
  ".jpeg",
] as const;

const createNoticeSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters.").max(200),
  description: z.string().trim().min(4, "Description must be at least 4 characters.").max(5000),
  category: z.string().trim().min(2).max(80).default("General Notices"),
  targetAudience: z.enum(NOTICE_AUDIENCES).default("ALL"),
  departmentId: z.number().int().positive().nullable().optional(),
  courseId: z.number().int().positive().nullable().optional(),
  isPinned: z.boolean().optional().default(false),
  expiresAt: z.string().trim().nullable().optional(),
});

const updateNoticeSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().min(4).max(5000).optional(),
  category: z.string().trim().min(2).max(80).optional(),
  targetAudience: z.enum(NOTICE_AUDIENCES).optional(),
  departmentId: z.number().int().positive().nullable().optional(),
  courseId: z.number().int().positive().nullable().optional(),
  isPinned: z.boolean().optional(),
  expiresAt: z.string().trim().nullable().optional(),
});

function getNoticeUploadsDir(config: AppConfig): string {
  return path.resolve(config.libraryUploadsDir, "..", "notice_attachments");
}

function parseExpiryDate(raw?: string | null): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError("BAD_USER_INPUT", "Invalid expiry date.");
  }
  return parsed;
}

function canActorManageNotice(
  actor: AuthenticatedUser,
  notice: { createdBy: number; departmentId: number | null }
): boolean {
  if (canAccessAllDepartments(actor)) return true;
  if (actor.role === "student") return false;
  if (!actor.departmentId || notice.departmentId !== actor.departmentId) {
    return false;
  }
  if (actor.role === "hod") {
    return true;
  }
  return notice.createdBy === actor.id;
}

function assertAudienceAllowed(actor: AuthenticatedUser, audience: string): void {
  if (actor.role === "professor" && audience === "HOD") {
    throw new AppError(
      "FORBIDDEN",
      "Professors cannot publish notices targeted exclusively to HODs."
    );
  }
}

function serializeNotice(
  row: {
    id: number;
    title: string;
    description: string;
    category: string;
    targetAudience: string;
    departmentId: number | null;
    courseId: number | null;
    isPinned: boolean;
    publishedAt: Date;
    expiresAt: Date | null;
    attachmentName: string | null;
    attachmentMime: string | null;
    attachmentBytes: number | null;
    createdBy: number;
    createdAt: Date;
    updatedAt: Date;
    department?: { name: string } | null;
    course?: { code: string; name: string } | null;
    creator: { fullName: string; role: string };
  },
  actor: AuthenticatedUser
) {
  const now = new Date();
  const isExpired = Boolean(row.expiresAt && row.expiresAt.getTime() <= now.getTime());
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    targetAudience: row.targetAudience,
    departmentId: row.departmentId,
    departmentName: row.department?.name ?? null,
    courseId: row.courseId,
    courseCode: row.course?.code ?? null,
    courseName: row.course?.name ?? null,
    isPinned: row.isPinned,
    isExpired,
    publishedAt: row.publishedAt.toISOString(),
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    attachmentName: row.attachmentName,
    attachmentMime: row.attachmentMime,
    attachmentBytes: row.attachmentBytes,
    createdBy: row.createdBy,
    createdByName: row.creator.fullName,
    createdByRole: row.creator.role,
    canManage: canActorManageNotice(actor, row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function buildVisibilityWhere(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  includeExpired: boolean
): Promise<Prisma.NoticeWhereInput> {
  const clauses: Prisma.NoticeWhereInput[] = [];
  const now = new Date();

  // Students only ever see active (non-expired) notices
  if (!includeExpired || actor.role === "student") {
    clauses.push({
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    });
  }

  if (canAccessAllDepartments(actor)) {
    return clauses.length > 0 ? { AND: clauses } : {};
  }

  if (actor.role === "student") {
    const registrations = await prisma.courseRegistration.findMany({
      where: { studentId: actor.id },
      select: { courseId: true },
    });
    const courseIds = registrations.map((r) => r.courseId);

    clauses.push({ targetAudience: { in: ["ALL", "STUDENTS"] } });
    const scopeOr: Prisma.NoticeWhereInput[] = [{ departmentId: null, courseId: null }];
    if (actor.departmentId) {
      scopeOr.push({ departmentId: actor.departmentId, courseId: null });
      if (courseIds.length > 0) {
        scopeOr.push({ departmentId: actor.departmentId, courseId: { in: courseIds } });
      }
    } else if (courseIds.length > 0) {
      scopeOr.push({ courseId: { in: courseIds } });
    }
    clauses.push({ OR: scopeOr });
    return { AND: clauses };
  }

  if (actor.role === "professor") {
    const taught = await prisma.course.findMany({
      where: {
        professorId: actor.id,
        ...(actor.departmentId ? { departmentId: actor.departmentId } : {}),
      },
      select: { id: true },
    });
    const courseIds = taught.map((c) => c.id);

    const roleOr: Prisma.NoticeWhereInput[] = [
      {
        AND: [
          { createdBy: actor.id },
          ...(actor.departmentId ? [{ departmentId: actor.departmentId }] : []),
        ],
      },
      {
        AND: [
          { targetAudience: { in: ["ALL", "PROFESSORS"] } },
          {
            OR: [
              { departmentId: null, courseId: null },
              ...(actor.departmentId ? [{ departmentId: actor.departmentId, courseId: null }] : []),
              ...(courseIds.length > 0
                ? [
                    {
                      courseId: { in: courseIds },
                      ...(actor.departmentId ? { departmentId: actor.departmentId } : {}),
                    },
                  ]
                : []),
            ],
          },
        ],
      },
    ];
    clauses.push({ OR: roleOr });
    return { AND: clauses };
  }

  if (actor.role === "hod") {
    // HODs can view and manage all notices within their assigned department, plus college-wide notices targeted to ALL/HOD.
    const hodOr: Prisma.NoticeWhereInput[] = [
      {
        AND: [
          { departmentId: null, courseId: null },
          { targetAudience: { in: ["ALL", "HOD"] } },
        ],
      },
    ];
    if (actor.departmentId) {
      hodOr.push({ departmentId: actor.departmentId });
    }
    clauses.push({ OR: hodOr });
    return { AND: clauses };
  }

  // Custom single-department user types
  const customOr: Prisma.NoticeWhereInput[] = [
    {
      AND: [
        { createdBy: actor.id },
        ...(actor.departmentId ? [{ departmentId: actor.departmentId }] : []),
      ],
    },
    {
      AND: [
        { targetAudience: { in: ["ALL", "HOD", "PROFESSORS"] } },
        {
          OR: [
            { departmentId: null, courseId: null },
            ...(actor.departmentId ? [{ departmentId: actor.departmentId }] : []),
          ],
        },
      ],
    },
  ];
  clauses.push({ OR: customOr });
  return { AND: clauses };
}

export async function listNotices(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  filters: {
    category?: string | null;
    departmentId?: number | null;
    search?: string | null;
    pinnedOnly?: boolean | null;
    includeExpired?: boolean | null;
  } = {}
) {
  if (
    !canAccessAllDepartments(actor) &&
    typeof filters.departmentId === "number" &&
    filters.departmentId > 0 &&
    (!actor.departmentId || filters.departmentId !== actor.departmentId)
  ) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have access to notices belonging to another department."
    );
  }

  const visibility = await buildVisibilityWhere(prisma, actor, Boolean(filters.includeExpired));
  const andClauses: Prisma.NoticeWhereInput[] = [visibility];

  const category = filters.category?.trim();
  if (category) {
    andClauses.push({ category });
  }
  if (typeof filters.departmentId === "number" && filters.departmentId > 0) {
    andClauses.push({ departmentId: filters.departmentId });
  }
  if (filters.pinnedOnly) {
    andClauses.push({ isPinned: true });
  }
  const search = filters.search?.trim();
  if (search) {
    andClauses.push({
      OR: [
        { title: { contains: search } },
        { description: { contains: search } },
        { category: { contains: search } },
      ],
    });
  }

  const rows = await prisma.notice.findMany({
    where: { AND: andClauses },
    include: {
      department: { select: { name: true } },
      course: { select: { code: true, name: true } },
      creator: { select: { fullName: true, role: true } },
    },
    orderBy: [{ isPinned: "desc" }, { publishedAt: "desc" }, { id: "desc" }],
  });

  return rows.map((row) => serializeNotice(row, actor));
}

export async function getNoticeById(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  noticeId: number
) {
  const visibility = await buildVisibilityWhere(prisma, actor, actor.role !== "student");
  const row = await prisma.notice.findFirst({
    where: { AND: [{ id: noticeId }, visibility] },
    include: {
      department: { select: { name: true } },
      course: { select: { code: true, name: true } },
      creator: { select: { fullName: true, role: true } },
    },
  });
  if (!row) {
    throw new AppError("NOT_FOUND", "Notice not found or not accessible.");
  }
  return serializeNotice(row, actor);
}

export async function createNotice(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  const parsed = createNoticeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid notice input.");
  }
  const input = parsed.data;
  const expiresAt = parseExpiryDate(input.expiresAt);
  assertAudienceAllowed(actor, input.targetAudience);

  const allowAllDepts = canAccessAllDepartments(actor);
  let departmentId: number | null;

  if (allowAllDepts) {
    departmentId = input.departmentId ?? null;
    if (departmentId) {
      const dept = await prisma.department.findUnique({
        where: { id: departmentId },
        select: { id: true },
      });
      if (!dept) {
        throw new AppError("BAD_USER_INPUT", "Selected department does not exist.");
      }
    }
  } else {
    if (!actor.departmentId) {
      throw new AppError(
        "FORBIDDEN",
        "Your account must be assigned to a department to publish notices."
      );
    }
    if (
      input.departmentId !== undefined &&
      input.departmentId !== null &&
      input.departmentId !== actor.departmentId
    ) {
      throw new AppError(
        "FORBIDDEN",
        "You can only publish notices for your assigned department."
      );
    }
    departmentId = actor.departmentId;
  }

  let courseId: number | null = input.courseId ?? null;

  if (courseId) {
    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) {
      throw new AppError("BAD_USER_INPUT", "Selected course does not exist.");
    }
    if (!allowAllDepts && course.departmentId !== actor.departmentId) {
      throw new AppError(
        "FORBIDDEN",
        "You can only link notices to courses within your assigned department."
      );
    }
    if (actor.role === "professor" && course.professorId !== actor.id) {
      throw new AppError("FORBIDDEN", "Professors can only link notices to their assigned courses.");
    }
    if (allowAllDepts && departmentId && course.departmentId && course.departmentId !== departmentId) {
      throw new AppError(
        "BAD_USER_INPUT",
        "Selected course does not belong to the chosen department."
      );
    }
    if (!departmentId && course.departmentId) {
      departmentId = course.departmentId;
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.notice.create({
      data: {
        title: input.title,
        description: input.description,
        category: input.category,
        targetAudience: input.targetAudience,
        departmentId,
        courseId,
        isPinned: Boolean(input.isPinned),
        expiresAt: expiresAt ?? null,
        createdBy: actor.id,
      },
      include: {
        department: { select: { name: true } },
        course: { select: { code: true, name: true } },
        creator: { select: { fullName: true, role: true } },
      },
    });
    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "NOTICE_CREATED",
      entity: "notice",
      entityId: String(row.id),
      metadata: {
        title: row.title,
        category: row.category,
        targetAudience: row.targetAudience,
        departmentId: row.departmentId,
      },
    });
    return row;
  });

  return serializeNotice(created, actor);
}

export async function updateNotice(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  noticeId: number,
  rawInput: unknown
) {
  const existing = await prisma.notice.findUnique({ where: { id: noticeId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Notice not found.");
  }
  if (!canActorManageNotice(actor, existing)) {
    throw new AppError("FORBIDDEN", "You do not have permission to edit this notice.");
  }

  const parsed = updateNoticeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid notice update.");
  }
  const input = parsed.data;
  const expiresAt = parseExpiryDate(input.expiresAt);
  if (input.targetAudience !== undefined) {
    assertAudienceAllowed(actor, input.targetAudience);
  }

  const allowAllDepts = canAccessAllDepartments(actor);
  let effectiveDepartmentId: number | null = existing.departmentId;

  const data: Prisma.NoticeUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.description !== undefined) data.description = input.description;
  if (input.category !== undefined) data.category = input.category;
  if (input.targetAudience !== undefined) data.targetAudience = input.targetAudience;
  if (input.isPinned !== undefined) data.isPinned = input.isPinned;
  if (expiresAt !== undefined) data.expiresAt = expiresAt;

  if (input.departmentId !== undefined) {
    if (allowAllDepts) {
      if (input.departmentId) {
        const dept = await prisma.department.findUnique({
          where: { id: input.departmentId },
          select: { id: true },
        });
        if (!dept) {
          throw new AppError("BAD_USER_INPUT", "Selected department does not exist.");
        }
        data.department = { connect: { id: input.departmentId } };
        effectiveDepartmentId = input.departmentId;
      } else {
        data.department = { disconnect: true };
        effectiveDepartmentId = null;
      }
    } else if (input.departmentId !== actor.departmentId) {
      throw new AppError(
        "FORBIDDEN",
        "You cannot reassign a notice to another department or make it college-wide."
      );
    }
  }

  if (input.courseId !== undefined) {
    if (input.courseId === null) {
      data.course = { disconnect: true };
    } else {
      const course = await prisma.course.findUnique({ where: { id: input.courseId } });
      if (!course) throw new AppError("BAD_USER_INPUT", "Selected course does not exist.");
      if (!allowAllDepts && course.departmentId !== actor.departmentId) {
        throw new AppError(
          "FORBIDDEN",
          "You can only link notices to courses within your assigned department."
        );
      }
      if (actor.role === "professor" && course.professorId !== actor.id) {
        throw new AppError("FORBIDDEN", "Professors can only link notices to their assigned courses.");
      }
      if (
        allowAllDepts &&
        effectiveDepartmentId &&
        course.departmentId &&
        course.departmentId !== effectiveDepartmentId
      ) {
        throw new AppError(
          "BAD_USER_INPUT",
          "Selected course does not belong to the chosen department."
        );
      }
      data.course = { connect: { id: input.courseId } };
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.notice.update({
      where: { id: noticeId },
      data,
      include: {
        department: { select: { name: true } },
        course: { select: { code: true, name: true } },
        creator: { select: { fullName: true, role: true } },
      },
    });
    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "NOTICE_UPDATED",
      entity: "notice",
      entityId: String(row.id),
      metadata: { title: row.title, category: row.category, departmentId: row.departmentId },
    });
    return row;
  });

  return serializeNotice(updated, actor);
}

export async function deleteNotice(
  prisma: PrismaClient,
  config: AppConfig,
  actor: AuthenticatedUser,
  noticeId: number
) {
  const existing = await prisma.notice.findUnique({ where: { id: noticeId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Notice not found.");
  }
  if (!canActorManageNotice(actor, existing)) {
    throw new AppError("FORBIDDEN", "You do not have permission to delete this notice.");
  }

  await prisma.$transaction(async (tx) => {
    await deleteAttachmentsForRecord(tx, "notice", noticeId);
    await tx.notice.delete({ where: { id: noticeId } });
    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "NOTICE_DELETED",
      entity: "notice",
      entityId: String(noticeId),
      metadata: { title: existing.title },
    });
  });

  return { deleted: true, id: noticeId };
}

export async function storeNoticeAttachment(
  prisma: PrismaClient,
  config: AppConfig,
  actor: AuthenticatedUser,
  noticeId: number,
  params: { originalName: string; mimeType?: string; buffer: Buffer }
) {
  const existing = await prisma.notice.findUnique({ where: { id: noticeId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Notice not found.");
  }
  if (!canActorManageNotice(actor, existing)) {
    throw new AppError("FORBIDDEN", "You do not have permission to upload attachments for this notice.");
  }

  const limitKey = resolveNoticeUploadLimitKey(params.originalName);
  const maxSizeMb = await getEffectiveUploadLimitMb(prisma, config, limitKey);
  const validated = validateAttachmentFile({
    originalName: params.originalName,
    mimeType: params.mimeType,
    buffer: params.buffer,
    allowedExtensions: NOTICE_ALLOWED_EXTENSIONS,
    maxSizeMb,
    label: "Notice attachment",
  });

  const storageKey = generateAttachmentStorageKey(`notice-${noticeId}`, validated.fileExtension);

  const updated = await prisma.$transaction(async (tx) => {
    await replaceAttachmentForRecord(tx, {
      module: "notice",
      recordId: noticeId,
      storageKey,
      fileName: validated.fileName,
      fileExtension: validated.fileExtension,
      mimeType: validated.mimeType,
      buffer: validated.buffer,
      uploadedBy: actor.id,
    });

    return tx.notice.update({
      where: { id: noticeId },
      data: {
        attachmentName: validated.fileName,
        attachmentPath: storageKey,
        attachmentMime: validated.mimeType,
        attachmentBytes: validated.fileSizeBytes,
      },
      include: {
        department: { select: { name: true } },
        course: { select: { code: true, name: true } },
        creator: { select: { fullName: true, role: true } },
      },
    });
  });

  return serializeNotice(updated, actor);
}

export async function removeNoticeAttachment(
  prisma: PrismaClient,
  _config: AppConfig,
  actor: AuthenticatedUser,
  noticeId: number
) {
  const existing = await prisma.notice.findUnique({ where: { id: noticeId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Notice not found.");
  }
  if (!canActorManageNotice(actor, existing)) {
    throw new AppError("FORBIDDEN", "You do not have permission to remove attachments from this notice.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    await deleteAttachmentsForRecord(tx, "notice", noticeId);
    const row = await tx.notice.update({
      where: { id: noticeId },
      data: {
        attachmentName: null,
        attachmentPath: null,
        attachmentMime: null,
        attachmentBytes: null,
      },
      include: {
        department: { select: { name: true } },
        course: { select: { code: true, name: true } },
        creator: { select: { fullName: true, role: true } },
      },
    });
    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "NOTICE_ATTACHMENT_REMOVED",
      entity: "notice",
      entityId: String(noticeId),
      metadata: { previousAttachmentName: existing.attachmentName },
    });
    return row;
  });

  return serializeNotice(updated, actor);
}

export async function resolveNoticeAttachment(
  prisma: PrismaClient,
  config: AppConfig,
  actor: AuthenticatedUser,
  noticeId: number
): Promise<{ buffer: Buffer; fileName: string; mimeType: string }> {
  const visibility = await buildVisibilityWhere(prisma, actor, actor.role !== "student");
  const row = await prisma.notice.findFirst({
    where: { AND: [{ id: noticeId }, visibility] },
  });
  if (!row || !row.attachmentName) {
    throw new AppError("NOT_FOUND", "Notice attachment not found.");
  }

  const stored = await findAttachmentByRecord(prisma, "notice", noticeId);
  if (stored) {
    return {
      buffer: stored.buffer,
      fileName: stored.fileName || row.attachmentName,
      mimeType: stored.mimeType || row.attachmentMime || "application/octet-stream",
    };
  }

  // Read-only fallback for pre-migration legacy files if still present on disk
  if (row.attachmentPath && !row.attachmentPath.startsWith("db:")) {
    const uploadsDir = getNoticeUploadsDir(config);
    const filePath = path.resolve(uploadsDir, row.attachmentPath);
    if (filePath.startsWith(uploadsDir + path.sep)) {
      try {
        const buffer = await fs.readFile(filePath);
        return {
          buffer,
          fileName: row.attachmentName,
          mimeType: row.attachmentMime || "application/octet-stream",
        };
      } catch {
        // Fall through to NOT_FOUND
      }
    }
  }

  throw new AppError("NOT_FOUND", "Attachment file is no longer available.");
}
