/**
 * Safe, repeatable SQLite-to-MySQL Migration Utility for CampusDesk Academic ERP.
 *
 * Features:
 * - Reads from an explicitly supplied SQLite database file (read-only; never mutates source).
 * - Supports `--dry-run` to inspect row counts and validate structure without writing.
 * - Preserves PBKDF2 password hashes (compatible with campusdesk-api), IDs, and relationships.
 * - Imports in strict foreign-key dependency order inside a Prisma transaction.
 * - Idempotent via skipDuplicates / upsert so re-running does not duplicate records.
 * - Verifies per-table source vs. destination row counts and monetary aggregates.
 *
 * Usage:
 *   npx tsx scripts/migrate-sqlite-to-mysql.ts --source ../campusdesk-demo/backend/data/campusdesk_erp.db --dry-run
 *   npx tsx scripts/migrate-sqlite-to-mysql.ts --source ../campusdesk-demo/backend/data/campusdesk_erp.db
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  Prisma,
  PrismaClient,
  type CourseStatus,
  type ExamAttemptStatus,
  type ExamQuestionType,
  type FeeStatus,
  type PaymentStatus,
  type ProfileApprovalAction,
  type ProfileStatus,
  type ProfileType,
  type RegistrationStatus,
  type SubmissionStatus,
  type UserRole,
} from "@prisma/client";

export interface MigrationReport {
  sourcePath: string;
  dryRun: boolean;
  tables: Record<string, { sourceCount: number; destinationCount: number }>;
  feeTotals: {
    sourceAssigned: number;
    destinationAssigned: number;
    sourcePaid: number;
    destinationPaid: number;
  };
}

function readSqliteTable(sqlitePath: string, tableName: string): Array<Record<string, unknown>> {
  const out = execFileSync(
    "sqlite3",
    ["-readonly", "-json", sqlitePath, `SELECT * FROM ${tableName};`],
    { encoding: "utf-8", maxBuffer: 50 * 1024 * 1024 }
  ).trim();
  if (!out) return [];
  return JSON.parse(out) as Array<Record<string, unknown>>;
}

function toDate(val: unknown): Date {
  if (!val || typeof val !== "string") return new Date();
  const normalized = val.includes("T") ? val : val.replace(" ", "T") + "Z";
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function toNullableDate(val: unknown): Date | null {
  if (!val || typeof val !== "string") return null;
  return toDate(val);
}

function toJsonArray(val: unknown): Prisma.InputJsonValue {
  if (Array.isArray(val)) return val as Prisma.InputJsonValue;
  if (typeof val === "string") {
    try {
      return JSON.parse(val) as Prisma.InputJsonValue;
    } catch {
      return [];
    }
  }
  return [];
}

function toDec(val: unknown, fallback = "0.00"): Prisma.Decimal {
  if (val === null || val === undefined) return new Prisma.Decimal(fallback);
  return new Prisma.Decimal(Number(val).toFixed(2));
}

export async function migrateSqliteToMySql(options: {
  sourcePath: string;
  dryRun: boolean;
  prisma: PrismaClient;
}): Promise<MigrationReport> {
  const resolvedSource = path.resolve(options.sourcePath);
  if (!fs.existsSync(resolvedSource)) {
    throw new Error(`SQLite source database not found: ${resolvedSource}`);
  }

  const tableNames = [
    "departments",
    "users",
    "user_sessions",
    "student_profiles",
    "professor_profiles",
    "profile_approval_history",
    "courses",
    "course_registrations",
    "course_activities",
    "activity_submissions",
    "library_books",
    "fee_assignments",
    "payment_transactions",
    "examinations",
    "exam_assignments",
    "exam_questions",
    "exam_attempts",
    "exam_answers",
  ] as const;

  const sourceData: Record<string, Array<Record<string, unknown>>> = {};
  for (const t of tableNames) {
    sourceData[t] = readSqliteTable(resolvedSource, t);
  }

  const sourceFeeAssigned = Number(
    sourceData.fee_assignments.reduce((s, r) => s + Number(r.amount || 0), 0).toFixed(2)
  );
  const sourceFeePaid = Number(
    sourceData.fee_assignments.reduce((s, r) => s + Number(r.paid_amount || 0), 0).toFixed(2)
  );

  if (!options.dryRun) {
    await options.prisma.$transaction(async (tx) => {
      if (sourceData.departments.length) {
        await tx.department.createMany({
          data: sourceData.departments.map((r) => ({
            id: Number(r.id),
            code: String(r.code),
            name: String(r.name),
            createdAt: toDate(r.created_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.users.length) {
        await tx.user.createMany({
          data: sourceData.users.map((r) => ({
            id: Number(r.id),
            username: String(r.username),
            email: String(r.email),
            passwordHash: String(r.password_hash),
            role: String(r.role) as UserRole,
            fullName: String(r.full_name),
            departmentId: r.department_id != null ? Number(r.department_id) : null,
            isActive: Boolean(r.is_active),
            createdAt: toDate(r.created_at),
            updatedAt: toDate(r.updated_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.user_sessions.length) {
        await tx.userSession.createMany({
          data: sourceData.user_sessions.map((r) => ({
            tokenHash: String(r.token_hash),
            userId: Number(r.user_id),
            expiresAt: toDate(r.expires_at),
            revokedAt: toNullableDate(r.revoked_at),
            createdAt: toDate(r.created_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.student_profiles.length) {
        await tx.studentProfile.createMany({
          data: sourceData.student_profiles.map((r) => ({
            id: Number(r.id),
            userId: Number(r.user_id),
            studentCode: String(r.student_code),
            photoUrl: String(r.photo_url ?? ""),
            phone: String(r.phone ?? ""),
            address: String(r.address ?? ""),
            program: String(r.program ?? ""),
            academicYear: String(r.academic_year ?? ""),
            guardianContact: String(r.guardian_contact ?? ""),
            bio: String(r.bio ?? ""),
            status: String(r.status) as ProfileStatus,
            rejectionReason: String(r.rejection_reason ?? ""),
            submittedAt: toNullableDate(r.submitted_at),
            reviewedAt: toNullableDate(r.reviewed_at),
            reviewedBy: r.reviewed_by != null ? Number(r.reviewed_by) : null,
            createdAt: toDate(r.created_at),
            updatedAt: toDate(r.updated_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.professor_profiles.length) {
        await tx.professorProfile.createMany({
          data: sourceData.professor_profiles.map((r) => ({
            id: Number(r.id),
            userId: Number(r.user_id),
            professorCode: String(r.professor_code),
            photoUrl: String(r.photo_url ?? ""),
            phone: String(r.phone ?? ""),
            officeLocation: String(r.office_location ?? ""),
            designation: String(r.designation ?? ""),
            qualification: String(r.qualification ?? ""),
            specialization: String(r.specialization ?? ""),
            bio: String(r.bio ?? ""),
            status: String(r.status) as ProfileStatus,
            rejectionReason: String(r.rejection_reason ?? ""),
            submittedAt: toNullableDate(r.submitted_at),
            reviewedAt: toNullableDate(r.reviewed_at),
            reviewedBy: r.reviewed_by != null ? Number(r.reviewed_by) : null,
            createdAt: toDate(r.created_at),
            updatedAt: toDate(r.updated_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.profile_approval_history.length) {
        await tx.profileApprovalHistory.createMany({
          data: sourceData.profile_approval_history.map((r) => ({
            id: Number(r.id),
            profileType: String(r.profile_type) as ProfileType,
            profileId: Number(r.profile_id),
            action: String(r.action) as ProfileApprovalAction,
            actorUserId: r.actor_user_id != null ? Number(r.actor_user_id) : null,
            reason: String(r.reason ?? ""),
            createdAt: toDate(r.created_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.courses.length) {
        await tx.course.createMany({
          data: sourceData.courses.map((r) => ({
            id: Number(r.id),
            code: String(r.code),
            name: String(r.name),
            description: String(r.description ?? ""),
            departmentId: r.department_id != null ? Number(r.department_id) : null,
            professorId: Number(r.professor_id),
            academicYear: String(r.academic_year ?? "2026-2027"),
            duration: String(r.duration ?? "16 Weeks"),
            learningMaterial: String(r.learning_material ?? ""),
            status: String(r.status) as CourseStatus,
            createdAt: toDate(r.created_at),
            updatedAt: toDate(r.updated_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.course_registrations.length) {
        await tx.courseRegistration.createMany({
          data: sourceData.course_registrations.map((r) => ({
            id: Number(r.id),
            courseId: Number(r.course_id),
            studentId: Number(r.student_id),
            status: String(r.status) as RegistrationStatus,
            progressPercent: Number(r.progress_percent ?? 0),
            registeredAt: toDate(r.registered_at),
            completedAt: toNullableDate(r.completed_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.course_activities.length) {
        await tx.courseActivity.createMany({
          data: sourceData.course_activities.map((r) => ({
            id: Number(r.id),
            courseId: Number(r.course_id),
            title: String(r.title),
            instructions: String(r.instructions ?? ""),
            questionsJson: toJsonArray(r.questions_json),
            maxMarks: toDec(r.max_marks, "10.00"),
            deadline: String(r.deadline ?? ""),
            isPublished: Boolean(r.is_published),
            createdBy: Number(r.created_by),
            createdAt: toDate(r.created_at),
            updatedAt: toDate(r.updated_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.activity_submissions.length) {
        await tx.activitySubmission.createMany({
          data: sourceData.activity_submissions.map((r) => ({
            id: Number(r.id),
            activityId: Number(r.activity_id),
            studentId: Number(r.student_id),
            answersJson: toJsonArray(r.answers_json),
            status: String(r.status) as SubmissionStatus,
            marksAwarded: r.marks_awarded != null ? toDec(r.marks_awarded) : null,
            feedback: String(r.feedback ?? ""),
            submittedAt: toDate(r.submitted_at),
            gradedAt: toNullableDate(r.graded_at),
            gradedBy: r.graded_by != null ? Number(r.graded_by) : null,
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.library_books.length) {
        await tx.libraryBook.createMany({
          data: sourceData.library_books.map((r) => ({
            id: Number(r.id),
            title: String(r.title),
            description: String(r.description ?? ""),
            subject: String(r.subject ?? "General"),
            departmentId: r.department_id != null ? Number(r.department_id) : null,
            fileName: String(r.file_name),
            storedPath: String(r.stored_path),
            fileSizeBytes: Number(r.file_size_bytes ?? 0),
            mimeType: String(r.mime_type ?? "application/pdf"),
            uploadedBy: Number(r.uploaded_by),
            createdAt: toDate(r.created_at),
            updatedAt: toDate(r.updated_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.fee_assignments.length) {
        await tx.feeAssignment.createMany({
          data: sourceData.fee_assignments.map((r) => ({
            id: Number(r.id),
            studentId: Number(r.student_id),
            assignedBy: Number(r.assigned_by),
            title: String(r.title),
            description: String(r.description ?? ""),
            amount: toDec(r.amount),
            paidAmount: toDec(r.paid_amount),
            dueDate: String(r.due_date),
            status: String(r.status) as FeeStatus,
            createdAt: toDate(r.created_at),
            updatedAt: toDate(r.updated_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.payment_transactions.length) {
        await tx.paymentTransaction.createMany({
          data: sourceData.payment_transactions.map((r) => ({
            id: Number(r.id),
            receiptNumber: String(r.receipt_number),
            feeAssignmentId: Number(r.fee_assignment_id),
            studentId: Number(r.student_id),
            amount: toDec(r.amount),
            status: String(r.status) as PaymentStatus,
            paymentMethodLabel: String(r.payment_method_label ?? "Simulated Demo Gateway"),
            isSimulated: Boolean(r.is_simulated ?? 1),
            failureReason: String(r.failure_reason ?? ""),
            createdAt: toDate(r.created_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.examinations.length) {
        await tx.examination.createMany({
          data: sourceData.examinations.map((r) => ({
            id: Number(r.id),
            courseId: Number(r.course_id),
            title: String(r.title),
            description: String(r.description ?? ""),
            instructions: String(r.instructions ?? ""),
            durationMinutes: Number(r.duration_minutes ?? 30),
            startAt: toDate(r.start_at),
            endAt: toDate(r.end_at),
            isPublished: Boolean(r.is_published),
            resultsPublished: Boolean(r.results_published),
            createdBy: Number(r.created_by),
            createdAt: toDate(r.created_at),
            updatedAt: toDate(r.updated_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.exam_assignments.length) {
        await tx.examAssignment.createMany({
          data: sourceData.exam_assignments.map((r) => ({
            id: Number(r.id),
            examId: Number(r.exam_id),
            studentId: Number(r.student_id),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.exam_questions.length) {
        await tx.examQuestion.createMany({
          data: sourceData.exam_questions.map((r) => ({
            id: Number(r.id),
            examId: Number(r.exam_id),
            orderIndex: Number(r.order_index ?? 0),
            questionType: String(r.question_type) as ExamQuestionType,
            prompt: String(r.prompt),
            optionsJson: toJsonArray(r.options_json),
            correctAnswer: String(r.correct_answer ?? ""),
            marks: toDec(r.marks, "1.00"),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.exam_attempts.length) {
        await tx.examAttempt.createMany({
          data: sourceData.exam_attempts.map((r) => ({
            id: Number(r.id),
            examId: Number(r.exam_id),
            studentId: Number(r.student_id),
            status: String(r.status) as ExamAttemptStatus,
            startedAt: toDate(r.started_at),
            submittedAt: toNullableDate(r.submitted_at),
            objectiveScore: toDec(r.objective_score),
            subjectiveScore: toDec(r.subjective_score),
            totalScore: toDec(r.total_score),
            maxScore: toDec(r.max_score),
            evaluatedBy: r.evaluated_by != null ? Number(r.evaluated_by) : null,
            evaluatedAt: toNullableDate(r.evaluated_at),
          })),
          skipDuplicates: true,
        });
      }

      if (sourceData.exam_answers.length) {
        await tx.examAnswer.createMany({
          data: sourceData.exam_answers.map((r) => ({
            id: Number(r.id),
            attemptId: Number(r.attempt_id),
            questionId: Number(r.question_id),
            answerText: String(r.answer_text ?? ""),
            isCorrect: r.is_correct == null ? null : Boolean(r.is_correct),
            marksAwarded: toDec(r.marks_awarded),
            feedback: String(r.feedback ?? ""),
          })),
          skipDuplicates: true,
        });
      }
    });
  }

  const destCounts: Record<string, number> = {
    departments: await options.prisma.department.count(),
    users: await options.prisma.user.count(),
    user_sessions: await options.prisma.userSession.count(),
    student_profiles: await options.prisma.studentProfile.count(),
    professor_profiles: await options.prisma.professorProfile.count(),
    profile_approval_history: await options.prisma.profileApprovalHistory.count(),
    courses: await options.prisma.course.count(),
    course_registrations: await options.prisma.courseRegistration.count(),
    course_activities: await options.prisma.courseActivity.count(),
    activity_submissions: await options.prisma.activitySubmission.count(),
    library_books: await options.prisma.libraryBook.count(),
    fee_assignments: await options.prisma.feeAssignment.count(),
    payment_transactions: await options.prisma.paymentTransaction.count(),
    examinations: await options.prisma.examination.count(),
    exam_assignments: await options.prisma.examAssignment.count(),
    exam_questions: await options.prisma.examQuestion.count(),
    exam_attempts: await options.prisma.examAttempt.count(),
    exam_answers: await options.prisma.examAnswer.count(),
  };

  const feeAgg = await options.prisma.feeAssignment.aggregate({
    _sum: { amount: true, paidAmount: true },
  });

  const tables: MigrationReport["tables"] = {};
  for (const t of tableNames) {
    tables[t] = {
      sourceCount: sourceData[t].length,
      destinationCount: destCounts[t],
    };
  }

  return {
    sourcePath: resolvedSource,
    dryRun: options.dryRun,
    tables,
    feeTotals: {
      sourceAssigned: sourceFeeAssigned,
      destinationAssigned: Number(Number(feeAgg._sum.amount ?? 0).toFixed(2)),
      sourcePaid: sourceFeePaid,
      destinationPaid: Number(Number(feeAgg._sum.paidAmount ?? 0).toFixed(2)),
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const srcIdx = args.indexOf("--source");
  const sourcePath = srcIdx >= 0 ? args[srcIdx + 1] : "";
  const dryRun = args.includes("--dry-run");

  if (!sourcePath) {
    console.error("Usage: tsx scripts/migrate-sqlite-to-mysql.ts --source <path-to-sqlite.db> [--dry-run]");
    process.exit(1);
  }

  const prisma = new PrismaClient();
  migrateSqliteToMySql({ sourcePath, dryRun, prisma })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
    })
    .catch((err) => {
      console.error("SQLite-to-MySQL migration failed:", err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
