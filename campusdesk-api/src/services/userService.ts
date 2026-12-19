import { Prisma, type PrismaClient, type UserRole } from "@prisma/client";
import { z } from "zod";
import { AppError } from "../security/errors.js";
import { hashPassword } from "../security/password.js";
import type { AuthenticatedUser } from "../security/session.js";
import { recordAuditLog } from "./auditService.js";

const userCreateSchema = z.object({
  username: z.string().trim().min(3).max(64),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  role: z.enum(["hod", "professor", "student"]),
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
  role: z.enum(["hod", "professor", "student"]).optional(),
  departmentId: z.number().int().positive().nullable().optional(),
  isActive: z.boolean().optional(),
});

const passwordResetSchema = z.object({
  newPassword: z.string().min(8).max(128),
});

export async function listUsers(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  filters: { role?: UserRole | null; search?: string | null }
) {
  if (actor.role === "student") {
    throw new AppError("FORBIDDEN", "Students cannot list user accounts.");
  }

  let effectiveRole = filters.role ?? undefined;
  if (actor.role === "professor") {
    effectiveRole = "student";
  }

  const search = filters.search?.trim();
  const where: Prisma.UserWhereInput = {
    ...(effectiveRole ? { role: effectiveRole } : {}),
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
      studentProfile: { select: { studentCode: true, status: true } },
      professorProfile: { select: { professorCode: true, status: true } },
    },
    orderBy: [{ role: "asc" }, { fullName: "asc" }],
  });

  return rows.map((u) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    fullName: u.fullName,
    departmentId: u.departmentId,
    departmentName: u.department?.name ?? null,
    departmentCode: u.department?.code ?? null,
    isActive: u.isActive,
    memberCode: u.studentProfile?.studentCode ?? u.professorProfile?.professorCode ?? "",
    profileStatus: u.studentProfile?.status ?? u.professorProfile?.status ?? "N/A",
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  }));
}

export async function getUserById(prisma: PrismaClient, userId: number) {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      department: true,
      studentProfile: { select: { studentCode: true, status: true } },
      professorProfile: { select: { professorCode: true, status: true } },
    },
  });
  if (!u) {
    throw new AppError("NOT_FOUND", "User not found.");
  }
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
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
  const passwordHash = hashPassword(input.password);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username: input.username.toLowerCase(),
          email: input.email.toLowerCase(),
          passwordHash,
          role: input.role,
          fullName: input.fullName,
          departmentId: input.departmentId ?? null,
          isActive: input.isActive,
        },
        include: { department: true },
      });

      if (input.role === "student") {
        await tx.studentProfile.create({
          data: {
            userId: user.id,
            studentCode: `STU-${String(user.id).padStart(4, "0")}`,
            program: input.program,
            academicYear: input.academicYear,
            status: "Draft",
          },
        });
      } else if (input.role === "professor") {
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
        metadata: { username: user.username, role: user.role },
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

  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "User not found.");
  }
  if (userId === actor.id && input.isActive === false) {
    throw new AppError("BAD_USER_INPUT", "You cannot deactivate your own HOD account.");
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.role !== undefined ? { role: input.role } : {}),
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
          roleChanged: input.role !== undefined && input.role !== existing.role,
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

  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "User not found.");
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

export async function deleteUser(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  userId: number
) {
  if (userId === actor.id) {
    throw new AppError("BAD_USER_INPUT", "You cannot delete your own HOD account.");
  }
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "User not found.");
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
