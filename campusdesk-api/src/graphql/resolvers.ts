import type { PrismaClient, ProfileStatus, ProfileType, UserRole } from "@prisma/client";
import type { Request, Response } from "express";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../security/errors.js";
import { verifyPassword } from "../security/password.js";
import {
  requireAnyPermission,
  requirePermission,
  requireSuperAdmin,
} from "../security/permissions.js";
import {
  clearSessionCookie,
  createSession,
  LoginRateLimiter,
  requireAuth,
  resolveUserPermissionsAndType,
  revokeSession,
  setSessionCookie,
  type AuthenticatedUser,
} from "../security/session.js";
import * as accessControlService from "../services/accessControlService.js";
import { recordAuditLog } from "../services/auditService.js";
import * as courseService from "../services/courseService.js";
import * as dashboardService from "../services/dashboardService.js";
import * as departmentService from "../services/departmentService.js";
import * as examService from "../services/examService.js";
import * as feeService from "../services/feeService.js";
import * as libraryService from "../services/libraryService.js";
import * as noticeService from "../services/noticeService.js";
import * as lmsService from "../services/lmsService.js";
import * as profileService from "../services/profileService.js";
import * as userService from "../services/userService.js";

export interface GraphQLContext {
  prisma: PrismaClient;
  config: AppConfig;
  req: Request;
  res: Response;
  user: AuthenticatedUser | null;
  loginRateLimiter: LoginRateLimiter;
}

