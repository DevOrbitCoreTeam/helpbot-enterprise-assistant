import type { PrismaClient, ProfileStatus, ProfileType, UserRole } from "@prisma/client";
import type { Request, Response } from "express";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../security/errors.js";
import { verifyPassword } from "../security/password.js";
import {
  clearSessionCookie,
  createSession,
  LoginRateLimiter,
  requireAuth,
  requireRoles,
  revokeSession,
  setSessionCookie,
  type AuthenticatedUser,
} from "../security/session.js";
import { recordAuditLog } from "../services/auditService.js";
import * as courseService from "../services/courseService.js";
import * as dashboardService from "../services/dashboardService.js";
import * as examService from "../services/examService.js";
import * as feeService from "../services/feeService.js";
import * as libraryService from "../services/libraryService.js";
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
        fullName: u.fullName,
        departmentId: u.departmentId,
        departmentName: u.departmentName,
        departmentCode: u.departmentCode,
        isActive: u.isActive,
      };
    },

    departments: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      requireAuth(ctx.user);
      return dashboardService.listDepartments(ctx.prisma);
    },

    notifications: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requireAuth(ctx.user);
      return dashboardService.getNotifications(ctx.prisma, u);
    },

    dashboardSummary: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requireAuth(ctx.user);
      return dashboardService.getDashboardSummary(ctx.prisma, u);
    },

    users: (
      _: unknown,
      args: { role?: UserRole | null; search?: string | null },
      ctx: GraphQLContext
    ) => {
      const u = requireAuth(ctx.user);
      return userService.listUsers(ctx.prisma, u, args);
    },

    user: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      requireRoles(ctx.user, "hod");
      return userService.getUserById(ctx.prisma, args.id);
    },

    myProfile: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requireAuth(ctx.user);
      return profileService.getMyProfile(ctx.prisma, u);
    },

    profilesForReview: (
      _: unknown,
      args: { profileType?: ProfileType | null; status?: ProfileStatus | null },
      ctx: GraphQLContext
    ) => {
      requireRoles(ctx.user, "hod");
      return profileService.listProfilesForReview(ctx.prisma, args);
    },

    courses: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requireAuth(ctx.user);
      return courseService.listCourses(ctx.prisma, u);
    },

    course: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const u = requireAuth(ctx.user);
      return courseService.getCourseDetail(ctx.prisma, u, args.id);
    },

    libraryBooks: (
      _: unknown,
      args: { subject?: string | null; search?: string | null },
      ctx: GraphQLContext
    ) => {
      requireAuth(ctx.user);
      return libraryService.listLibraryBooks(ctx.prisma, args);
    },

    feesDashboard: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requireAuth(ctx.user);
      return feeService.listFees(ctx.prisma, u);
    },

    exams: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requireAuth(ctx.user);
      return examService.listExams(ctx.prisma, u);
    },

    exam: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const u = requireAuth(ctx.user);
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
        include: { department: true },
      });

      if (!user || !verifyPassword(args.password, user.passwordHash)) {
        ctx.loginRateLimiter.recordFailure(rateKey);
        throw new AppError("UNAUTHENTICATED", "Invalid username/email or password.");
      }

      if (!user.isActive) {
        throw new AppError(
          "FORBIDDEN",
          "This account has been deactivated. Contact the HOD office."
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

      return {
        accessToken: rawToken,
        tokenType: "bearer",
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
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

    createUser: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod");
      return userService.createUser(ctx.prisma, actor, args.input);
    },

    updateUser: (_: unknown, args: { id: number; input: unknown }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod");
      return userService.updateUser(ctx.prisma, actor, args.id, args.input);
    },

    resetUserPassword: (
      _: unknown,
      args: { id: number; newPassword: string },
      ctx: GraphQLContext
    ) => {
      const actor = requireRoles(ctx.user, "hod");
      return userService.resetUserPassword(ctx.prisma, actor, args.id, args.newPassword);
    },

    deleteUser: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod");
      return userService.deleteUser(ctx.prisma, actor, args.id);
    },

    updateMyProfile: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const u = requireRoles(ctx.user, "student", "professor");
      return profileService.updateMyProfile(ctx.prisma, u, args.input);
    },

    submitMyProfile: (_: unknown, __: unknown, ctx: GraphQLContext) => {
      const u = requireRoles(ctx.user, "student", "professor");
      return profileService.submitMyProfile(ctx.prisma, u);
    },

    approveProfile: (
      _: unknown,
      args: { profileType: ProfileType; profileId: number; reason?: string | null },
      ctx: GraphQLContext
    ) => {
      const actor = requireRoles(ctx.user, "hod");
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
      const actor = requireRoles(ctx.user, "hod");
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
      const actor = requireRoles(ctx.user, "hod");
      return profileService.transitionProfileByHod(ctx.prisma, actor, {
        profileType: args.profileType,
        profileId: args.profileId,
        newStatus: "Draft",
        action: "Reopened",
        reason: args.reason,
      });
    },

    createCourse: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return courseService.createCourse(ctx.prisma, actor, args.input);
    },

    updateCourse: (_: unknown, args: { id: number; input: unknown }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return courseService.updateCourse(ctx.prisma, actor, args.id, args.input);
    },

    deleteCourse: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return courseService.deleteCourse(ctx.prisma, actor, args.id);
    },

    registerForCourse: (_: unknown, args: { courseId: number }, ctx: GraphQLContext) => {
      const student = requireRoles(ctx.user, "student");
      return courseService.registerForCourse(ctx.prisma, student, args.courseId);
    },

    createActivity: (
      _: unknown,
      args: { courseId: number; input: unknown },
      ctx: GraphQLContext
    ) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return courseService.createActivity(ctx.prisma, actor, args.courseId, args.input);
    },

    submitActivity: (
      _: unknown,
      args: { activityId: number; answers: string[] },
      ctx: GraphQLContext
    ) => {
      const student = requireRoles(ctx.user, "student");
      return courseService.submitActivity(ctx.prisma, student, args.activityId, args.answers);
    },

    gradeSubmission: (
      _: unknown,
      args: { submissionId: number; marksAwarded: number; feedback?: string | null },
      ctx: GraphQLContext
    ) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return courseService.gradeSubmission(ctx.prisma, actor, args.submissionId, {
        marksAwarded: args.marksAwarded,
        feedback: args.feedback ?? "",
      });
    },

    updateLibraryBook: (_: unknown, args: { id: number; input: unknown }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return libraryService.updateLibraryBook(ctx.prisma, actor, args.id, args.input);
    },

    deleteLibraryBook: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return libraryService.deleteLibraryBook(ctx.prisma, ctx.config, actor, args.id);
    },

    createFeeAssignment: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return feeService.createFeeAssignment(ctx.prisma, actor, args.input);
    },

    updateFeeAssignment: (_: unknown, args: { id: number; input: unknown }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return feeService.updateFeeAssignment(ctx.prisma, actor, args.id, args.input);
    },

    processDemoPayment: (
      _: unknown,
      args: { feeId: number; input: unknown },
      ctx: GraphQLContext
    ) => {
      const student = requireRoles(ctx.user, "student");
      return feeService.processDemoPayment(ctx.prisma, student, args.feeId, args.input);
    },

    createExam: (_: unknown, args: { input: unknown }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return examService.createExam(ctx.prisma, actor, args.input);
    },

    updateExam: (_: unknown, args: { id: number; input: unknown }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return examService.updateExam(ctx.prisma, actor, args.id, args.input);
    },

    deleteExam: (_: unknown, args: { id: number }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return examService.deleteExam(ctx.prisma, actor, args.id);
    },

    startExamAttempt: (_: unknown, args: { examId: number }, ctx: GraphQLContext) => {
      const student = requireRoles(ctx.user, "student");
      return examService.startExamAttempt(ctx.prisma, student, args.examId);
    },

    saveExamProgress: (
      _: unknown,
      args: { examId: number; answers: Array<{ questionId: number; answerText: string }> },
      ctx: GraphQLContext
    ) => {
      const student = requireRoles(ctx.user, "student");
      return examService.saveExamProgress(ctx.prisma, student, args.examId, args.answers);
    },

    submitExamAttempt: (
      _: unknown,
      args: { examId: number; answers: Array<{ questionId: number; answerText: string }> },
      ctx: GraphQLContext
    ) => {
      const student = requireRoles(ctx.user, "student");
      return examService.submitExamAttempt(ctx.prisma, student, args.examId, args.answers);
    },

    evaluateExamAttempt: (
      _: unknown,
      args: {
        attemptId: number;
        evaluations: Array<{ questionId: number; marksAwarded: number; feedback?: string | null }>;
      },
      ctx: GraphQLContext
    ) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return examService.evaluateExamAttempt(ctx.prisma, actor, args.attemptId, {
        evaluations: args.evaluations.map((e) => ({
          questionId: e.questionId,
          marksAwarded: e.marksAwarded,
          feedback: e.feedback ?? "",
        })),
      });
    },

    publishExamResults: (_: unknown, args: { examId: number }, ctx: GraphQLContext) => {
      const actor = requireRoles(ctx.user, "hod", "professor");
      return examService.publishExamResults(ctx.prisma, actor, args.examId);
    },
  },
};
