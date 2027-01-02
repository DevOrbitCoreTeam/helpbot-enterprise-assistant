import type { PrismaClient } from "@prisma/client";
import type { AuthenticatedUser } from "../security/session.js";

export interface NotificationItem {
  id: string;
  severity: "info" | "warning" | "danger";
  title: string;
  detail: string;
  route: string;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

function isCompletedProfileValue(val?: string | null): boolean {
  const normalized = (val || "").trim();
  if (!normalized) return false;
  const lower = normalized.toLowerCase();
  if (lower === "not specified" || lower === "n/a" || lower === "—" || lower === "-") {
    return false;
  }
  return true;
}

function parseOptionalDate(raw?: string | null): Date | null {
  const value = (raw || "").trim();
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function formatShortDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(date);
}

function formatDateTimeLabel(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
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

  if (user.role === "hod" || user.role === "super_admin" || user.isSuperAdmin || user.role === "custom") {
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
  if (user.role === "hod" || user.role === "super_admin" || user.isSuperAdmin || user.role === "custom") {
    const now = new Date();
    const isScopedHod = user.role === "hod" && !user.isSuperAdmin && Boolean(user.departmentId);
    const deptFilter = isScopedHod && user.departmentId ? { departmentId: user.departmentId } : {};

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
      totalDepartments,
      totalUserTypes,
      activeUsersCount,
      libraryBookCount,
      registrationProgressAgg,
      evaluatedAttempts,
      coursesList,
      recentSubmissions,
      recentExams,
      recentApprovals,
      recentBooks,
    ] = await Promise.all([
      prisma.user.count({ where: { role: "student", ...deptFilter } }),
      prisma.user.count({ where: { role: "professor", ...deptFilter } }),
      prisma.course.count({ where: deptFilter }),
      prisma.studentProfile.count({
        where: { status: "Submitted", ...(isScopedHod && user.departmentId ? { user: { departmentId: user.departmentId } } : {}) },
      }),
      prisma.professorProfile.count({
        where: { status: "Submitted", ...(isScopedHod && user.departmentId ? { user: { departmentId: user.departmentId } } : {}) },
      }),
      prisma.courseRegistration.count({
        where: isScopedHod && user.departmentId ? { course: { departmentId: user.departmentId } } : {},
      }),
      prisma.examination.count({
        where: { isPublished: true, ...(isScopedHod && user.departmentId ? { course: { departmentId: user.departmentId } } : {}) },
      }),
      prisma.examAttempt.count({
        where: isScopedHod && user.departmentId ? { exam: { course: { departmentId: user.departmentId } } } : {},
      }),
      prisma.feeAssignment.aggregate({
        where: isScopedHod && user.departmentId ? { student: { departmentId: user.departmentId } } : {},
        _sum: { amount: true, paidAmount: true },
      }),
      prisma.department.count(),
      prisma.userType.count({ where: { isActive: true } }),
      prisma.user.count({ where: { isActive: true, ...deptFilter } }),
      prisma.libraryBook.count({ where: deptFilter }),
      prisma.courseRegistration.aggregate({
        where: isScopedHod && user.departmentId ? { course: { departmentId: user.departmentId } } : {},
        _avg: { progressPercent: true },
      }),
      prisma.examAttempt.findMany({
        where: {
          status: "Evaluated",
          ...(isScopedHod && user.departmentId ? { exam: { course: { departmentId: user.departmentId } } } : {}),
        },
        select: { totalScore: true, maxScore: true },
      }),
      prisma.course.findMany({
        where: deptFilter,
        orderBy: { updatedAt: "desc" },
        take: 6,
        include: {
          professor: { select: { fullName: true } },
          department: { select: { name: true } },
          registrations: { select: { progressPercent: true } },
          activities: {
            select: {
              id: true,
              submissions: {
                where: { status: "Submitted" },
                select: { id: true },
              },
            },
          },
        },
      }),
      prisma.activitySubmission.findMany({
        where: isScopedHod && user.departmentId ? { activity: { course: { departmentId: user.departmentId } } } : {},
        orderBy: { submittedAt: "desc" },
        take: 4,
        include: {
          student: { select: { fullName: true } },
          activity: {
            select: {
              title: true,
              course: { select: { id: true, code: true } },
            },
          },
        },
      }),
      prisma.examination.findMany({
        where: isScopedHod && user.departmentId ? { course: { departmentId: user.departmentId } } : {},
        orderBy: { updatedAt: "desc" },
        take: 4,
        include: {
          course: { select: { code: true } },
        },
      }),
      prisma.profileApprovalHistory.findMany({
        orderBy: { createdAt: "desc" },
        take: 3,
        include: {
          actor: { select: { fullName: true } },
        },
      }),
      prisma.libraryBook.findMany({
        where: deptFilter,
        orderBy: { createdAt: "desc" },
        take: 3,
        select: {
          id: true,
          title: true,
          subject: true,
          createdAt: true,
        },
      }),
    ]);

    const totalAssigned = Number(feeAgg._sum.amount ?? 0);
    const totalCollected = Number(feeAgg._sum.paidAmount ?? 0);
    const feeCollectionPercent =
      totalAssigned > 0 ? Math.min(100, Math.round((totalCollected / totalAssigned) * 100)) : 100;

    const avgRegProgress = Math.max(
      0,
      Math.min(100, Math.round(Number(registrationProgressAgg._avg.progressPercent ?? 0)))
    );

    const validEvaluated = evaluatedAttempts.filter((a) => Number(a.maxScore) > 0);
    let overallPercent = avgRegProgress;
    let passedPercent = avgRegProgress;
    let failedPercent = 0;

    if (validEvaluated.length > 0) {
      const scorePercents = validEvaluated.map((a) =>
        Math.min(100, Math.round((Number(a.totalScore) / Number(a.maxScore)) * 100))
      );
      overallPercent = Math.round(
        scorePercents.reduce((sum, pct) => sum + pct, 0) / scorePercents.length
      );
      const passedCount = scorePercents.filter((pct) => pct >= 40).length;
      passedPercent = Math.round((passedCount / validEvaluated.length) * 100);
      failedPercent = Math.max(0, 100 - passedPercent);
    }

    const courses = coursesList.map((course) => {
      const enrolled = course.registrations.length;
      const avgCourseProg =
        enrolled > 0
          ? Math.round(
              course.registrations.reduce((s, r) => s + r.progressPercent, 0) / enrolled
            )
          : 0;
      const pendingRev = course.activities.reduce((s, a) => s + a.submissions.length, 0);
      return {
        id: course.id,
        code: course.code,
        name: course.name,
        professorName: course.professor.fullName,
        departmentName: course.department?.name ?? null,
        academicYear: course.academicYear,
        duration: course.duration,
        enrolledStudents: enrolled,
        activityCount: course.activities.length,
        pendingReviews: pendingRev,
        averageProgress: avgCourseProg,
      };
    });

    interface FeedSortEntry {
      sortMs: number;
      item: {
        id: string;
        type: string;
        title: string;
        subtitle: string | null;
        timestampLabel: string;
        category: string;
        priority: string;
        statusLabel: string;
        route: string;
      };
    }

    const activityEntries: FeedSortEntry[] = [];

    for (const sub of recentSubmissions) {
      activityEntries.push({
        sortMs: sub.submittedAt.getTime(),
        item: {
          id: `sub-${sub.id}`,
          type: "assignment",
          title: `Assignment Submitted — ${sub.activity.course.code}`,
          subtitle: `${sub.student.fullName} • ${sub.activity.title}`,
          timestampLabel: formatDateTimeLabel(sub.submittedAt),
          category: "Coursework",
          priority: sub.status === "Submitted" ? "high" : "normal",
          statusLabel: sub.status === "Graded" ? "Graded" : "Submitted",
          route: `/courses/${sub.activity.course.id}`,
        },
      });
    }

    for (const exam of recentExams) {
      const isResult = exam.resultsPublished;
      const ts = isResult ? exam.updatedAt : exam.createdAt;
      activityEntries.push({
        sortMs: ts.getTime(),
        item: {
          id: `exam-${exam.id}`,
          type: "exam",
          title: isResult ? `Result Published — ${exam.title}` : `Exam Scheduled — ${exam.title}`,
          subtitle: `${exam.course.code} • Starts ${formatDateTimeLabel(exam.startAt)}`,
          timestampLabel: formatDateTimeLabel(ts),
          category: "Examination",
          priority: isResult || now.getTime() < exam.endAt.getTime() ? "high" : "normal",
          statusLabel: isResult ? "Published" : exam.isPublished ? "Scheduled" : "Draft",
          route: "/exams",
        },
      });
    }

    for (const hist of recentApprovals) {
      activityEntries.push({
        sortMs: hist.createdAt.getTime(),
        item: {
          id: `approval-${hist.id}`,
          type: "profile",
          title: `${hist.profileType === "professor" ? "Faculty" : "Student"} Profile ${hist.action}`,
          subtitle: hist.actor?.fullName ? `Updated by ${hist.actor.fullName}` : "Profile verification queue",
          timestampLabel: formatDateTimeLabel(hist.createdAt),
          category: "Approvals",
          priority: hist.action === "Submitted" ? "high" : "normal",
          statusLabel: hist.action,
          route: "/approvals",
        },
      });
    }

    for (const book of recentBooks) {
      activityEntries.push({
        sortMs: book.createdAt.getTime(),
        item: {
          id: `lib-${book.id}`,
          type: "notice",
          title: `New Library Resource — ${book.title}`,
          subtitle: book.subject,
          timestampLabel: formatDateTimeLabel(book.createdAt),
          category: "Library",
          priority: "normal",
          statusLabel: "Added",
          route: "/library",
        },
      });
    }

    activityEntries.sort((a, b) => b.sortMs - a.sortMs);
    const recentActivities = activityEntries.slice(0, 6).map((e) => e.item);

    return {
      role: user.role,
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
      studentDashboard: null,
      hodDashboard: {
        departmentName: user.departmentName ?? (user.isSuperAdmin || user.role === "super_admin" ? "All Departments" : null),
        departmentCode: user.departmentCode ?? null,
        totalDepartments,
        totalUserTypes,
        activeUsersCount,
        libraryBookCount,
        attendanceRatePercent: avgRegProgress,
        performance: {
          overallPercent,
          passedPercent,
          failedPercent,
          evaluatedAttempts: validEvaluated.length,
          feeCollectionPercent,
          activeCourseCount: totalCourses,
        },
        recentActivities,
        courses,
      },
      professorDashboard: null,
    };
  }

  if (user.role === "professor") {
    const now = new Date();
    const [
      profCourses,
      enrolledStudentsRows,
      pendingActivityReviews,
      gradedSubmissions,
      totalSubmissions,
      managedExamsList,
      profProfile,
      libraryBookCount,
      recentPendingSubs,
    ] = await Promise.all([
      prisma.course.findMany({
        where: { professorId: user.id },
        orderBy: { updatedAt: "desc" },
        include: {
          department: { select: { name: true } },
          registrations: { select: { progressPercent: true } },
          activities: {
            where: { isPublished: true },
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              title: true,
              deadline: true,
              createdAt: true,
              submissions: {
                where: { status: "Submitted" },
                select: { id: true },
              },
            },
          },
        },
      }),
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
      prisma.activitySubmission.count({
        where: {
          status: "Graded",
          activity: { course: { professorId: user.id } },
        },
      }),
      prisma.activitySubmission.count({
        where: {
          activity: { course: { professorId: user.id } },
        },
      }),
      prisma.examination.findMany({
        where: { createdBy: user.id },
        orderBy: { startAt: "asc" },
        include: {
          course: { select: { id: true, code: true, name: true, academicYear: true } },
          attempts: {
            where: { status: "Submitted" },
            select: { id: true },
          },
        },
      }),
      prisma.professorProfile.findUnique({
        where: { userId: user.id },
        select: { status: true },
      }),
      prisma.libraryBook.count(),
      prisma.activitySubmission.findMany({
        where: {
          activity: { course: { professorId: user.id } },
        },
        orderBy: { submittedAt: "desc" },
        take: 5,
        include: {
          student: { select: { fullName: true } },
          activity: {
            select: {
              title: true,
              course: { select: { id: true, code: true } },
            },
          },
        },
      }),
    ]);

    const myCourses = profCourses.map((course) => {
      const enrolled = course.registrations.length;
      const avgProg =
        enrolled > 0
          ? Math.round(
              course.registrations.reduce((s, r) => s + r.progressPercent, 0) / enrolled
            )
          : 0;
      const pendingRev = course.activities.reduce((s, a) => s + a.submissions.length, 0);
      return {
        id: course.id,
        code: course.code,
        name: course.name,
        professorName: user.fullName,
        departmentName: course.department?.name ?? user.departmentName ?? null,
        academicYear: course.academicYear,
        duration: course.duration,
        enrolledStudents: enrolled,
        activityCount: course.activities.length,
        pendingReviews: pendingRev,
        averageProgress: avgProg,
      };
    });

    interface ProfFeedSortEntry {
      sortMs: number;
      item: {
        id: string;
        type: string;
        title: string;
        subtitle: string | null;
        timestampLabel: string;
        category: string;
        priority: string;
        statusLabel: string;
        route: string;
      };
    }

    const upcomingEntries: ProfFeedSortEntry[] = [];

    // Upcoming or active examinations created by this professor
    for (const exam of managedExamsList) {
      if (exam.endAt.getTime() < now.getTime() && exam.attempts.length === 0) continue;
      const isOpenNow =
        now.getTime() >= exam.startAt.getTime() && now.getTime() <= exam.endAt.getTime();
      const needsEval = exam.attempts.length > 0;
      upcomingEntries.push({
        sortMs: exam.startAt.getTime(),
        item: {
          id: `prof-exam-${exam.id}`,
          type: "exam",
          title: `${exam.course.code}: ${exam.title}`,
          subtitle: `${exam.course.academicYear} • ${exam.durationMinutes} min exam`,
          timestampLabel: formatDateTimeLabel(exam.startAt),
          category: exam.course.code,
          priority: isOpenNow || needsEval ? "high" : "normal",
          statusLabel: needsEval
            ? `${exam.attempts.length} to grade`
            : isOpenNow
              ? "Live Now"
              : exam.isPublished
                ? "Scheduled"
                : "Draft",
          route: needsEval ? `/exams/${exam.id}/evaluate` : "/exams",
        },
      });
    }

    // Course activity deadlines across professor's courses
    for (const course of profCourses) {
      for (const act of course.activities.slice(0, 3)) {
        const parsedDue = parseOptionalDate(act.deadline);
        upcomingEntries.push({
          sortMs: parsedDue ? parsedDue.getTime() : act.createdAt.getTime() + SEVEN_DAYS_MS,
          item: {
            id: `prof-act-${act.id}`,
            type: "assignment",
            title: `${course.code}: ${act.title}`,
            subtitle: `${course.academicYear} • ${course.duration}`,
            timestampLabel: parsedDue
              ? formatDateTimeLabel(parsedDue)
              : act.deadline || formatShortDate(act.createdAt),
            category: course.code,
            priority: act.submissions.length > 0 ? "high" : "normal",
            statusLabel:
              act.submissions.length > 0
                ? `${act.submissions.length} pending`
                : "Active Class",
            route: `/courses/${course.id}`,
          },
        });
      }
    }

    upcomingEntries.sort((a, b) => a.sortMs - b.sortMs);
    const upcomingClasses = upcomingEntries.slice(0, 5).map((e) => e.item);

    const recentUpdates = recentPendingSubs.map((sub) => ({
      id: `prof-sub-${sub.id}`,
      type: "assignment",
      title: `${sub.student.fullName} submitted ${sub.activity.title}`,
      subtitle: `${sub.activity.course.code} • ${sub.status === "Graded" ? "Reviewed" : "Awaiting marks"}`,
      timestampLabel: formatDateTimeLabel(sub.submittedAt),
      category: sub.activity.course.code,
      priority: sub.status === "Submitted" ? "high" : "normal",
      statusLabel: sub.status === "Graded" ? "Graded" : "Review",
      route: `/courses/${sub.activity.course.id}`,
    }));

    const profileStatus = profProfile?.status ?? "Draft";

    return {
      role: "professor" as const,
      profileStatus,
      metrics: {
        assignedCourses: profCourses.length,
        enrolledStudents: enrolledStudentsRows.length,
        pendingActivityReviews,
        managedExams: managedExamsList.length,
      },
      studentDashboard: null,
      hodDashboard: null,
      professorDashboard: {
        profileStatus,
        academicYear: myCourses[0]?.academicYear ?? null,
        departmentName: user.departmentName ?? myCourses[0]?.departmentName ?? null,
        gradedSubmissions,
        totalSubmissions,
        libraryBookCount,
        upcomingClasses,
        recentUpdates,
        myCourses,
      },
    };
  }

