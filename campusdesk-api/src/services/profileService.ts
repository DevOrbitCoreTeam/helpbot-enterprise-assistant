import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { PrismaClient, ProfileApprovalAction, ProfileStatus, ProfileType } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { z } from "zod";
import { AppError } from "../security/errors.js";
import { hasPermission } from "../security/permissions.js";
import type { AuthenticatedUser } from "../security/session.js";
import {
  deleteAttachmentsForRecord,
  findAttachmentByStorageKey,
  replaceAttachmentForRecord,
  validateAttachmentFile,
} from "./attachmentService.js";
import { recordAuditLog } from "./auditService.js";
import { getEffectiveUploadLimitMb } from "./uploadLimitService.js";

const studentUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  photoUrl: z.string().trim().max(500).optional(),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(300).optional(),
  program: z.string().trim().max(140).optional(),
  academicYear: z.string().trim().max(40).optional(),
  guardianContact: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(1000).optional(),
});

const professorUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  photoUrl: z.string().trim().max(500).optional(),
  phone: z.string().trim().max(40).optional(),
  officeLocation: z.string().trim().max(140).optional(),
  designation: z.string().trim().max(120).optional(),
  qualification: z.string().trim().max(160).optional(),
  specialization: z.string().trim().max(200).optional(),
  bio: z.string().trim().max(1000).optional(),
});

