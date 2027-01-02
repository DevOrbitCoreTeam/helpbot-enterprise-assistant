import { Prisma, type PrismaClient, type UserRole } from "@prisma/client";
import { z } from "zod";
import { AppError } from "../security/errors.js";
import { hashPassword, verifyPassword } from "../security/password.js";
import { hasPermission, isSuperAdminUser } from "../security/permissions.js";
import type { AuthenticatedUser } from "../security/session.js";
import { recordAuditLog } from "./auditService.js";

const userCreateSchema = z.object({
  username: z.string().trim().min(3).max(64),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  role: z.enum(["super_admin", "hod", "professor", "student", "custom"]).optional(),
  userTypeId: z.number().int().positive().nullable().optional(),
  fullName: z.string().trim().min(2).max(120),
  departmentId: z.number().int().positive().nullable().optional(),
  isActive: z.boolean().optional().default(true),
  program: z.string().trim().max(140).optional().default(""),
  academicYear: z.string().trim().max(40).optional().default("Year 1"),
  designation: z.string().trim().max(120).optional().default("Assistant Professor"),
});

const userUpdateSchema = z.object({
  email: z.string().trim().email().max(160).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  role: z.enum(["super_admin", "hod", "professor", "student", "custom"]).optional(),
  userTypeId: z.number().int().positive().nullable().optional(),
  departmentId: z.number().int().positive().nullable().optional(),
  isActive: z.boolean().optional(),
});

const passwordResetSchema = z.object({
  newPassword: z.string().min(8).max(128),
});

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

const ROLE_DISPLAY_FALLBACK: Record<string, string> = {
  super_admin: "Super Admin",
  hod: "HOD",
  professor: "Professor",
  student: "Student",
  custom: "Custom User",
};

function formatUserRecord(u: {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  userTypeId: number | null;
  userType?: { id: number; code: string; name: string; isSuperAdmin: boolean } | null;
  fullName: string;
  departmentId: number | null;
  department?: { name: string; code: string } | null;
  isActive: boolean;
  studentProfile?: { studentCode: string; status: string } | null;
  professorProfile?: { professorCode: string; status: string } | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    userTypeId: u.userType?.id ?? u.userTypeId ?? null,
    userTypeCode: u.userType?.code ?? u.role,
    userTypeName: u.userType?.name ?? ROLE_DISPLAY_FALLBACK[u.role] ?? "User",
    isSuperAdmin: Boolean(u.userType?.isSuperAdmin || u.role === "super_admin"),
    fullName: u.fullName,
    departmentId: u.departmentId,
    departmentName: u.department?.name ?? null,
    departmentCode: u.department?.code ?? null,
    isActive: u.isActive,
    memberCode: u.studentProfile?.studentCode ?? u.professorProfile?.professorCode ?? "",
    profileStatus: u.studentProfile?.status ?? u.professorProfile?.status ?? "N/A",
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
}

export async function listUsers(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  filters: { role?: UserRole | null; userTypeId?: number | null; search?: string | null }
) {
  const canViewAllUsers = hasPermission(actor, "users.view");
  const canQueryStudents =
    hasPermission(actor, "fees.create") ||
    hasPermission(actor, "exams.create") ||
    hasPermission(actor, "courses.create");

  if (!canViewAllUsers && !canQueryStudents) {
    throw new AppError("FORBIDDEN", "Access denied. Missing permission to list user accounts.");
  }

  let effectiveRole = filters.role ?? undefined;
  let effectiveUserTypeId = filters.userTypeId ?? undefined;
  if (!canViewAllUsers) {
    effectiveRole = "student";
    effectiveUserTypeId = undefined;
  }

  const search = filters.search?.trim();
  const where: Prisma.UserWhereInput = {
    ...(effectiveRole ? { role: effectiveRole } : {}),
    ...(effectiveUserTypeId ? { userTypeId: effectiveUserTypeId } : {}),
    ...(search
      ? {
          OR: [
            { fullName: { contains: search } },
            { username: { contains: search } },
            { email: { contains: search } },
          ],
        }
      : {}),
  };

  const rows = await prisma.user.findMany({
    where,
    include: {
      department: true,
      userType: { select: { id: true, code: true, name: true, isSuperAdmin: true } },
      studentProfile: { select: { studentCode: true, status: true } },
      professorProfile: { select: { professorCode: true, status: true } },
    },
    orderBy: [{ role: "asc" }, { fullName: "asc" }],
  });

  return rows.map(formatUserRecord);
}

export async function getUserById(prisma: PrismaClient, userId: number) {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      department: true,
      userType: { select: { id: true, code: true, name: true, isSuperAdmin: true } },
      studentProfile: { select: { studentCode: true, status: true } },
      professorProfile: { select: { professorCode: true, status: true } },
    },
  });
  if (!u) {
    throw new AppError("NOT_FOUND", "User not found.");
  }
  return formatUserRecord(u);
}

