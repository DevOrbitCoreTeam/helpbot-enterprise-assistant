import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { AppError } from "../security/errors.js";
import type { AuthenticatedUser } from "../security/session.js";
import { deleteAttachmentsForRecords } from "./attachmentService.js";
import { recordAuditLog } from "./auditService.js";
import { getEffectiveHierarchyScope } from "./lmsService.js";

const courseCreateSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(3).max(160),
  description: z.string().trim().max(2000).optional().default(""),
  departmentId: z.number().int().positive().nullable().optional(),
  professorId: z.number().int().positive().nullable().optional(),
  academicYear: z.string().trim().max(40).optional().default("2026-2027"),
  duration: z.string().trim().max(60).optional().default("16 Weeks"),
  learningMaterial: z.string().trim().max(4000).optional().default(""),
  status: z.enum(["Draft", "Published", "Archived"]).optional().default("Published"),
});

const courseUpdateSchema = z.object({
  name: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  departmentId: z.number().int().positive().nullable().optional(),
  professorId: z.number().int().positive().optional(),
  academicYear: z.string().trim().max(40).optional(),
  duration: z.string().trim().max(60).optional(),
  learningMaterial: z.string().trim().max(4000).optional(),
  status: z.enum(["Draft", "Published", "Archived"]).optional(),
});

const activityCreateSchema = z.object({
  title: z.string().trim().min(3).max(160),
  instructions: z.string().trim().max(4000).optional().default(""),
  contentMarkdown: z.string().trim().max(50000).optional().default(""),
  questions: z.array(z.string().trim().min(1)).optional().default([]),
  maxMarks: z.number().positive().optional().default(10),
  deadline: z.string().trim().max(60).optional().default(""),
  isPublished: z.boolean().optional().default(true),
});

const activityUpdateSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  instructions: z.string().trim().max(4000).optional(),
  contentMarkdown: z.string().trim().max(50000).optional(),
  questions: z.array(z.string().trim().min(1)).optional(),
  maxMarks: z.number().positive().optional(),
  deadline: z.string().trim().max(60).optional(),
  isPublished: z.boolean().optional(),
});

const submissionGradeSchema = z.object({
  marksAwarded: z.number().min(0),
  feedback: z.string().trim().max(2000).optional().default(""),
  status: z.enum(["UnderReview", "Graded"]).optional().default("Graded"),
});

function assertCourseWriteScope(
  actor: AuthenticatedUser,
  course: { professorId: number; departmentId: number | null },
  actionLabel: string
): void {
  const scope = getEffectiveHierarchyScope(actor);
  if (scope === "super_admin") return;
  if (scope === "hod") {
    if (!actor.departmentId || course.departmentId !== actor.departmentId) {
      throw new AppError("FORBIDDEN", `Cannot ${actionLabel} outside your department.`);
    }
    return;
  }
  if (scope === "professor") {
    if (course.professorId !== actor.id) {
      throw new AppError("FORBIDDEN", `Cannot ${actionLabel} for another professor's course.`);
    }
    return;
  }
  throw new AppError("FORBIDDEN", `Insufficient academic hierarchy scope to ${actionLabel}.`);
}

async function recalculateStudentProgress(
  tx: Prisma.TransactionClient,
  courseId: number,
  studentId: number
): Promise<number> {
  const totalPub = await tx.courseActivity.count({
    where: { courseId, isPublished: true },
  });
  let progress = 0;
  if (totalPub > 0) {
    const submitted = await tx.activitySubmission.count({
      where: {
        studentId,
        activity: { courseId, isPublished: true },
      },
    });
    progress = Math.min(100, Math.round((submitted / totalPub) * 100));
  }
  const status = totalPub > 0 && progress >= 100 ? "Completed" : "Registered";
  await tx.courseRegistration.updateMany({
    where: { courseId, studentId },
    data: {
      progressPercent: progress,
      status,
      completedAt: status === "Completed" ? new Date() : null,
    },
  });
  return progress;
}