export async function getMyProfile(prisma: PrismaClient, user: AuthenticatedUser) {
  if (user.role === "student") {
    let sp = await prisma.studentProfile.findUnique({
      where: { userId: user.id },
      include: { user: { include: { department: true } } },
    });
    if (!sp) {
      sp = await prisma.studentProfile.create({
        data: {
          userId: user.id,
          studentCode: `STU-${String(user.id).padStart(4, "0")}`,
          status: "Draft",
        },
        include: { user: { include: { department: true } } },
      });
    }
    const history = await prisma.profileApprovalHistory.findMany({
      where: { profileType: "student", profileId: sp.id },
      include: { actor: { select: { fullName: true } } },
      orderBy: { createdAt: "desc" },
    });

    return {
      id: sp.id,
      profileType: "student",
      userId: sp.userId,
      username: sp.user.username,
      email: sp.user.email,
      fullName: sp.user.fullName,
      role: sp.user.role,
      departmentId: sp.user.departmentId,
      departmentName: sp.user.department?.name ?? null,
      studentCode: sp.studentCode,
      professorCode: null,
      photoUrl: sp.photoUrl,
      phone: sp.phone,
      address: sp.address,
      program: sp.program,
      academicYear: sp.academicYear,
      guardianContact: sp.guardianContact,
      officeLocation: null,
      designation: null,
      qualification: null,
      specialization: null,
      bio: sp.bio,
      status: sp.status,
      rejectionReason: sp.rejectionReason,
      isEditable: sp.status === "Draft" || sp.status === "Rejected",
      submittedAt: sp.submittedAt?.toISOString() ?? null,
      reviewedAt: sp.reviewedAt?.toISOString() ?? null,
      updatedAt: sp.updatedAt.toISOString(),
      assignedCourses: [],
      history: hasPermission(user, "profile.history") ? history.map((h) => ({
        id: h.id,
        profileType: h.profileType,
        profileId: h.profileId,
        action: h.action,
        actorUserId: h.actorUserId,
        actorName: h.actor?.fullName ?? null,
        reason: h.reason,
        createdAt: h.createdAt.toISOString(),
      })) : [],
    };
  }

  if (user.role === "professor") {
    let pp = await prisma.professorProfile.findUnique({
      where: { userId: user.id },
      include: { user: { include: { department: true } } },
    });
    if (!pp) {
      pp = await prisma.professorProfile.create({
        data: {
          userId: user.id,
          professorCode: `PROF-${String(user.id).padStart(4, "0")}`,
          status: "Draft",
        },
        include: { user: { include: { department: true } } },
      });
    }
    const [assignedCourses, history] = await Promise.all([
      prisma.course.findMany({
        where: { professorId: user.id },
        select: { id: true, code: true, name: true, status: true },
        orderBy: { code: "asc" },
      }),
      prisma.profileApprovalHistory.findMany({
        where: { profileType: "professor", profileId: pp.id },
        include: { actor: { select: { fullName: true } } },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return {
      id: pp.id,
      profileType: "professor",
      userId: pp.userId,
      username: pp.user.username,
      email: pp.user.email,
      fullName: pp.user.fullName,
      role: pp.user.role,
      departmentId: pp.user.departmentId,
      departmentName: pp.user.department?.name ?? null,
      studentCode: null,
      professorCode: pp.professorCode,
      photoUrl: pp.photoUrl,
      phone: pp.phone,
      address: null,
      program: null,
      academicYear: null,
      guardianContact: null,
      officeLocation: pp.officeLocation,
      designation: pp.designation,
      qualification: pp.qualification,
      specialization: pp.specialization,
      bio: pp.bio,
      status: pp.status,
      rejectionReason: pp.rejectionReason,
      isEditable: pp.status === "Draft" || pp.status === "Rejected",
      submittedAt: pp.submittedAt?.toISOString() ?? null,
      reviewedAt: pp.reviewedAt?.toISOString() ?? null,
      updatedAt: pp.updatedAt.toISOString(),
      assignedCourses,
      history: hasPermission(user, "profile.history") ? history.map((h) => ({
        id: h.id,
        profileType: h.profileType,
        profileId: h.profileId,
        action: h.action,
        actorUserId: h.actorUserId,
        actorName: h.actor?.fullName ?? null,
        reason: h.reason,
        createdAt: h.createdAt.toISOString(),
      })) : [],
    };
  }

  const hodUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { updatedAt: true },
  });

  return {
    id: 0,
    profileType: user.role,
    userId: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    departmentId: user.departmentId,
    departmentName: user.departmentName,
    studentCode: null,
    professorCode: null,
    photoUrl: "",
    phone: "",
    address: null,
    program: null,
    academicYear: null,
    guardianContact: null,
    officeLocation: null,
    designation: "Head of Department",
    qualification: null,
    specialization: null,
    bio: "",
    status: "Approved" as ProfileStatus,
    rejectionReason: "",
    isEditable: false,
    submittedAt: null,
    reviewedAt: null,
    updatedAt: hodUser?.updatedAt?.toISOString() ?? null,
    assignedCourses: [],
    history: [],
  };
}

export async function updateMyProfile(
  prisma: PrismaClient,
  user: AuthenticatedUser,
  rawInput: unknown
) {
  const current = await getMyProfile(prisma, user);
  if (current.status !== "Draft" && current.status !== "Rejected") {
    throw new AppError(
      "CONFLICT",
      `Profile is currently '${current.status}' and locked from editing.`
    );
  }

  if (user.role === "student") {
    const parsed = studentUpdateSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid profile input.");
    }
    const d = parsed.data;
    await prisma.$transaction(async (tx) => {
      if (d.fullName !== undefined) {
        await tx.user.update({ where: { id: user.id }, data: { fullName: d.fullName } });
      }
      await tx.studentProfile.update({
        where: { userId: user.id },
        data: {
          ...(d.photoUrl !== undefined ? { photoUrl: d.photoUrl } : {}),
          ...(d.phone !== undefined ? { phone: d.phone } : {}),
          ...(d.address !== undefined ? { address: d.address } : {}),
          ...(d.program !== undefined ? { program: d.program } : {}),
          ...(d.academicYear !== undefined ? { academicYear: d.academicYear } : {}),
          ...(d.guardianContact !== undefined ? { guardianContact: d.guardianContact } : {}),
          ...(d.bio !== undefined ? { bio: d.bio } : {}),
        },
      });
    });
    return getMyProfile(prisma, user);
  }

  const parsed = professorUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid profile input.");
  }
  const d = parsed.data;
  await prisma.$transaction(async (tx) => {
    if (d.fullName !== undefined) {
      await tx.user.update({ where: { id: user.id }, data: { fullName: d.fullName } });
    }
    await tx.professorProfile.update({
      where: { userId: user.id },
      data: {
        ...(d.photoUrl !== undefined ? { photoUrl: d.photoUrl } : {}),
        ...(d.phone !== undefined ? { phone: d.phone } : {}),
        ...(d.officeLocation !== undefined ? { officeLocation: d.officeLocation } : {}),
        ...(d.designation !== undefined ? { designation: d.designation } : {}),
        ...(d.qualification !== undefined ? { qualification: d.qualification } : {}),
        ...(d.specialization !== undefined ? { specialization: d.specialization } : {}),
        ...(d.bio !== undefined ? { bio: d.bio } : {}),
      },
    });
  });
  return getMyProfile(prisma, user);
}

