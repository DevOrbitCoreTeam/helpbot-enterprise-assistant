import type { PrismaClient } from "@prisma/client";
import type { AuthenticatedUser } from "../security/session.js";

export interface NotificationItem {
  id: string;
  severity: "info" | "warning" | "danger";
  title: string;
  detail: string;
  route: string;
}

export async function listDepartments(prisma: PrismaClient) {
  return prisma.department.findMany({
    orderBy: { name: "asc" },
    select: { id: true, code: true, name: true },
  });
}

export async function getNotifications(
  prisma: PrismaClient,
  user: AuthenticatedUser
): Promise<NotificationItem[]> {
  const items: NotificationItem[] = [];

  if (user.role === "hod") {
    const [pendingStu, pendingProf, unpaidFees] = await Promise.all([
      prisma.studentProfile.count({ where: { status: "Submitted" } }),
      prisma.professorProfile.count({ where: { status: "Submitted" } }),
      prisma.feeAssignment.count({ where: { status: { not: "Paid" } } }),
    ]);

    if (pendingStu + pendingProf > 0) {
      items.push({
        id: "pending-profiles",
        severity: "warning",
        title: `${pendingStu + pendingProf} profile approval(s) awaiting review`,
        detail: `${pendingStu} student, ${pendingProf} professor profile(s) submitted.`,
        route: "/approvals",
      });
    }
    if (unpaidFees > 0) {
      items.push({
        id: "outstanding-fees",
        severity: "info",
        title: `${unpaidFees} active fee assignment(s) pending settlement`,
        detail: "Review fee collection status in Fee Management.",
        route: "/fees",
      });
    }
    return items;
  }

  if (user.role === "professor") {
    const [profProfile, ungraded, unscoredExams] = await Promise.all([
      prisma.professorProfile.findUnique({
        where: { userId: user.id },
        select: { status: true, rejectionReason: true },
      }),
      prisma.activitySubmission.count({
        where: {
          status: "Submitted",
          activity: { course: { professorId: user.id } },
        },
      }),
      prisma.examAttempt.count({
        where: {
          status: "Submitted",
          exam: { createdBy: user.id },
        },
      }),
    ]);

    if (profProfile?.status === "Rejected") {
      items.push({
        id: "profile-rejected",
        severity: "danger",
        title: "Your profile was returned for revision",
        detail: profProfile.rejectionReason || "Review feedback and resubmit.",
        route: "/profile",
      });
    }
    if (ungraded > 0) {
      items.push({
        id: "ungraded-activities",
        severity: "warning",
        title: `${ungraded} student activity submission(s) awaiting grading`,
        detail: "Open Courses to review and provide marks.",
        route: "/courses",
      });
    }
    if (unscoredExams > 0) {
      items.push({
        id: "unscored-exams",
        severity: "info",
        title: `${unscoredExams} submitted exam attempt(s) ready for evaluation`,
        detail: "Review short answers and publish results.",
        route: "/exams",
      });
    }
    return items;
  }

  // Student
  const [stuProfile, unpaidFees, assignedExams] = await Promise.all([
    prisma.studentProfile.findUnique({
      where: { userId: user.id },
      select: { status: true, rejectionReason: true },
    }),
    prisma.feeAssignment.findMany({
      where: { studentId: user.id, status: { not: "Paid" } },
      select: { amount: true, paidAmount: true },
    }),
    prisma.examAssignment.findMany({
      where: { studentId: user.id, exam: { isPublished: true } },
      select: {
        examId: true,
        exam: {
          select: {
            attempts: {
              where: { studentId: user.id },
              select: { status: true },
            },
          },
        },
      },
    }),
  ]);

  if (stuProfile?.status === "Rejected") {
    items.push({
      id: "student-profile-rejected",
      severity: "danger",
      title: "Profile returned by HOD office",
      detail: stuProfile.rejectionReason || "Update your profile and resubmit.",
      route: "/profile",
    });
  }

  if (unpaidFees.length > 0) {
    const balance = unpaidFees.reduce(
      (sum, f) => sum + Math.max(0, Number(f.amount) - Number(f.paidAmount)),
      0
    );
    items.push({
      id: "student-pending-fees",
      severity: "warning",
      title: `${unpaidFees.length} pending fee item(s) ($${balance.toFixed(2)} due)`,
      detail: "Proceed to Fee Information to pay via the simulated demo gateway.",
      route: "/fees",
    });
  }

  const openExamCount = assignedExams.filter((ea) => {
    const attempt = ea.exam.attempts[0];
    return !attempt || attempt.status === "InProgress";
  }).length;

  if (openExamCount > 0) {
    items.push({
      id: "student-open-exams",
      severity: "info",
      title: `${openExamCount} assigned online examination(s) available`,
      detail: "Visit Online Exams to view instructions and start.",
      route: "/exams",
    });
  }

  return items;
}