  // Student dashboard aggregation (single parallel batch, strictly scoped to user.id)
  const now = new Date();
  const [
    stuProfile,
    registrations,
    submissions,
    examAssignments,
    feeAssignments,
    paidReceiptCount,
    libraryBookCount,
    recentLibraryBooks,
  ] = await Promise.all([
    prisma.studentProfile.findUnique({
      where: { userId: user.id },
      select: {
        status: true,
        photoUrl: true,
        phone: true,
        address: true,
        program: true,
        academicYear: true,
        guardianContact: true,
        bio: true,
        rejectionReason: true,
        submittedAt: true,
        reviewedAt: true,
      },
    }),
    prisma.courseRegistration.findMany({
      where: { studentId: user.id },
      orderBy: { registeredAt: "desc" },
      include: {
        course: {
          include: {
            professor: { select: { fullName: true } },
            department: { select: { name: true } },
            activities: {
              where: { isPublished: true },
              orderBy: { createdAt: "desc" },
              select: {
                id: true,
                title: true,
                deadline: true,
                createdAt: true,
              },
            },
          },
        },
      },
    }),
    prisma.activitySubmission.findMany({
      where: { studentId: user.id },
      select: { activityId: true, status: true },
    }),
    prisma.examAssignment.findMany({
      where: { studentId: user.id, exam: { isPublished: true } },
      include: {
        exam: {
          include: {
            course: { select: { id: true, code: true, name: true } },
            attempts: {
              where: { studentId: user.id },
              select: { status: true },
            },
          },
        },
      },
    }),
    prisma.feeAssignment.findMany({
      where: { studentId: user.id },
      select: {
        id: true,
        title: true,
        amount: true,
        paidAmount: true,
        dueDate: true,
        status: true,
      },
    }),
    prisma.paymentTransaction.count({
      where: { studentId: user.id, status: "Success" },
    }),
    prisma.libraryBook.count(),
    prisma.libraryBook.findMany({
      orderBy: { createdAt: "desc" },
      take: 3,
      select: {
        id: true,
        title: true,
        subject: true,
        createdAt: true,
        department: { select: { name: true } },
      },
    }),
  ]);

