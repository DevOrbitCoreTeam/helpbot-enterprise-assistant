import { Router, type Request, type Response } from "express";
import multer from "multer";
import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../security/errors.js";
import { requireAuth, requireRoles, resolveUserFromRequest } from "../security/session.js";
import * as libraryService from "../services/libraryService.js";

export function createRestRouter(prisma: PrismaClient, config: AppConfig): Router {
  const router = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: (config.maxPdfMb + 1) * 1024 * 1024 },
  });

  router.get("/health", (_req: Request, res: Response) => {
    res.json({
      status: "ok",
      service: "campusdesk-erp-graphql-api",
      version: "2.0.0",
    });
  });

  router.get("/ready", async (_req: Request, res: Response) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ready", database: "connected" });
    } catch {
      res.status(503).json({ status: "not_ready", database: "disconnected" });
    }
  });

  router.post(
    "/library/upload",
    upload.single("file"),
    async (req: Request, res: Response) => {
      try {
        const user = await resolveUserFromRequest(req, prisma, config);
        const actor = requireRoles(user, "hod", "professor");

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

  router.get("/library/:bookId/file", async (req: Request, res: Response) => {
    try {
      const user = await resolveUserFromRequest(req, prisma, config);
      requireAuth(user);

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

  return router;
}
