import fs from "node:fs/promises";
import path from "node:path";
import { Prisma, type MaterialKind, type PrismaClient, type SubmissionStatus } from "@prisma/client";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../security/errors.js";
import { isSuperAdminUser } from "../security/permissions.js";
import type { AuthenticatedUser } from "../security/session.js";
import {
  deleteAttachmentsForRecord,
  findAttachmentByRecord,
  generateAttachmentStorageKey,
  replaceAttachmentForRecord,
  validateAttachmentFile,
} from "./attachmentService.js";
import { recordAuditLog } from "./auditService.js";
import {
  getEffectiveUploadLimitMb,
  resolveCourseMaterialUploadLimitKey,
} from "./uploadLimitService.js";

export type EffectiveHierarchyScope = "super_admin" | "hod" | "professor" | "student";

/**
 * Resolves the authoritative data-visibility scope for any user.
 * Custom user types strictly inherit their configured `baseRole` scope and can
 * NEVER bypass hierarchy boundaries even if extra permissions are toggled on.
 */
export function getEffectiveHierarchyScope(user: AuthenticatedUser): EffectiveHierarchyScope {
  if (isSuperAdminUser(user)) return "super_admin";
  const base = user.baseRole || user.role;
  if (base === "hod") return "hod";
  if (base === "professor") return "professor";
  return "student";
}

const SAFE_STORED_FILE_RE = /^[a-z0-9_-]+-[a-f0-9]+\.(pdf|jpg|png|webp)$/;

function detectMaterialFileType(
  originalName: string,
  mimeType: string,
  buffer: Buffer
): { ext: "pdf" | "jpg" | "png" | "webp"; mime: string; kind: "pdf" | "image" } {
  const lowerName = path.basename(originalName || "").toLowerCase();
  const lowerMime = (mimeType || "").toLowerCase();

  const isPdfMagic =
    buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  const isJpegMagic =
    buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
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
  const isWebpMagic =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP";

  if (
    isPdfMagic &&
    lowerName.endsWith(".pdf") &&
    (!lowerMime || lowerMime === "application/pdf" || lowerMime === "application/octet-stream")
  ) {
    return { ext: "pdf", mime: "application/pdf", kind: "pdf" };
  }
  if (
    isJpegMagic &&
    (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) &&
    (!lowerMime || lowerMime === "image/jpeg" || lowerMime === "image/jpg")
  ) {
    return { ext: "jpg", mime: "image/jpeg", kind: "image" };
  }
  if (
    isPngMagic &&
    lowerName.endsWith(".png") &&
    (!lowerMime || lowerMime === "image/png")
  ) {
    return { ext: "png", mime: "image/png", kind: "image" };
  }
  if (
    isWebpMagic &&
    lowerName.endsWith(".webp") &&
    (!lowerMime || lowerMime === "image/webp")
  ) {
    return { ext: "webp", mime: "image/webp", kind: "image" };
  }

  throw new AppError(
    "BAD_USER_INPUT",
    "Invalid file format. Allowed formats: PDF, JPG, JPEG, PNG, and WEBP with matching file content."
  );
}

export function validatePdfBuffer(
  originalName: string,
  mimeType: string,
  buffer: Buffer,
  maxMb: number
): void {
  if (!buffer || buffer.length === 0) {
    throw new AppError("BAD_USER_INPUT", "Uploaded PDF file is empty.");
  }
  if (buffer.length > maxMb * 1024 * 1024) {
    throw new AppError("PAYLOAD_TOO_LARGE", `PDF exceeds maximum size of ${maxMb} MB.`);
  }
  const lowerName = path.basename(originalName || "").toLowerCase();
  const lowerMime = (mimeType || "").toLowerCase();
  const isPdfMagic =
    buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";

  if (
    !lowerName.endsWith(".pdf") ||
    !isPdfMagic ||
    (lowerMime && lowerMime !== "application/pdf" && lowerMime !== "application/octet-stream")
  ) {
    throw new AppError("BAD_USER_INPUT", "Only valid PDF files are accepted.");
  }
}

/**
 * Estimates PDF page count from raw PDF bytes (counts `/Type /Page` leaf objects).
 * Falls back cleanly to 1 if compressed object streams hide page markers; the
 * in-app PDF.js viewer can also supply the exact parsed page count when opened.
 */
export function estimatePdfPageCount(buffer: Buffer): number {
  try {
    const latin = buffer.toString("latin1");
    const matches = latin.match(/\/Type\s*\/Page\b(?!s)/g);
    if (matches && matches.length > 0) {
      return Math.min(2000, matches.length);
    }
  } catch {
    // ignore
  }
  return 1;
}

function safeResolveUnderDir(baseDir: string, storedPath: string): string {
  const cleanName = path.basename(storedPath || "");
  if (!SAFE_STORED_FILE_RE.test(cleanName)) {
    throw new AppError("NOT_FOUND", "Requested file identifier is invalid.");
  }
  const root = path.resolve(baseDir);
  const full = path.resolve(root, cleanName);
  if (!full.startsWith(root + path.sep)) {
    throw new AppError("FORBIDDEN", "Invalid storage path.");
  }
  return full;
}

async function safeUnlink(baseDir: string, storedPath?: string | null): Promise<void> {
  if (!storedPath) return;
  try {
    const full = safeResolveUnderDir(baseDir, storedPath);
    await fs.unlink(full);
  } catch {
    // Best-effort cleanup
  }
}

async function assertCourseAccess(
  prisma: PrismaClient,
  user: AuthenticatedUser,
  courseId: number,
  mode: "read" | "manage"
) {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      professor: { select: { id: true, fullName: true } },
      department: { select: { id: true, code: true, name: true } },
    },
  });
  if (!course) {
    throw new AppError("NOT_FOUND", "Course not found.");
  }

  const scope = getEffectiveHierarchyScope(user);
  if (scope === "super_admin") {
    return course;
  }
  if (scope === "hod") {
    if (!user.departmentId || course.departmentId !== user.departmentId) {
      throw new AppError("FORBIDDEN", "HOD can only access courses within their own department.");
    }
    return course;
  }
  if (scope === "professor") {
    if (course.professorId !== user.id) {
      throw new AppError("FORBIDDEN", "Professors can only access their own assigned subjects.");
    }
    return course;
  }

  // Student
  if (mode === "manage") {
    throw new AppError("FORBIDDEN", "Students cannot manage course materials or assignments.");
  }
  const reg = await prisma.courseRegistration.findUnique({
    where: { courseId_studentId: { courseId, studentId: user.id } },
  });
  if (!reg) {
    throw new AppError("FORBIDDEN", "You must be registered in this course to access its resources.");
  }
  return course;
}

/* ==========================================================================
   1. Academic Hierarchy Explorer (Super Admin & HOD Department-Scoped)
   ========================================================================== */

