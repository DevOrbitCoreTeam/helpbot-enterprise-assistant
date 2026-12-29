import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { AppError } from "../security/errors.js";
import type { AuthenticatedUser } from "../security/session.js";
import { recordAuditLog } from "./auditService.js";
import { getEffectiveHierarchyScope } from "./lmsService.js";

const examQuestionSchema = z.object({
  questionType: z.enum(["mcq", "true_false", "short_answer"]),
  prompt: z.string().trim().min(3).max(2000),
  options: z.array(z.string()).optional().default([]),
  correctAnswer: z.string().trim().max(500).optional().default(""),
  marks: z.number().positive().optional().default(1),
});

const examCreateSchema = z.object({
  courseId: z.number().int().positive(),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(2000).optional().default(""),
  instructions: z.string().trim().max(2000).optional().default(""),
  durationMinutes: z.number().int().positive().max(300).optional().default(30),
  startAt: z.string().trim().min(4).max(60),
  endAt: z.string().trim().min(4).max(60),
  isPublished: z.boolean().optional().default(false),
  assignedStudentIds: z.array(z.number().int().positive()).optional().default([]),
  questions: z.array(examQuestionSchema).min(1),
});

const examUpdateSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  instructions: z.string().trim().max(2000).optional(),
  durationMinutes: z.number().int().positive().max(300).optional(),
  startAt: z.string().trim().min(4).max(60).optional(),
  endAt: z.string().trim().min(4).max(60).optional(),
  isPublished: z.boolean().optional(),
  assignedStudentIds: z.array(z.number().int().positive()).optional(),
  questions: z.array(examQuestionSchema).optional(),
});

const evaluateAttemptSchema = z.object({
  evaluations: z.array(
    z.object({
      questionId: z.number().int().positive(),
      marksAwarded: z.number().min(0),
      feedback: z.string().trim().max(500).optional().default(""),
    })
  ),
});

function parseIsoDate(ts: string, label: string): Date {
  const dt = new Date(ts);
  if (Number.isNaN(dt.getTime())) {
    throw new AppError("BAD_USER_INPUT", `Invalid ${label} date/time format.`);
  }
  return dt;
}

function assertExamManagementScope(
  actor: AuthenticatedUser,
  exam: { createdBy: number; course: { professorId: number; departmentId: number | null } },
  actionLabel: string
): void {
  const scope = getEffectiveHierarchyScope(actor);
  if (scope === "super_admin") return;
  if (scope === "hod") {
    if (!actor.departmentId || exam.course.departmentId !== actor.departmentId) {
      throw new AppError("FORBIDDEN", `Cannot ${actionLabel} outside your department.`);
    }
    return;
  }
  if (scope === "professor") {
    if (exam.createdBy !== actor.id && exam.course.professorId !== actor.id) {
      throw new AppError("FORBIDDEN", `Cannot ${actionLabel} for another professor's examination.`);
    }
    return;
  }
  throw new AppError("FORBIDDEN", `Insufficient permissions to ${actionLabel}.`);
}