export async function getDashboardSummary(prisma: PrismaClient, user: AuthenticatedUser) {
  if (user.role === "hod") {
    const [
      totalStudents,
      totalProfessors,
      totalCourses,
      pendingStu,
      pendingProf,
      courseRegistrations,
      publishedExams,
      examAttempts,
      feeAgg,
    ] = await Promise.all([
      prisma.user.count({ where: { role: "student" } }),
      prisma.user.count({ where: { role: "professor" } }),
      prisma.course.count(),
      prisma.studentProfile.count({ where: { status: "Submitted" } }),
      prisma.professorProfile.count({ where: { status: "Submitted" } }),
      prisma.courseRegistration.count(),
      prisma.examination.count({ where: { isPublished: true } }),
      prisma.examAttempt.count(),
      prisma.feeAssignment.aggregate({
        _sum: { amount: true, paidAmount: true },
      }),
    ]);

    const totalAssigned = Number(feeAgg._sum.amount ?? 0);
    const totalCollected = Number(feeAgg._sum.paidAmount ?? 0);

    return {
      role: "hod" as const,
      profileStatus: "Approved",
      metrics: {
        totalStudents,
        totalProfessors,
        totalCourses,
        pendingProfileApprovals: pendingStu + pendingProf,
        courseRegistrations,
        publishedExams,
        examAttempts,
        totalFeesAssigned: Number(totalAssigned.toFixed(2)),
        totalFeesCollected: Number(totalCollected.toFixed(2)),
        outstandingFees: Number(Math.max(0, totalAssigned - totalCollected).toFixed(2)),
      },
    };
  }

  if (user.role === "professor") {
    const [assignedCourses, enrolledStudentsRows, pendingActivityReviews, managedExams, profProfile] =
      await Promise.all([
        prisma.course.count({ where: { professorId: user.id } }),
        prisma.courseRegistration.findMany({
          where: { course: { professorId: user.id } },
          distinct: ["studentId"],
          select: { studentId: true },
        }),
        prisma.activitySubmission.count({
          where: {
            status: "Submitted",
            activity: { course: { professorId: user.id } },
          },
        }),
        prisma.examination.count({ where: { createdBy: user.id } }),
        prisma.professorProfile.findUnique({
          where: { userId: user.id },
          select: { status: true },
        }),
      ]);

    return {
      role: "professor" as const,
      profileStatus: profProfile?.status ?? "Draft",
      metrics: {
        assignedCourses,
        enrolledStudents: enrolledStudentsRows.length,
        pendingActivityReviews,
        managedExams,
      },
    };
  }

  const [stuProfile, registeredCourses, completedActivities, assignedExams, feeAgg] =
    await Promise.all([
      prisma.studentProfile.findUnique({
        where: { userId: user.id },
        select: { status: true },
      }),
      prisma.courseRegistration.count({ where: { studentId: user.id } }),
      prisma.activitySubmission.count({ where: { studentId: user.id } }),
      prisma.examAssignment.count({
        where: { studentId: user.id, exam: { isPublished: true } },
      }),
      prisma.feeAssignment.aggregate({
        where: { studentId: user.id },
        _sum: { amount: true, paidAmount: true },
      }),
    ]);

  const totalAssigned = Number(feeAgg._sum.amount ?? 0);
  const totalPaid = Number(feeAgg._sum.paidAmount ?? 0);

  return {
    role: "student" as const,
    profileStatus: stuProfile?.status ?? "Draft",
    metrics: {
      registeredCourses,
      completedActivities,
      assignedExams,
      outstandingBalance: Number(Math.max(0, totalAssigned - totalPaid).toFixed(2)),
    },
  };
}