export async function createUser(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  const parsed = userCreateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid user input.");
  }
  const input = parsed.data;

  // Resolve UserType & baseRole
  let resolvedRole: UserRole;
  let resolvedUserTypeId: number | null = null;
  let targetIsSuperAdmin = false;

  if (input.userTypeId) {
    const userType = await prisma.userType.findUnique({ where: { id: input.userTypeId } });
    if (!userType || !userType.isActive) {
      throw new AppError("BAD_USER_INPUT", "Selected user type does not exist or is inactive.");
    }
    resolvedRole = userType.baseRole;
    resolvedUserTypeId = userType.id;
    targetIsSuperAdmin = userType.isSuperAdmin || userType.baseRole === "super_admin";
  } else if (input.role) {
    resolvedRole = input.role;
    const systemType = await prisma.userType.findUnique({ where: { code: input.role } });
    if (systemType) {
      resolvedUserTypeId = systemType.id;
      targetIsSuperAdmin = systemType.isSuperAdmin || systemType.baseRole === "super_admin";
    } else {
      targetIsSuperAdmin = input.role === "super_admin";
    }
  } else {
    throw new AppError("BAD_USER_INPUT", "Either userTypeId or role is required.");
  }

  if (targetIsSuperAdmin && !isSuperAdminUser(actor)) {
    throw new AppError("FORBIDDEN", "Only Super Admin can create Super Admin accounts.");
  }

  const passwordHash = hashPassword(input.password);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username: input.username.toLowerCase(),
          email: input.email.toLowerCase(),
          passwordHash,
          role: resolvedRole,
          userTypeId: resolvedUserTypeId,
          fullName: input.fullName,
          departmentId: input.departmentId ?? null,
          isActive: input.isActive,
        },
        include: { department: true },
      });

      if (resolvedRole === "student") {
        await tx.studentProfile.create({
          data: {
            userId: user.id,
            studentCode: `STU-${String(user.id).padStart(4, "0")}`,
            program: input.program,
            academicYear: input.academicYear,
            status: "Draft",
          },
        });
      } else if (resolvedRole === "professor") {
        await tx.professorProfile.create({
          data: {
            userId: user.id,
            professorCode: `PROF-${String(user.id).padStart(4, "0")}`,
            designation: input.designation,
            status: "Draft",
          },
        });
      }

      await recordAuditLog(tx, {
        actorUserId: actor.id,
        action: "USER_CREATED",
        entity: "user",
        entityId: user.id,
        metadata: {
          username: user.username,
          role: user.role,
          userTypeId: resolvedUserTypeId,
        },
      });

      return user;
    });

    return getUserById(prisma, created.id);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("CONFLICT", "A user with that username or email already exists.");
    }
    throw err;
  }
}