export async function listExams(prisma: PrismaClient, user: AuthenticatedUser) {
  const scope = getEffectiveHierarchyScope(user);

  if (scope === "student") {
    const assignments = await prisma.examAssignment.findMany({
      where: {
        studentId: user.id,
        exam: { isPublished: true },
      },
      include: {
        exam: {
          include: {
            course: { select: { code: true, name: true } },
            creator: { select: { fullName: true } },
            _count: { select: { questions: true, assignments: true, attempts: true } },
            attempts: { where: { studentId: user.id } },
          },
        },
      },
      orderBy: { exam: { startAt: "desc" } },
    });

    return assignments.map(({ exam }) => {
      const att = exam.attempts[0] ?? null;
      return {
        id: exam.id,
        courseId: exam.courseId,
        courseCode: exam.course.code,
        courseName: exam.course.name,
        professorName: exam.creator.fullName,
        title: exam.title,
        description: exam.description,
        instructions: exam.instructions,
        durationMinutes: exam.durationMinutes,
        startAt: exam.startAt.toISOString(),
        endAt: exam.endAt.toISOString(),
        isPublished: exam.isPublished,
        resultsPublished: exam.resultsPublished,
        questionCount: exam._count.questions,
        assignedCount: exam._count.assignments,
        attemptCount: exam._count.attempts,
        attemptId: att?.id ?? null,
        attemptStatus: att?.status ?? null,
        // Strictly hide marks until results are explicitly published
        totalScore: exam.resultsPublished && att ? Number(att.totalScore) : null,
        maxScore: exam.resultsPublished && att ? Number(att.maxScore) : null,
        submittedAt: att?.submittedAt?.toISOString() ?? null,
        createdAt: exam.createdAt.toISOString(),
      };
    });
  }

  let whereClause: Prisma.ExaminationWhereInput | undefined;
  if (scope === "professor") {
    whereClause = {
      OR: [{ createdBy: user.id }, { course: { professorId: user.id } }],
    };
  } else if (scope === "hod") {
    if (!user.departmentId) {
      return [];
    }
    whereClause = { course: { departmentId: user.departmentId } };
  }

  const exams = await prisma.examination.findMany({
    where: whereClause,
    include: {
      course: { select: { code: true, name: true } },
      creator: { select: { fullName: true } },
      _count: { select: { questions: true, assignments: true, attempts: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return exams.map((exam) => ({
    id: exam.id,
    courseId: exam.courseId,
    courseCode: exam.course.code,
    courseName: exam.course.name,
    professorName: exam.creator.fullName,
    title: exam.title,
    description: exam.description,
    instructions: exam.instructions,
    durationMinutes: exam.durationMinutes,
    startAt: exam.startAt.toISOString(),
    endAt: exam.endAt.toISOString(),
    isPublished: exam.isPublished,
    resultsPublished: exam.resultsPublished,
    questionCount: exam._count.questions,
    assignedCount: exam._count.assignments,
    attemptCount: exam._count.attempts,
    attemptId: null,
    attemptStatus: null,
    totalScore: null,
    maxScore: null,
    submittedAt: null,
    createdAt: exam.createdAt.toISOString(),
  }));
}

export async function getExamDetail(
  prisma: PrismaClient,
  user: AuthenticatedUser,
  examId: number
) {
  const scope = getEffectiveHierarchyScope(user);
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    include: {
      course: { select: { code: true, name: true, professorId: true, departmentId: true } },
      creator: { select: { fullName: true } },
      questions: { orderBy: { orderIndex: "asc" } },
    },
  });
  if (!exam) {
    throw new AppError("NOT_FOUND", "Examination not found.");
  }

  if (scope === "student") {
    const assigned = await prisma.examAssignment.findUnique({
      where: { examId_studentId: { examId, studentId: user.id } },
    });
    if (!assigned || !exam.isPublished) {
      throw new AppError("FORBIDDEN", "This examination is not available to you.");
    }

    const attempt = await prisma.examAttempt.findUnique({
      where: { examId_studentId: { examId, studentId: user.id } },
      include: { answers: true },
    });

    return {
      id: exam.id,
      courseId: exam.courseId,
      courseCode: exam.course.code,
      courseName: exam.course.name,
      professorName: exam.creator.fullName,
      title: exam.title,
      description: exam.description,
      instructions: exam.instructions,
      durationMinutes: exam.durationMinutes,
      startAt: exam.startAt.toISOString(),
      endAt: exam.endAt.toISOString(),
      isPublished: exam.isPublished,
      resultsPublished: exam.resultsPublished,
      assignedStudentIds: [],
      // Never expose correctAnswer to students under any condition
      questions: exam.questions.map((q) => ({
        id: q.id,
        orderIndex: q.orderIndex,
        questionType: q.questionType,
        prompt: q.prompt,
        options: Array.isArray(q.optionsJson) ? (q.optionsJson as string[]) : [],
        correctAnswer: null,
        marks: Number(q.marks),
      })),
      myAttempt: attempt
        ? {
            id: attempt.id,
            examId: attempt.examId,
            studentId: attempt.studentId,
            studentName: user.fullName,
            studentCode: null,
            status: attempt.status,
            startedAt: attempt.startedAt.toISOString(),
            submittedAt: attempt.submittedAt?.toISOString() ?? null,
            // Strictly mask all scores & correctness until resultsPublished === true
            objectiveScore: exam.resultsPublished ? Number(attempt.objectiveScore) : null,
            subjectiveScore: exam.resultsPublished ? Number(attempt.subjectiveScore) : null,
            totalScore: exam.resultsPublished ? Number(attempt.totalScore) : null,
            maxScore: Number(attempt.maxScore),
            evaluatedAt: exam.resultsPublished ? attempt.evaluatedAt?.toISOString() ?? null : null,
            answers: attempt.answers.map((a) => ({
              id: a.id,
              questionId: a.questionId,
              answerText: a.answerText,
              isCorrect: exam.resultsPublished ? a.isCorrect : null,
              marksAwarded: exam.resultsPublished ? Number(a.marksAwarded) : null,
              feedback: exam.resultsPublished ? a.feedback : "",
            })),
          }
        : null,
      attempts: [],
    };
  }

  assertExamManagementScope(user, exam, "view or manage this examination");

  const [assignments, attempts] = await Promise.all([
    prisma.examAssignment.findMany({
      where: { examId },
      select: { studentId: true },
    }),
    prisma.examAttempt.findMany({
      where: { examId },
      include: {
        student: {
          select: { fullName: true, studentProfile: { select: { studentCode: true } } },
        },
        answers: true,
      },
      orderBy: { startedAt: "desc" },
    }),
  ]);

  return {
    id: exam.id,
    courseId: exam.courseId,
    courseCode: exam.course.code,
    courseName: exam.course.name,
    professorName: exam.creator.fullName,
    title: exam.title,
    description: exam.description,
    instructions: exam.instructions,
    durationMinutes: exam.durationMinutes,
    startAt: exam.startAt.toISOString(),
    endAt: exam.endAt.toISOString(),
    isPublished: exam.isPublished,
    resultsPublished: exam.resultsPublished,
    assignedStudentIds: assignments.map((a) => a.studentId),
    questions: exam.questions.map((q) => ({
      id: q.id,
      orderIndex: q.orderIndex,
      questionType: q.questionType,
      prompt: q.prompt,
      options: Array.isArray(q.optionsJson) ? (q.optionsJson as string[]) : [],
      correctAnswer: q.correctAnswer,
      marks: Number(q.marks),
    })),
    myAttempt: null,
    attempts: attempts.map((att) => ({
      id: att.id,
      examId: att.examId,
      studentId: att.studentId,
      studentName: att.student.fullName,
      studentCode: att.student.studentProfile?.studentCode ?? null,
      status: att.status,
      startedAt: att.startedAt.toISOString(),
      submittedAt: att.submittedAt?.toISOString() ?? null,
      objectiveScore: Number(att.objectiveScore),
      subjectiveScore: Number(att.subjectiveScore),
      totalScore: Number(att.totalScore),
      maxScore: Number(att.maxScore),
      evaluatedAt: att.evaluatedAt?.toISOString() ?? null,
      answers: att.answers.map((a) => ({
        id: a.id,
        questionId: a.questionId,
        answerText: a.answerText,
        isCorrect: a.isCorrect,
        marksAwarded: Number(a.marksAwarded),
        feedback: a.feedback,
      })),
    })),
  };
}

export async function createExam(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  rawInput: unknown
) {
  const parsed = examCreateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid exam input.");
  }
  const input = parsed.data;
  const startAt = parseIsoDate(input.startAt, "startAt");
  const endAt = parseIsoDate(input.endAt, "endAt");
  if (endAt <= startAt) {
    throw new AppError("BAD_USER_INPUT", "End time must be after start time.");
  }

  const course = await prisma.course.findUnique({ where: { id: input.courseId } });
  if (!course) {
    throw new AppError("NOT_FOUND", "Course not found.");
  }

  const scope = getEffectiveHierarchyScope(actor);
  if (scope === "professor" && course.professorId !== actor.id) {
    throw new AppError("FORBIDDEN", "Cannot create an exam for another professor's course.");
  }
  if (scope === "hod" && (!actor.departmentId || course.departmentId !== actor.departmentId)) {
    throw new AppError("FORBIDDEN", "Cannot create an exam outside your department.");
  }
  if (scope === "student") {
    throw new AppError("FORBIDDEN", "Students cannot create examinations.");
  }

  const examId = await prisma.$transaction(async (tx) => {
    const exam = await tx.examination.create({
      data: {
        courseId: input.courseId,
        title: input.title,
        description: input.description,
        instructions: input.instructions,
        durationMinutes: input.durationMinutes,
        startAt,
        endAt,
        isPublished: input.isPublished,
        createdBy: actor.id,
      },
    });

    await tx.examQuestion.createMany({
      data: input.questions.map((q, idx) => ({
        examId: exam.id,
        orderIndex: idx,
        questionType: q.questionType,
        prompt: q.prompt,
        optionsJson: q.options,
        correctAnswer: q.correctAnswer,
        marks: new Prisma.Decimal(q.marks.toFixed(2)),
      })),
    });

    let targetStudents = [...new Set(input.assignedStudentIds)];
    if (targetStudents.length === 0) {
      const regs = await tx.courseRegistration.findMany({
        where: { courseId: input.courseId },
        select: { studentId: true },
      });
      targetStudents = regs.map((r) => r.studentId);
    }

    if (targetStudents.length > 0) {
      await tx.examAssignment.createMany({
        data: targetStudents.map((studentId) => ({ examId: exam.id, studentId })),
        skipDuplicates: true,
      });
    }

    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "EXAM_CREATED",
      entity: "examination",
      entityId: exam.id,
      metadata: { title: exam.title, isPublished: exam.isPublished },
    });

    return exam.id;
  });

  return getExamDetail(prisma, actor, examId);
}

