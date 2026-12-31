import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import multer from "multer";
import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { checkDatabaseConnection } from "../db/prisma.js";
import { AppError } from "../security/errors.js";
import { requireAnyPermission, requirePermission, requireSuperAdmin } from "../security/permissions.js";
import { requireAuth, resolveUserFromRequest } from "../security/session.js";
import * as libraryService from "../services/libraryService.js";
import * as noticeService from "../services/noticeService.js";
import * as lmsService from "../services/lmsService.js";
import * as profileService from "../services/profileService.js";
import * as uploadLimitService from "../services/uploadLimitService.js";
import type { UploadLimitSettingKey } from "../services/uploadLimitService.js";

function sendAttachmentBuffer(
  res: Response,
  params: {
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    download?: boolean;
    cacheControl?: string;
  }
): void {
  const safeAsciiName = (params.fileName || "attachment").replace(/["\r\n\\]/g, "_");
  const encodedName = encodeURIComponent(params.fileName || "attachment");
  res.setHeader("Content-Type", params.mimeType || "application/octet-stream");
  res.setHeader("Content-Length", String(params.buffer.length));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", params.cacheControl || "private, no-store");
  res.setHeader(
    "Content-Disposition",
    `${params.download ? "attachment" : "inline"}; filename="${safeAsciiName}"; filename*=UTF-8''${encodedName}`
  );
  res.status(200).send(params.buffer);
}

function withDynamicSingleFileUpload(
  prisma: PrismaClient,
  config: AppConfig,
  settingKeys: UploadLimitSettingKey[],
  label: string
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const maxSizeMb = await uploadLimitService.getMaxUploadLimitMbForKeys(
        prisma,
        config,
        settingKeys
      );
      const uploader = multer({
        storage: multer.memoryStorage(),
        limits: { fileSize: maxSizeMb * 1024 * 1024 },
      });

      uploader.single("file")(req, res, (err: unknown) => {
        if (err && typeof err === "object" && "code" in err && err.code === "LIMIT_FILE_SIZE") {
          res.status(413).json({
            error: `${label} exceeds maximum allowed size of ${maxSizeMb} MB.`,
            code: "PAYLOAD_TOO_LARGE",
            maxSizeMb,
          });
          return;
        }
        if (err) {
          res.status(400).json({
            error: `Invalid ${label.toLowerCase()} upload request.`,
            code: "BAD_USER_INPUT",
          });
          return;
        }
        next();
      });
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: `Failed to validate ${label.toLowerCase()} upload limit.` });
    }
  };
}