export async function submitMyProfile(prisma: PrismaClient, user: AuthenticatedUser) {
  const current = await getMyProfile(prisma, user);
  if (current.status !== "Draft" && current.status !== "Rejected") {
    throw new AppError("CONFLICT", `Profile cannot be submitted from '${current.status}' status.`);
  }
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    if (user.role === "student") {
      await tx.studentProfile.update({
        where: { id: current.id },
        data: { status: "Submitted", rejectionReason: "", submittedAt: now },
      });
    } else {
      await tx.professorProfile.update({
        where: { id: current.id },
        data: { status: "Submitted", rejectionReason: "", submittedAt: now },
      });
    }
    await tx.profileApprovalHistory.create({
      data: {
        profileType: user.role as ProfileType,
        profileId: current.id,
        action: "Submitted",
        actorUserId: user.id,
        reason: "Submitted to HOD office for verification",
      },
    });
  });
  return getMyProfile(prisma, user);
}

const STATUS_PRIORITY: Record<ProfileStatus, number> = {
  Submitted: 0,
  Rejected: 1,
  Draft: 2,
  Approved: 3,
};

export async function listProfilesForReview(
  prisma: PrismaClient,
  filters: { profileType?: ProfileType | null; status?: ProfileStatus | null }
) {
  const items: Array<Record<string, unknown>> = [];

  if (!filters.profileType || filters.profileType === "student") {
    const rows = await prisma.studentProfile.findMany({
      where: filters.status ? { status: filters.status } : undefined,
      include: { user: { include: { department: true } } },
      orderBy: { updatedAt: "desc" },
    });
    for (const sp of rows) {
      items.push({
        id: sp.id,
        profileType: "student",
        userId: sp.userId,
        username: sp.user.username,
        email: sp.user.email,
        fullName: sp.user.fullName,
        departmentName: sp.user.department?.name ?? null,
        code: sp.studentCode,
        program: sp.program,
        academicYear: sp.academicYear,
        designation: null,
        officeLocation: null,
        phone: sp.phone,
        status: sp.status,
        rejectionReason: sp.rejectionReason,
        submittedAt: sp.submittedAt?.toISOString() ?? null,
        reviewedAt: sp.reviewedAt?.toISOString() ?? null,
        updatedAt: sp.updatedAt.toISOString(),
      });
    }
  }

  if (!filters.profileType || filters.profileType === "professor") {
    const rows = await prisma.professorProfile.findMany({
      where: filters.status ? { status: filters.status } : undefined,
      include: { user: { include: { department: true } } },
      orderBy: { updatedAt: "desc" },
    });
    for (const pp of rows) {
      items.push({
        id: pp.id,
        profileType: "professor",
        userId: pp.userId,
        username: pp.user.username,
        email: pp.user.email,
        fullName: pp.user.fullName,
        departmentName: pp.user.department?.name ?? null,
        code: pp.professorCode,
        program: null,
        academicYear: null,
        designation: pp.designation,
        officeLocation: pp.officeLocation,
        phone: pp.phone,
        status: pp.status,
        rejectionReason: pp.rejectionReason,
        submittedAt: pp.submittedAt?.toISOString() ?? null,
        reviewedAt: pp.reviewedAt?.toISOString() ?? null,
        updatedAt: pp.updatedAt.toISOString(),
      });
    }
  }

  return items.sort(
    (a, b) =>
      STATUS_PRIORITY[a.status as ProfileStatus] - STATUS_PRIORITY[b.status as ProfileStatus]
  );
}