  // 1. Profile completion (matches frontend profileHelpers.ts 8-field calculation)
  const profileStatus = stuProfile?.status ?? "Draft";
  const profileFields = [
    user.fullName,
    stuProfile?.photoUrl,
    stuProfile?.program,
    stuProfile?.academicYear,
    stuProfile?.phone,
    stuProfile?.address,
    stuProfile?.guardianContact,
    stuProfile?.bio,
  ];
  const totalFields = profileFields.length;
  const completedFields = profileFields.filter(isCompletedProfileValue).length;
  const completionPercent = Math.round((completedFields / totalFields) * 100);

  // 2. Active courses & activities aggregation
  const submittedActivityIds = new Set(submissions.map((s) => s.activityId));
  let totalActivities = 0;
  let completedActivitiesInRegistered = 0;

  interface PendingActivityCandidate {
    id: number;
    courseId: number;
    courseCode: string;
    title: string;
    deadline: string;
    parsedDeadline: Date | null;
    createdAt: Date;
  }

  const pendingActivityCandidates: PendingActivityCandidate[] = [];
  const recentActivityUpdates: Array<{
    id: number;
    courseId: number;
    courseCode: string;
    title: string;
    createdAt: Date;
  }> = [];

  const activeCourses = registrations.map((reg) => {
    const publishedActivities = reg.course.activities;
    const courseTotal = publishedActivities.length;
    const courseCompleted = publishedActivities.filter((a) => submittedActivityIds.has(a.id)).length;
    totalActivities += courseTotal;
    completedActivitiesInRegistered += courseCompleted;

    for (const act of publishedActivities) {
      recentActivityUpdates.push({
        id: act.id,
        courseId: reg.course.id,
        courseCode: reg.course.code,
        title: act.title,
        createdAt: act.createdAt,
      });

      if (!submittedActivityIds.has(act.id)) {
        pendingActivityCandidates.push({
          id: act.id,
          courseId: reg.course.id,
          courseCode: reg.course.code,
          title: act.title,
          deadline: (act.deadline || "").trim(),
          parsedDeadline: parseOptionalDate(act.deadline),
          createdAt: act.createdAt,
        });
      }
    }

    const derivedProgress =
      courseTotal > 0 ? Math.round((courseCompleted / courseTotal) * 100) : reg.progressPercent;

    return {
      id: reg.course.id,
      code: reg.course.code,
      name: reg.course.name,
      professorName: reg.course.professor.fullName,
      departmentName: reg.course.department?.name ?? null,
      academicYear: reg.course.academicYear,
      duration: reg.course.duration,
      registrationStatus: reg.status,
      progressPercent: Math.max(0, Math.min(100, derivedProgress)),
      completedActivities: courseCompleted,
      totalActivities: courseTotal,
    };
  });

