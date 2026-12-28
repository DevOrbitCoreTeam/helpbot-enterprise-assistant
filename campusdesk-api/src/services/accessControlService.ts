import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { AppError } from "../security/errors.js";
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_SYSTEM_PERMISSIONS,
  PERMISSION_CATALOG,
  SUPER_ADMIN_ONLY_KEYS,
  SYSTEM_USER_TYPES,
} from "../security/permissionCatalog.js";
import type { AuthenticatedUser } from "../security/session.js";
import { recordAuditLog } from "./auditService.js";

const createUserTypeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "User type name must be at least 2 characters.")
    .max(120, "User type name must be at most 120 characters."),
  description: z
    .string()
    .trim()
    .max(500, "Description must be at most 500 characters.")
    .optional()
    .default(""),
});

const bulkPermissionUpdateSchema = z.object({
  updates: z
    .array(
      z.object({
        userTypeId: z.number().int().positive(),
        permissionKey: z.string().trim().min(2).max(96),
        isEnabled: z.boolean(),
      })
    )
    .min(1, "At least one permission update is required."),
});

export function slugifyUserTypeCode(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return base || "custom_type";
}

/**
 * Idempotently seeds built-in UserTypes, registers all Permission catalog entries,
 * backfills legacy users missing userTypeId, and ensures every (userType, permission)
 * pair has a persistent row without overwriting existing admin configurations.
 */
export async function ensurePermissionsInitialized(prisma: PrismaClient): Promise<void> {
  // 1. Upsert built-in system user types
  for (const def of SYSTEM_USER_TYPES) {
    await prisma.userType.upsert({
      where: { code: def.code },
      create: {
        code: def.code,
        name: def.name,
        description: def.description,
        baseRole: def.baseRole,
        isSystem: true,
        isSuperAdmin: def.isSuperAdmin,
        isActive: true,
        displayOrder: def.displayOrder,
      },
      update: {
        isSystem: true,
        isSuperAdmin: def.isSuperAdmin,
        displayOrder: def.displayOrder,
      },
    });
  }

  // 2. Upsert all catalog permissions
  for (const def of PERMISSION_CATALOG) {
    await prisma.permission.upsert({
      where: { permissionKey: def.permissionKey },
      create: {
        permissionKey: def.permissionKey,
        module: def.module,
        moduleLabel: def.moduleLabel,
        feature: def.feature,
        description: def.description,
        displayOrder: def.displayOrder,
        isActive: true,
      },
      update: {
        module: def.module,
        moduleLabel: def.moduleLabel,
        feature: def.feature,
        description: def.description,
        displayOrder: def.displayOrder,
        isActive: true,
      },
    });
  }

  // 3. Load all user types and permissions in two queries (no N+1)
  const [userTypes, permissions, existingMappings] = await Promise.all([
    prisma.userType.findMany({ orderBy: [{ displayOrder: "asc" }, { id: "asc" }] }),
    prisma.permission.findMany({ where: { isActive: true } }),
    prisma.userTypePermission.findMany({
      select: { userTypeId: true, permissionId: true, isEnabled: true },
    }),
  ]);

  const existingSet = new Set(
    existingMappings.map((m) => `${m.userTypeId}:${m.permissionId}`)
  );

  const toCreate: Array<{ userTypeId: number; permissionId: number; isEnabled: boolean }> = [];
  const superAdminPermissionIdsToEnable: Array<{ userTypeId: number; permissionId: number }> = [];

  for (const ut of userTypes) {
    const defaultSet =
      ut.isSuperAdmin || ut.code === "super_admin"
        ? new Set(ALL_PERMISSION_KEYS)
        : ut.code === "hod" || ut.code === "professor" || ut.code === "student"
        ? new Set(DEFAULT_SYSTEM_PERMISSIONS[ut.code])
        : new Set<string>(); // Custom user types default to OFF

    for (const perm of permissions) {
      const pairKey = `${ut.id}:${perm.id}`;
      if (!existingSet.has(pairKey)) {
        toCreate.push({
          userTypeId: ut.id,
          permissionId: perm.id,
          isEnabled: defaultSet.has(perm.permissionKey),
        });
      } else if (ut.isSuperAdmin) {
        const existingRow = existingMappings.find(
          (m) => m.userTypeId === ut.id && m.permissionId === perm.id
        );
        if (existingRow && !existingRow.isEnabled) {
          superAdminPermissionIdsToEnable.push({
            userTypeId: ut.id,
            permissionId: perm.id,
          });
        }
      }
    }
  }

  if (toCreate.length > 0) {
    await prisma.userTypePermission.createMany({
      data: toCreate,
      skipDuplicates: true,
    });
  }

  // Guarantee Super Admin never loses permissions even if DB was manually altered
  for (const fix of superAdminPermissionIdsToEnable) {
    await prisma.userTypePermission.update({
      where: {
        userTypeId_permissionId: {
          userTypeId: fix.userTypeId,
          permissionId: fix.permissionId,
        },
      },
      data: { isEnabled: true },
    });
  }

  // 4. Backfill any legacy users missing userTypeId
  const typeByCode = new Map(userTypes.map((ut) => [ut.code, ut.id]));
  for (const roleCode of ["super_admin", "hod", "professor", "student"] as const) {
    const utId = typeByCode.get(roleCode);
    if (utId) {
      await prisma.user.updateMany({
        where: { role: roleCode, userTypeId: null },
        data: { userTypeId: utId },
      });
    }
  }
}