export async function transitionProfileByHod(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  params: {
    profileType: ProfileType;
    profileId: number;
    newStatus: ProfileStatus;
    action: ProfileApprovalAction;
    reason?: string | null;
  }
) {
  const cleanReason = (params.reason ?? "").trim();
  if (params.action === "Rejected" && !cleanReason) {
    throw new AppError("BAD_USER_INPUT", "A rejection reason is required when rejecting a profile.");
  }

  const result = await prisma.$transaction(async (tx) => {
    const existing =
      params.profileType === "student"
        ? await tx.studentProfile.findUnique({ where: { id: params.profileId } })
        : await tx.professorProfile.findUnique({ where: { id: params.profileId } });

    if (!existing) {
      throw new AppError("NOT_FOUND", "Profile not found.");
    }
    if ((params.action === "Approved" || params.action === "Rejected") && existing.status !== "Submitted") {
      throw new AppError("CONFLICT", "Only Submitted profiles can be approved or rejected.");
    }

    const now = new Date();
    const rejectionReason = params.action === "Rejected" ? cleanReason : "";
    const historyReason =
      cleanReason ||
      (params.action === "Approved"
        ? "Approved by HOD"
        : params.action === "Reopened"
        ? "Reopened by HOD for editing"
        : "");

    if (params.profileType === "student") {
      await tx.studentProfile.update({
        where: { id: params.profileId },
        data: {
          status: params.newStatus,
          rejectionReason,
          reviewedAt: now,
          reviewedBy: actor.id,
        },
      });
    } else {
      await tx.professorProfile.update({
        where: { id: params.profileId },
        data: {
          status: params.newStatus,
          rejectionReason,
          reviewedAt: now,
          reviewedBy: actor.id,
        },
      });
    }

    await tx.profileApprovalHistory.create({
      data: {
        profileType: params.profileType,
        profileId: params.profileId,
        action: params.action,
        actorUserId: actor.id,
        reason: historyReason,
      },
    });

    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: `PROFILE_${params.action.toUpperCase()}`,
      entity: `${params.profileType}_profile`,
      entityId: params.profileId,
      metadata: { newStatus: params.newStatus },
    });

    return {
      id: params.profileId,
      profileType: params.profileType,
      status: params.newStatus,
      rejectionReason,
      reviewedAt: now.toISOString(),
    };
  });

  return result;
}

const PROFILE_PHOTO_PREFIX = "/profile/photo/";
const SAFE_PHOTO_FILENAME_RE = /^user-\d+-[a-f0-9]+\.(jpg|png)$/;

