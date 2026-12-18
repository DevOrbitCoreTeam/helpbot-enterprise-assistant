# CampusDesk Academic ERP — Target Architecture

## System Overview

CampusDesk Academic ERP has been migrated from Vue 3 + Python/FastAPI/SQLite to a modern enterprise TypeScript stack while keeping `helpbot-service/` 100% untouched.

| Layer | Technology | Location |
|---|---|---|
| Frontend SPA | React 18 + Vite 5 + TypeScript + Apollo Client 3 + React Router 6 + `@tanstack/react-table` 8 | `campusdesk-demo/` |
| ERP API & Bridge | Node.js + TypeScript + Apollo Server 4 + Express + Prisma ORM 5 | `campusdesk-api/` |
| Primary Database | MySQL 8.0 / MariaDB 10.11+ with versioned Prisma migrations | `campusdesk-api/prisma/` |
| HelpBot Service (Unmodified) | FastAPI + Uvicorn (private network only, `:8200`) | `helpbot-service/` |
| Infrastructure | Docker Compose, Nginx TLS reverse proxy, GCP VM + WIF | `infrastructure/` |

## Security & Trust Boundaries

1. **Authentication & Sessions**: PBKDF2-HMAC-SHA256 (`120000` iterations, legacy Python hash compatible), SHA-256 hashed session tokens in `user_sessions`, `HttpOnly` + `SameSite=Lax` cookie + Bearer header support, login rate limiting, and CSRF origin checks.
2. **RBAC & Ownership**: Enforced exclusively server-side in `campusdesk-api/src/services/*` across `hod`, `professor`, and `student`.
3. **Authenticated HelpBot Bridge (`/helpbot`)**:
   - Mounted on `campusdesk-api` outside `helpbot-service/`.
   - Verifies ERP session on every request (returns `401` if unauthenticated).
   - Strips all browser-supplied `X-HelpBot-*` headers before proxying.
   - Injects verified `X-HelpBot-Tenant-Id: campusdesk`, `X-HelpBot-User-Id`, and mapped `X-HelpBot-User-Role` (`hod -> admin`, `professor -> staff`, `student -> student`).
   - Restricts `/api/codebase/*` and knowledge mutation routes to `hod`.
   - Rewrites `/api/widget-config` so browsers never see internal `127.0.0.1:8200`.
   - Degrades gracefully (`503`) if HelpBot is offline without impacting ERP operations.
4. **Exact Money Math & Atomic Demo Payments**: MySQL `DECIMAL(12,2)` columns + Prisma `$transaction` + idempotency key support for strictly simulated demo payments.
