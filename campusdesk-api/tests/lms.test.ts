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
      toString() {
        return String(this.value);
      }
    },
  },
}));

import { AppError } from "../src/security/errors.js";
import {
  DEFAULT_SYSTEM_PERMISSIONS,
  PERMISSION_CATALOG,
} from "../src/security/permissionCatalog.js";
import type { AuthenticatedUser } from "../src/security/session.js";
import * as courseService from "../src/services/courseService.js";
import * as examService from "../src/services/examService.js";
import * as lmsService from "../src/services/lmsService.js";

function makeUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    id: 1,
    username: "user",
    email: "user@campusdesk.edu",
    role: "student",
    baseRole: "student",
    userTypeId: 4,
    userTypeCode: "student",
    userTypeName: "Student",
    isSuperAdmin: false,
    permissions: [],
    fullName: "Test User",
    departmentId: 1,
    departmentName: "Computer Science",
    departmentCode: "CSE",
    isActive: true,
    rawToken: "tok",
    ...overrides,
  };
}

describe("LMS Academic Hierarchy Scope & RBAC Security", () => {
  it("registers all 6 granular LMS permissions in permissionCatalog without breaking system defaults", () => {
    const keys = new Set(PERMISSION_CATALOG.map((p) => p.permissionKey));
    expect(keys.has("hierarchy.view")).toBe(true);
    expect(keys.has("courses.view_materials")).toBe(true);
    expect(keys.has("courses.manage_materials")).toBe(true);
    expect(keys.has("courses.track_progress")).toBe(true);
    expect(keys.has("courses.review_submissions")).toBe(true);
    expect(keys.has("courses.view_analysis")).toBe(true);

    expect(DEFAULT_SYSTEM_PERMISSIONS.hod).toContain("hierarchy.view");
    expect(DEFAULT_SYSTEM_PERMISSIONS.professor).toContain("courses.manage_materials");
    expect(DEFAULT_SYSTEM_PERMISSIONS.student).toContain("courses.track_progress");
    expect(DEFAULT_SYSTEM_PERMISSIONS.student).not.toContain("courses.manage_materials");
    expect(DEFAULT_SYSTEM_PERMISSIONS.student).not.toContain("hierarchy.view");
  });

  it("enforces custom user types inheriting baseRole scope and never escalating to super_admin", () => {
    const customProf = makeUser({
      id: 42,
      role: "custom",
      baseRole: "professor",
      isSuperAdmin: false,
      permissions: ["hierarchy.view", "courses.view_analysis", "courses.manage_materials"],
    });
    expect(lmsService.getEffectiveHierarchyScope(customProf)).toBe("professor");

    const customStudent = makeUser({
      id: 99,
      role: "custom",
      baseRole: "student",
      isSuperAdmin: false,
      permissions: ["hierarchy.view", "courses.view_analysis"],
    });
    expect(lmsService.getEffectiveHierarchyScope(customStudent)).toBe("student");

    const superAdmin = makeUser({
      id: 1,
      role: "super_admin",
      baseRole: "super_admin",
      isSuperAdmin: true,
    });
    expect(lmsService.getEffectiveHierarchyScope(superAdmin)).toBe("super_admin");
  });

  it("blocks students and professors from Super Admin / HOD hierarchy overview", async () => {
    const prisma = {} as never;
    const student = makeUser({ id: 5, role: "student", baseRole: "student" });
    const professor = makeUser({ id: 3, role: "professor", baseRole: "professor" });

    await expect(lmsService.getAcademicHierarchyOverview(prisma, student)).rejects.toThrow(
      AppError
    );
    await expect(lmsService.getAcademicHierarchyOverview(prisma, professor)).rejects.toThrow(
      AppError
    );
  });

  it("blocks HOD from querying professors in another department", async () => {
    const prisma = {} as never;
    const hodDept1 = makeUser({ id: 2, role: "hod", baseRole: "hod", departmentId: 1 });

    await expect(lmsService.getDepartmentProfessors(prisma, hodDept1, 2)).rejects.toThrow(
      /another department's records/i
    );
  });

  it("blocks a professor from viewing another professor's academic overview", async () => {
    const prisma = {} as never;
    const prof10 = makeUser({ id: 10, role: "professor", baseRole: "professor" });

    await expect(
      lmsService.getProfessorAcademicOverview(prisma, prof10, { professorId: 11 })
    ).rejects.toThrow(/another professor's subjects/i);
  });

  it("blocks a student from inspecting another student's academic analysis", async () => {
    const prisma = {} as never;
    const student5 = makeUser({ id: 5, role: "student", baseRole: "student" });

    await expect(
      lmsService.getStudentAcademicAnalysis(prisma, student5, { studentId: 6 })
    ).rejects.toThrow(/another student's academic records/i);
  });

  it("blocks a professor from accessing or editing another professor's course", async () => {
    const prisma = {
      course: {
        findUnique: vi.fn().mockResolvedValue({
          id: 101,
          professorId: 20,
          departmentId: 1,
          code: "CS301",
          name: "Algorithms",
          professor: { fullName: "Prof B" },
          department: { name: "CSE" },
        }),
      },
    } as never;

    const prof10 = makeUser({ id: 10, role: "professor", baseRole: "professor" });
    await expect(courseService.getCourseDetail(prisma, prof10, 101)).rejects.toThrow(
      /assigned courses/i
    );

    const hodDept2 = makeUser({ id: 2, role: "hod", baseRole: "hod", departmentId: 2 });
    await expect(courseService.getCourseDetail(prisma, hodDept2, 101)).rejects.toThrow(
      /department/i
    );
  });
});

describe("LMS PDF Validation, Page Count & Reading Progress", () => {
  it("validates PDF magic bytes and rejects spoofed non-PDF files", () => {
    const fakeBuffer = Buffer.from("<html><script>alert(1)</script></html>");
    expect(() =>
      lmsService.validatePdfBuffer("evil.pdf", "application/pdf", fakeBuffer, 10)
    ).toThrow(/Only valid PDF/i);

    const validPdf = Buffer.from(
      "%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n2 0 obj << /Type /Page >> endobj\n%%EOF"
    );
    expect(() =>
      lmsService.validatePdfBuffer("notes.pdf", "application/pdf", validPdf, 10)
    ).not.toThrow();
    expect(lmsService.estimatePdfPageCount(validPdf)).toBe(2);
  });

  it("calculates reading progress accurately per unique page viewed (never auto-100%)", async () => {
    const student = makeUser({ id: 50, role: "student", baseRole: "student" });
    const mockTx = {
      courseMaterialPageRead: {
        upsert: vi.fn().mockResolvedValue({}),
        count: vi.fn().mockResolvedValue(1),
      },
      courseMaterial: {
        update: vi.fn().mockResolvedValue({}),
      },
      courseMaterialProgress: {
        upsert: vi.fn().mockImplementation(async ({ create }) => ({
          ...create,
          lastViewedAt: new Date("2026-12-28T12:00:00Z"),
        })),
      },
    };
    const prisma = {
      course: {
        findUnique: vi.fn().mockResolvedValue({
          id: 10,
          professorId: 3,
          departmentId: 1,
        }),
      },
      courseMaterial: {
        findUnique: vi.fn().mockResolvedValue({
          id: 77,
          courseId: 10,
          kind: "pdf",
          totalPages: 10,
          isPublished: true,
          course: { professorId: 3, departmentId: 1 },
        }),
      },
      courseRegistration: {
        findUnique: vi.fn().mockResolvedValue({ id: 1, courseId: 10, studentId: 50 }),
      },
      $transaction: vi.fn().mockImplementation(async (fn) => fn(mockTx)),
    } as never;

    const result = await lmsService.recordMaterialPageProgress(prisma, student, {
      materialId: 77,
      pageNumber: 1,
      totalPages: 10,
    });

    expect(result.pagesReadCount).toBe(1);
    expect(result.totalPages).toBe(10);
    expect(result.progressPercent).toBe(10);
    expect(result.status).toBe("InProgress");
  });
});

describe("LMS Online Q&A Review & Result Publication Gate", () => {
  it("always sets Submitted status on submitExamAttempt (never auto-Evaluated) and blocks publish while unevaluated", async () => {
    const student = makeUser({ id: 50, role: "student", baseRole: "student" });
    const prof = makeUser({ id: 10, role: "professor", baseRole: "professor" });

    const mockTx = {
      examAttempt: {
        findUnique: vi.fn().mockResolvedValue({ id: 500, status: "InProgress" }),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          id: 500,
          status: data.status,
        })),
      },
      examQuestion: {
        findMany: vi.fn().mockResolvedValue([
          { id: 1, questionType: "mcq", correctAnswer: "A", marks: 5 },
        ]),
      },
      examAnswer: {
        upsert: vi.fn().mockResolvedValue({}),
      },
    };

    const submitPrisma = {
      $transaction: vi.fn().mockImplementation(async (fn) => fn(mockTx)),
    } as never;

    const submitted = await examService.submitExamAttempt(submitPrisma, student, 200, [
      { questionId: 1, answerText: "A" },
    ]);
    expect(submitted.attemptStatus).toBe("Submitted");

    const publishPrisma = {
      examination: {
        findUnique: vi.fn().mockResolvedValue({
          id: 200,
          createdBy: 10,
          course: { professorId: 10, departmentId: 1 },
        }),
      },
      examAttempt: {
        count: vi.fn().mockResolvedValue(1),
      },
    } as never;

    await expect(examService.publishExamResults(publishPrisma, prof, 200)).rejects.toThrow(
      /remain unevaluated/i
    );
  });

  it("masks exam scores, correctness, feedback, and correctAnswer from students before publication", async () => {
    const student = makeUser({ id: 50, role: "student", baseRole: "student" });
    const prisma = {
      examination: {
        findUnique: vi.fn().mockResolvedValue({
          id: 200,
          courseId: 10,
          title: "Midterm Q&A",
          description: "",
          instructions: "",
          durationMinutes: 30,
          startAt: new Date("2026-12-20T10:00:00Z"),
          endAt: new Date("2026-12-30T10:00:00Z"),
          isPublished: true,
          resultsPublished: false,
          createdBy: 10,
          course: { code: "CS301", name: "Algorithms", professorId: 10, departmentId: 1 },
          creator: { fullName: "Dr. Alan" },
          questions: [
            {
              id: 1,
              orderIndex: 0,
              questionType: "mcq",
              prompt: "What is O(log n)?",
              optionsJson: ["Binary Search", "Bubble Sort"],
              correctAnswer: "Binary Search",
              marks: 5,
            },
          ],
        }),
      },
      examAssignment: {
        findUnique: vi.fn().mockResolvedValue({ id: 1 }),
      },
      examAttempt: {
        findUnique: vi.fn().mockResolvedValue({
          id: 500,
          examId: 200,
          studentId: 50,
          status: "Submitted",
          startedAt: new Date("2026-12-25T10:00:00Z"),
          submittedAt: new Date("2026-12-25T10:15:00Z"),
          objectiveScore: 5,
          subjectiveScore: 0,
          totalScore: 5,
          maxScore: 5,
          evaluatedAt: null,
          answers: [
            {
              id: 1,
              questionId: 1,
              answerText: "Binary Search",
              isCorrect: true,
              marksAwarded: 5,
              feedback: "Great job",
            },
          ],
        }),
      },
    } as never;

    const detail = await examService.getExamDetail(prisma, student, 200);
    expect(detail.questions[0].correctAnswer).toBeNull();
    expect(detail.myAttempt?.totalScore).toBeNull();
    expect(detail.myAttempt?.objectiveScore).toBeNull();
    expect(detail.myAttempt?.answers[0].isCorrect).toBeNull();
    expect(detail.myAttempt?.answers[0].marksAwarded).toBeNull();
    expect(detail.myAttempt?.answers[0].feedback).toBe("");
  });
});