function detectAllowedImageType(
  originalName: string,
  mimeType: string,
  buffer: Buffer
): { ext: "jpg" | "png"; mime: "image/jpeg" | "image/png" } {
  const lowerName = path.basename(originalName || "").toLowerCase();
  const isJpegMagic =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const isPngMagic =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  if (
    isJpegMagic &&
    (mimeType === "image/jpeg" || mimeType === "image/jpg" || !mimeType) &&
    (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg"))
  ) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  if (
    isPngMagic &&
    (mimeType === "image/png" || !mimeType) &&
    lowerName.endsWith(".png")
  ) {
    return { ext: "png", mime: "image/png" };
  }

  throw new AppError(
    "BAD_USER_INPUT",
    "Only valid JPG and PNG image files are allowed for profile photos."
  );
}

async function deleteStoredPhotoIfLocal(config: AppConfig, existingPhotoUrl?: string | null) {
  if (!existingPhotoUrl || !existingPhotoUrl.startsWith(PROFILE_PHOTO_PREFIX)) {
    return;
  }
  const fileName = existingPhotoUrl.slice(PROFILE_PHOTO_PREFIX.length);
  if (!SAFE_PHOTO_FILENAME_RE.test(fileName)) {
    return;
  }
  const baseDir = path.resolve(config.profilePhotosDir);
  const targetPath = path.resolve(baseDir, fileName);
  if (!targetPath.startsWith(baseDir + path.sep)) {
    return;
  }
  await fs.unlink(targetPath).catch(() => {});
}

export async function uploadMyProfilePhoto(
  prisma: PrismaClient,
  config: AppConfig,
  user: AuthenticatedUser,
  params: {
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }
) {
  if (user.role !== "student" && user.role !== "professor") {
    throw new AppError(
      "FORBIDDEN",
      "Profile photo upload is only available for student and professor profiles."
    );
  }

  const current = await getMyProfile(prisma, user);
  if (current.status !== "Draft" && current.status !== "Rejected") {
    throw new AppError(
      "CONFLICT",
      `Profile is currently '${current.status}' and locked from editing.`
    );
  }

  const maxSizeMb = await getEffectiveUploadLimitMb(prisma, config, "profile_photo");
  const validated = validateAttachmentFile({
    originalName: params.originalName,
    mimeType: params.mimeType,
    buffer: params.buffer,
    allowedExtensions: [".jpg", ".jpeg", ".png"],
    maxSizeMb,
    label: "Profile photo",
  });

  const ext = validated.fileExtension === ".png" ? "png" : "jpg";
  const storedFileName = `user-${user.id}-${crypto.randomBytes(12).toString("hex")}.${ext}`;
  const nextPhotoUrl = `${PROFILE_PHOTO_PREFIX}${storedFileName}`;

  await prisma.$transaction(async (tx) => {
    await replaceAttachmentForRecord(tx, {
      module: "profile_photo",
      recordId: user.id,
      storageKey: storedFileName,
      fileName: validated.fileName,
      fileExtension: validated.fileExtension,
      mimeType: validated.mimeType,
      buffer: validated.buffer,
      uploadedBy: user.id,
    });

    if (user.role === "student") {
      await tx.studentProfile.update({
        where: { userId: user.id },
        data: { photoUrl: nextPhotoUrl },
      });
    } else {
      await tx.professorProfile.update({
        where: { userId: user.id },
        data: { photoUrl: nextPhotoUrl },
      });
    }
    await recordAuditLog(tx, {
      actorUserId: user.id,
      action: "PROFILE_PHOTO_UPLOADED",
      entity: `${user.role}_profile`,
      entityId: current.id,
      metadata: { fileSizeBytes: validated.fileSizeBytes, ext },
    });
  });

  return getMyProfile(prisma, user);
}

export async function removeMyProfilePhoto(
  prisma: PrismaClient,
  _config: AppConfig,
  user: AuthenticatedUser
) {
  if (user.role !== "student" && user.role !== "professor") {
    throw new AppError(
      "FORBIDDEN",
      "Profile photo removal is only available for student and professor profiles."
    );
  }

  const current = await getMyProfile(prisma, user);
  if (current.status !== "Draft" && current.status !== "Rejected") {
    throw new AppError(
      "CONFLICT",
      `Profile is currently '${current.status}' and locked from editing.`
    );
  }

  await prisma.$transaction(async (tx) => {
    await deleteAttachmentsForRecord(tx, "profile_photo", user.id);
    if (user.role === "student") {
      await tx.studentProfile.update({
        where: { userId: user.id },
        data: { photoUrl: "" },
      });
    } else {
      await tx.professorProfile.update({
        where: { userId: user.id },
        data: { photoUrl: "" },
      });
    }
    await recordAuditLog(tx, {
      actorUserId: user.id,
      action: "PROFILE_PHOTO_REMOVED",
      entity: `${user.role}_profile`,
      entityId: current.id,
    });
  });

  return getMyProfile(prisma, user);
}

export async function resolveProfilePhotoFile(
  prisma: PrismaClient,
  config: AppConfig,
  fileName: string
): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
  if (!SAFE_PHOTO_FILENAME_RE.test(fileName)) {
    throw new AppError("NOT_FOUND", "Profile photo not found.");
  }

  const stored = await findAttachmentByStorageKey(prisma, "profile_photo", fileName);
  if (stored) {
    return {
      buffer: stored.buffer,
      mimeType: stored.mimeType,
      fileName: stored.fileName || fileName,
    };
  }

  // Read-only fallback for pre-migration legacy photos if still present on disk
  const baseDir = path.resolve(config.profilePhotosDir);
  const filePath = path.resolve(baseDir, fileName);
  if (filePath.startsWith(baseDir + path.sep)) {
    try {
      const buffer = await fs.readFile(filePath);
      const mimeType = fileName.endsWith(".png") ? "image/png" : "image/jpeg";
      return { buffer, mimeType, fileName };
    } catch {
      // Fall through to NOT_FOUND
    }
  }

  throw new AppError("NOT_FOUND", "Profile photo not found.");
}