export async function getAcademicHierarchyOverview(
  prisma: PrismaClient,
  user: AuthenticatedUser
) {
  const scope = getEffectiveHierarchyScope(user);
  if (scope !== "super_admin" && scope !== "hod") {
    throw new AppError(
      "FORBIDDEN",
      "Only Super Admin and HOD can access the academic hierarchy overview."
    );
  }
  if (scope === "hod" && !user.departmentId) {
    throw new AppError("FORBIDDEN", "Your HOD account is not assigned to a department.");
  }

  const deptWhere = scope === "hod" ? { id: user.departmentId! } : undefined;
  const userDeptFilter = scope === "hod" ? { departmentId: user.departmentId! } : undefined;

  const [departments, hodUsers, professors, courses, studentRegistrations, totalStudentsCount] =
    await Promise.all([
      prisma.department.findMany({
        where: deptWhere,
        orderBy: { name: "asc" },
        select: { id: true, code: true, name: true },
      }),
      prisma.user.findMany({
        where: { role: "hod", isActive: true, ...userDeptFilter },
        orderBy: { fullName: "asc" },
        select: {
          id: true,
          fullName: true,
          email: true,
          username: true,
          departmentId: true,
          department: { select: { id: true, code: true, name: true } },
        },
      }),
      prisma.user.findMany({
        where: { role: "professor", isActive: true, ...userDeptFilter },
        select: { id: true, departmentId: true },
      }),
      prisma.course.findMany({
        where: scope === "hod" ? { departmentId: user.departmentId! } : undefined,
        select: { id: true, departmentId: true, professorId: true },
      }),
      prisma.courseRegistration.findMany({
        where:
          scope === "hod"
            ? { course: { departmentId: user.departmentId! } }
            : undefined,
        select: { studentId: true, course: { select: { departmentId: true } } },
      }),
      prisma.user.count({
        where: { role: "student", isActive: true, ...userDeptFilter },
      }),
    ]);

  const profCountByDept = new Map<number, number>();
  for (const p of professors) {
    if (p.departmentId) {
      profCountByDept.set(p.departmentId, (profCountByDept.get(p.departmentId) ?? 0) + 1);
    }
  }

  const courseCountByDept = new Map<number, number>();
  for (const c of courses) {
    if (c.departmentId) {
      courseCountByDept.set(c.departmentId, (courseCountByDept.get(c.departmentId) ?? 0) + 1);
    }
  }

  const uniqueStudentsByDept = new Map<number, Set<number>>();
  for (const reg of studentRegistrations) {
    const dId = reg.course.departmentId;
    if (!dId) continue;
    if (!uniqueStudentsByDept.has(dId)) uniqueStudentsByDept.set(dId, new Set());
    uniqueStudentsByDept.get(dId)!.add(reg.studentId);
  }

  const hods = hodUsers.map((h) => {
    const dId = h.departmentId ?? 0;
    return {
      hodId: h.id,
      hodName: h.fullName,
      hodEmail: h.email,
      hodUsername: h.username,
      photoUrl: "",
      departmentId: h.departmentId,
      departmentName: h.department?.name ?? "Unassigned Department",
      departmentCode: h.department?.code ?? "N/A",
      professorCount: dId ? profCountByDept.get(dId) ?? 0 : 0,
      courseCount: dId ? courseCountByDept.get(dId) ?? 0 : 0,
      studentCount: dId ? uniqueStudentsByDept.get(dId)?.size ?? 0 : 0,
    };
  });

  return {
    scope,
    kpis: {
      totalHods: hodUsers.length,
      totalDepartments: departments.length,
      totalProfessors: professors.length,
      totalCourses: courses.length,
      totalStudents: totalStudentsCount,
    },
    hods,
  };
}

export async function getDepartmentProfessors(
  prisma: PrismaClient,
  user: AuthenticatedUser,
  requestedDepartmentId?: number | null
) {
  const scope = getEffectiveHierarchyScope(user);
  if (scope !== "super_admin" && scope !== "hod") {
    throw new AppError("FORBIDDEN", "Only Super Admin and HOD can view department professors.");
  }

  let departmentId: number;
  if (scope === "hod") {
    if (!user.departmentId) {
      throw new AppError("FORBIDDEN", "Your HOD account is not assigned to a department.");
    }
    if (requestedDepartmentId && requestedDepartmentId !== user.departmentId) {
      throw new AppError("FORBIDDEN", "HOD cannot access another department's records.");
    }
    departmentId = user.departmentId;
  } else {
    if (!requestedDepartmentId || requestedDepartmentId <= 0) {
      throw new AppError("BAD_USER_INPUT", "A valid departmentId is required.");
    }
    departmentId = requestedDepartmentId;
  }

  const [department, hodUser, professors] = await Promise.all([
    prisma.department.findUnique({
      where: { id: departmentId },
      select: { id: true, code: true, name: true },
    }),
    prisma.user.findFirst({
      where: { role: "hod", departmentId, isActive: true },
      select: { id: true, fullName: true, email: true },
    }),
    prisma.user.findMany({
      where: { role: "professor", departmentId, isActive: true },
      orderBy: { fullName: "asc" },
      include: {
        professorProfile: {
          select: { professorCode: true, designation: true, photoUrl: true },
        },
        taughtCourses: {
          include: {
            registrations: { select: { studentId: true } },
            _count: {
              select: {
                materials: true,
                activities: true,
                examinations: true,
              },
            },
          },
        },
      },
    }),
  ]);

  if (!department) {
    throw new AppError("NOT_FOUND", "Department not found.");
  }

  return {
    department,
    hodName: hodUser?.fullName ?? null,
    hodEmail: hodUser?.email ?? null,
    professors: professors.map((p) => {
      const uniqueStudents = new Set<number>();
      let materialCount = 0;
      let assignmentCount = 0;
      let examCount = 0;

      for (const c of p.taughtCourses) {
        for (const r of c.registrations) uniqueStudents.add(r.studentId);
        materialCount += c._count.materials;
        assignmentCount += c._count.activities;
        examCount += c._count.examinations;
      }

      return {
        professorId: p.id,
        fullName: p.fullName,
        email: p.email,
        professorCode: p.professorProfile?.professorCode ?? `PROF-${p.id}`,
        designation: p.professorProfile?.designation || "Faculty",
        photoUrl: p.professorProfile?.photoUrl ?? "",
        departmentId: department.id,
        departmentName: department.name,
        subjectCount: p.taughtCourses.length,
        subjectCodes: p.taughtCourses.map((c) => c.code),
        enrolledStudentCount: uniqueStudents.size,
        materialCount,
        assignmentCount,
        examCount,
      };
    }),
  };
}

