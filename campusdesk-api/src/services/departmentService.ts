import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { AppError } from "../security/errors.js";
import { canAccessAllDepartments } from "../security/permissions.js";
import type { AuthenticatedUser } from "../security/session.js";
import { recordAuditLog } from "./auditService.js";

const departmentCodeSchema = z
  .string()
  .trim()
  .min(2, "Department code must be at least 2 characters.")
  .max(32, "Department code must be at most 32 characters.")
  .regex(
    /^[A-Za-z0-9_-]+$/,
    "Department code can only contain letters, numbers, hyphens, and underscores."
  )
  .transform((val) => val.toUpperCase());

const departmentNameSchema = z
  .string()
  .trim()
  .min(2, "Department name must be at least 2 characters.")
  .max(160, "Department name must be at most 160 characters.");

const createDepartmentSchema = z.object({
  code: departmentCodeSchema,
  name: departmentNameSchema,
});

const updateDepartmentSchema = z
  .object({
    code: departmentCodeSchema.optional(),
    name: departmentNameSchema.optional(),
  })
  .refine((data) => data.code !== undefined || data.name !== undefined, {
    message: "Provide at least a department code or name to update.",
  });

export interface DepartmentRecord {
  id: number;
  code: string;
  name: string;
  userCount: number;
  courseCount: number;
  libraryBookCount: number;
  createdAt: string;
}

function serializeDepartment(row: {
  id: number;
  code: string;
  name: string;
  createdAt: Date;
  _count?: {
    users: number;
    courses: number;
    libraryBooks: number;
  };
}): DepartmentRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    userCount: row._count?.users ?? 0,
    courseCount: row._count?.courses ?? 0,
    libraryBookCount: row._count?.libraryBooks ?? 0,
    createdAt: row.createdAt.toISOString(),
  };
}

function handleDepartmentPrismaError(err: unknown): never {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    const target = Array.isArray(err.meta?.target)
      ? err.meta.target.join(", ")
      : String(err.meta?.target ?? "");
    if (target.toLowerCase().includes("code")) {
      throw new AppError("CONFLICT", "A department with this code already exists.");
    }
    if (target.toLowerCase().includes("name")) {
      throw new AppError("CONFLICT", "A department with this name already exists.");
    }
    throw new AppError("CONFLICT", "A department with this code or name already exists.");
  }
  throw err;
}

export async function listDepartments(
  prisma: PrismaClient,
  actor?: AuthenticatedUser | null
): Promise<DepartmentRecord[]> {
  let where: Prisma.DepartmentWhereInput | undefined;
  if (actor && !canAccessAllDepartments(actor)) {
    if (!actor.departmentId) {
      return [];
    }
    where = { id: actor.departmentId };
  }
  const rows = await prisma.department.findMany({
    where,
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: {
          users: true,
          courses: true,
          libraryBooks: true,
        },
      },
    },
  });
  return rows.map(serializeDepartment);
}

export async function createDepartment(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  rawInput: unknown
): Promise<DepartmentRecord> {
  const parsed = createDepartmentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      "BAD_USER_INPUT",
      parsed.error.issues[0]?.message || "Invalid department input."
    );
  }

  const { code, name } = parsed.data;

  const existing = await prisma.department.findFirst({
    where: {
      OR: [{ code }, { name }],
    },
    select: { id: true, code: true, name: true },
  });

  if (existing) {
    if (existing.code.toUpperCase() === code) {
      throw new AppError("CONFLICT", `Department code "${code}" is already in use.`);
    }
    throw new AppError("CONFLICT", `Department name "${name}" already exists.`);
  }

  try {
    const created = await prisma.department.create({
      data: { code, name },
      include: {
        _count: {
          select: {
            users: true,
            courses: true,
            libraryBooks: true,
          },
        },
      },
    });

    await recordAuditLog(prisma, {
      actorUserId: actor.id,
      action: "department.create",
      entity: "Department",
      entityId: created.id,
      metadata: { code: created.code, name: created.name },
    });

    return serializeDepartment(created);
  } catch (err) {
    handleDepartmentPrismaError(err);
  }
}

export async function updateDepartment(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  id: number,
  rawInput: unknown
): Promise<DepartmentRecord> {
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("BAD_USER_INPUT", "Invalid department ID.");
  }

  const parsed = updateDepartmentSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      "BAD_USER_INPUT",
      parsed.error.issues[0]?.message || "Invalid department update input."
    );
  }

  const existing = await prisma.department.findUnique({
    where: { id },
    select: { id: true, code: true, name: true },
  });

  if (!existing) {
    throw new AppError("NOT_FOUND", "Department not found.");
  }

  const nextCode = parsed.data.code ?? existing.code;
  const nextName = parsed.data.name ?? existing.name;

  const conflict = await prisma.department.findFirst({
    where: {
      id: { not: id },
      OR: [{ code: nextCode }, { name: nextName }],
    },
    select: { id: true, code: true, name: true },
  });

  if (conflict) {
    if (conflict.code.toUpperCase() === nextCode) {
      throw new AppError("CONFLICT", `Department code "${nextCode}" is already in use.`);
    }
    throw new AppError("CONFLICT", `Department name "${nextName}" already exists.`);
  }

  try {
    const updated = await prisma.department.update({
      where: { id },
      data: {
        code: nextCode,
        name: nextName,
      },
      include: {
        _count: {
          select: {
            users: true,
            courses: true,
            libraryBooks: true,
          },
        },
      },
    });

    await recordAuditLog(prisma, {
      actorUserId: actor.id,
      action: "department.update",
      entity: "Department",
      entityId: updated.id,
      metadata: {
        previousCode: existing.code,
        previousName: existing.name,
        code: updated.code,
        name: updated.name,
      },
    });

    return serializeDepartment(updated);
  } catch (err) {
    handleDepartmentPrismaError(err);
  }
}

export async function deleteDepartment(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  id: number
): Promise<{ deleted: boolean; id: number }> {
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError("BAD_USER_INPUT", "Invalid department ID.");
  }

  const existing = await prisma.department.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          users: true,
          courses: true,
          libraryBooks: true,
        },
      },
    },
  });

  if (!existing) {
    throw new AppError("NOT_FOUND", "Department not found.");
  }

  const blockers: string[] = [];
  if (existing._count.users > 0) {
    blockers.push(`${existing._count.users} user(s)`);
  }
  if (existing._count.courses > 0) {
    blockers.push(`${existing._count.courses} course(s)`);
  }
  if (existing._count.libraryBooks > 0) {
    blockers.push(`${existing._count.libraryBooks} library resource(s)`);
  }

  if (blockers.length > 0) {
    throw new AppError(
      "CONFLICT",
      `Cannot delete "${existing.name}" because it is still linked to ${blockers.join(", ")}. Reassign them first.`
    );
  }

  await prisma.department.delete({ where: { id } });

  await recordAuditLog(prisma, {
    actorUserId: actor.id,
    action: "department.delete",
    entity: "Department",
    entityId: id,
    metadata: { code: existing.code, name: existing.name },
  });

  return { deleted: true, id };
}