export async function updateExam(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  examId: number,
  rawInput: unknown
) {
  const parsed = examUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid exam update.");
  }
  const input = parsed.data;
  const existing = await prisma.examination.findUnique({
    where: { id: examId },
    include: { course: { select: { professorId: true, departmentId: true } } },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Examination not found.");
  }
  assertExamManagementScope(actor, existing, "edit this examination");

  await prisma.$transaction(async (tx) => {
    const startAt = input.startAt ? parseIsoDate(input.startAt, "startAt") : existing.startAt;
    const endAt = input.endAt ? parseIsoDate(input.endAt, "endAt") : existing.endAt;
    if (endAt <= startAt) {
      throw new AppError("BAD_USER_INPUT", "End time must be after start time.");
    }

    await tx.examination.update({
      where: { id: examId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
        ...(input.durationMinutes !== undefined ? { durationMinutes: input.durationMinutes } : {}),
        startAt,
        endAt,
        ...(input.isPublished !== undefined ? { isPublished: input.isPublished } : {}),
      },
    });

    if (input.assignedStudentIds !== undefined) {
      await tx.examAssignment.deleteMany({ where: { examId } });
      const uniqueIds = [...new Set(input.assignedStudentIds)];
      if (uniqueIds.length > 0) {
        await tx.examAssignment.createMany({
          data: uniqueIds.map((studentId) => ({ examId, studentId })),
          skipDuplicates: true,
        });
      }
    }

    if (input.questions !== undefined) {
      const attemptCount = await tx.examAttempt.count({ where: { examId } });
      if (attemptCount > 0) {
        throw new AppError(
          "CONFLICT",
          "Cannot replace exam questions after students have already started attempts."
        );
      }
      await tx.examQuestion.deleteMany({ where: { examId } });
      await tx.examQuestion.createMany({
        data: input.questions.map((q, idx) => ({
          examId,
          orderIndex: idx,
          questionType: q.questionType,
          prompt: q.prompt,
          optionsJson: q.options,
          correctAnswer: q.correctAnswer,
          marks: new Prisma.Decimal(q.marks.toFixed(2)),
        })),
      });
    }
  });

  return getExamDetail(prisma, actor, examId);
}