export async function getProfessorAcademicOverview(
  prisma: PrismaClient,
  user: AuthenticatedUser,
  params: {
    professorId?: number | null;
    courseId?: number | null;
    search?: string | null;
    page?: number | null;
    pageSize?: number | null;
  }
) {
  const scope = getEffectiveHierarchyScope(user);
  if (scope === "student") {
    throw new AppError("FORBIDDEN", "Students cannot access professor academic analytics.");
  }

  let targetProfessorId: number;
  if (scope === "professor") {
    if (params.professorId && params.professorId !== user.id) {
      throw new AppError(
        "FORBIDDEN",
        "Professors cannot access another professor's subjects or student analytics."
      );
    }
    targetProfessorId = user.id;
  } else {
    if (!params.professorId || params.professorId <= 0) {
      throw new AppError("BAD_USER_INPUT", "A valid professorId is required.");
    }
    targetProfessorId = params.professorId;
  }

  const professor = await prisma.user.findUnique({
    where: { id: targetProfessorId },
    include: {
      department: { select: { id: true, code: true, name: true } },
      professorProfile: {
        select: { professorCode: true, designation: true, photoUrl: true },
      },
    },
  });

  if (!professor || professor.role !== "professor") {
    throw new AppError("NOT_FOUND", "Professor not found.");
  }

  if (scope === "hod") {
    if (!user.departmentId || professor.departmentId !== user.departmentId) {
      throw new AppError("FORBIDDEN", "HOD cannot access professors outside their department.");
    }
  }

  const courses = await prisma.course.findMany({
    where: { professorId: targetProfessorId },
    orderBy: { code: "asc" },
    include: {
      department: { select: { id: true, name: true } },
      materials: { where: { isPublished: true }, select: { id: true, kind: true, totalPages: true } },
      activities: { where: { isPublished: true }, select: { id: true } },
      examinations: { where: { isPublished: true }, select: { id: true } },
      registrations: {
        include: {
          student: {
            include: {
              department: { select: { name: true } },
              studentProfile: {
                select: {
                  studentCode: true,
                  program: true,
                  academicYear: true,
                  photoUrl: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (params.courseId) {
    const owned = courses.some((c) => c.id === params.courseId);
    if (!owned) {
      throw new AppError("FORBIDDEN", "Selected course does not belong to this professor.");
    }
  }

  const filteredCourses = params.courseId
    ? courses.filter((c) => c.id === params.courseId)
    : courses;

  const allMaterialIds = filteredCourses.flatMap((c) => c.materials.map((m) => m.id));
  const allActivityIds = filteredCourses.flatMap((c) => c.activities.map((a) => a.id));
  const allExamIds = filteredCourses.flatMap((c) => c.examinations.map((e) => e.id));

  const uniqueStudentIds = new Set<number>();
  for (const c of courses) {
    for (const r of c.registrations) uniqueStudentIds.add(r.studentId);
  }
  const filteredStudentIds = Array.from(
    new Set(filteredCourses.flatMap((c) => c.registrations.map((r) => r.studentId)))
  );

  const [materialProgressRows, submissionRows, examAttemptRows] = await Promise.all([
    allMaterialIds.length > 0 && filteredStudentIds.length > 0
      ? prisma.courseMaterialProgress.findMany({
          where: {
            materialId: { in: allMaterialIds },
            studentId: { in: filteredStudentIds },
          },
          select: { materialId: true, studentId: true, progressPercent: true },
        })
      : Promise.resolve([]),
    allActivityIds.length > 0 && filteredStudentIds.length > 0
      ? prisma.activitySubmission.findMany({
          where: {
            activityId: { in: allActivityIds },
            studentId: { in: filteredStudentIds },
          },
          select: { activityId: true, studentId: true, status: true },
        })
      : Promise.resolve([]),
    allExamIds.length > 0 && filteredStudentIds.length > 0
      ? prisma.examAttempt.findMany({
          where: {
            examId: { in: allExamIds },
            studentId: { in: filteredStudentIds },
          },
          select: { examId: true, studentId: true, status: true },
        })
      : Promise.resolve([]),
  ]);

  const progressMap = new Map<string, number>();
  for (const row of materialProgressRows) {
    progressMap.set(`${row.studentId}:${row.materialId}`, row.progressPercent);
  }
  const submissionSet = new Set(submissionRows.map((s) => `${s.studentId}:${s.activityId}`));
  const examSubmittedSet = new Set(
    examAttemptRows
      .filter((a) => a.status === "Submitted" || a.status === "Evaluated")
      .map((a) => `${a.studentId}:${a.examId}`)
  );

  // Build subject summaries
  const subjects = courses.map((c) => {
    const enrolledIds = c.registrations.map((r) => r.studentId);
    const totalExpectedSubs = c.activities.length * enrolledIds.length;
    let completedSubs = 0;
    for (const sid of enrolledIds) {
      for (const act of c.activities) {
        if (submissionSet.has(`${sid}:${act.id}`)) completedSubs += 1;
      }
    }
    const assignmentCompletionPercent =
      totalExpectedSubs > 0 ? Math.round((completedSubs / totalExpectedSubs) * 100) : 0;

    return {
      courseId: c.id,
      code: c.code,
      name: c.name,
      academicYear: c.academicYear,
      enrolledCount: enrolledIds.length,
      materialCount: c.materials.length,
      assignmentCount: c.activities.length,
      examCount: c.examinations.length,
      assignmentCompletionPercent,
    };
  });

  // Build student rows (one row per student-course enrollment within filteredCourses)
  const searchTerm = (params.search || "").trim().toLowerCase();
  const allRows = [];

  for (const c of filteredCourses) {
    for (const reg of c.registrations) {
      const stu = reg.student;
      const stuCode = stu.studentProfile?.studentCode ?? `STU-${stu.id}`;
      if (searchTerm) {
        const hay = `${stu.fullName} ${stuCode} ${stu.email} ${c.code} ${c.name}`.toLowerCase();
        if (!hay.includes(searchTerm)) continue;
      }

      const matCount = c.materials.length;
      let notesPercent = 0;
      if (matCount > 0) {
        const sum = c.materials.reduce(
          (acc, m) => acc + (progressMap.get(`${stu.id}:${m.id}`) ?? 0),
          0
        );
        notesPercent = Math.round(sum / matCount);
      }

      const actCount = c.activities.length;
      const actDone = c.activities.filter((a) => submissionSet.has(`${stu.id}:${a.id}`)).length;
      const assignmentPercent = actCount > 0 ? Math.round((actDone / actCount) * 100) : 0;

      const examCount = c.examinations.length;
      const examDone = c.examinations.filter((e) => examSubmittedSet.has(`${stu.id}:${e.id}`)).length;
      const examPercent = examCount > 0 ? Math.round((examDone / examCount) * 100) : 0;

      const activeDimensions: number[] = [];
      if (matCount > 0) activeDimensions.push(notesPercent);
      if (actCount > 0) activeDimensions.push(assignmentPercent);
      if (examCount > 0) activeDimensions.push(examPercent);
      const overallProgress =
        activeDimensions.length > 0
          ? Math.round(activeDimensions.reduce((a, b) => a + b, 0) / activeDimensions.length)
          : reg.progressPercent;

      allRows.push({
        studentId: stu.id,
        studentName: stu.fullName,
        studentCode: stuCode,
        studentEmail: stu.email,
        photoUrl: stu.studentProfile?.photoUrl ?? "",
        departmentName: stu.department?.name ?? c.department?.name ?? "General",
        program: stu.studentProfile?.program || "Not specified",
        academicYear: stu.studentProfile?.academicYear || c.academicYear,
        courseId: c.id,
        courseCode: c.code,
        courseName: c.name,
        notesProgressPercent: notesPercent,
        completedAssignments: actDone,
        totalAssignments: actCount,
        assignmentCompletionPercent: assignmentPercent,
        completedExams: examDone,
        totalExams: examCount,
        examCompletionPercent: examPercent,
        overallProgressPercent: overallProgress,
      });
    }
  }

  allRows.sort((a, b) => a.studentName.localeCompare(b.studentName));

  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
  const totalCount = allRows.length;
  const pagedStudents = allRows.slice((page - 1) * pageSize, page * pageSize);

  return {
    professor: {
      professorId: professor.id,
      fullName: professor.fullName,
      email: professor.email,
      professorCode: professor.professorProfile?.professorCode ?? `PROF-${professor.id}`,
      designation: professor.professorProfile?.designation || "Faculty",
      photoUrl: professor.professorProfile?.photoUrl ?? "",
      departmentId: professor.department?.id ?? null,
      departmentName: professor.department?.name ?? "General",
      departmentCode: professor.department?.code ?? "N/A",
    },
    uniqueStudentCount: uniqueStudentIds.size,
    subjects,
    students: pagedStudents,
    totalStudentRows: totalCount,
    page,
    pageSize,
  };
}

export async function getStudentAcademicAnalysis(
  prisma: PrismaClient,
  user: AuthenticatedUser,
  params: {
    studentId: number;
    professorId?: number | null;
    courseId?: number | null;
  }
) {
  const scope = getEffectiveHierarchyScope(user);

  // Strict authorization: students can only view their own analysis
  if (scope === "student" && params.studentId !== user.id) {
    throw new AppError("FORBIDDEN", "Students cannot view another student's academic records.");
  }

  const student = await prisma.user.findUnique({
    where: { id: params.studentId },
    include: {
      department: { select: { id: true, name: true } },
      studentProfile: {
        select: {
          studentCode: true,
          program: true,
          academicYear: true,
          photoUrl: true,
        },
      },
    },
  });
  if (!student || student.role !== "student") {
    throw new AppError("NOT_FOUND", "Student not found.");
  }

  // Build strict course filter according to caller's hierarchy scope
  const courseWhere: Prisma.CourseWhereInput = {
    registrations: { some: { studentId: params.studentId } },
  };
  if (params.courseId) {
    courseWhere.id = params.courseId;
  }
  if (scope === "professor") {
    if (params.professorId && params.professorId !== user.id) {
      throw new AppError("FORBIDDEN", "Professors cannot view another professor's student analysis.");
    }
    courseWhere.professorId = user.id;
  } else if (scope === "hod") {
    if (!user.departmentId) {
      throw new AppError("FORBIDDEN", "Your HOD account is not assigned to a department.");
    }
    courseWhere.departmentId = user.departmentId;
    if (params.professorId) {
      courseWhere.professorId = params.professorId;
    }
  } else if (scope === "super_admin") {
    if (params.professorId) {
      courseWhere.professorId = params.professorId;
    }
  } else if (scope === "student") {
    if (params.professorId) {
      courseWhere.professorId = params.professorId;
    }
  }

  const scopedCourses = await prisma.course.findMany({
    where: courseWhere,
    include: {
      professor: { select: { id: true, fullName: true } },
      department: { select: { id: true, name: true } },
      materials: {
        where: scope === "student" ? { isPublished: true } : undefined,
        orderBy: { createdAt: "desc" },
        include: {
          progress: { where: { studentId: params.studentId } },
        },
      },
      activities: {
        where: scope === "student" ? { isPublished: true } : undefined,
        orderBy: { createdAt: "desc" },
        include: {
          submissions: { where: { studentId: params.studentId } },
        },
      },
      examinations: {
        where: scope === "student" ? { isPublished: true } : undefined,
        orderBy: { startAt: "desc" },
        include: {
          _count: { select: { questions: true } },
          attempts: { where: { studentId: params.studentId } },
        },
      },
    },
    orderBy: { code: "asc" },
  });

  if (scopedCourses.length === 0) {
    throw new AppError(
      "FORBIDDEN",
      "No authorized course enrollments found for this student in your academic scope."
    );
  }

  const isStudentViewer = scope === "student";
  const primaryCourse = scopedCourses[0];

  const materials = scopedCourses.flatMap((c) =>
    c.materials.map((m) => {
      const prog = m.progress[0] ?? null;
      const totalPages = Math.max(1, prog?.totalPages ?? m.totalPages);
      const pagesRead = prog?.pagesReadCount ?? 0;
      const progressPercent = prog?.progressPercent ?? 0;
      return {
        materialId: m.id,
        courseId: c.id,
        courseCode: c.code,
        title: m.title,
        kind: m.kind,
        uploadDate: m.createdAt.toISOString(),
        totalPages,
        pagesRead,
        lastPageViewed: prog?.lastPageViewed ?? 1,
        progressPercent,
        status: prog?.status ?? "NotStarted",
      };
    })
  );

  const assignments = scopedCourses.flatMap((c) =>
    c.activities.map((a) => {
      const sub = a.submissions[0] ?? null;
      return {
        activityId: a.id,
        courseId: c.id,
        courseCode: c.code,
        title: a.title,
        createdAt: a.createdAt.toISOString(),
        deadline: a.deadline || null,
        maxMarks: Number(a.maxMarks),
        submissionId: sub?.id ?? null,
        status: sub?.status ?? "NotStarted",
        submittedAt: sub?.submittedAt?.toISOString() ?? null,
        submissionFileName: sub?.submissionFileName ?? null,
        marksAwarded: sub?.marksAwarded != null ? Number(sub.marksAwarded) : null,
        feedback: sub?.feedback || null,
      };
    })
  );

  const exams = scopedCourses.flatMap((c) =>
    c.examinations.map((e) => {
      const att = e.attempts[0] ?? null;
      const canSeeMarks = !isStudentViewer || e.resultsPublished;
      return {
        examId: e.id,
        courseId: c.id,
        courseCode: c.code,
        courseName: c.name,
        title: e.title,
        questionCount: e._count.questions,
        examDate: e.startAt.toISOString(),
        submissionStatus: att?.status ?? "NotStarted",
        evaluationStatus:
          att?.status === "Evaluated"
            ? "Evaluated"
            : att?.status === "Submitted"
              ? "Awaiting Review"
              : att?.status === "InProgress"
                ? "In Progress"
                : "Not Attempted",
        resultsPublished: e.resultsPublished,
        marksAwarded: canSeeMarks && att ? Number(att.totalScore) : null,
        maxScore: canSeeMarks && att ? Number(att.maxScore) : null,
      };
    })
  );

  const totalNotes = materials.length;
  const notesCompletionPercent =
    totalNotes > 0
      ? Math.round(materials.reduce((sum, m) => sum + m.progressPercent, 0) / totalNotes)
      : 0;
  const totalAssignments = assignments.length;
  const completedAssignments = assignments.filter(
    (a) => a.status !== "NotStarted" && a.status !== "InProgress"
  ).length;
  const pendingAssignments = Math.max(0, totalAssignments - completedAssignments);
  const totalExams = exams.length;
  const completedExams = exams.filter(
    (e) => e.submissionStatus === "Submitted" || e.submissionStatus === "Evaluated"
  ).length;
  const evaluationsPending = exams.filter((e) => e.submissionStatus === "Submitted").length;
  const publishedExamResults = exams.filter((e) => e.resultsPublished).length;

  return {
    student: {
      studentId: student.id,
      fullName: student.fullName,
      studentCode: student.studentProfile?.studentCode ?? `STU-${student.id}`,
      email: student.email,
      photoUrl: student.studentProfile?.photoUrl ?? "",
      departmentName: student.department?.name ?? primaryCourse.department?.name ?? "General",
      program: student.studentProfile?.program || "Not specified",
      academicYear: student.studentProfile?.academicYear || primaryCourse.academicYear,
      selectedSubject: params.courseId
        ? `${primaryCourse.code} — ${primaryCourse.name}`
        : `${scopedCourses.length} Subject${scopedCourses.length === 1 ? "" : "s"}`,
      professorName: primaryCourse.professor.fullName,
    },
    materials,
    assignments,
    exams,
    summary: {
      totalNotes,
      notesCompletionPercent,
      totalAssignments,
      completedAssignments,
      pendingAssignments,
      totalExams,
      completedExams,
      evaluationsPending,
      publishedExamResults,
    },
  };
}

/* ==========================================================================
   2. Course Study Materials & PDF Reading Progress
   ========================================================================== */

const materialMetaSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional().default(""),
  isPublished: z.boolean().optional().default(true),
});

const materialUpdateSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  isPublished: z.boolean().optional(),
});

const pageProgressSchema = z.object({
  materialId: z.number().int().positive(),
  pageNumber: z.number().int().positive(),
  totalPages: z.number().int().positive().max(2000).optional(),
});

export async function listCourseMaterials(
  prisma: PrismaClient,
  user: AuthenticatedUser,
  courseId: number
) {
  await assertCourseAccess(prisma, user, courseId, "read");
  const scope = getEffectiveHierarchyScope(user);

  const materials = await prisma.courseMaterial.findMany({
    where: {
      courseId,
      ...(scope === "student" ? { isPublished: true } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      uploader: { select: { fullName: true } },
      progress:
        scope === "student"
          ? { where: { studentId: user.id } }
          : {
              select: {
                pagesReadCount: true,
                totalPages: true,
                lastPageViewed: true,
                progressPercent: true,
                status: true,
                lastViewedAt: true,
              },
            },
    },
  });

  return materials.map((m) => {
    const myProg = scope === "student" ? m.progress[0] ?? null : null;
    const avgProgress =
      scope !== "student" && m.progress.length > 0
        ? Math.round(
            m.progress.reduce((sum, p) => sum + p.progressPercent, 0) / m.progress.length
          )
        : 0;

    return {
      id: m.id,
      courseId: m.courseId,
      title: m.title,
      description: m.description,
      kind: m.kind,
      fileName: m.fileName,
      mimeType: m.mimeType,
      fileSizeBytes: m.fileSizeBytes,
      totalPages: m.totalPages,
      isPublished: m.isPublished,
      uploadedByName: m.uploader.fullName,
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
      myProgress: myProg
        ? {
            pagesReadCount: myProg.pagesReadCount,
            totalPages: myProg.totalPages,
            lastPageViewed: myProg.lastPageViewed,
            progressPercent: myProg.progressPercent,
            status: myProg.status,
            lastViewedAt: myProg.lastViewedAt.toISOString(),
          }
        : null,
      averageProgressPercent: avgProgress,
      studentsStartedCount: scope !== "student" ? m.progress.length : 0,
    };
  });
}

export async function uploadCourseMaterial(
  prisma: PrismaClient,
  config: AppConfig,
  user: AuthenticatedUser,
  params: {
    courseId: number;
    title: string;
    description?: string;
    isPublished?: boolean;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }
) {
  await assertCourseAccess(prisma, user, params.courseId, "manage");

  const parsed = materialMetaSchema.safeParse({
    title: params.title,
    description: params.description ?? "",
    isPublished: params.isPublished ?? true,
  });
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid material metadata.");
  }

  const limitKey = resolveCourseMaterialUploadLimitKey(params.originalName);
  const maxSizeMb = await getEffectiveUploadLimitMb(prisma, config, limitKey);
  const validated = validateAttachmentFile({
    originalName: params.originalName,
    mimeType: params.mimeType,
    buffer: params.buffer,
    allowedExtensions: [".pdf", ".png", ".jpg", ".jpeg", ".webp"],
    maxSizeMb,
    label: "Study material",
  });
  const materialKind: MaterialKind = validated.fileExtension === ".pdf" ? "pdf" : "image";
  const totalPages = materialKind === "pdf" ? estimatePdfPageCount(validated.buffer) : 1;
  const storageKey = generateAttachmentStorageKey(`mat-c${params.courseId}`, validated.fileExtension);

  const created = await prisma.$transaction(async (tx) => {
    const mat = await tx.courseMaterial.create({
      data: {
        courseId: params.courseId,
        uploadedBy: user.id,
        title: parsed.data.title,
        description: parsed.data.description,
        kind: materialKind,
        fileName: validated.fileName,
        storedPath: storageKey,
        mimeType: validated.mimeType,
        fileSizeBytes: validated.fileSizeBytes,
        totalPages,
        isPublished: parsed.data.isPublished,
      },
      include: { uploader: { select: { fullName: true } } },
    });

    await replaceAttachmentForRecord(tx, {
      module: "course_material",
      recordId: mat.id,
      storageKey,
      fileName: validated.fileName,
      fileExtension: validated.fileExtension,
      mimeType: validated.mimeType,
      buffer: validated.buffer,
      uploadedBy: user.id,
    });

    await recordAuditLog(tx, {
      actorUserId: user.id,
      action: "COURSE_MATERIAL_UPLOADED",
      entity: "course_material",
      entityId: mat.id,
      metadata: { courseId: params.courseId, kind: materialKind, totalPages },
    });
    return mat;
  });

  return {
    id: created.id,
    courseId: created.courseId,
    title: created.title,
    description: created.description,
    kind: created.kind,
    fileName: created.fileName,
    mimeType: created.mimeType,
    fileSizeBytes: created.fileSizeBytes,
    totalPages: created.totalPages,
    isPublished: created.isPublished,
    uploadedByName: created.uploader.fullName,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
    myProgress: null,
    averageProgressPercent: 0,
    studentsStartedCount: 0,
  };
}

export async function updateCourseMaterial(
  prisma: PrismaClient,
  user: AuthenticatedUser,
  materialId: number,
  rawInput: unknown
) {
  const existing = await prisma.courseMaterial.findUnique({ where: { id: materialId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Study material not found.");
  }
  await assertCourseAccess(prisma, user, existing.courseId, "manage");

  const parsed = materialUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid update input.");
  }

  const updated = await prisma.courseMaterial.update({
    where: { id: materialId },
    data: {
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
      ...(parsed.data.isPublished !== undefined ? { isPublished: parsed.data.isPublished } : {}),
    },
    include: { uploader: { select: { fullName: true } } },
  });

  return {
    id: updated.id,
    courseId: updated.courseId,
    title: updated.title,
    description: updated.description,
    kind: updated.kind,
    fileName: updated.fileName,
    mimeType: updated.mimeType,
    fileSizeBytes: updated.fileSizeBytes,
    totalPages: updated.totalPages,
    isPublished: updated.isPublished,
    uploadedByName: updated.uploader.fullName,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
    myProgress: null,
    averageProgressPercent: 0,
    studentsStartedCount: 0,
  };
}

export async function replaceCourseMaterialFile(
  prisma: PrismaClient,
  config: AppConfig,
  user: AuthenticatedUser,
  params: {
    materialId: number;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }
) {
  const existing = await prisma.courseMaterial.findUnique({ where: { id: params.materialId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Study material not found.");
  }
  await assertCourseAccess(prisma, user, existing.courseId, "manage");

  const limitKey = resolveCourseMaterialUploadLimitKey(params.originalName);
  const maxSizeMb = await getEffectiveUploadLimitMb(prisma, config, limitKey);
  const validated = validateAttachmentFile({
    originalName: params.originalName,
    mimeType: params.mimeType,
    buffer: params.buffer,
    allowedExtensions: [".pdf", ".png", ".jpg", ".jpeg", ".webp"],
    maxSizeMb,
    label: "Study material",
  });
  const materialKind: MaterialKind = validated.fileExtension === ".pdf" ? "pdf" : "image";
  const totalPages = materialKind === "pdf" ? estimatePdfPageCount(validated.buffer) : 1;
  const storageKey = generateAttachmentStorageKey(`mat-c${existing.courseId}`, validated.fileExtension);

  const updated = await prisma.$transaction(async (tx) => {
    await replaceAttachmentForRecord(tx, {
      module: "course_material",
      recordId: existing.id,
      storageKey,
      fileName: validated.fileName,
      fileExtension: validated.fileExtension,
      mimeType: validated.mimeType,
      buffer: validated.buffer,
      uploadedBy: user.id,
    });

    const mat = await tx.courseMaterial.update({
      where: { id: existing.id },
      data: {
        kind: materialKind,
        fileName: validated.fileName,
        storedPath: storageKey,
        mimeType: validated.mimeType,
        fileSizeBytes: validated.fileSizeBytes,
        totalPages,
      },
      include: { uploader: { select: { fullName: true } } },
    });

    await recordAuditLog(tx, {
      actorUserId: user.id,
      action: "COURSE_MATERIAL_FILE_REPLACED",
      entity: "course_material",
      entityId: mat.id,
      metadata: { courseId: existing.courseId, fileName: mat.fileName, kind: materialKind, totalPages },
    });
    return mat;
  });

  return {
    id: updated.id,
    courseId: updated.courseId,
    title: updated.title,
    description: updated.description,
    kind: updated.kind,
    fileName: updated.fileName,
    mimeType: updated.mimeType,
    fileSizeBytes: updated.fileSizeBytes,
    totalPages: updated.totalPages,
    isPublished: updated.isPublished,
    uploadedByName: updated.uploader.fullName,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
    myProgress: null,
    averageProgressPercent: 0,
    studentsStartedCount: 0,
  };
}

export async function deleteCourseMaterial(
  prisma: PrismaClient,
  config: AppConfig,
  user: AuthenticatedUser,
  materialId: number
) {
  const existing = await prisma.courseMaterial.findUnique({ where: { id: materialId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Study material not found.");
  }
  await assertCourseAccess(prisma, user, existing.courseId, "manage");

  await prisma.$transaction(async (tx) => {
    await deleteAttachmentsForRecord(tx, "course_material", materialId);
    await tx.courseMaterial.delete({ where: { id: materialId } });
    await recordAuditLog(tx, {
      actorUserId: user.id,
      action: "COURSE_MATERIAL_DELETED",
      entity: "course_material",
      entityId: materialId,
      metadata: { courseId: existing.courseId },
    });
  });
  return { deleted: true, id: materialId };
}

export async function resolveCourseMaterialFile(
  prisma: PrismaClient,
  config: AppConfig,
  user: AuthenticatedUser,
  materialId: number
) {
  const material = await prisma.courseMaterial.findUnique({ where: { id: materialId } });
  if (!material) {
    throw new AppError("NOT_FOUND", "Study material not found.");
  }

  await assertCourseAccess(prisma, user, material.courseId, "read");
  const scope = getEffectiveHierarchyScope(user);
  if (scope === "student" && !material.isPublished) {
    throw new AppError("FORBIDDEN", "This study material is not published.");
  }

  const stored = await findAttachmentByRecord(prisma, "course_material", materialId);
  if (stored) {
    return {
      buffer: stored.buffer,
      fileName: stored.fileName || material.fileName,
      mimeType: stored.mimeType || material.mimeType,
    };
  }

  // Read-only fallback for pre-migration legacy files if still present on disk
  if (material.storedPath && !material.storedPath.startsWith("db:")) {
    try {
      const filePath = safeResolveUnderDir(config.courseMaterialsDir, material.storedPath);
      const buffer = await fs.readFile(filePath);
      return {
        buffer,
        fileName: material.fileName,
        mimeType: material.mimeType,
      };
    } catch {
      // Fall through to NOT_FOUND
    }
  }

  throw new AppError("NOT_FOUND", "Study material file not found.");
}

export async function recordMaterialPageProgress(
  prisma: PrismaClient,
  user: AuthenticatedUser,
  rawInput: unknown
) {
  const parsed = pageProgressSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid progress input.");
  }

  const material = await prisma.courseMaterial.findUnique({
    where: { id: parsed.data.materialId },
  });
  if (!material) {
    throw new AppError("NOT_FOUND", "Study material not found.");
  }

  await assertCourseAccess(prisma, user, material.courseId, "read");
  const scope = getEffectiveHierarchyScope(user);
  if (scope === "student" && !material.isPublished) {
    throw new AppError("FORBIDDEN", "Cannot track progress on an unpublished material.");
  }

  const effectiveTotalPages =
    material.kind === "image"
      ? 1
      : Math.max(1, parsed.data.totalPages ?? material.totalPages);
  const clampedPage = Math.min(effectiveTotalPages, Math.max(1, parsed.data.pageNumber));

  return prisma.$transaction(async (tx) => {
    // Keep accurate totalPages synced when PDF.js reports the exact page count
    if (material.kind === "pdf" && parsed.data.totalPages && parsed.data.totalPages !== material.totalPages) {
      await tx.courseMaterial.update({
        where: { id: material.id },
        data: { totalPages: effectiveTotalPages },
      });
    }

    await tx.courseMaterialPageRead.upsert({
      where: {
        materialId_studentId_pageNumber: {
          materialId: material.id,
          studentId: user.id,
          pageNumber: clampedPage,
        },
      },
      create: {
        materialId: material.id,
        studentId: user.id,
        pageNumber: clampedPage,
      },
      update: {
        viewedAt: new Date(),
      },
    });

    const pagesReadCount = await tx.courseMaterialPageRead.count({
      where: { materialId: material.id, studentId: user.id },
    });

    const boundedReadCount = Math.min(effectiveTotalPages, pagesReadCount);
    const progressPercent = Math.min(
      100,
      Math.round((boundedReadCount / effectiveTotalPages) * 100)
    );
    const status =
      progressPercent >= 100
        ? "Completed"
        : boundedReadCount > 0
          ? "InProgress"
          : "NotStarted";

    const now = new Date();
    const saved = await tx.courseMaterialProgress.upsert({
      where: {
        materialId_studentId: {
          materialId: material.id,
          studentId: user.id,
        },
      },
      create: {
        materialId: material.id,
        studentId: user.id,
        totalPages: effectiveTotalPages,
        pagesReadCount: boundedReadCount,
        lastPageViewed: clampedPage,
        progressPercent,
        status,
        firstOpenedAt: now,
        lastViewedAt: now,
        completedAt: status === "Completed" ? now : null,
      },
      update: {
        totalPages: effectiveTotalPages,
        pagesReadCount: boundedReadCount,
        lastPageViewed: clampedPage,
        progressPercent,
        status,
        lastViewedAt: now,
        ...(status === "Completed" ? { completedAt: now } : {}),
      },
    });

    return {
      materialId: saved.materialId,
      pagesReadCount: saved.pagesReadCount,
      totalPages: saved.totalPages,
      lastPageViewed: saved.lastPageViewed,
      progressPercent: saved.progressPercent,
      status: saved.status,
      lastViewedAt: saved.lastViewedAt.toISOString(),
    };
  });
}

/* ==========================================================================
   3. Assignment Handout PDF, Student PDF Submission & Grading
   ========================================================================== */

export async function uploadAssignmentHandoutPdf(
  prisma: PrismaClient,
  config: AppConfig,
  user: AuthenticatedUser,
  params: {
    activityId: number;
    originalName: string;
    mimeType: string;
    buffer: Buffer;
  }
) {
  const activity = await prisma.courseActivity.findUnique({ where: { id: params.activityId } });
  if (!activity) {
    throw new AppError("NOT_FOUND", "Assignment not found.");
  }
  await assertCourseAccess(prisma, user, activity.courseId, "manage");
  const maxSizeMb = await getEffectiveUploadLimitMb(prisma, config, "assignment_handout_pdf");
  const validated = validateAttachmentFile({
    originalName: params.originalName,
    mimeType: params.mimeType,
    buffer: params.buffer,
    allowedExtensions: [".pdf"],
    maxSizeMb,
    label: "Assignment handout PDF",
  });
  const storageKey = generateAttachmentStorageKey(`handout-a${activity.id}`, validated.fileExtension);

  const updated = await prisma.$transaction(async (tx) => {
    await replaceAttachmentForRecord(tx, {
      module: "assignment_handout",
      recordId: activity.id,
      storageKey,
      fileName: validated.fileName,
      fileExtension: validated.fileExtension,
      mimeType: validated.mimeType,
      buffer: validated.buffer,
      uploadedBy: user.id,
    });
    const row = await tx.courseActivity.update({
      where: { id: activity.id },
      data: {
        attachmentFileName: validated.fileName,
        attachmentStoredPath: storageKey,
        attachmentSizeBytes: validated.fileSizeBytes,
        attachmentMimeType: validated.mimeType,
      },
    });
    await recordAuditLog(tx, {
      actorUserId: user.id,
      action: "ASSIGNMENT_HANDOUT_UPLOADED",
      entity: "course_activity",
      entityId: activity.id,
    });
    return row;
  });

  return {
    activityId: updated.id,
    attachmentFileName: updated.attachmentFileName,
    attachmentSizeBytes: updated.attachmentSizeBytes,
  };
}

export async function removeAssignmentHandoutPdf(
  prisma: PrismaClient,
  config: AppConfig,
  user: AuthenticatedUser,
  activityId: number
) {
  const activity = await prisma.courseActivity.findUnique({ where: { id: activityId } });
  if (!activity) {
    throw new AppError("NOT_FOUND", "Assignment not found.");
  }
  await assertCourseAccess(prisma, user, activity.courseId, "manage");
  await prisma.$transaction(async (tx) => {
    await deleteAttachmentsForRecord(tx, "assignment_handout", activityId);
    await tx.courseActivity.update({
      where: { id: activityId },
      data: {
        attachmentFileName: null,
        attachmentStoredPath: null,
        attachmentSizeBytes: null,
        attachmentMimeType: null,
      },
    });
  });
  return { removed: true, activityId };
}

export async function resolveAssignmentHandoutFile(
  prisma: PrismaClient,
  config: AppConfig,
  user: AuthenticatedUser,
  activityId: number
) {
  const activity = await prisma.courseActivity.findUnique({ where: { id: activityId } });
  if (!activity || !activity.attachmentStoredPath) {
    throw new AppError("NOT_FOUND", "Assignment handout PDF not found.");
  }
  await assertCourseAccess(prisma, user, activity.courseId, "read");
  const scope = getEffectiveHierarchyScope(user);
  if (scope === "student" && !activity.isPublished) {
    throw new AppError("FORBIDDEN", "This assignment is not published.");
  }

  const stored = await findAttachmentByRecord(prisma, "assignment_handout", activityId);
  if (stored) {
    return {
      buffer: stored.buffer,
      fileName: stored.fileName || activity.attachmentFileName || "assignment-handout.pdf",
      mimeType: stored.mimeType || activity.attachmentMimeType || "application/pdf",
    };
  }

  // Read-only fallback for pre-migration legacy files if still present on disk
  if (activity.attachmentStoredPath && !activity.attachmentStoredPath.startsWith("db:")) {
    try {
      const filePath = safeResolveUnderDir(config.assignmentsDir, activity.attachmentStoredPath);
      const buffer = await fs.readFile(filePath);
      return {
        buffer,
        fileName: activity.attachmentFileName || "assignment-handout.pdf",
        mimeType: activity.attachmentMimeType || "application/pdf",
      };
    } catch {
      // Fall through to NOT_FOUND
    }
  }

  throw new AppError("NOT_FOUND", "Assignment handout file not found.");
}

export async function submitAssignmentWithPdf(
  prisma: PrismaClient,
  config: AppConfig,
  student: AuthenticatedUser,
  params: {
    activityId: number;
    writtenResponse?: string;
    answers?: string[];
    file?: { originalName: string; mimeType: string; buffer: Buffer } | null;
  }
) {
  const activity = await prisma.courseActivity.findUnique({ where: { id: params.activityId } });
  if (!activity || !activity.isPublished) {
    throw new AppError("NOT_FOUND", "Published assignment not found.");
  }
  await assertCourseAccess(prisma, student, activity.courseId, "read");

  const written = (params.writtenResponse || "").trim();
  const answers = Array.isArray(params.answers) ? params.answers : [];
  if (!params.file && !written && answers.every((a) => !a.trim())) {
    throw new AppError(
      "BAD_USER_INPUT",
      "Please attach a PDF submission or provide a written response."
    );
  }

  let validatedFile: ReturnType<typeof validateAttachmentFile> | null = null;
  let storedName: string | undefined;

  if (params.file) {
    const maxSizeMb = await getEffectiveUploadLimitMb(prisma, config, "assignment_submission_pdf");
    validatedFile = validateAttachmentFile({
      originalName: params.file.originalName,
      mimeType: params.file.mimeType,
      buffer: params.file.buffer,
      allowedExtensions: [".pdf"],
      maxSizeMb,
      label: "Submission PDF",
    });
    storedName = generateAttachmentStorageKey(`sub-a${activity.id}-u${student.id}`, validatedFile.fileExtension);
  }

  let isLate = false;
  if (activity.deadline) {
    const parsedDeadline = new Date(activity.deadline);
    if (!Number.isNaN(parsedDeadline.getTime()) && Date.now() > parsedDeadline.getTime()) {
      isLate = true;
    }
  }
  const submissionStatus: SubmissionStatus = isLate ? "LateSubmission" : "Submitted";

  const result = await prisma.$transaction(async (tx) => {
    const sub = await tx.activitySubmission.upsert({
      where: { activityId_studentId: { activityId: activity.id, studentId: student.id } },
      create: {
        activityId: activity.id,
        studentId: student.id,
        answersJson: answers,
        writtenResponse: written,
        submissionFileName: validatedFile?.fileName ?? null,
        submissionStoredPath: storedName ?? null,
        submissionSizeBytes: validatedFile?.fileSizeBytes ?? null,
        submissionMimeType: validatedFile?.mimeType ?? null,
        isLate,
        status: submissionStatus,
        submittedAt: new Date(),
      },
      update: {
        answersJson: answers,
        writtenResponse: written,
        ...(validatedFile && storedName
          ? {
              submissionFileName: validatedFile.fileName,
              submissionStoredPath: storedName,
              submissionSizeBytes: validatedFile.fileSizeBytes,
              submissionMimeType: validatedFile.mimeType,
            }
          : {}),
        isLate,
        status: submissionStatus,
        submittedAt: new Date(),
      },
    });

    if (validatedFile && storedName) {
      await replaceAttachmentForRecord(tx, {
        module: "assignment_submission",
        recordId: sub.id,
        storageKey: storedName,
        fileName: validatedFile.fileName,
        fileExtension: validatedFile.fileExtension,
        mimeType: validatedFile.mimeType,
        buffer: validatedFile.buffer,
        uploadedBy: student.id,
      });
    }

    const totalPub = await tx.courseActivity.count({
      where: { courseId: activity.courseId, isPublished: true },
    });
    const submittedCount = await tx.activitySubmission.count({
      where: {
        studentId: student.id,
        activity: { courseId: activity.courseId, isPublished: true },
      },
    });
    const progress = totalPub > 0 ? Math.min(100, Math.round((submittedCount / totalPub) * 100)) : 0;
    const regStatus = totalPub > 0 && progress >= 100 ? "Completed" : "Registered";
    await tx.courseRegistration.updateMany({
      where: { courseId: activity.courseId, studentId: student.id },
      data: {
        progressPercent: progress,
        status: regStatus,
        completedAt: regStatus === "Completed" ? new Date() : null,
      },
    });

    await recordAuditLog(tx, {
      actorUserId: student.id,
      action: "ASSIGNMENT_SUBMITTED",
      entity: "activity_submission",
      entityId: sub.id,
      metadata: { activityId: activity.id, hasPdf: Boolean(storedName), isLate },
    });

    return sub;
  });

  return {
    id: result.id,
    activityId: result.activityId,
    status: result.status,
    isLate: result.isLate,
    writtenResponse: result.writtenResponse,
    submissionFileName: result.submissionFileName,
    submittedAt: result.submittedAt.toISOString(),
  };
}

export async function removeSubmissionAttachment(
  prisma: PrismaClient,
  _config: AppConfig,
  student: AuthenticatedUser,
  activityId: number
) {
  const activity = await prisma.courseActivity.findUnique({ where: { id: activityId } });
  if (!activity || !activity.isPublished) {
    throw new AppError("NOT_FOUND", "Published assignment not found.");
  }
  await assertCourseAccess(prisma, student, activity.courseId, "read");

  const existing = await prisma.activitySubmission.findUnique({
    where: { activityId_studentId: { activityId, studentId: student.id } },
  });
  if (!existing || !existing.submissionFileName) {
    throw new AppError("NOT_FOUND", "Submission attachment not found.");
  }
  if (existing.status === "Graded") {
    throw new AppError("CONFLICT", "Cannot remove attachment from a graded submission.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    await deleteAttachmentsForRecord(tx, "assignment_submission", existing.id);
    const row = await tx.activitySubmission.update({
      where: { id: existing.id },
      data: {
        submissionFileName: null,
        submissionStoredPath: null,
        submissionSizeBytes: null,
        submissionMimeType: null,
      },
    });
    await recordAuditLog(tx, {
      actorUserId: student.id,
      action: "ASSIGNMENT_SUBMISSION_FILE_REMOVED",
      entity: "activity_submission",
      entityId: existing.id,
      metadata: { activityId },
    });
    return row;
  });

  return {
    removed: true,
    id: updated.id,
    activityId: updated.activityId,
  };
}

export async function resolveSubmissionPdfFile(
  prisma: PrismaClient,
  config: AppConfig,
  user: AuthenticatedUser,
  submissionId: number
) {
  const submission = await prisma.activitySubmission.findUnique({
    where: { id: submissionId },
    include: { activity: { include: { course: true } } },
  });
  if (!submission || !submission.submissionStoredPath) {
    throw new AppError("NOT_FOUND", "Submission PDF not found.");
  }

  const scope = getEffectiveHierarchyScope(user);
  if (scope === "student") {
    if (submission.studentId !== user.id) {
      throw new AppError("FORBIDDEN", "You cannot access another student's submission.");
    }
  } else if (scope === "professor") {
    if (submission.activity.course.professorId !== user.id) {
      throw new AppError("FORBIDDEN", "You can only access submissions for your own subjects.");
    }
  } else if (scope === "hod") {
    if (!user.departmentId || submission.activity.course.departmentId !== user.departmentId) {
      throw new AppError("FORBIDDEN", "HOD can only access submissions within their department.");
    }
  }

  const stored = await findAttachmentByRecord(prisma, "assignment_submission", submissionId);
  if (stored) {
    return {
      buffer: stored.buffer,
      fileName: stored.fileName || submission.submissionFileName || "student-submission.pdf",
      mimeType: stored.mimeType || submission.submissionMimeType || "application/pdf",
    };
  }

  // Read-only fallback for pre-migration legacy files if still present on disk
  if (submission.submissionStoredPath && !submission.submissionStoredPath.startsWith("db:")) {
    try {
      const filePath = safeResolveUnderDir(config.assignmentsDir, submission.submissionStoredPath);
      const buffer = await fs.readFile(filePath);
      return {
        buffer,
        fileName: submission.submissionFileName || "student-submission.pdf",
        mimeType: submission.submissionMimeType || "application/pdf",
      };
    } catch {
      // Fall through to NOT_FOUND
    }
  }

  throw new AppError("NOT_FOUND", "Submission PDF file not found.");
}