export async function listCourses(prisma: PrismaClient, user: AuthenticatedUser) {
  const scope = getEffectiveHierarchyScope(user);

  if (scope === "student") {
    const rows = await prisma.course.findMany({
      where: {
        OR: [{ status: "Published" }, { registrations: { some: { studentId: user.id } } }],
      },
      include: {
        professor: { select: { fullName: true } },
        department: { select: { name: true } },
        registrations: { where: { studentId: user.id } },
        _count: {
          select: {
            activities: { where: { isPublished: true } },
            registrations: true,
          },
        },
      },
      orderBy: { code: "asc" },
    });

    return rows.map((c) => {
      const reg = c.registrations[0] ?? null;
      return {
        id: c.id,
        code: c.code,
        name: c.name,
        description: c.description,
        departmentId: c.departmentId,
        departmentName: c.department?.name ?? null,
        professorId: c.professorId,
        professorName: c.professor.fullName,
        academicYear: c.academicYear,
        duration: c.duration,
        learningMaterial: c.learningMaterial,
        status: c.status,
        isRegistered: Boolean(reg),
        registrationStatus: reg?.status ?? null,
        progressPercent: reg?.progressPercent ?? 0,
        enrolledCount: c._count.registrations,
        activityCount: c._count.activities,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      };
    });
  }

  let whereClause: Prisma.CourseWhereInput | undefined;
  if (scope === "professor") {
    whereClause = { professorId: user.id };
  } else if (scope === "hod") {
    if (!user.departmentId) {
      return [];
    }
    whereClause = { departmentId: user.departmentId };
  }

  const rows = await prisma.course.findMany({
    where: whereClause,
    include: {
      professor: { select: { fullName: true } },
      department: { select: { name: true } },
      _count: { select: { registrations: true, activities: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    description: c.description,
    departmentId: c.departmentId,
    departmentName: c.department?.name ?? null,
    professorId: c.professorId,
    professorName: c.professor.fullName,
    academicYear: c.academicYear,
    duration: c.duration,
    learningMaterial: c.learningMaterial,
    status: c.status,
    isRegistered: false,
    registrationStatus: null,
    progressPercent: 0,
    enrolledCount: c._count.registrations,
    activityCount: c._count.activities,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }));
}

export async function getCourseDetail(
  prisma: PrismaClient,
  user: AuthenticatedUser,
  courseId: number
) {
  const scope = getEffectiveHierarchyScope(user);
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    include: {
      professor: { select: { fullName: true } },
      department: { select: { name: true } },
    },
  });
  if (!course) {
    throw new AppError("NOT_FOUND", "Course not found.");
  }
  if (scope === "professor" && course.professorId !== user.id) {
    throw new AppError("FORBIDDEN", "You can only access your assigned courses.");
  }
  if (scope === "hod" && (!user.departmentId || course.departmentId !== user.departmentId)) {
    throw new AppError("FORBIDDEN", "You can only access courses in your department.");
  }

  if (scope === "student") {
    const [reg, activities] = await Promise.all([
      prisma.courseRegistration.findUnique({
        where: { courseId_studentId: { courseId, studentId: user.id } },
      }),
      prisma.courseActivity.findMany({
        where: { courseId, isPublished: true },
        include: {
          submissions: { where: { studentId: user.id } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    if (!reg && course.status !== "Published") {
      throw new AppError("FORBIDDEN", "This course is not available to you.");
    }

    return {
      id: course.id,
      code: course.code,
      name: course.name,
      description: course.description,
      departmentId: course.departmentId,
      departmentName: course.department?.name ?? null,
      professorId: course.professorId,
      professorName: course.professor.fullName,
      academicYear: course.academicYear,
      duration: course.duration,
      learningMaterial: course.learningMaterial,
      status: course.status,
      isRegistered: Boolean(reg),
      registrationStatus: reg?.status ?? null,
      progressPercent: reg?.progressPercent ?? 0,
      enrolledStudents: [],
      activities: activities.map((a) => {
        const sub = a.submissions[0] ?? null;
        return {
          id: a.id,
          courseId: a.courseId,
          title: a.title,
          instructions: a.instructions,
          contentMarkdown: a.contentMarkdown,
          attachmentFileName: a.attachmentFileName ?? null,
          attachmentSizeBytes: a.attachmentSizeBytes ?? null,
          questions: Array.isArray(a.questionsJson) ? (a.questionsJson as string[]) : [],
          maxMarks: Number(a.maxMarks),
          deadline: a.deadline,
          isPublished: a.isPublished,
          createdAt: a.createdAt.toISOString(),
          mySubmission: sub
            ? {
                id: sub.id,
                activityId: sub.activityId,
                studentId: sub.studentId,
                studentName: user.fullName,
                studentCode: null,
                answers: Array.isArray(sub.answersJson) ? (sub.answersJson as string[]) : [],
                writtenResponse: sub.writtenResponse,
                submissionFileName: sub.submissionFileName ?? null,
                submissionSizeBytes: sub.submissionSizeBytes ?? null,
                isLate: sub.isLate,
                status: sub.status,
                marksAwarded: sub.marksAwarded !== null ? Number(sub.marksAwarded) : null,
                feedback: sub.feedback,
                submittedAt: sub.submittedAt.toISOString(),
                gradedAt: sub.gradedAt?.toISOString() ?? null,
              }
            : null,
          submissions: [],
        };
      }),
    };
  }

  const [enrolled, activities] = await Promise.all([
    prisma.courseRegistration.findMany({
      where: { courseId },
      include: {
        student: {
          select: {
            fullName: true,
            email: true,
            studentProfile: { select: { studentCode: true } },
          },
        },
      },
      orderBy: { student: { fullName: "asc" } },
    }),
    prisma.courseActivity.findMany({
      where: { courseId },
      include: {
        submissions: {
          include: {
            student: {
              select: {
                fullName: true,
                studentProfile: { select: { studentCode: true } },
              },
            },
          },
          orderBy: { submittedAt: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return {
    id: course.id,
    code: course.code,
    name: course.name,
    description: course.description,
    departmentId: course.departmentId,
    departmentName: course.department?.name ?? null,
    professorId: course.professorId,
    professorName: course.professor.fullName,
    academicYear: course.academicYear,
    duration: course.duration,
    learningMaterial: course.learningMaterial,
    status: course.status,
    isRegistered: false,
    registrationStatus: null,
    progressPercent: 0,
    enrolledStudents: enrolled.map((e) => ({
      id: e.id,
      studentId: e.studentId,
      studentName: e.student.fullName,
      studentEmail: e.student.email,
      studentCode: e.student.studentProfile?.studentCode ?? null,
      status: e.status,
      progressPercent: e.progressPercent,
      registeredAt: e.registeredAt.toISOString(),
    })),
    activities: activities.map((a) => ({
      id: a.id,
      courseId: a.courseId,
      title: a.title,
      instructions: a.instructions,
      contentMarkdown: a.contentMarkdown,
      attachmentFileName: a.attachmentFileName ?? null,
      attachmentSizeBytes: a.attachmentSizeBytes ?? null,
      questions: Array.isArray(a.questionsJson) ? (a.questionsJson as string[]) : [],
      maxMarks: Number(a.maxMarks),
      deadline: a.deadline,
      isPublished: a.isPublished,
      createdAt: a.createdAt.toISOString(),
      mySubmission: null,
      submissions: a.submissions.map((s) => ({
        id: s.id,
        activityId: s.activityId,
        studentId: s.studentId,
        studentName: s.student.fullName,
        studentCode: s.student.studentProfile?.studentCode ?? null,
        answers: Array.isArray(s.answersJson) ? (s.answersJson as string[]) : [],
        writtenResponse: s.writtenResponse,
        submissionFileName: s.submissionFileName ?? null,
        submissionSizeBytes: s.submissionSizeBytes ?? null,
        isLate: s.isLate,
        status: s.status,
        marksAwarded: s.marksAwarded !== null ? Number(s.marksAwarded) : null,
        feedback: s.feedback,
        submittedAt: s.submittedAt.toISOString(),
        gradedAt: s.gradedAt?.toISOString() ?? null,
      })),
    })),
  };
}

export async function createCourse(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  const parsed = courseCreateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid course input.");
  }
  const input = parsed.data;
  const scope = getEffectiveHierarchyScope(actor);

  if (scope === "student") {
    throw new AppError("FORBIDDEN", "Students cannot create courses.");
  }

  const professorId =
    scope === "professor" ? actor.id : (input.professorId ?? actor.id);
  const departmentId =
    scope === "hod"
      ? (actor.departmentId ?? null)
      : (input.departmentId ?? actor.departmentId ?? null);

  if (scope === "hod" && input.departmentId && actor.departmentId && input.departmentId !== actor.departmentId) {
    throw new AppError("FORBIDDEN", "HODs can only create courses in their own department.");
  }

  try {
    const created = await prisma.course.create({
      data: {
        code: input.code.toUpperCase(),
        name: input.name,
        description: input.description,
        departmentId,
        professorId,
        academicYear: input.academicYear,
        duration: input.duration,
        learningMaterial: input.learningMaterial,
        status: input.status,
      },
      include: {
        professor: { select: { fullName: true } },
        department: { select: { name: true } },
      },
    });
    await recordAuditLog(prisma, {
      actorUserId: actor.id,
      action: "COURSE_CREATED",
      entity: "course",
      entityId: created.id,
      metadata: { code: created.code },
    });
    return {
      ...created,
      professorName: created.professor.fullName,
      departmentName: created.department?.name ?? null,
      isRegistered: false,
      registrationStatus: null,
      progressPercent: 0,
      enrolledCount: 0,
      activityCount: 0,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("CONFLICT", "Course code already exists.");
    }
    throw err;
  }
}

export async function updateCourse(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  courseId: number,
  rawInput: unknown
) {
  const parsed = courseUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid course update.");
  }
  const input = parsed.data;
  const existing = await prisma.course.findUnique({ where: { id: courseId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Course not found.");
  }
  assertCourseWriteScope(actor, existing, "edit this course");

  const scope = getEffectiveHierarchyScope(actor);
  if (scope === "hod" && input.departmentId !== undefined && input.departmentId !== actor.departmentId) {
    throw new AppError("FORBIDDEN", "HODs cannot transfer a course to another department.");
  }

  const updated = await prisma.course.update({
    where: { id: courseId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(scope === "super_admin" && input.departmentId !== undefined
        ? { departmentId: input.departmentId }
        : {}),
      ...((scope === "hod" || scope === "super_admin") && input.professorId !== undefined
        ? { professorId: input.professorId }
        : {}),
      ...(input.academicYear !== undefined ? { academicYear: input.academicYear } : {}),
      ...(input.duration !== undefined ? { duration: input.duration } : {}),
      ...(input.learningMaterial !== undefined ? { learningMaterial: input.learningMaterial } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    },
    include: {
      professor: { select: { fullName: true } },
      department: { select: { name: true } },
      _count: { select: { registrations: true, activities: true } },
    },
  });

  return {
    ...updated,
    professorName: updated.professor.fullName,
    departmentName: updated.department?.name ?? null,
    isRegistered: false,
    registrationStatus: null,
    progressPercent: 0,
    enrolledCount: updated._count.registrations,
    activityCount: updated._count.activities,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function deleteCourse(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  courseId: number
) {
  const existing = await prisma.course.findUnique({ where: { id: courseId } });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Course not found.");
  }
  assertCourseWriteScope(actor, existing, "delete this course");

  try {
    await prisma.$transaction(async (tx) => {
      const [materials, activities] = await Promise.all([
        tx.courseMaterial.findMany({ where: { courseId }, select: { id: true } }),
        tx.courseActivity.findMany({
          where: { courseId },
          select: { id: true, submissions: { select: { id: true } } },
        }),
      ]);
      const materialIds = materials.map((m) => m.id);
      const activityIds = activities.map((a) => a.id);
      const submissionIds = activities.flatMap((a) => a.submissions.map((s) => s.id));

      await deleteAttachmentsForRecords(tx, "course_material", materialIds);
      await deleteAttachmentsForRecords(tx, "assignment_handout", activityIds);
      await deleteAttachmentsForRecords(tx, "assignment_submission", submissionIds);

      await tx.course.delete({ where: { id: courseId } });
      await recordAuditLog(tx, {
        actorUserId: actor.id,
        action: "COURSE_DELETED",
        entity: "course",
        entityId: courseId,
        metadata: { code: existing.code },
      });
    });
    return { deleted: true, id: courseId };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
      throw new AppError(
        "CONFLICT",
        "Course has linked examination attempts that must be retained for audit purposes."
      );
    }
    throw err;
  }
}

export async function registerForCourse(
  prisma: PrismaClient,
  student: AuthenticatedUser,
  courseId: number
) {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course || course.status !== "Published") {
    throw new AppError("NOT_FOUND", "Published course not found.");
  }
  try {
    const reg = await prisma.courseRegistration.create({
      data: { courseId, studentId: student.id },
    });
    return {
      id: reg.id,
      courseId: reg.courseId,
      studentId: reg.studentId,
      status: reg.status,
      progressPercent: reg.progressPercent,
      registeredAt: reg.registeredAt.toISOString(),
    };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("CONFLICT", "You are already registered for this course.");
    }
    throw err;
  }
}

export async function createActivity(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  courseId: number,
  rawInput: unknown
) {
  const parsed = activityCreateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid assignment input.");
  }
  const input = parsed.data;
  if (!input.contentMarkdown && !input.instructions && input.questions.length === 0) {
    throw new AppError(
      "BAD_USER_INPUT",
      "Provide Markdown instructions, plain instructions, or at least one prompt question."
    );
  }

  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course) {
    throw new AppError("NOT_FOUND", "Course not found.");
  }
  assertCourseWriteScope(actor, course, "add an assignment");

  const created = await prisma.courseActivity.create({
    data: {
      courseId,
      title: input.title,
      instructions: input.instructions,
      contentMarkdown: input.contentMarkdown,
      questionsJson: input.questions,
      maxMarks: new Prisma.Decimal(input.maxMarks.toFixed(2)),
      deadline: input.deadline,
      isPublished: input.isPublished,
      createdBy: actor.id,
    },
  });

  await recordAuditLog(prisma, {
    actorUserId: actor.id,
    action: "COURSE_ASSIGNMENT_CREATED",
    entity: "course_activity",
    entityId: created.id,
    metadata: { courseId, title: created.title, isPublished: created.isPublished },
  });

  return {
    id: created.id,
    courseId: created.courseId,
    title: created.title,
    instructions: created.instructions,
    contentMarkdown: created.contentMarkdown,
    attachmentFileName: created.attachmentFileName ?? null,
    attachmentSizeBytes: created.attachmentSizeBytes ?? null,
    questions: input.questions,
    maxMarks: Number(created.maxMarks),
    deadline: created.deadline,
    isPublished: created.isPublished,
    createdAt: created.createdAt.toISOString(),
    mySubmission: null,
    submissions: [],
  };
}

export async function updateActivity(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  activityId: number,
  rawInput: unknown
) {
  const parsed = activityUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid assignment update.");
  }
  const input = parsed.data;

  const existing = await prisma.courseActivity.findUnique({
    where: { id: activityId },
    include: { course: true },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Assignment not found.");
  }
  assertCourseWriteScope(actor, existing.course, "edit this assignment");

  const updated = await prisma.courseActivity.update({
    where: { id: activityId },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
      ...(input.contentMarkdown !== undefined ? { contentMarkdown: input.contentMarkdown } : {}),
      ...(input.questions !== undefined ? { questionsJson: input.questions } : {}),
      ...(input.maxMarks !== undefined
        ? { maxMarks: new Prisma.Decimal(input.maxMarks.toFixed(2)) }
        : {}),
      ...(input.deadline !== undefined ? { deadline: input.deadline } : {}),
      ...(input.isPublished !== undefined ? { isPublished: input.isPublished } : {}),
    },
  });

  return {
    id: updated.id,
    courseId: updated.courseId,
    title: updated.title,
    instructions: updated.instructions,
    contentMarkdown: updated.contentMarkdown,
    attachmentFileName: updated.attachmentFileName ?? null,
    attachmentSizeBytes: updated.attachmentSizeBytes ?? null,
    questions: Array.isArray(updated.questionsJson) ? (updated.questionsJson as string[]) : [],
    maxMarks: Number(updated.maxMarks),
    deadline: updated.deadline,
    isPublished: updated.isPublished,
    createdAt: updated.createdAt.toISOString(),
    mySubmission: null,
    submissions: [],
  };
}

export async function submitActivity(
  prisma: PrismaClient,
  student: AuthenticatedUser,
  activityId: number,
  answers: string[]
) {
  if (!Array.isArray(answers) || answers.length === 0) {
    throw new AppError("BAD_USER_INPUT", "At least one answer is required.");
  }

  return prisma.$transaction(async (tx) => {
    const act = await tx.courseActivity.findFirst({
      where: { id: activityId, isPublished: true },
    });
    if (!act) {
      throw new AppError("NOT_FOUND", "Published activity not found.");
    }
    const reg = await tx.courseRegistration.findUnique({
      where: { courseId_studentId: { courseId: act.courseId, studentId: student.id } },
    });
    if (!reg) {
      throw new AppError("FORBIDDEN", "Register for the course before submitting activities.");
    }

    const now = new Date();
    let isLate = false;
    if (act.deadline) {
      const parsedDeadline = new Date(act.deadline);
      if (!Number.isNaN(parsedDeadline.getTime()) && now > parsedDeadline) {
        isLate = true;
      }
    }
    const submissionStatus = isLate ? "LateSubmission" : "Submitted";

    const sub = await tx.activitySubmission.upsert({
      where: { activityId_studentId: { activityId, studentId: student.id } },
      create: {
        activityId,
        studentId: student.id,
        answersJson: answers,
        status: submissionStatus,
        isLate,
      },
      update: {
        answersJson: answers,
        status: submissionStatus,
        isLate,
        submittedAt: now,
      },
    });

    const progress = await recalculateStudentProgress(tx, act.courseId, student.id);

    return {
      id: sub.id,
      activityId: sub.activityId,
      studentId: sub.studentId,
      studentName: student.fullName,
      studentCode: null,
      answers,
      writtenResponse: sub.writtenResponse,
      submissionFileName: sub.submissionFileName ?? null,
      submissionSizeBytes: sub.submissionSizeBytes ?? null,
      isLate: sub.isLate,
      status: sub.status,
      marksAwarded: sub.marksAwarded !== null ? Number(sub.marksAwarded) : null,
      feedback: sub.feedback,
      submittedAt: sub.submittedAt.toISOString(),
      gradedAt: sub.gradedAt?.toISOString() ?? null,
      courseProgressPercent: progress,
    };
  });
}

export async function gradeSubmission(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  submissionId: number,
  rawInput: unknown
) {
  const parsed = submissionGradeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid grade input.");
  }
  const input = parsed.data;

  const sub = await prisma.activitySubmission.findUnique({
    where: { id: submissionId },
    include: {
      activity: { include: { course: true } },
      student: { select: { fullName: true, studentProfile: { select: { studentCode: true } } } },
    },
  });
  if (!sub) {
    throw new AppError("NOT_FOUND", "Submission not found.");
  }
  assertCourseWriteScope(actor, sub.activity.course, "grade submissions");

  if (input.marksAwarded > Number(sub.activity.maxMarks)) {
    throw new AppError(
      "BAD_USER_INPUT",
      `Marks cannot exceed maximum marks (${Number(sub.activity.maxMarks)}).`
    );
  }

  const updated = await prisma.activitySubmission.update({
    where: { id: submissionId },
    data: {
      marksAwarded: new Prisma.Decimal(input.marksAwarded.toFixed(2)),
      feedback: input.feedback,
      status: input.status,
      gradedAt: new Date(),
      gradedBy: actor.id,
    },
  });

  await recordAuditLog(prisma, {
    actorUserId: actor.id,
    action: "ASSIGNMENT_SUBMISSION_GRADED",
    entity: "activity_submission",
    entityId: updated.id,
    metadata: { marksAwarded: Number(updated.marksAwarded), status: updated.status },
  });

  return {
    id: updated.id,
    activityId: updated.activityId,
    studentId: updated.studentId,
    studentName: sub.student.fullName,
    studentCode: sub.student.studentProfile?.studentCode ?? null,
    answers: Array.isArray(updated.answersJson) ? (updated.answersJson as string[]) : [],
    writtenResponse: updated.writtenResponse,
    submissionFileName: updated.submissionFileName ?? null,
    submissionSizeBytes: updated.submissionSizeBytes ?? null,
    isLate: updated.isLate,
    status: updated.status,
    marksAwarded: updated.marksAwarded !== null ? Number(updated.marksAwarded) : null,
    feedback: updated.feedback,
    submittedAt: updated.submittedAt.toISOString(),
    gradedAt: updated.gradedAt?.toISOString() ?? null,
  };
}
