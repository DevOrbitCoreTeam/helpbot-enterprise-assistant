# Super Admin Module & Feature Access Control — Manual Apply Guide

**Target Repository:** `DevOrbitCoreTeam/helpbot-enterprise-assistant`  
**Target Branch:** `feature/superadmin` (based on commit `515d2db`)  
**Scope:** PBI1016 (Super Admin User Management & Custom User Type Creation) + Centralized Database-Driven Module & Feature Access Control Matrix (`/access-control`)

## Option A: Copy Files Directly (Easiest)
1. Ensure you are on `feature/superadmin` in your local repository clone:
   ```bash
   git checkout feature/superadmin
   git pull origin feature/superadmin
   ```
2. Extract this zip into a temporary folder and copy the `campusdesk-api/` and `campusdesk-demo/` folders over your repository root (replacing existing files).

## Option B: Apply via Git Patch
```bash
git checkout feature/superadmin
git apply --stat feature-superadmin-access-control.patch
git apply feature-superadmin-access-control.patch
```

## Database Migration, Prisma Client & Seed (Required Locally)
```bash
cd campusdesk-api
npx prisma generate
npx prisma migrate deploy
npm run seed
```
Seeded Super Admin account (dev seed):
- **Username:** `super.admin`
- **Email:** `superadmin@campusdesk.edu`
- **Password:** `SuperAdminPass@2026` (override via `SEED_SUPERADMIN_PASSWORD`)

## Verify Locally
```bash
# Backend
cd campusdesk-api
npm run build
npm test

# Frontend
cd ../campusdesk-demo
npm run typecheck
npm run build
npm test
```

## Included Files (38 files)
- `campusdesk-api/prisma/migrations/20261228120000_superadmin_rbac_permissions/migration.sql`
- `campusdesk-api/prisma/schema.prisma`
- `campusdesk-api/prisma/seed.ts`
- `campusdesk-api/src/graphql/resolvers.ts`
- `campusdesk-api/src/graphql/typeDefs.ts`
- `campusdesk-api/src/helpbot-bridge/router.ts`
- `campusdesk-api/src/index.ts`
- `campusdesk-api/src/routes/restRoutes.ts`
- `campusdesk-api/src/security/permissionCatalog.ts`
- `campusdesk-api/src/security/permissions.ts`
- `campusdesk-api/src/security/session.ts`
- `campusdesk-api/src/services/accessControlService.ts`
- `campusdesk-api/src/services/courseService.ts`
- `campusdesk-api/src/services/dashboardService.ts`
- `campusdesk-api/src/services/profileService.ts`
- `campusdesk-api/src/services/userService.ts`
- `campusdesk-api/tests/accessControl.test.ts`
- `campusdesk-demo/src/App.tsx`
- `campusdesk-demo/src/components/CreateUserTypeModal.tsx`
- `campusdesk-demo/src/components/Layout.tsx`
- `campusdesk-demo/src/components/Skeletons.tsx`
- `campusdesk-demo/src/context/AuthContext.tsx`
- `campusdesk-demo/src/graphql/operations.ts`
- `campusdesk-demo/src/integrations/helpbot-loader.ts`
- `campusdesk-demo/src/main.tsx`
- `campusdesk-demo/src/pages/AccessControlPage.tsx`
- `campusdesk-demo/src/pages/AccessDeniedPage.tsx`
- `campusdesk-demo/src/pages/CourseFormPage.tsx`
- `campusdesk-demo/src/pages/CoursesPage.tsx`
- `campusdesk-demo/src/pages/DashboardPage.tsx`
- `campusdesk-demo/src/pages/ExamsPage.tsx`
- `campusdesk-demo/src/pages/FeesPage.tsx`
- `campusdesk-demo/src/pages/LibraryPage.tsx`
- `campusdesk-demo/src/pages/UserFormPage.tsx`
- `campusdesk-demo/src/pages/UsersPage.tsx`
- `campusdesk-demo/src/styles/access-control.css`
- `campusdesk-demo/src/utils/permissions.ts`
- `campusdesk-demo/tests/accessControl.test.tsx`
