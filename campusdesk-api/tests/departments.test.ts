import { describe, expect, it, vi } from "vitest";

vi.mock("@prisma/client", () => ({
  Prisma: {
    PrismaClientKnownRequestError: class PrismaClientKnownRequestError extends Error {
      code: string;
      meta?: Record<string, unknown>;
      constructor(message: string, opts?: { code?: string; meta?: Record<string, unknown> }) {
        super(message);
        this.code = opts?.code ?? "";
        this.meta = opts?.meta;
      }
    },
    Decimal: class Decimal {
      constructor(public value: string | number) {}
      toString() {
        return String(this.value);
      }
    },
  },
}));

import { resolvers, type GraphQLContext } from "../src/graphql/resolvers.js";
import { AppError } from "../src/security/errors.js";
import type { AuthenticatedUser } from "../src/security/session.js";
import {
  createDepartment,
  deleteDepartment,
  listDepartments,
  updateDepartment,
} from "../src/services/departmentService.js";

function makeAuthUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    id: 1,
    username: "super.admin",
    email: "super.admin@campusdesk.edu",
    role: "super_admin",
    baseRole: "super_admin",
    userTypeId: 1,
    userTypeCode: "super_admin",
    userTypeName: "Super Admin",
    isSuperAdmin: true,
    permissions: ["access_control.manage", "courses.view", "users.view"],
    fullName: "System Super Admin",
    departmentId: null,
    departmentName: null,
    departmentCode: null,
    isActive: true,
    rawToken: "tok",
    ...overrides,
  };
}

interface InMemoryDept {
  id: number;
  code: string;
  name: string;
  createdAt: Date;
  _count: {
    users: number;
    courses: number;
    libraryBooks: number;
  };
}

function createInMemoryDepartmentPrisma() {
  const departments: InMemoryDept[] = [
    {
      id: 1,
      code: "CS",
      name: "Computer Science",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      _count: { users: 4, courses: 2, libraryBooks: 1 },
    },
    {
      id: 2,
      code: "MATH",
      name: "Mathematics",
      createdAt: new Date("2026-01-02T00:00:00.000Z"),
      _count: { users: 0, courses: 0, libraryBooks: 0 },
    },
  ];
  const auditLogs: Array<Record<string, unknown>> = [];
  let nextId = 3;

  const prisma = {
    department: {
      findMany: async () =>
        [...departments].sort((a, b) => a.name.localeCompare(b.name)),
      findUnique: async ({ where }: { where: { id: number } }) =>
        departments.find((d) => d.id === where.id) ?? null,
      findFirst: async ({
        where,
      }: {
        where: {
          id?: { not: number };
          OR?: Array<{ code?: string; name?: string }>;
        };
      }) => {
        return (
          departments.find((d) => {
            if (where.id?.not !== undefined && d.id === where.id.not) {
              return false;
            }
            if (where.OR) {
              return where.OR.some(
                (cond) =>
                  (cond.code !== undefined &&
                    d.code.toUpperCase() === cond.code.toUpperCase()) ||
                  (cond.name !== undefined &&
                    d.name.toLowerCase() === cond.name.toLowerCase())
              );
            }
            return false;
          }) ?? null
        );
      },
      create: async ({ data }: { data: { code: string; name: string } }) => {
        const created: InMemoryDept = {
          id: nextId++,
          code: data.code,
          name: data.name,
          createdAt: new Date("2026-02-01T00:00:00.000Z"),
          _count: { users: 0, courses: 0, libraryBooks: 0 },
        };
        departments.push(created);
        return created;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: number };
        data: { code: string; name: string };
      }) => {
        const dept = departments.find((d) => d.id === where.id);
        if (!dept) throw new Error("Not found");
        dept.code = data.code;
        dept.name = data.name;
        return dept;
      },
      delete: async ({ where }: { where: { id: number } }) => {
        const idx = departments.findIndex((d) => d.id === where.id);
        if (idx === -1) throw new Error("Not found");
        const [removed] = departments.splice(idx, 1);
        return removed;
      },
    },
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        auditLogs.push(data);
        return data;
      },
    },
  };

  return { prisma: prisma as unknown as GraphQLContext["prisma"], departments, auditLogs };
}

describe("Department CRUD service & Super Admin resolver guards", () => {
  it("lists departments with linked record counts", async () => {
    const { prisma } = createInMemoryDepartmentPrisma();
    const list = await listDepartments(prisma);

    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      id: 1,
      code: "CS",
      name: "Computer Science",
      userCount: 4,
      courseCount: 2,
      libraryBookCount: 1,
    });
  });

  it("creates, updates, and deletes a department with audit logging", async () => {
    const { prisma, auditLogs } = createInMemoryDepartmentPrisma();
    const superAdmin = makeAuthUser();

    const created = await createDepartment(prisma, superAdmin, {
      code: "ai-ds",
      name: "Artificial Intelligence & Data Science",
    });
    expect(created.code).toBe("AI-DS");
    expect(created.name).toBe("Artificial Intelligence & Data Science");
    expect(created.userCount).toBe(0);

    const updated = await updateDepartment(prisma, superAdmin, created.id, {
      code: "aids",
      name: "AI & Data Science",
    });
    expect(updated.code).toBe("AIDS");
    expect(updated.name).toBe("AI & Data Science");

    const deleted = await deleteDepartment(prisma, superAdmin, created.id);
    expect(deleted).toEqual({ deleted: true, id: created.id });

    expect(auditLogs.map((a) => a.action)).toEqual([
      "department.create",
      "department.update",
      "department.delete",
    ]);
  });

  it("rejects duplicate department code or name with CONFLICT", async () => {
    const { prisma } = createInMemoryDepartmentPrisma();
    const superAdmin = makeAuthUser();

    await expect(
      createDepartment(prisma, superAdmin, { code: "cs", name: "Cyber Security" })
    ).rejects.toMatchObject({ code: "CONFLICT" });

    await expect(
      createDepartment(prisma, superAdmin, { code: "COMP", name: "Computer Science" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("blocks deleting a department that still has linked users/courses/library books", async () => {
    const { prisma } = createInMemoryDepartmentPrisma();
    const superAdmin = makeAuthUser();

    await expect(deleteDepartment(prisma, superAdmin, 1)).rejects.toThrow(AppError);
    await expect(deleteDepartment(prisma, superAdmin, 1)).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("enforces Super Admin only on GraphQL department write mutations", async () => {
    const { prisma } = createInMemoryDepartmentPrisma();
    const hodCtx = {
      prisma,
      user: makeAuthUser({
        id: 2,
        role: "hod",
        baseRole: "hod",
        userTypeCode: "hod",
        isSuperAdmin: false,
      }),
    } as unknown as GraphQLContext;

    expect(() =>
      resolvers.Mutation.createDepartment(
        null,
        { input: { code: "PHY", name: "Physics" } },
        hodCtx
      )
    ).toThrow(/Super Admin/i);

    expect(() =>
      resolvers.Mutation.updateDepartment(
        null,
        { id: 2, input: { name: "Applied Mathematics" } },
        hodCtx
      )
    ).toThrow(/Super Admin/i);

    expect(() =>
      resolvers.Mutation.deleteDepartment(null, { id: 2 }, hodCtx)
    ).toThrow(/Super Admin/i);

    const superAdminCtx = {
      prisma,
      user: makeAuthUser(),
    } as unknown as GraphQLContext;

    const created = await resolvers.Mutation.createDepartment(
      null,
      { input: { code: "phy", name: "Physics" } },
      superAdminCtx
    );
    expect(created.code).toBe("PHY");
  });
});
