import { describe, expect, it, vi } from "vitest";

vi.mock("@prisma/client", () => ({
  Prisma: {
    PrismaClientKnownRequestError: class PrismaClientKnownRequestError extends Error {
      code: string;
      constructor(message: string, opts?: { code?: string }) {
        super(message);
        this.code = opts?.code ?? "";
      }
    },
    Decimal: class Decimal {
      constructor(public value: string | number) {}
      toString() { return String(this.value); }
    },
  },
}));
import { resolvers, type GraphQLContext } from "../src/graphql/resolvers.js";
import { AppError } from "../src/security/errors.js";
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_SYSTEM_PERMISSIONS,
  PERMISSION_CATALOG,
  SUPER_ADMIN_ONLY_KEYS,
} from "../src/security/permissionCatalog.js";
import {
  hasPermission,
  isSuperAdminUser,
  requireAnyPermission,
  requirePermission,
  requireSuperAdmin,
} from "../src/security/permissions.js";
import {
  resolveUserPermissionsAndType,
  type AuthenticatedUser,
} from "../src/security/session.js";
import {
  createUserType,
  getAccessControlMatrix,
  slugifyUserTypeCode,
  updateAccessControlMatrix,
} from "../src/services/accessControlService.js";

function makeAuthUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    id: 10,
    username: "test.user",
    email: "test@campusdesk.edu",
    role: "custom",
    userTypeId: 5,
    userTypeCode: "lab_coordinator",
    userTypeName: "Lab Coordinator",
    isSuperAdmin: false,
    permissions: [],
    fullName: "Test User",
    departmentId: 1,
    departmentName: "CSE",
    departmentCode: "CSE",
    isActive: true,
    rawToken: "tok",
    ...overrides,
  };
}

function createInMemoryAccessControlPrisma() {
  const userTypes = [
    {
      id: 1,
      code: "super_admin",
      name: "Super Admin",
      description: "Full admin",
      baseRole: "super_admin",
      isSystem: true,
      isSuperAdmin: true,
      isActive: true,
      displayOrder: 1,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      id: 2,
      code: "hod",
      name: "HOD",
      description: "Dept head",
      baseRole: "hod",
      isSystem: true,
      isSuperAdmin: false,
      isActive: true,
      displayOrder: 2,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      id: 3,
      code: "professor",
      name: "Professor",
      description: "Faculty",
      baseRole: "professor",
      isSystem: true,
      isSuperAdmin: false,
      isActive: true,
      displayOrder: 3,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      id: 4,
      code: "student",
      name: "Student",
      description: "Learner",
      baseRole: "student",
      isSystem: true,
      isSuperAdmin: false,
      isActive: true,
      displayOrder: 4,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    },
  ];

  const permissions = PERMISSION_CATALOG.map((p, idx) => ({
    id: idx + 1,
    permissionKey: p.permissionKey,
    module: p.module,
    moduleLabel: p.moduleLabel,
    feature: p.feature,
    description: p.description,
    displayOrder: p.displayOrder,
    isActive: true,
  }));

  const mappings = new Map<string, { userTypeId: number; permissionId: number; isEnabled: boolean }>();
  for (const ut of userTypes) {
    const defSet =
      ut.code === "super_admin"
        ? new Set(ALL_PERMISSION_KEYS)
        : new Set(
            DEFAULT_SYSTEM_PERMISSIONS[ut.code as "hod" | "professor" | "student"] ?? []
          );
    for (const p of permissions) {
      mappings.set(`${ut.id}:${p.id}`, {
        userTypeId: ut.id,
        permissionId: p.id,
        isEnabled: defSet.has(p.permissionKey),
      });
    }
  }

  let nextTypeId = 5;
  const auditLogs: unknown[] = [];

  const prismaMock = {
    userType: {
      findMany: vi.fn(async () => [...userTypes]),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: nextTypeId++,
          code: String(data.code),
          name: String(data.name),
          description: String(data.description ?? ""),
          baseRole: String(data.baseRole ?? "custom"),
          isSystem: Boolean(data.isSystem),
          isSuperAdmin: Boolean(data.isSuperAdmin),
          isActive: Boolean(data.isActive ?? true),
          displayOrder: Number(data.displayOrder ?? 100),
          createdAt: new Date(),
        };
        userTypes.push(row);
        return row;
      }),
    },
    permission: {
      findMany: vi.fn(async () => [...permissions]),
    },
    userTypePermission: {
      findMany: vi.fn(async () =>
        Array.from(mappings.values()).map((m) => ({
          ...m,
          permission: {
            permissionKey: permissions.find((p) => p.id === m.permissionId)!.permissionKey,
          },
        }))
      ),
      createMany: vi.fn(async ({ data }: { data: Array<{ userTypeId: number; permissionId: number; isEnabled: boolean }> }) => {
        for (const item of data) {
          const k = `${item.userTypeId}:${item.permissionId}`;
          if (!mappings.has(k)) {
            mappings.set(k, { ...item });
          }
        }
        return { count: data.length };
      }),
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { userTypeId_permissionId: { userTypeId: number; permissionId: number } };
          create: { userTypeId: number; permissionId: number; isEnabled: boolean };
          update: { isEnabled: boolean };
        }) => {
          const { userTypeId, permissionId } = where.userTypeId_permissionId;
          const k = `${userTypeId}:${permissionId}`;
          const existing = mappings.get(k);
          const next = existing
            ? { ...existing, isEnabled: update.isEnabled }
            : { ...create };
          mappings.set(k, next);
          return next;
        }
      ),
    },
    auditLog: {
      create: vi.fn(async ({ data }: { data: unknown }) => {
        auditLogs.push(data);
        return { id: auditLogs.length };
      }),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock)),
  };

  return { prismaMock, userTypes, permissions, mappings, auditLogs };
}

