import { Router, type Request, type Response } from "express";
import multer from "multer";
import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { checkDatabaseConnection } from "../db/prisma.js";
import { AppError } from "../security/errors.js";
import { requireAnyPermission, requirePermission } from "../security/permissions.js";
import { requireAuth, resolveUserFromRequest } from "../security/session.js";
import * as libraryService from "../services/libraryService.js";
import * as noticeService from "../services/noticeService.js";
import * as lmsService from "../services/lmsService.js";
import * as profileService from "../services/profileService.js";

export function createRestRouter(prisma: PrismaClient, config: AppConfig): Router {
  const router = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: (config.maxPdfMb + 1) * 1024 * 1024 },
  });

  const profilePhotoUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: (config.maxProfilePhotoMb + 1) * 1024 * 1024 },
  });

  const materialUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: (config.maxMaterialMb + 1) * 1024 * 1024 },
  });

  const assignmentPdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: (config.maxAssignmentPdfMb + 1) * 1024 * 1024 },
  });

  router.get("/health", (_req: Request, res: Response) => {
    res.json({
      status: "ok",
      service: "campusdesk-erp-graphql-api",
      version: "2.1.0",
    });
  });

  router.get("/ready", async (_req: Request, res: Response) => {
    const result = await checkDatabaseConnection(prisma, config.databaseUrl, {
      retries: 1,
      delayMs: 0,
    });
    if (result.ok) {
      res.json({
        status: "ready",
        database: "connected",
        seeded: typeof result.userCount === "number" ? result.userCount > 0 : true,
        ...(config.isProduction
          ? {}
          : {
              target: result.target,
              userCount: result.userCount,
            }),
      });
      return;
    }
    res.status(503).json({
      status: "not_ready",
      database: "disconnected",
      ...(config.isProduction
        ? {}
        : {
            target: result.target,
            code: result.code,
            reason: result.summary,
            hint: result.hint,
          }),
    });
  });

  router.post(
    "/library/upload",
    upload.single("file"),
    async (req: Request, res: Response) => {
      try {
        const user = await resolveUserFromRequest(req, prisma, config);
        const actor = requirePermission(user, "library.upload");

        if (!req.file) {
          throw new AppError("BAD_USER_INPUT", "PDF file is required.");
        }
        const title = String(req.body?.title || "");
        const description = String(req.body?.description || "");
        const subject = String(req.body?.subject || "General");

        const book = await libraryService.storeUploadedLibraryPdf(prisma, config, actor, {
          title,
          description,
          subject,
          originalName: req.file.originalname,
          buffer: req.file.buffer,
        });
        res.status(201).json(book);
      } catch (err) {
        if (err instanceof AppError) {
          res.status(err.httpStatus).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: "Failed to upload library material." });
      }
    }
  );

  router.post(
    "/notices/:noticeId/attachment",
    upload.single("file"),
    async (req: Request, res: Response) => {
      try {
        const user = await resolveUserFromRequest(req, prisma, config);
        const actor = requireAnyPermission(user, "notices.create", "notices.edit");

        const noticeId = Number.parseInt(String(req.params.noticeId), 10);
        if (!Number.isFinite(noticeId) || noticeId <= 0) {
          throw new AppError("BAD_USER_INPUT", "Invalid notice ID.");
        }
        if (!req.file) {
          throw new AppError("BAD_USER_INPUT", "Attachment file is required.");
        }

        const updated = await noticeService.storeNoticeAttachment(prisma, config, actor, noticeId, {
          originalName: req.file.originalname,
          buffer: req.file.buffer,
        });
        res.status(200).json(updated);
      } catch (err) {
        if (err instanceof AppError) {
          res.status(err.httpStatus).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: "Failed to upload notice attachment." });
      }
    }
  );

  router.get("/notices/:noticeId/attachment", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requirePermission(user, "notices.view");

      const noticeId = Number.parseInt(String(req.params.noticeId), 10);
      if (!Number.isFinite(noticeId) || noticeId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid notice ID.");
      }

      const { filePath, fileName, mimeType } = await noticeService.resolveNoticeAttachment(
        prisma,
        config,
        actor,
        noticeId
      );
      const download = req.query.download === "true" || req.query.download === "1";
      const safeName = fileName.replace(/["\r\n]/g, "_");
      res.setHeader("Content-Type", mimeType);
      res.setHeader(
        "Content-Disposition",
        `${download ? "attachment" : "inline"}; filename="${safeName}"`
      );
      res.sendFile(filePath);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to serve notice attachment." });
    }
  });

  router.get("/library/:bookId/file", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      requirePermission(user, "library.view");

      const bookId = Number.parseInt(String(req.params.bookId), 10);
      if (!Number.isFinite(bookId) || bookId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid library book ID.");
      }

      const { filePath, fileName } = await libraryService.resolveLibraryBookFile(
        prisma,
        config,
        bookId
      );
      const download = req.query.download === "true" || req.query.download === "1";
      const safeName = fileName.replace(/["\r\n]/g, "_");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `${download ? "attachment" : "inline"}; filename="${safeName}"`
      );
      res.sendFile(filePath);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to serve library document." });
    }
  });

  /* ==========================================================================
     LMS: Course Study Materials (PDF & Images)
     ========================================================================== */

  router.post(
    "/courses/:courseId/materials",
    (req: Request, res: Response, next) => {
      materialUpload.single("file")(req, res, (err: unknown) => {
        if (err && typeof err === "object" && "code" in err && err.code === "LIMIT_FILE_SIZE") {
          res.status(413).json({
            error: `Study material exceeds maximum size of ${config.maxMaterialMb} MB.`,
            code: "BAD_USER_INPUT",
          });
          return;
        }
        if (err) {
          res.status(400).json({ error: "Invalid study material upload request." });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      try {
        const user = await resolveUserFromRequest(req, prisma, config);
        const actor = requirePermission(user, "courses.manage_materials");

        const courseId = Number.parseInt(String(req.params.courseId), 10);
        if (!Number.isFinite(courseId) || courseId <= 0) {
          throw new AppError("BAD_USER_INPUT", "Invalid course ID.");
        }
        if (!req.file) {
          throw new AppError("BAD_USER_INPUT", "Study material file (PDF, JPG, PNG, or WEBP) is required.");
        }

        const title = String(req.body?.title || req.file.originalname || "");
        const description = String(req.body?.description || "");
        const isPublishedRaw = req.body?.isPublished;
        const isPublished =
          isPublishedRaw === undefined ? true : String(isPublishedRaw).toLowerCase() !== "false";

        const created = await lmsService.uploadCourseMaterial(prisma, config, actor, {
          courseId,
          title,
          description,
          isPublished,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          buffer: req.file.buffer,
        });
        res.status(201).json(created);
      } catch (err) {
        if (err instanceof AppError) {
          res.status(err.httpStatus).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: "Failed to upload course study material." });
      }
    }
  );

  router.get("/courses/materials/:materialId/file", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requireAnyPermission(user, "courses.view_materials", "courses.view");

      const materialId = Number.parseInt(String(req.params.materialId), 10);
      if (!Number.isFinite(materialId) || materialId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid study material ID.");
      }

      const { filePath, fileName, mimeType } = await lmsService.resolveCourseMaterialFile(
        prisma,
        config,
        actor,
        materialId
      );
      const download = req.query.download === "true" || req.query.download === "1";
      const safeName = fileName.replace(/["\r\n]/g, "_");
      res.setHeader("Content-Type", mimeType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "Content-Disposition",
        `${download ? "attachment" : "inline"}; filename="${safeName}"`
      );
      res.sendFile(filePath);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to serve study material file." });
    }
  });

  /* ==========================================================================
     LMS: Assignment Handout PDF & Student PDF Submission
     ========================================================================== */

  router.post(
    "/assignments/:activityId/handout",
    (req: Request, res: Response, next) => {
      assignmentPdfUpload.single("file")(req, res, (err: unknown) => {
        if (err && typeof err === "object" && "code" in err && err.code === "LIMIT_FILE_SIZE") {
          res.status(413).json({
            error: `Assignment PDF exceeds maximum size of ${config.maxAssignmentPdfMb} MB.`,
            code: "BAD_USER_INPUT",
          });
          return;
        }
        if (err) {
          res.status(400).json({ error: "Invalid assignment handout upload request." });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      try {
        const user = await resolveUserFromRequest(req, prisma, config);
        const actor = requirePermission(user, "courses.manage_activities");

        const activityId = Number.parseInt(String(req.params.activityId), 10);
        if (!Number.isFinite(activityId) || activityId <= 0) {
          throw new AppError("BAD_USER_INPUT", "Invalid assignment ID.");
        }
        if (!req.file) {
          throw new AppError("BAD_USER_INPUT", "Assignment handout PDF file is required.");
        }

        const updated = await lmsService.uploadAssignmentHandoutPdf(prisma, config, actor, {
          activityId,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          buffer: req.file.buffer,
        });
        res.status(200).json(updated);
      } catch (err) {
        if (err instanceof AppError) {
          res.status(err.httpStatus).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: "Failed to upload assignment handout PDF." });
      }
    }
  );

  router.delete("/assignments/:activityId/handout", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requirePermission(user, "courses.manage_activities");

      const activityId = Number.parseInt(String(req.params.activityId), 10);
      if (!Number.isFinite(activityId) || activityId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid assignment ID.");
      }

      const result = await lmsService.removeAssignmentHandoutPdf(prisma, config, actor, activityId);
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to remove assignment handout PDF." });
    }
  });

  router.get("/assignments/:activityId/handout", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requirePermission(user, "courses.view");

      const activityId = Number.parseInt(String(req.params.activityId), 10);
      if (!Number.isFinite(activityId) || activityId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid assignment ID.");
      }

      const { filePath, fileName } = await lmsService.resolveAssignmentHandoutFile(
        prisma,
        config,
        actor,
        activityId
      );
      const download = req.query.download === "true" || req.query.download === "1";
      const safeName = fileName.replace(/["\r\n]/g, "_");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "Content-Disposition",
        `${download ? "attachment" : "inline"}; filename="${safeName}"`
      );
      res.sendFile(filePath);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to serve assignment handout PDF." });
    }
  });

  router.post(
    "/assignments/:activityId/submit",
    (req: Request, res: Response, next) => {
      assignmentPdfUpload.single("file")(req, res, (err: unknown) => {
        if (err && typeof err === "object" && "code" in err && err.code === "LIMIT_FILE_SIZE") {
          res.status(413).json({
            error: `Submission PDF exceeds maximum size of ${config.maxAssignmentPdfMb} MB.`,
            code: "BAD_USER_INPUT",
          });
          return;
        }
        if (err) {
          res.status(400).json({ error: "Invalid assignment submission upload request." });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      try {
        const user = await resolveUserFromRequest(req, prisma, config);
        const actor = requirePermission(user, "courses.submit_activities");

        const activityId = Number.parseInt(String(req.params.activityId), 10);
        if (!Number.isFinite(activityId) || activityId <= 0) {
          throw new AppError("BAD_USER_INPUT", "Invalid assignment ID.");
        }

        const writtenResponse = String(req.body?.writtenResponse || "");
        let answers: string[] = [];
        if (req.body?.answers) {
          try {
            const parsed = JSON.parse(String(req.body.answers));
            if (Array.isArray(parsed)) {
              answers = parsed.map((v) => String(v));
            }
          } catch {
            // ignore malformed optional answers array
          }
        }

        const result = await lmsService.submitAssignmentWithPdf(prisma, config, actor, {
          activityId,
          writtenResponse,
          answers,
          file: req.file
            ? {
                originalName: req.file.originalname,
                mimeType: req.file.mimetype,
                buffer: req.file.buffer,
              }
            : null,
        });
        res.status(200).json(result);
      } catch (err) {
        if (err instanceof AppError) {
          res.status(err.httpStatus).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: "Failed to submit assignment." });
      }
    }
  );

  router.get("/submissions/:submissionId/file", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requirePermission(user, "courses.view");

      const submissionId = Number.parseInt(String(req.params.submissionId), 10);
      if (!Number.isFinite(submissionId) || submissionId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid submission ID.");
      }

      const { filePath, fileName } = await lmsService.resolveSubmissionPdfFile(
        prisma,
        config,
        actor,
        submissionId
      );
      const download = req.query.download === "true" || req.query.download === "1";
      const safeName = fileName.replace(/["\r\n]/g, "_");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "Content-Disposition",
        `${download ? "attachment" : "inline"}; filename="${safeName}"`
      );
      res.sendFile(filePath);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to serve student submission PDF." });
    }
  });

  /* ==========================================================================
     Profile Photo Endpoints
     ========================================================================== */

  router.post(
    "/profile/photo",
    (req: Request, res: Response, next) => {
      profilePhotoUpload.single("file")(req, res, (err: unknown) => {
        if (err && typeof err === "object" && "code" in err && err.code === "LIMIT_FILE_SIZE") {
          res.status(413).json({
            error: `Profile photo exceeds maximum size of ${config.maxProfilePhotoMb} MB.`,
            code: "BAD_USER_INPUT",
          });
          return;
        }
        if (err) {
          res.status(400).json({ error: "Invalid photo upload request." });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      try {
        const user = await resolveUserFromRequest(req, prisma, config);
        const actor = requirePermission(user, "profile.edit");

        if (!req.file) {
          throw new AppError("BAD_USER_INPUT", "Image file (JPG or PNG) is required.");
        }

        const profile = await profileService.uploadMyProfilePhoto(prisma, config, actor, {
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          buffer: req.file.buffer,
        });
        res.status(200).json({ profile, photoUrl: profile.photoUrl });
      } catch (err) {
        if (err instanceof AppError) {
          res.status(err.httpStatus).json({ error: err.message, code: err.code });
          return;
        }
        res.status(500).json({ error: "Failed to upload profile photo." });
      }
    }
  );

  router.delete("/profile/photo", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requirePermission(user, "profile.edit");
      const profile = await profileService.removeMyProfilePhoto(prisma, config, actor);
      res.status(200).json({ profile });
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to remove profile photo." });
    }
  });

  router.get("/profile/photo/:fileName", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      requireAuth(user);

      const fileName = String(req.params.fileName || "");
      const { filePath, mimeType } = await profileService.resolveProfilePhotoFile(
        config,
        fileName
      );
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.sendFile(filePath);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to load profile photo." });
    }
  });

  return router;
}