export async function deleteExam(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  examId: number
) {
  const existing = await prisma.examination.findUnique({
    where: { id: examId },
    include: { course: { select: { professorId: true, departmentId: true } } },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Examination not found.");
  }
  assertExamManagementScope(actor, existing, "delete this examination");

  try {
    await prisma.examination.delete({ where: { id: examId } });
    await recordAuditLog(prisma, {
      actorUserId: actor.id,
      action: "EXAM_DELETED",
      entity: "examination",
      entityId: examId,
      metadata: { title: existing.title },
    });
    return { deleted: true, id: examId };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
      throw new AppError(
        "CONFLICT",
        "Examination has student attempt records that must be retained for audit purposes."
      );
    }
    throw err;
  }
}

export async function startExamAttempt(
  prisma: PrismaClient,
  student: AuthenticatedUser,
  examId: number
) {
  const now = new Date();
  const exam = await prisma.examination.findUnique({
    where: { id: examId },
    include: { questions: true },
  });
  if (!exam || !exam.isPublished) {
    throw new AppError("NOT_FOUND", "Published examination not found.");
  }

  const assigned = await prisma.examAssignment.findUnique({
    where: { examId_studentId: { examId, studentId: student.id } },
  });
  if (!assigned) {
    throw new AppError("FORBIDDEN", "You are not assigned to this examination.");
  }

  if (now < exam.startAt) {
    throw new AppError("FORBIDDEN", "Examination has not opened yet.");
  }
  if (now > exam.endAt) {
    throw new AppError("FORBIDDEN", "Examination availability window has closed.");
  }

  const existing = await prisma.examAttempt.findUnique({
    where: { examId_studentId: { examId, studentId: student.id } },
    include: { answers: true },
  });
  if (existing) {
    if (existing.status !== "InProgress") {
      throw new AppError("CONFLICT", "You have already submitted this examination.");
    }
    return {
      id: existing.id,
      examId: existing.examId,
      studentId: existing.studentId,
      studentName: student.fullName,
      studentCode: null,
      status: existing.status,
      startedAt: existing.startedAt.toISOString(),
      submittedAt: null,
      objectiveScore: null,
      subjectiveScore: null,
      totalScore: null,
      maxScore: Number(existing.maxScore),
      evaluatedAt: null,
      answers: existing.answers.map((a) => ({
        id: a.id,
        questionId: a.questionId,
        answerText: a.answerText,
        isCorrect: null,
        marksAwarded: null,
        feedback: "",
      })),
    };
  }

  const maxScore = exam.questions.reduce((sum, q) => sum + Number(q.marks), 0);
  const created = await prisma.examAttempt.create({
    data: {
      examId,
      studentId: student.id,
      status: "InProgress",
      maxScore: new Prisma.Decimal(maxScore.toFixed(2)),
    },
  });

  return {
    id: created.id,
    examId: created.examId,
    studentId: created.studentId,
    studentName: student.fullName,
    studentCode: null,
    status: created.status,
    startedAt: created.startedAt.toISOString(),
    submittedAt: null,
    objectiveScore: null,
    subjectiveScore: null,
    totalScore: null,
    maxScore: Number(created.maxScore),
    evaluatedAt: null,
    answers: [],
  };
}