describe("Super Admin Access Control — Backend Security & Service Logic", () => {
  it("includes the base role in legacy user permission resolution", () => {
    const resolved = resolveUserPermissionsAndType({
      role: "custom" as never,
      userTypeId: null,
    });

    expect(resolved.baseRole).toBe("custom");
    expect(resolved.permissions).toEqual([]);
  });

  it("maps oversized payload errors to HTTP 413", () => {
    expect(
      new AppError("PAYLOAD_TOO_LARGE", "File exceeds the upload limit.").httpStatus
    ).toBe(413);
  });

  it("registers unique permission keys across all CampusDesk modules", () => {
    const keys = PERMISSION_CATALOG.map((p) => p.permissionKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBeGreaterThanOrEqual(35);
    expect(SUPER_ADMIN_ONLY_KEYS.has("access_control.manage")).toBe(true);
    expect(SUPER_ADMIN_ONLY_KEYS.has("users.manage_types")).toBe(true);
  });

  it("enforces deny-by-default and blocks unconfigured or unknown permissions", () => {
    const customUser = makeAuthUser({ permissions: ["courses.view"] });
    expect(hasPermission(customUser, "courses.view")).toBe(true);
    expect(hasPermission(customUser, "courses.create")).toBe(false);
    expect(hasPermission(customUser, "nonexistent.permission")).toBe(false);
    expect(() => requirePermission(customUser, "courses.create")).toThrow(AppError);
    expect(() => requirePermission(null, "courses.view")).toThrow(/Authentication required/);
  });

  it("never grants Super Admin privileges to a custom user type named 'Administrator'", () => {
    const resolved = resolveUserPermissionsAndType({
      role: "custom" as never,
      userTypeId: 99,
      userType: {
        id: 99,
        code: "administrator",
        name: "Administrator",
        isSuperAdmin: false,
        permissions: [
          {
            isEnabled: true,
            permission: { permissionKey: "library.view", isActive: true },
          },
        ],
      },
    });

    expect(resolved.isSuperAdmin).toBe(false);
    expect(resolved.permissions).toEqual(["library.view"]);

    const fakeAdmin = makeAuthUser({
      userTypeName: "Administrator",
      userTypeCode: "administrator",
      isSuperAdmin: false,
      role: "custom" as never,
      permissions: resolved.permissions,
    });
    expect(isSuperAdminUser(fakeAdmin)).toBe(false);
    expect(() => requireSuperAdmin(fakeAdmin)).toThrow(/Only Super Admin/);
  });

  it("creates custom user types with deny-by-default permissions and prevents duplicate names", async () => {
    const { prismaMock } = createInMemoryAccessControlPrisma();
    const superAdmin = makeAuthUser({
      id: 1,
      role: "super_admin" as never,
      isSuperAdmin: true,
      permissions: [...ALL_PERMISSION_KEYS],
    });

    const created = await createUserType(prismaMock as never, superAdmin, {
      name: "Lab Coordinator",
      description: "Manages departmental lab sessions",
    });

    expect(created.code).toBe("lab_coordinator");
    expect(created.isSuperAdmin).toBe(false);
    expect(created.baseRole).toBe("custom");
    expect(slugifyUserTypeCode("  Exam Invigilator #1! ")).toBe("exam_invigilator_1");

    // Verify all permissions for new custom type default to OFF in matrix
    const matrix = await getAccessControlMatrix(prismaMock as never);
    const labEntries = matrix.entries.filter((e) => e.userTypeId === created.id);
    expect(labEntries.length).toBe(PERMISSION_CATALOG.length);
    expect(labEntries.every((e) => e.isEnabled === false)).toBe(true);

    // Duplicate name (case-insensitive) must be rejected
    await expect(
      createUserType(prismaMock as never, superAdmin, { name: "lab coordinator" })
    ).rejects.toThrow(/already exists/i);
  });

  it("persists bulk matrix updates while protecting Super Admin and superAdminOnly keys", async () => {
    const { prismaMock } = createInMemoryAccessControlPrisma();
    const superAdmin = makeAuthUser({
      id: 1,
      role: "super_admin" as never,
      isSuperAdmin: true,
      permissions: [...ALL_PERMISSION_KEYS],
    });

    const customType = await createUserType(prismaMock as never, superAdmin, {
      name: "Librarian",
    });

    // Enable library.view and library.upload for Librarian in one bulk update
    const updated = await updateAccessControlMatrix(prismaMock as never, superAdmin, {
      updates: [
        { userTypeId: customType.id, permissionKey: "library.view", isEnabled: true },
        { userTypeId: customType.id, permissionKey: "library.upload", isEnabled: true },
        { userTypeId: 2, permissionKey: "users.delete", isEnabled: false }, // Disable HOD delete
      ],
    });

    const libView = updated.entries.find(
      (e) => e.userTypeId === customType.id && e.permissionKey === "library.view"
    );
    const libDelete = updated.entries.find(
      (e) => e.userTypeId === customType.id && e.permissionKey === "library.delete"
    );
    const hodDelete = updated.entries.find(
      (e) => e.userTypeId === 2 && e.permissionKey === "users.delete"
    );

    expect(libView?.isEnabled).toBe(true);
    expect(libDelete?.isEnabled).toBe(false);
    expect(hodDelete?.isEnabled).toBe(false);

    // Attempt to disable a Super Admin permission must fail
    await expect(
      updateAccessControlMatrix(prismaMock as never, superAdmin, {
        updates: [{ userTypeId: 1, permissionKey: "users.delete", isEnabled: false }],
      })
    ).rejects.toThrow(/Super Admin permissions cannot be disabled/i);

    // Attempt to grant access_control.manage to HOD must fail
    await expect(
      updateAccessControlMatrix(prismaMock as never, superAdmin, {
        updates: [{ userTypeId: 2, permissionKey: "access_control.manage", isEnabled: true }],
      })
    ).rejects.toThrow(/restricted exclusively to Super Admin/i);
  });

  it("rejects unauthorized GraphQL operations directly at resolver layer", () => {
    const { prismaMock } = createInMemoryAccessControlPrisma();
    const hodCtx = {
      prisma: prismaMock,
      user: makeAuthUser({
        id: 2,
        role: "hod" as never,
        isSuperAdmin: false,
        permissions: ["dashboard.view", "users.view", "courses.view"],
      }),
    } as unknown as GraphQLContext;

    // Non-Super-Admin cannot read or update access control matrix or create user types
    expect(() => resolvers.Query.accessControlMatrix({}, {}, hodCtx)).toThrow(
      /Only Super Admin/
    );
    expect(() =>
      resolvers.Mutation.updateAccessControlMatrix({}, { input: { updates: [] } }, hodCtx)
    ).toThrow(/Only Super Admin/);
    expect(() =>
      resolvers.Mutation.createUserType({}, { input: { name: "Hacker" } }, hodCtx)
    ).toThrow(/Only Super Admin/);

    // HOD missing `users.delete` and `courses.create` is blocked at resolver layer
    expect(() => resolvers.Mutation.deleteUser({}, { id: 99 }, hodCtx)).toThrow(
      /Missing required permission: users\.delete/
    );
    expect(() =>
      resolvers.Mutation.createCourse({}, { input: {} }, hodCtx)
    ).toThrow(/Missing required permission: courses\.create/);

    // requireAnyPermission allows if at least one matches
    expect(requireAnyPermission(hodCtx.user, "users.delete", "users.view").id).toBe(2);
  });
});
