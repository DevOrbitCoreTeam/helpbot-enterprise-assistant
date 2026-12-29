import { Router, type Request, type Response } from "express";
import type { PrismaClient, UserRole } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../security/errors.js";
import { resolveUserFromRequest } from "../security/session.js";

/**
 * External Authenticated HelpBot Bridge (lives strictly outside `helpbot-service/`).
 *
 * Security guarantees:
 * 1. Strips ALL incoming browser-supplied `X-HelpBot-*` identity headers.
 * 2. Validates the ERP session (HttpOnly cookie or Bearer token) for every protected HelpBot route.
 * 3. Injects trusted `X-HelpBot-Tenant-Id`, `X-HelpBot-User-Id`, and `X-HelpBot-User-Role`
 *    derived exclusively from the verified ERP user record.
 * 4. Restricts admin/codebase endpoints (`/api/codebase/*`) and knowledge mutations to Super Admin / HOD.
 * 5. Rewrites `/api/widget-config` so browsers receive the public bridge URL instead of private ports.
 */

function mapErpRoleToHelpBotRole(role: UserRole): string {
  if (role === "super_admin" || role === "hod") return "admin";
  if (role === "professor") return "advisor";
  return "student";
}

function isPublicBridgePath(subPath: string, method: string): boolean {
  if (method === "OPTIONS") return true;
  if (method === "GET" && subPath.startsWith("/widget/")) return true;
  if (method === "GET" && subPath === "/api/health") return true;
  return false;
}

function requiresAdminRole(subPath: string, method: string): boolean {
  if (subPath.startsWith("/api/codebase")) return true;
  if (subPath.startsWith("/api/knowledge") && method !== "GET") return true;
  return false;
}

export function createHelpBotBridgeRouter(
  prisma: PrismaClient,
  config: AppConfig,
  fetchImpl: typeof fetch = globalThis.fetch
): Router {
  const router = Router();

  router.all("*", async (req: Request, res: Response) => {
    const subPath = req.path || "/";
    const queryIndex = req.originalUrl.indexOf("?");
    const queryString = queryIndex >= 0 ? req.originalUrl.slice(queryIndex) : "";
    const targetUrl = `${config.helpbotInternalUrl}${subPath}${queryString}`;

    try {
      let trustedHeaders: Record<string, string> = {};

      if (!isPublicBridgePath(subPath, req.method)) {
        const user = await resolveUserFromRequest(req, prisma, config);
        if (!user) {
          res.status(401).json({ error: "Authentication required to access HelpBot." });
          return;
        }
        if (
          requiresAdminRole(subPath, req.method) &&
          user.role !== "hod" &&
          user.role !== "super_admin" &&
          !user.isSuperAdmin
        ) {
          res.status(403).json({
            error: "Only Super Admin or HOD administrators can perform this HelpBot action.",
          });
          return;
        }

        trustedHeaders = {
          "X-HelpBot-Tenant-Id": config.tenantId,
          "X-HelpBot-User-Id": `${user.role}-${user.id}`,
          "X-HelpBot-User-Role": mapErpRoleToHelpBotRole(user.role),
        };
      }

      // Build clean outbound headers: strip ALL client-supplied X-HelpBot-*, Host, Cookie, Authorization
      const forwardHeaders: Record<string, string> = {};
      for (const [rawKey, rawVal] of Object.entries(req.headers)) {
        const lower = rawKey.toLowerCase();
        if (
          lower.startsWith("x-helpbot-") ||
          lower === "host" ||
          lower === "connection" ||
          lower === "content-length" ||
          lower === "cookie" ||
          lower === "authorization" ||
          lower === "accept-encoding"
        ) {
          continue;
        }
        if (typeof rawVal === "string") {
          forwardHeaders[rawKey] = rawVal;
        } else if (Array.isArray(rawVal)) {
          forwardHeaders[rawKey] = rawVal.join(", ");
        }
      }

      // Inject verified identity headers AFTER stripping untrusted ones
      Object.assign(forwardHeaders, trustedHeaders);

      let body: BodyInit | undefined;
      if (req.method !== "GET" && req.method !== "HEAD") {
        if (Buffer.isBuffer(req.body)) {
          body = new Uint8Array(req.body);
        } else if (req.body && typeof req.body === "object" && Object.keys(req.body).length > 0) {
          body = JSON.stringify(req.body);
          forwardHeaders["content-type"] = "application/json";
        }
      }

      const upstream = await fetchImpl(targetUrl, {
        method: req.method,
        headers: forwardHeaders,
        body,
      });

      // Rewrite /api/widget-config to advertise the public bridge URL (never private 127.0.0.1:8200)
      if (req.method === "GET" && subPath === "/api/widget-config" && upstream.ok) {
        const data = (await upstream.json()) as Record<string, unknown>;
        const rewritten = {
          ...data,
          api_base_url: config.helpbotPublicBridgeUrl,
          widget_script_url: `${config.helpbotPublicBridgeUrl}/widget/src/helpbot-widget.js`,
          identity_mode: "verified-bridge",
        };
        res.status(200).json(rewritten);
        return;
      }

      const contentType = upstream.headers.get("content-type");
      if (contentType) {
        res.setHeader("Content-Type", contentType);
      }
      const cacheControl = upstream.headers.get("cache-control");
      if (cacheControl) {
        res.setHeader("Cache-Control", cacheControl);
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      res.status(upstream.status).send(buf);
    } catch (err) {
      if (err instanceof AppError) {
        res.status(err.httpStatus).json({ error: err.message });
        return;
      }
      res.status(503).json({
        error: "HelpBot service is currently unavailable. CampusDesk ERP remains fully operational.",
        code: "HELPBOT_UNAVAILABLE",
      });
    }
  });

  return router;
}