export async function saveExamProgress(
  prisma: PrismaClient,
  student: AuthenticatedUser,
  examId: number,
  answers: Array<{ questionId: number; answerText: string }>
) {
  const attempt = await prisma.examAttempt.findUnique({
    where: { examId_studentId: { examId, studentId: student.id } },
  });
  if (!attempt) {
    throw new AppError("NOT_FOUND", "Start the examination before saving answers.");
  }
  if (attempt.status !== "InProgress") {
    throw new AppError("CONFLICT", "Submitted examinations cannot be modified.");
  }

  const validQuestions = await prisma.examQuestion.findMany({
    where: { examId },
    select: { id: true },
  });
  const validSet = new Set(validQuestions.map((q) => q.id));

  await prisma.$transaction(async (tx) => {
    for (const ans of answers) {
      if (!validSet.has(ans.questionId)) continue;
      await tx.examAnswer.upsert({
        where: { attemptId_questionId: { attemptId: attempt.id, questionId: ans.questionId } },
        create: {
          attemptId: attempt.id,
          questionId: ans.questionId,
          answerText: ans.answerText,
        },
        update: {
          answerText: ans.answerText,
        },
      });
    }
  });

  return { saved: true, attemptId: attempt.id };
}

export async function submitExamAttempt(
  prisma: PrismaClient,
  student: AuthenticatedUser,
  examId: number,
  answers: Array<{ questionId: number; answerText: string }>
) {
  const answerMap = new Map(answers.map((a) => [a.questionId, a.answerText.trim()]));

  return prisma.$transaction(async (tx) => {
    const attempt = await tx.examAttempt.findUnique({
      where: { examId_studentId: { examId, studentId: student.id } },
    });
    if (!attempt) {
      throw new AppError("NOT_FOUND", "No active examination attempt found.");
    }
    if (attempt.status !== "InProgress") {
      throw new AppError("CONFLICT", "Examination attempt has already been submitted.");
    }

    const questions = await tx.examQuestion.findMany({ where: { examId } });
    let objScore = 0;

    for (const q of questions) {
      const ansText = answerMap.get(q.id) ?? "";
      let isCorrect: boolean | null = null;
      let marksAwarded = 0;

      if (q.questionType === "mcq" || q.questionType === "true_false") {
        isCorrect = ansText.toLowerCase() === q.correctAnswer.trim().toLowerCase();
        marksAwarded = isCorrect ? Number(q.marks) : 0;
        objScore += marksAwarded;
      }

      await tx.examAnswer.upsert({
        where: { attemptId_questionId: { attemptId: attempt.id, questionId: q.id } },
        create: {
          attemptId: attempt.id,
          questionId: q.id,
          answerText: ansText,
          isCorrect,
          marksAwarded: new Prisma.Decimal(marksAwarded.toFixed(2)),
        },
        update: {
          answerText: ansText,
          isCorrect,
          marksAwarded: new Prisma.Decimal(marksAwarded.toFixed(2)),
        },
      });
    }

    // All submitted attempts ALWAYS enter "Submitted" (awaiting professor review).
    // Students cannot see scores or correctness until explicit evaluation & result publication.
    const updated = await tx.examAttempt.update({
      where: { id: attempt.id },
      data: {
        status: "Submitted",
        submittedAt: new Date(),
        objectiveScore: new Prisma.Decimal(objScore.toFixed(2)),
        totalScore: new Prisma.Decimal(objScore.toFixed(2)),
      },
    });

    return {
      submitted: true,
      attemptStatus: updated.status,
      attemptId: updated.id,
    };
  });
}