export async function listUserTypes(prisma: PrismaClient) {
  const rows = await prisma.userType.findMany({
    where: { isActive: true },
    orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
  });
  return rows.map((ut) => ({
    id: ut.id,
    code: ut.code,
    name: ut.name,
    description: ut.description,
    baseRole: ut.baseRole,
    isSystem: ut.isSystem,
    isSuperAdmin: ut.isSuperAdmin,
    isActive: ut.isActive,
    displayOrder: ut.displayOrder,
    createdAt: ut.createdAt.toISOString(),
  }));
}

export async function createUserType(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  const parsed = createUserTypeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      "BAD_USER_INPUT",
      parsed.error.issues[0]?.message || "Invalid user type input."
    );
  }
  const cleanName = parsed.data.name.trim();
  const cleanDesc = parsed.data.description.trim();

  // Case-insensitive duplicate name check
  const allTypes = await prisma.userType.findMany({ select: { name: true, code: true } });
  const duplicate = allTypes.find(
    (t) => t.name.trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (duplicate) {
    throw new AppError("CONFLICT", `User type "${cleanName}" already exists.`);
  }

  const baseCode = slugifyUserTypeCode(cleanName);
  const existingCodes = new Set(allTypes.map((t) => t.code));
  let finalCode = baseCode;
  let suffix = 2;
  while (existingCodes.has(finalCode)) {
    finalCode = `${baseCode}_${suffix}`;
    suffix += 1;
  }

  const created = await prisma.$transaction(async (tx) => {
    // SECURITY: Custom user types NEVER get isSuperAdmin=true regardless of display name
    const ut = await tx.userType.create({
      data: {
        code: finalCode,
        name: cleanName,
        description: cleanDesc,
        baseRole: "custom",
        isSystem: false,
        isSuperAdmin: false,
        isActive: true,
        displayOrder: 100,
      },
    });

    const activePerms = await tx.permission.findMany({
      where: { isActive: true },
      select: { id: true },
    });

    if (activePerms.length > 0) {
      await tx.userTypePermission.createMany({
        data: activePerms.map((p) => ({
          userTypeId: ut.id,
          permissionId: p.id,
          isEnabled: false, // Safe deny-by-default for new custom types
        })),
        skipDuplicates: true,
      });
    }

    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "USER_TYPE_CREATED",
      entity: "user_type",
      entityId: ut.id,
      metadata: { code: ut.code, name: ut.name },
    });

    return ut;
  });

  return {
    id: created.id,
    code: created.code,
    name: created.name,
    description: created.description,
    baseRole: created.baseRole,
    isSystem: created.isSystem,
    isSuperAdmin: created.isSuperAdmin,
    isActive: created.isActive,
    displayOrder: created.displayOrder,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function getAccessControlMatrix(prisma: PrismaClient) {
  const [userTypes, permissions, mappings] = await Promise.all([
    prisma.userType.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
    }),
    prisma.permission.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: "asc" }, { id: "asc" }],
    }),
    prisma.userTypePermission.findMany({
      select: {
        userTypeId: true,
        permissionId: true,
        isEnabled: true,
        permission: { select: { permissionKey: true } },
      },
    }),
  ]);

  const mapByPair = new Map<string, boolean>();
  for (const m of mappings) {
    mapByPair.set(`${m.userTypeId}:${m.permission.permissionKey}`, m.isEnabled);
  }

  const entries: Array<{ userTypeId: number; permissionKey: string; isEnabled: boolean }> = [];
  for (const ut of userTypes) {
    for (const p of permissions) {
      const isEnabled = ut.isSuperAdmin
        ? true
        : mapByPair.get(`${ut.id}:${p.permissionKey}`) ?? false;
      entries.push({
        userTypeId: ut.id,
        permissionKey: p.permissionKey,
        isEnabled,
      });
    }
  }

  return {
    userTypes: userTypes.map((ut) => ({
      id: ut.id,
      code: ut.code,
      name: ut.name,
      description: ut.description,
      baseRole: ut.baseRole,
      isSystem: ut.isSystem,
      isSuperAdmin: ut.isSuperAdmin,
      isActive: ut.isActive,
      displayOrder: ut.displayOrder,
      createdAt: ut.createdAt.toISOString(),
    })),
    permissions: permissions.map((p) => ({
      id: p.id,
      permissionKey: p.permissionKey,
      module: p.module,
      moduleLabel: p.moduleLabel,
      feature: p.feature,
      description: p.description,
      displayOrder: p.displayOrder,
      superAdminOnly: SUPER_ADMIN_ONLY_KEYS.has(p.permissionKey),
    })),
    entries,
  };
}