  const completedActivities = completedActivitiesInRegistered;
  const pendingActivities = Math.max(0, totalActivities - completedActivities);
  const averageCourseProgress =
    activeCourses.length > 0
      ? Math.round(
          activeCourses.reduce((sum, c) => sum + c.progressPercent, 0) / activeCourses.length
        )
      : 0;

  // Sort pending activities: items with parsed future/nearest deadlines first, then raw deadline strings, then newest
  pendingActivityCandidates.sort((a, b) => {
    if (a.parsedDeadline && b.parsedDeadline) {
      return a.parsedDeadline.getTime() - b.parsedDeadline.getTime();
    }
    if (a.parsedDeadline) return -1;
    if (b.parsedDeadline) return 1;
    if (a.deadline && !b.deadline) return -1;
    if (!a.deadline && b.deadline) return 1;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  const nextActivityCandidate = pendingActivityCandidates[0] ?? null;
  const nextActivity = nextActivityCandidate
    ? {
        id: nextActivityCandidate.id,
        courseId: nextActivityCandidate.courseId,
        courseCode: nextActivityCandidate.courseCode,
        title: nextActivityCandidate.title,
        deadline: nextActivityCandidate.deadline || null,
      }
    : null;

  // 3. Fees aggregation & payment status
  let totalAssigned = 0;
  let totalPaid = 0;
  let pendingFeeCount = 0;
  let partialFeeCount = 0;
  let overdueFeeCount = 0;
  let earliestUnpaidFee: { id: number; title: string; dueDate: string; parsed: Date | null } | null =
    null;

  for (const fee of feeAssignments) {
    const amt = Number(fee.amount);
    const paid = Number(fee.paidAmount);
    totalAssigned += amt;
    totalPaid += paid;

    const remaining = Math.max(0, amt - paid);
    if (fee.status !== "Paid" && remaining > 0) {
      if (fee.status === "Partial") partialFeeCount += 1;
      else pendingFeeCount += 1;

      const parsedDue = parseOptionalDate(fee.dueDate);
      if (parsedDue && parsedDue.getTime() < now.getTime()) {
        overdueFeeCount += 1;
      }

      if (!earliestUnpaidFee) {
        earliestUnpaidFee = { id: fee.id, title: fee.title, dueDate: fee.dueDate, parsed: parsedDue };
      } else if (parsedDue && (!earliestUnpaidFee.parsed || parsedDue < earliestUnpaidFee.parsed)) {
        earliestUnpaidFee = { id: fee.id, title: fee.title, dueDate: fee.dueDate, parsed: parsedDue };
      }
    }
  }

  const outstandingBalance = Number(Math.max(0, totalAssigned - totalPaid).toFixed(2));
  const totalFeeItems = feeAssignments.length;

  let feePaymentStatus: "Settled" | "NoFees" | "Pending" | "Partial" | "Overdue" = "NoFees";
  if (totalFeeItems === 0) {
    feePaymentStatus = "NoFees";
  } else if (outstandingBalance <= 0) {
    feePaymentStatus = "Settled";
  } else if (overdueFeeCount > 0) {
    feePaymentStatus = "Overdue";
  } else if (partialFeeCount > 0) {
    feePaymentStatus = "Partial";
  } else {
    feePaymentStatus = "Pending";
  }

  // 4. Exams aggregation
  const openExamsList = examAssignments.filter((ea) => {
    const attempt = ea.exam.attempts[0];
    return !attempt || attempt.status === "InProgress";
  });

  const sortedOpenExams = [...openExamsList].sort(
    (a, b) => a.exam.startAt.getTime() - b.exam.startAt.getTime()
  );
  const nextUpcomingExam =
    sortedOpenExams.find((ea) => ea.exam.endAt.getTime() >= now.getTime()) ?? sortedOpenExams[0] ?? null;

  // 5. Upcoming Schedule & Deadlines (strictly real DB records)
  interface ScheduleSortItem {
    sortTime: number;
    item: {
      id: string;
      type: string;
      title: string;
      subtitle: string | null;
      dueAt: string | null;
      dueLabel: string;
      module: string;
      priority: string;
      statusLabel: string;
      route: string;
    };
  }

  const scheduleCandidates: ScheduleSortItem[] = [];

  // Profile submission / revision action
  if (profileStatus === "Draft" || profileStatus === "Rejected") {
    scheduleCandidates.push({
      sortTime: now.getTime(),
      item: {
        id: `profile-action-${profileStatus.toLowerCase()}`,
        type: "profile",
        title:
          profileStatus === "Rejected"
            ? "Revise & Resubmit Profile to HOD Office"
            : "Submit Profile to HOD Office",
        subtitle:
          profileStatus === "Rejected" && stuProfile?.rejectionReason
            ? stuProfile.rejectionReason
            : "Complete your profile details for official verification",
        dueAt: null,
        dueLabel: "Action Required",
        module: "My Profile",
        priority: "high",
        statusLabel: "High priority",
        route: "/profile",
      },
    });
  }

  // Upcoming / open examinations
  for (const ea of sortedOpenExams) {
    const exam = ea.exam;
    if (exam.endAt.getTime() < now.getTime()) continue;
    const isInProgress = exam.attempts[0]?.status === "InProgress";
    const isOpenNow = now.getTime() >= exam.startAt.getTime() && now.getTime() <= exam.endAt.getTime();
    const isSoon = exam.startAt.getTime() - now.getTime() <= THREE_DAYS_MS;

    scheduleCandidates.push({
      sortTime: exam.startAt.getTime(),
      item: {
        id: `exam-${exam.id}`,
        type: "exam",
        title: `${exam.course.code} — ${exam.title}`,
        subtitle: `${exam.durationMinutes} min online exam`,
        dueAt: exam.startAt.toISOString(),
        dueLabel: formatDateTimeLabel(exam.startAt),
        module: exam.course.code,
        priority: isInProgress || isOpenNow || isSoon ? "high" : "normal",
        statusLabel: isInProgress ? "In Progress" : isOpenNow ? "Open Now" : "Exam",
        route: isOpenNow || isInProgress ? `/exams/${exam.id}/attempt` : "/exams",
      },
    });
  }

  // Pending course activity deadlines
  for (const act of pendingActivityCandidates.slice(0, 6)) {
    const sortTime = act.parsedDeadline
      ? act.parsedDeadline.getTime()
      : now.getTime() + 30 * 24 * 60 * 60 * 1000;
    const isOverdue = act.parsedDeadline ? act.parsedDeadline.getTime() < now.getTime() : false;
    const isSoon = act.parsedDeadline
      ? act.parsedDeadline.getTime() - now.getTime() <= THREE_DAYS_MS
      : false;

    scheduleCandidates.push({
      sortTime,
      item: {
        id: `activity-${act.id}`,
        type: "assignment",
        title: `${act.courseCode} — ${act.title}`,
        subtitle: "Course activity pending submission",
        dueAt: act.parsedDeadline ? act.parsedDeadline.toISOString() : null,
        dueLabel: act.parsedDeadline
          ? formatDateTimeLabel(act.parsedDeadline)
          : act.deadline || "No due date",
        module: act.courseCode,
        priority: isOverdue || isSoon ? "high" : "normal",
        statusLabel: isOverdue ? "Overdue" : isSoon ? "Due Soon" : "Deadline",
        route: `/courses/${act.courseId}`,
      },
    });
  }

  // Pending fee deadlines
  for (const fee of feeAssignments) {
    const remaining = Math.max(0, Number(fee.amount) - Number(fee.paidAmount));
    if (fee.status === "Paid" || remaining <= 0) continue;
    const parsedDue = parseOptionalDate(fee.dueDate);
    const isOverdue = parsedDue ? parsedDue.getTime() < now.getTime() : false;

    scheduleCandidates.push({
      sortTime: parsedDue ? parsedDue.getTime() : now.getTime() + 14 * 24 * 60 * 60 * 1000,
      item: {
        id: `fee-${fee.id}`,
        type: "fee",
        title: `${fee.title} ($${remaining.toFixed(2)} due)`,
        subtitle: "Fee payment pending settlement",
        dueAt: parsedDue ? parsedDue.toISOString() : null,
        dueLabel: parsedDue ? `Due ${formatShortDate(parsedDue)}` : fee.dueDate || "Pending",
        module: "Fee Information",
        priority: isOverdue ? "high" : "normal",
        statusLabel: isOverdue ? "Overdue" : "Fee Due",
        route: `/fees/${fee.id}/pay`,
      },
    });
  }

  scheduleCandidates.sort((a, b) => a.sortTime - b.sortTime);
  const upcomingItems = scheduleCandidates.slice(0, 6).map((c) => c.item);

  // 6. Campus Announcements (derived strictly from real DB records — zero fabricated content)
  interface AnnouncementSortItem {
    publishedMs: number;
    item: {
      id: string;
      title: string;
      description: string;
      publishedAt: string;
      isNew: boolean;
      category: string;
      priority: string;
      route: string;
    };
  }

  const announcementCandidates: AnnouncementSortItem[] = [];

  // Published exam notices for this student
  for (const ea of examAssignments) {
    const exam = ea.exam;
    announcementCandidates.push({
      publishedMs: exam.createdAt.getTime(),
      item: {
        id: `ann-exam-${exam.id}`,
        title: `${exam.title} Scheduled`,
        description: `${exam.course.code} • Starts ${formatDateTimeLabel(exam.startAt)} (${exam.durationMinutes} min)`,
        publishedAt: exam.createdAt.toISOString(),
        isNew: now.getTime() - exam.createdAt.getTime() <= SEVEN_DAYS_MS,
        category: "Examination",
        priority: "high",
        route: "/exams",
      },
    });
  }

  // Profile review decision update
  if (stuProfile?.reviewedAt && (profileStatus === "Approved" || profileStatus === "Rejected")) {
    announcementCandidates.push({
      publishedMs: stuProfile.reviewedAt.getTime(),
      item: {
        id: `ann-profile-${profileStatus.toLowerCase()}`,
        title:
          profileStatus === "Approved"
            ? "Student Profile Verified by HOD Office"
            : "Student Profile Returned for Revision",
        description:
          profileStatus === "Rejected" && stuProfile.rejectionReason
            ? stuProfile.rejectionReason
            : "Your academic profile verification record has been updated.",
        publishedAt: stuProfile.reviewedAt.toISOString(),
        isNew: now.getTime() - stuProfile.reviewedAt.getTime() <= SEVEN_DAYS_MS,
        category: "Academic Office",
        priority: profileStatus === "Rejected" ? "high" : "info",
        route: "/profile",
      },
    });
  }

  // Recent course activity releases in student's registered courses
  recentActivityUpdates.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  for (const act of recentActivityUpdates.slice(0, 3)) {
    announcementCandidates.push({
      publishedMs: act.createdAt.getTime(),
      item: {
        id: `ann-activity-${act.id}`,
        title: `New Activity Posted in ${act.courseCode}`,
        description: act.title,
        publishedAt: act.createdAt.toISOString(),
        isNew: now.getTime() - act.createdAt.getTime() <= SEVEN_DAYS_MS,
        category: "Coursework",
        priority: "normal",
        route: `/courses/${act.courseId}`,
      },
    });
  }

  // Recent Academic Library uploads
  for (const book of recentLibraryBooks) {
    announcementCandidates.push({
      publishedMs: book.createdAt.getTime(),
      item: {
        id: `ann-library-${book.id}`,
        title: `New Library Resource: ${book.title}`,
        description: `${book.subject}${book.department?.name ? ` • ${book.department.name}` : ""}`,
        publishedAt: book.createdAt.toISOString(),
        isNew: now.getTime() - book.createdAt.getTime() <= SEVEN_DAYS_MS,
        category: "Library",
        priority: "info",
        route: "/library",
      },
    });
  }

  announcementCandidates.sort((a, b) => b.publishedMs - a.publishedMs);
  const announcements = announcementCandidates.slice(0, 5).map((a) => a.item);

  const academicYear =
    (stuProfile?.academicYear || "").trim() ||
    activeCourses[0]?.academicYear ||
    null;

  return {
    role: "student" as const,
    profileStatus,
    metrics: {
      registeredCourses: registrations.length,
      completedActivities,
      totalActivities,
      pendingActivities,
      assignedExams: examAssignments.length,
      openExams: openExamsList.length,
      libraryBookCount,
      outstandingBalance,
      totalFeeItems,
      pendingFeeCount,
      partialFeeCount,
      overdueFeeCount,
      paidReceiptCount,
    },
    studentDashboard: {
      profile: {
        status: profileStatus,
        completionPercent,
        completedFields,
        totalFields,
        photoUrl: stuProfile?.photoUrl ?? "",
        academicYear: (stuProfile?.academicYear || "").trim() || null,
        program: (stuProfile?.program || "").trim() || null,
        rejectionReason: (stuProfile?.rejectionReason || "").trim() || null,
        submittedAt: stuProfile?.submittedAt?.toISOString() ?? null,
        reviewedAt: stuProfile?.reviewedAt?.toISOString() ?? null,
      },
      academicYear,
      courseCodes: activeCourses.map((c) => c.code),
      activeCourses,
      averageCourseProgress,
      nextActivity,
      nextExamTitle: nextUpcomingExam?.exam.title ?? null,
      nextExamAt: nextUpcomingExam?.exam.startAt.toISOString() ?? null,
      feePaymentStatus,
      nextFeeDueDate: earliestUnpaidFee?.dueDate || null,
      upcomingItems,
      announcements,
    },
    hodDashboard: null,
    professorDashboard: null,
  };
}