export async function evaluateExamAttempt(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  attemptId: number,
  rawInput: unknown
) {
  const parsed = evaluateAttemptSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new AppError("BAD_USER_INPUT", parsed.error.issues[0]?.message || "Invalid evaluation.");
  }

  return prisma.$transaction(async (tx) => {
    const attempt = await tx.examAttempt.findUnique({
      where: { id: attemptId },
      include: {
        exam: {
          include: {
            questions: true,
            course: { select: { professorId: true, departmentId: true } },
          },
        },
        student: { select: { fullName: true, studentProfile: { select: { studentCode: true } } } },
      },
    });
    if (!attempt) {
      throw new AppError("NOT_FOUND", "Exam attempt not found.");
    }
    assertExamManagementScope(actor, attempt.exam, "evaluate attempts");

    const qMap = new Map(attempt.exam.questions.map((q) => [q.id, q]));
    for (const ev of parsed.data.evaluations) {
      const q = qMap.get(ev.questionId);
      if (!q) continue;
      if (ev.marksAwarded > Number(q.marks)) {
        throw new AppError(
          "BAD_USER_INPUT",
          `Awarded marks for question ${ev.questionId} exceed max marks (${Number(q.marks)}).`
        );
      }
      await tx.examAnswer.updateMany({
        where: { attemptId, questionId: ev.questionId },
        data: {
          marksAwarded: new Prisma.Decimal(ev.marksAwarded.toFixed(2)),
          feedback: ev.feedback,
        },
      });
    }

    const allAnswers = await tx.examAnswer.findMany({
      where: { attemptId },
      include: { question: { select: { questionType: true } } },
    });

    let objScore = 0;
    let subjScore = 0;
    for (const a of allAnswers) {
      if (a.question.questionType === "short_answer") {
        subjScore += Number(a.marksAwarded);
      } else {
        objScore += Number(a.marksAwarded);
      }
    }
    const total = objScore + subjScore;

    const updated = await tx.examAttempt.update({
      where: { id: attemptId },
      data: {
        objectiveScore: new Prisma.Decimal(objScore.toFixed(2)),
        subjectiveScore: new Prisma.Decimal(subjScore.toFixed(2)),
        totalScore: new Prisma.Decimal(total.toFixed(2)),
        status: "Evaluated",
        evaluatedBy: actor.id,
        evaluatedAt: new Date(),
      },
      include: { answers: true },
    });

    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "EXAM_ATTEMPT_EVALUATED",
      entity: "exam_attempt",
      entityId: attemptId,
      metadata: { totalScore: Number(updated.totalScore) },
    });

    return {
      id: updated.id,
      examId: updated.examId,
      studentId: updated.studentId,
      studentName: attempt.student.fullName,
      studentCode: attempt.student.studentProfile?.studentCode ?? null,
      status: updated.status,
      startedAt: updated.startedAt.toISOString(),
      submittedAt: updated.submittedAt?.toISOString() ?? null,
      objectiveScore: Number(updated.objectiveScore),
      subjectiveScore: Number(updated.subjectiveScore),
      totalScore: Number(updated.totalScore),
      maxScore: Number(updated.maxScore),
      evaluatedAt: updated.evaluatedAt?.toISOString() ?? null,
      answers: updated.answers.map((a) => ({
        id: a.id,
        questionId: a.questionId,
        answerText: a.answerText,
        isCorrect: a.isCorrect,
        marksAwarded: Number(a.marksAwarded),
        feedback: a.feedback,
      })),
    };
  });
}

export async function publishExamResults(
  prisma: PrismaClient,
  actor: AuthenticatedUser,
  examId: number
) {
  const existing = await prisma.examination.findUnique({
    where: { id: examId },
    include: { course: { select: { professorId: true, departmentId: true } } },
  });
  if (!existing) {
    throw new AppError("NOT_FOUND", "Examination not found.");
  }
  assertExamManagementScope(actor, existing, "publish results");

  // Ensure all submitted attempts have been reviewed & evaluated before publishing results
  const unevaluatedCount = await prisma.examAttempt.count({
    where: { examId, status: "Submitted" },
  });
  if (unevaluatedCount > 0) {
    throw new AppError(
      "CONFLICT",
      `Cannot publish results while ${unevaluatedCount} submitted attempt${unevaluatedCount === 1 ? "" : "s"} remain unevaluated.`
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.examination.update({
      where: { id: examId },
      data: { resultsPublished: true },
    });
    await recordAuditLog(tx, {
      actorUserId: actor.id,
      action: "EXAM_RESULTS_PUBLISHED",
      entity: "examination",
      entityId: examId,
    });
  });
  return { resultsPublished: true, examId };
}