export async function updateUser(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  userId: number,
  rawInput: unknown
) {
  const parsed = userUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid update input.");
  }
  const input = parsed.data;

  const existing = await prisma.user.findUnique({
    where: { id: userId },
    include: { userType: { select: { isSuperAdmin: true } } },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "User not found.");
  }

  const existingIsSuperAdmin = Boolean(
    existing.userType?.isSuperAdmin || existing.role === "super_admin"
  );
  if (existingIsSuperAdmin && !isSuperAdminUser(actor)) {
    throw new AppError("FORBIDDEN", "Only Super Admin can modify a Super Admin account.");
  }
  if (userId === actor.id && input.isActive === false) {
    throw new AppError("BAD_USER_INPUT", "You cannot deactivate your own account.");
  }

  let nextRole: UserRole | undefined = input.role;
  let nextUserTypeId: number | null | undefined = undefined;

  if (input.userTypeId !== undefined && input.userTypeId !== null) {
    const ut = await prisma.userType.findUnique({ where: { id: input.userTypeId } });
    if (!ut || !ut.isActive) {
      throw new AppError("BAD_USER_INPUT", "Selected user type does not exist or is inactive.");
    }
    if ((ut.isSuperAdmin || ut.baseRole === "super_admin") && !isSuperAdminUser(actor)) {
      throw new AppError("FORBIDDEN", "Only Super Admin can assign the Super Admin user type.");
    }
    if (userId === actor.id && existingIsSuperAdmin && !ut.isSuperAdmin) {
      throw new AppError("BAD_USER_INPUT", "You cannot remove Super Admin privileges from your own account.");
    }
    nextRole = ut.baseRole;
    nextUserTypeId = ut.id;
  } else if (input.role !== undefined) {
    if (input.role === "super_admin" && !isSuperAdminUser(actor)) {
      throw new AppError("FORBIDDEN", "Only Super Admin can assign the Super Admin role.");
    }
    if (userId === actor.id && existingIsSuperAdmin && input.role !== "super_admin") {
      throw new AppError("BAD_USER_INPUT", "You cannot remove Super Admin privileges from your own account.");
    }
    const systemType = await prisma.userType.findUnique({ where: { code: input.role } });
    if (systemType) {
      nextUserTypeId = systemType.id;
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(nextRole !== undefined ? { role: nextRole } : {}),
          ...(nextUserTypeId !== undefined ? { userTypeId: nextUserTypeId } : {}),
          ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      if (input.isActive === false) {
        await tx.userSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await recordAuditLog(tx, {
        actorUserId: actor.id,
        action: "USER_UPDATED",
        entity: "user",
        entityId: userId,
        metadata: {
          roleChanged: nextRole !== undefined && nextRole !== existing.role,
          userTypeChanged: nextUserTypeId !== undefined && nextUserTypeId !== existing.userTypeId,
          isActive: input.isActive ?? existing.isActive,
        },
      });
    });

    return getUserById(prisma, userId);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("CONFLICT", "Email is already in use.");
    }
    throw err;
  }
}

export async function resetUserPassword(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  userId: number,
  newPassword: string
) {
  const parsed = passwordResetSchema.safeParse({ newPassword });
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid password.");
  }

  const existing = await prisma.user.findUnique({
    where: { id: userId },
    include: { userType: { select: { isSuperAdmin: true } } },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "User not found.");
  }
  const existingIsSuperAdmin = Boolean(
    existing.userType?.isSuperAdmin || existing.role === "super_admin"
  );
  if (existingIsSuperAdmin && !isSuperAdminUser(actor)) {
    throw new AppError("FORBIDDEN", "Only Super Admin can reset a Super Admin password.");
  }

  const newHash = hashPassword(parsed.data.newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });
    await tx.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "USER_PASSWORD_RESET",
      entity: "user",
      entityId: userId,
    });
  });

  return { reset: true, userId };
}

export async function changeMyPassword(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  const parsed = passwordChangeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid password.");
  }

  const { currentPassword, newPassword } = parsed.data;
  if (newPassword === currentPassword) {
    throw new AppError(
      "BAD_USER_INPUT",
      "New password must be different from your current password."
    );
  }

  const existing = await prisma.user.findUnique({ where: { id: actor.id } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "User account not found.");
  }
  if (!verifyPassword(currentPassword, existing.passwordHash)) {
    throw new AppError("UNAUTHENTICATED", "Current password is incorrect.");
  }

  const newHash = hashPassword(newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: actor.id },
      data: { passwordHash: newHash },
    });
    await tx.userSession.updateMany({
      where: { userId: actor.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "USER_PASSWORD_CHANGED",
      entity: "user",
      entityId: actor.id,
    });
  });

  return { changed: true, userId: actor.id };
}

export async function deleteUser(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  userId: number
) {
  if (userId === actor.id) {
    throw new AppError("BAD_USER_INPUT", "You cannot delete your own account.");
  }
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    include: { userType: { select: { isSuperAdmin: true } } },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "User not found.");
  }
  const existingIsSuperAdmin = Boolean(
    existing.userType?.isSuperAdmin || existing.role === "super_admin"
  );
  if (existingIsSuperAdmin && !isSuperAdminUser(actor)) {
    throw new AppError("FORBIDDEN", "Only Super Admin can delete a Super Admin account.");
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.delete({ where: { id: userId } });
      await recordAuditLog(tx, {
        actorUserId: actor.id,
        action: "USER_DELETED",
        entity: "user",
        entityId: userId,
        metadata: { username: existing.username, role: existing.role },
      });
    });
    return { deleted: true, id: userId };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
      throw new AppError(
        "CONFLICT",
        "This user has historical academic, payment, or examination records that must be retained for audit purposes. Deactivate the account instead."
      );
    }
    throw err;
  }
}