export function createRestRouter(prisma: PrismaClient, config: AppConfig): Router {
  const router = Router();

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

  /* ==========================================================================
     Academic Library PDF Upload, Replace & Download
     ========================================================================== */

  router.post(
    "/library/upload",
    withDynamicSingleFileUpload(prisma, config, ["library_pdf"], "Library PDF"),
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

  const handleReplaceLibraryBookFile = async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requirePermission(user, "library.edit");

      const bookId = Number.parseInt(String(req.params.bookId), 10);
      if (!Number.isFinite(bookId) || bookId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid library book ID.");
      }
      if (!req.file) {
        throw new AppError("BAD_USER_INPUT", "Replacement PDF file is required.");
      }

      const updated = await libraryService.replaceLibraryBookFile(prisma, config, actor, bookId, {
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
      res.status(500).json({ error: "Failed to replace library material file." });
    }
  };

  router.put(
    "/library/:bookId/file",
    withDynamicSingleFileUpload(prisma, config, ["library_pdf"], "Library PDF"),
    handleReplaceLibraryBookFile
  );
  router.post(
    "/library/:bookId/file",
    withDynamicSingleFileUpload(prisma, config, ["library_pdf"], "Library PDF"),
    handleReplaceLibraryBookFile
  );

  router.get("/library/:bookId/file", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      requirePermission(user, "library.view");

      const bookId = Number.parseInt(String(req.params.bookId), 10);
      if (!Number.isFinite(bookId) || bookId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid library book ID.");
      }

      const { buffer, fileName, mimeType } = await libraryService.resolveLibraryBookFile(
        prisma,
        config,
        bookId
      );
      const download = req.query.download === "true" || req.query.download === "1";
      sendAttachmentBuffer(res, { buffer, fileName, mimeType, download });
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to serve library document." });
    }
  });

  /* ==========================================================================
     Notice Board Attachments (Upload, Replace, Delete & Download)
     ========================================================================== */

  router.post(
    "/notices/:noticeId/attachment",
    withDynamicSingleFileUpload(prisma, config, ["notice_pdf", "notice_image", "notice_document"], "Notice attachment"),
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
          mimeType: req.file.mimetype,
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

  router.delete("/notices/:noticeId/attachment", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requireAnyPermission(user, "notices.edit", "notices.delete");

      const noticeId = Number.parseInt(String(req.params.noticeId), 10);
      if (!Number.isFinite(noticeId) || noticeId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid notice ID.");
      }

      const updated = await noticeService.removeNoticeAttachment(prisma, config, actor, noticeId);
      res.status(200).json(updated);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to remove notice attachment." });
    }
  });

  router.get("/notices/:noticeId/attachment", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requirePermission(user, "notices.view");

      const noticeId = Number.parseInt(String(req.params.noticeId), 10);
      if (!Number.isFinite(noticeId) || noticeId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid notice ID.");
      }

      const { buffer, fileName, mimeType } = await noticeService.resolveNoticeAttachment(
        prisma,
        config,
        actor,
        noticeId
      );
      const download = req.query.download === "true" || req.query.download === "1";
      sendAttachmentBuffer(res, { buffer, fileName, mimeType, download });
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to serve notice attachment." });
    }
  });

  /* ==========================================================================
     LMS: Course Study Materials (PDF & Images)
     ========================================================================== */

  router.post(
    "/courses/:courseId/materials",
    withDynamicSingleFileUpload(prisma, config, ["course_material_pdf", "course_material_image"], "Study material"),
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

  const handleReplaceCourseMaterialFile = async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requirePermission(user, "courses.manage_materials");

      const materialId = Number.parseInt(String(req.params.materialId), 10);
      if (!Number.isFinite(materialId) || materialId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid study material ID.");
      }
      if (!req.file) {
        throw new AppError("BAD_USER_INPUT", "Replacement study material file is required.");
      }

      const updated = await lmsService.replaceCourseMaterialFile(prisma, config, actor, {
        materialId,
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
      res.status(500).json({ error: "Failed to replace course study material file." });
    }
  };

  router.put(
    "/courses/materials/:materialId/file",
    withDynamicSingleFileUpload(prisma, config, ["course_material_pdf", "course_material_image"], "Study material"),
    handleReplaceCourseMaterialFile
  );
  router.post(
    "/courses/materials/:materialId/file",
    withDynamicSingleFileUpload(prisma, config, ["course_material_pdf", "course_material_image"], "Study material"),
    handleReplaceCourseMaterialFile
  );

  router.get("/courses/materials/:materialId/file", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requireAnyPermission(user, "courses.view_materials", "courses.view");

      const materialId = Number.parseInt(String(req.params.materialId), 10);
      if (!Number.isFinite(materialId) || materialId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid study material ID.");
      }

      const { buffer, fileName, mimeType } = await lmsService.resolveCourseMaterialFile(
        prisma,
        config,
        actor,
        materialId
      );
      const download = req.query.download === "true" || req.query.download === "1";
      sendAttachmentBuffer(res, { buffer, fileName, mimeType, download });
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
    withDynamicSingleFileUpload(prisma, config, ["assignment_handout_pdf"], "Assignment handout PDF"),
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

      const { buffer, fileName, mimeType } = await lmsService.resolveAssignmentHandoutFile(
        prisma,
        config,
        actor,
        activityId
      );
      const download = req.query.download === "true" || req.query.download === "1";
      sendAttachmentBuffer(res, { buffer, fileName, mimeType, download });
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
    withDynamicSingleFileUpload(prisma, config, ["assignment_submission_pdf"], "Submission PDF"),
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

  router.delete("/assignments/:activityId/submission/file", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requirePermission(user, "courses.submit_activities");

      const activityId = Number.parseInt(String(req.params.activityId), 10);
      if (!Number.isFinite(activityId) || activityId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid assignment ID.");
      }

      const result = await lmsService.removeSubmissionAttachment(prisma, config, actor, activityId);
      res.status(200).json(result);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to remove submission PDF." });
    }
  });

  router.get("/submissions/:submissionId/file", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const actor = requirePermission(user, "courses.view");

      const submissionId = Number.parseInt(String(req.params.submissionId), 10);
      if (!Number.isFinite(submissionId) || submissionId <= 0) {
        throw new AppError("BAD_USER_INPUT", "Invalid submission ID.");
      }

      const { buffer, fileName, mimeType } = await lmsService.resolveSubmissionPdfFile(
        prisma,
        config,
        actor,
        submissionId
      );
      const download = req.query.download === "true" || req.query.download === "1";
      sendAttachmentBuffer(res, { buffer, fileName, mimeType, download });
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
    withDynamicSingleFileUpload(prisma, config, ["profile_photo"], "Profile photo"),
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
      const { buffer, mimeType, fileName: resolvedName } = await profileService.resolveProfilePhotoFile(
        prisma,
        config,
        fileName
      );
      sendAttachmentBuffer(res, {
        buffer,
        fileName: resolvedName,
        mimeType,
        download: false,
        cacheControl: "private, max-age=3600",
      });
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to load profile photo." });
    }
  });


  /* ==========================================================================
     Centralized File Upload Size Management Endpoints
     ========================================================================== */

  router.get("/upload-limits", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      requireAuth(user);
      const limits = await uploadLimitService.listEffectiveUploadLimits(prisma, config);
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({
        minSizeMb: uploadLimitService.MIN_UPLOAD_SIZE_MB,
        maxSizeMb: uploadLimitService.MAX_UPLOAD_SIZE_MB,
        limits,
      });
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to load upload size limits." });
    }
  });

  router.get("/access-control/upload-limits", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const superAdmin = requireSuperAdmin(user);
      const settings = await uploadLimitService.listAdminUploadLimitSettings(
        prisma,
        config,
        superAdmin
      );
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({
        minSizeMb: uploadLimitService.MIN_UPLOAD_SIZE_MB,
        maxSizeMb: uploadLimitService.MAX_UPLOAD_SIZE_MB,
        settings,
      });
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to load file size management settings." });
    }
  });

  router.put("/access-control/upload-limits", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      const superAdmin = requireSuperAdmin(user);
      const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
      const settings = await uploadLimitService.updateUploadLimitSettings(
        prisma,
        config,
        superAdmin,
        updates
      );
      res.setHeader("Cache-Control", "private, no-store");
      res.status(200).json({
        minSizeMb: uploadLimitService.MIN_UPLOAD_SIZE_MB,
        maxSizeMb: uploadLimitService.MAX_UPLOAD_SIZE_MB,
        settings,
      });
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: "Failed to save file size settings." });
    }
  });

  return router;
}