export const resolvers = {
  Query: {
    me: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requireAuth(ctx.user);
      return {
        id: u.id,
        username: u.username,
        email: u.email,
        role: u.role,
        baseRole: u.baseRole,
        userTypeId: u.userTypeId,
        userTypeCode: u.userTypeCode,
        userTypeName: u.userTypeName,
        isSuperAdmin: u.isSuperAdmin,
        permissions: u.permissions,
        fullName: u.fullName,
        departmentId: u.departmentId,
        departmentName: u.departmentName,
        departmentCode: u.departmentCode,
        isActive: u.isActive,
      };
    },

    departments: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const actor = requireAuth(ctx.user);
      return departmentService.listDepartments(ctx.prisma, actor);
    },

    notifications: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requirePermission(ctx.user, "dashboard.notifications");
      return dashboardService.getNotifications(ctx.prisma, u);
    },

    dashboardSummary: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requirePermission(ctx.user, "dashboard.view");
      return dashboardService.getDashboardSummary(ctx.prisma, u);
    },

    userTypes: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      requireAnyPermission(
        ctx.user,
        "users.view",
        "users.create",
        "users.edit",
        "users.manage_types",
        "access_control.manage"
      );
      return accessControlService.listUserTypes(ctx.prisma);
    },

    accessControlMatrix: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      requireSuperAdmin(ctx.user);
      requirePermission(ctx.user, "access_control.manage");
      return accessControlService.getAccessControlMatrix(ctx.prisma);
    },

    users: (
      _: unknown,
      args: { role?: UserRole | null; userTypeId?: number | null; search?: string | null },
      ctx: GraphQLContext
    ) => {
      const u = requireAnyPermission(
        ctx.user,
        "users.view",
        "fees.create",
        "exams.create",
        "courses.create"
      );
      return userService.listUsers(ctx.prisma, u, args);
    },

    user: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      requirePermission(ctx.user, "users.view");
      return userService.getUserById(ctx.prisma, args.id);
    },

    myProfile: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requirePermission(ctx.user, "profile.view");
      return profileService.getMyProfile(ctx.prisma, u);
    },

    profilesForReview: (
      _: unknown,
      args: { profileType?: ProfileType | null; status?: ProfileStatus | null },
      ctx: GraphQLContext
    ) => {
      requirePermission(ctx.user, "approvals.view");
      return profileService.listProfilesForReview(ctx.prisma, args);
    },

    courses: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requirePermission(ctx.user, "courses.view");
      return courseService.listCourses(ctx.prisma, u);
    },

    course: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const u = requirePermission(ctx.user, "courses.view");
      return courseService.getCourseDetail(ctx.prisma, u, args.id);
    },

    academicHierarchyOverview: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requireAnyPermission(ctx.user, "hierarchy.view", "courses.view");
      return lmsService.getAcademicHierarchyOverview(ctx.prisma, u);
    },

    departmentProfessors: (
      _: unknown,
      args: { departmentId?: number | null },
      ctx: GraphQLContext
    ) => {
      const u = requireAnyPermission(ctx.user, "hierarchy.view", "courses.view");
      return lmsService.getDepartmentProfessors(ctx.prisma, u, args.departmentId ?? null);
    },

    professorAcademicOverview: (
      _: unknown,
      args: {
        professorId?: number | null;
        courseId?: number | null;
        search?: string | null;
        page?: number | null;
        pageSize?: number | null;
      },
      ctx: GraphQLContext
    ) => {
      const u = requireAnyPermission(
        ctx.user,
        "hierarchy.view",
        "courses.view_analysis",
        "courses.view"
      );
      return lmsService.getProfessorAcademicOverview(ctx.prisma, u, args);
    },

    studentAcademicAnalysis: (
      _: unknown,
      args: { studentId: number; professorId?: number | null; courseId?: number | null },
      ctx: GraphQLContext
    ) => {
      const u = requireAnyPermission(
        ctx.user,
        "courses.view_analysis",
        "hierarchy.view",
        "courses.view"
      );
      return lmsService.getStudentAcademicAnalysis(ctx.prisma, u, args);
    },

    courseMaterials: (_: unknown, args: { courseId: number }, ctx: GraphQLContext) => {
      const u = requireAnyPermission(ctx.user, "courses.view_materials", "courses.view");
      return lmsService.listCourseMaterials(ctx.prisma, u, args.courseId);
    },

    libraryBooks: (
      _: unknown,
      args: { subject?: string | null; search?: string | null },
      ctx: GraphQLContext
    ) => {
      requirePermission(ctx.user, "library.view");
      return libraryService.listLibraryBooks(ctx.prisma, args);
    },

    notices: (
      _: unknown,
      args: {
        category?: string | null;
        departmentId?: number | null;
        search?: string | null;
        pinnedOnly?: boolean | null;
        includeExpired?: boolean | null;
      },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "notices.view");
      return noticeService.listNotices(ctx.prisma, actor, args);
    },

    notice: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "notices.view");
      return noticeService.getNoticeById(ctx.prisma, actor, args.id);
    },

    feesDashboard: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requirePermission(ctx.user, "fees.view");
      return feeService.listFees(ctx.prisma, u);
    },

    exams: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requirePermission(ctx.user, "exams.view");
      return examService.listExams(ctx.prisma, u);
    },

    exam: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const u = requirePermission(ctx.user, "exams.view");
      return examService.getExamDetail(ctx.prisma, u, args.id);
    },
  },

  Mutation: {
    login: async (
      _: unknown,
      args: { identifier: string; password: string },
      ctx: GraphQLContext
    ) => {
      const ident = args.identifier.trim().toLowerCase();
      if (!ident || !args.password) {
        throw new AppError("BAD_USER_INPUT", "Username/email and password are required.");
      }
      const rateKey = `${ctx.req.ip || "unknown"}:${ident}`;
      ctx.loginRateLimiter.check(rateKey);

      const user = await ctx.prisma.user.findFirst({
        where: { OR: [{ username: ident }, { email: ident }] },
        include: {
          department: true,
          userType: {
            include: {
              permissions: {
                where: { isEnabled: true },
                include: {
                  permission: {
                    select: { permissionKey: true, isActive: true },
                  },
                },
              },
            },
          },
        },
      });

      if (!user || !verifyPassword(args.password, user.passwordHash)) {
        ctx.loginRateLimiter.recordFailure(rateKey);
        throw new AppError("UNAUTHENTICATED", "Invalid username/email or password.");
      }

      if (!user.isActive) {
        throw new AppError(
          "FORBIDDEN",
          "This account has been deactivated. Contact the administrator."
        );
      }

      ctx.loginRateLimiter.clear(rateKey);
      const { rawToken } = await createSession(ctx.prisma, user.id, ctx.config);
      setSessionCookie(ctx.res, rawToken, ctx.config);

      await recordAuditLog(ctx.prisma, {
        actorUserId: user.id,
        action: "AUTH_LOGIN",
        entity: "user",
        entityId: user.id,
      });

      const resolved = resolveUserPermissionsAndType(user);

      return {
        accessToken: rawToken,
        tokenType: "bearer",
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
          baseRole: user.userType?.baseRole ?? user.role,
          userTypeId: resolved.userTypeId,
          userTypeCode: resolved.userTypeCode,
          userTypeName: resolved.userTypeName,
          isSuperAdmin: resolved.isSuperAdmin,
          permissions: resolved.permissions,
          fullName: user.fullName,
          departmentId: user.departmentId,
          departmentName: user.department?.name ?? null,
          departmentCode: user.department?.code ?? null,
          isActive: user.isActive,
        },
      };
    },

    logout: async (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requireAuth(ctx.user);
      await revokeSession(ctx.prisma, u.rawToken, ctx.config);
      clearSessionCookie(ctx.res, ctx.config);
      return { loggedOut: true };
    },

    changeMyPassword: async (
      _: unknown,
      args: { currentPassword: string; newPassword: string },
      ctx: GraphQLContext
    ) => {
      const actor = requireAuth(ctx.user);
      const result = await userService.changeMyPassword(ctx.prisma, actor, {
        currentPassword: args.currentPassword,
        newPassword: args.newPassword,
      });
      clearSessionCookie(ctx.res, ctx.config);
      return result;
    },

    createDepartment: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requireSuperAdmin(ctx.user);
      return departmentService.createDepartment(ctx.prisma, actor, args.input);
    },

    updateDepartment: (
      _: unknown,
      args: { id: number; input: unknown },
      ctx: GraphQLContext
    ) => {
      const actor = requireSuperAdmin(ctx.user);
      return departmentService.updateDepartment(ctx.prisma, actor, args.id, args.input);
    },

    deleteDepartment: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const actor = requireSuperAdmin(ctx.user);
      return departmentService.deleteDepartment(ctx.prisma, actor, args.id);
    },

    createUserType: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requireSuperAdmin(ctx.user);
      requirePermission(actor, "users.manage_types");
      return accessControlService.createUserType(ctx.prisma, actor, args.input);
    },

    updateAccessControlMatrix: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requireSuperAdmin(ctx.user);
      requirePermission(actor, "access_control.manage");
      return accessControlService.updateAccessControlMatrix(ctx.prisma, actor, args.input);
    },

    createUser: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "users.create");
      return userService.createUser(ctx.prisma, actor, args.input);
    },

    updateUser: (_: unknown, args: { id: number; input: unknown }, ctx: GraphQLContext) => {
      const raw = (args.input ?? {}) as Record<string, unknown>;
      const keys = Object.keys(raw).filter((k) => raw[k] !== undefined);
      const isOnlyActivationToggle = keys.length === 1 && keys[0] === "isActive";
      const actor = isOnlyActivationToggle
        ? requirePermission(ctx.user, "users.activate")
        : requirePermission(ctx.user, "users.edit");
      if (raw.isActive !== undefined && !isOnlyActivationToggle) {
        requirePermission(actor, "users.activate");
      }
      return userService.updateUser(ctx.prisma, actor, args.id, args.input);
    },

    resetUserPassword: (
      _: unknown,
      args: { id: number; newPassword: string },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "users.reset_password");
      return userService.resetUserPassword(ctx.prisma, actor, args.id, args.newPassword);
    },

    deleteUser: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "users.delete");
      return userService.deleteUser(ctx.prisma, actor, args.id);
    },

    updateMyProfile: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const u = requirePermission(ctx.user, "profile.edit");
      return profileService.updateMyProfile(ctx.prisma, u, args.input);
    },

    submitMyProfile: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requirePermission(ctx.user, "profile.submit");
      return profileService.submitMyProfile(ctx.prisma, u);
    },

    approveProfile: (
      _: unknown,
      args: { profileType: ProfileType; profileId: number; reason?: string | null },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "approvals.approve");
      return profileService.transitionProfileByHod(ctx.prisma, actor, {
        profileType: args.profileType,
        profileId: args.profileId,
        newStatus: "Approved",
        action: "Approved",
        reason: args.reason,
      });
    },

    rejectProfile: (
      _: unknown,
      args: { profileType: ProfileType; profileId: number; reason: string },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "approvals.reject");
      return profileService.transitionProfileByHod(ctx.prisma, actor, {
        profileType: args.profileType,
        profileId: args.profileId,
        newStatus: "Rejected",
        action: "Rejected",
        reason: args.reason,
      });
    },

    reopenProfile: (
      _: unknown,
      args: { profileType: ProfileType; profileId: number; reason?: string | null },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "approvals.reopen");
      return profileService.transitionProfileByHod(ctx.prisma, actor, {
        profileType: args.profileType,
        profileId: args.profileId,
        newStatus: "Draft",
        action: "Reopened",
        reason: args.reason,
      });
    },

    createCourse: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "courses.create");
      return courseService.createCourse(ctx.prisma, actor, args.input);
    },

    updateCourse: (_: unknown, args: { id: number; input: unknown }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "courses.edit");
      return courseService.updateCourse(ctx.prisma, actor, args.id, args.input);
    },

    deleteCourse: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "courses.delete");
      return courseService.deleteCourse(ctx.prisma, actor, args.id);
    },

    registerForCourse: (_: unknown, args: { courseId: number }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "courses.register");
      return courseService.registerForCourse(ctx.prisma, actor, args.courseId);
    },

    createActivity: (
      _: unknown,
      args: { courseId: number; input: unknown },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "courses.manage_activities");
      return courseService.createActivity(ctx.prisma, actor, args.courseId, args.input);
    },

    updateActivity: (
      _: unknown,
      args: { activityId: number; input: unknown },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "courses.manage_activities");
      return courseService.updateActivity(ctx.prisma, actor, args.activityId, args.input);
    },

    submitActivity: (
      _: unknown,
      args: { activityId: number; answers: string[] },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "courses.submit_activities");
      return courseService.submitActivity(ctx.prisma, actor, args.activityId, args.answers);
    },

    gradeSubmission: (
      _: unknown,
      args: {
        submissionId: number;
        marksAwarded: number;
        feedback?: string | null;
        status?: string | null;
      },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "courses.grade_submissions");
      return courseService.gradeSubmission(ctx.prisma, actor, args.submissionId, {
        marksAwarded: args.marksAwarded,
        feedback: args.feedback ?? "",
        ...(args.status ? { status: args.status } : {}),
      });
    },

    updateCourseMaterial: (
      _: unknown,
      args: { materialId: number; input: unknown },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "courses.manage_materials");
      return lmsService.updateCourseMaterial(ctx.prisma, actor, args.materialId, args.input);
    },

    deleteCourseMaterial: (_: unknown, args: { materialId: number }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "courses.manage_materials");
      return lmsService.deleteCourseMaterial(ctx.prisma, ctx.config, actor, args.materialId);
    },

    recordMaterialPageProgress: (
      _: unknown,
      args: { input: unknown },
      ctx: GraphQLContext
    ) => {
      const actor = requireAnyPermission(ctx.user, "courses.track_progress", "courses.view_materials");
      return lmsService.recordMaterialPageProgress(ctx.prisma, actor, args.input);
    },

    updateLibraryBook: (_: unknown, args: { id: number; input: unknown }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "library.edit");
      return libraryService.updateLibraryBook(ctx.prisma, actor, args.id, args.input);
    },

    deleteLibraryBook: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "library.delete");
      return libraryService.deleteLibraryBook(ctx.prisma, ctx.config, actor, args.id);
    },

    createNotice: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "notices.create");
      return noticeService.createNotice(ctx.prisma, actor, args.input);
    },

    updateNotice: (_: unknown, args: { id: number; input: unknown }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "notices.edit");
      return noticeService.updateNotice(ctx.prisma, actor, args.id, args.input);
    },

    deleteNotice: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "notices.delete");
      return noticeService.deleteNotice(ctx.prisma, ctx.config, actor, args.id);
    },

    createFeeAssignment: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "fees.create");
      return feeService.createFeeAssignment(ctx.prisma, actor, args.input);
    },

    updateFeeAssignment: (_: unknown, args: { id: number; input: unknown }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "fees.edit");
      return feeService.updateFeeAssignment(ctx.prisma, actor, args.id, args.input);
    },

    processDemoPayment: (
      _: unknown,
      args: { feeId: number; input: unknown },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "fees.process_payment");
      return feeService.processDemoPayment(ctx.prisma, actor, args.feeId, args.input);
    },

    createExam: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "exams.create");
      return examService.createExam(ctx.prisma, actor, args.input);
    },

    updateExam: (_: unknown, args: { id: number; input: unknown }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "exams.edit");
      return examService.updateExam(ctx.prisma, actor, args.id, args.input);
    },

    deleteExam: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "exams.delete");
      return examService.deleteExam(ctx.prisma, actor, args.id);
    },

    startExamAttempt: (_: unknown, args: { examId: number }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "exams.attempt");
      return examService.startExamAttempt(ctx.prisma, actor, args.examId);
    },

    saveExamProgress: (
      _: unknown,
      args: { examId: number; answers: Array<{ questionId: number; answerText: string }> },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "exams.attempt");
      return examService.saveExamProgress(ctx.prisma, actor, args.examId, args.answers);
    },

    submitExamAttempt: (
      _: unknown,
      args: { examId: number; answers: Array<{ questionId: number; answerText: string }> },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "exams.attempt");
      return examService.submitExamAttempt(ctx.prisma, actor, args.examId, args.answers);
    },

    evaluateExamAttempt: (
      _: unknown,
      args: {
        attemptId: number;
        evaluations: Array<{ questionId: number; marksAwarded: number; feedback?: string | null }>;
      },
      ctx: GraphQLContext
    ) => {
      const actor = requirePermission(ctx.user, "exams.evaluate");
      return examService.evaluateExamAttempt(ctx.prisma, actor, args.attemptId, {
        evaluations: args.evaluations.map((e) => ({
          questionId: e.questionId,
          marksAwarded: e.marksAwarded,
          feedback: e.feedback ?? "",
        })),
      });
    },

    publishExamResults: (_: unknown, args: { examId: number }, ctx: GraphQLContext) => {
      const actor = requirePermission(ctx.user, "exams.publish_results");
      return examService.publishExamResults(ctx.prisma, actor, args.examId);
    },
  },
};