export async function updateAccessControlMatrix(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  const parsed = bulkPermissionUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError(
      "BAD_USER_INPUT",
      parsed.error.issues[0]?.message || "Invalid permission matrix update."
    );
  }

  const updates = parsed.data.updates;

  const [userTypes, permissions] = await Promise.all([
    prisma.userType.findMany({ where: { isActive: true } }),
    prisma.permission.findMany({ where: { isActive: true } }),
  ]);

  const userTypeById = new Map(userTypes.map((ut) => [ut.id, ut]));
  const permissionByKey = new Map(permissions.map((p) => [p.permissionKey, p]));

  // Validate every update before writing
  for (const item of updates) {
    const ut = userTypeById.get(item.userTypeId);
    if (!ut) {
      throw new AppError("NOT_FOUND", `User type ID ${item.userTypeId} not found.`);
    }
    const perm = permissionByKey.get(item.permissionKey);
    if (!perm) {
      throw new AppError("BAD_USER_INPUT", `Unknown permission key: ${item.permissionKey}.`);
    }
    if (ut.isSuperAdmin && !item.isEnabled) {
      throw new AppError(
        "FORBIDDEN",
        "Super Admin permissions cannot be disabled."
      );
    }
    if (!ut.isSuperAdmin && SUPER_ADMIN_ONLY_KEYS.has(item.permissionKey) && item.isEnabled) {
      throw new AppError(
        "FORBIDDEN",
        `Permission "${item.permissionKey}" is restricted exclusively to Super Admin.`
      );
    }
  }

  // Deduplicate updates (last write wins)
  const deduped = new Map<string, { userTypeId: number; permissionId: number; isEnabled: boolean }>();
  for (const item of updates) {
    const ut = userTypeById.get(item.userTypeId)!;
    if (ut.isSuperAdmin) continue; // Super Admin stays ON
    const perm = permissionByKey.get(item.permissionKey)!;
    deduped.set(`${ut.id}:${perm.id}`, {
      userTypeId: ut.id,
      permissionId: perm.id,
      isEnabled: item.isEnabled,
    });
  }

  await prisma.$transaction(async (tx) => {
    for (const entry of deduped.values()) {
      await tx.userTypePermission.upsert({
        where: {
          userTypeId_permissionId: {
            userTypeId: entry.userTypeId,
            permissionId: entry.permissionId,
          },
        },
        create: {
          userTypeId: entry.userTypeId,
          permissionId: entry.permissionId,
          isEnabled: entry.isEnabled,
        },
        update: {
          isEnabled: entry.isEnabled,
        },
      });
    }

    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "ACCESS_CONTROL_UPDATED",
      entity: "user_type_permission",
      entityId: "matrix",
      metadata: { updatedCount: deduped.size },
    });
  });

  return getAccessControlMatrix(prisma);
}
