# SQLite-to-MySQL Data Migration Guide

CampusDesk includes a repeatable, idempotent SQLite-to-MySQL migration utility at `campusdesk-api/scripts/migrate-sqlite-to-mysql.ts`.

## Features

- **Dry-run mode (`--dry-run`)**: Validates source SQLite tables and counts without writing to MySQL.
- **Live idempotent mode**: Upserts records across all 19 ERP tables (`departments`, `users`, `student_profiles`, `professor_profiles`, `profile_approval_history`, `courses`, `course_registrations`, `course_activities`, `activity_submissions`, `library_books`, `fee_assignments`, `payment_transactions`, `examinations`, `exam_assignments`, `exam_questions`, `exam_attempts`, `exam_answers`) preserving foreign keys and legacy PBKDF2 password hashes so existing users can log in immediately without resetting passwords.
- **Row-count verification**: Compares source SQLite row counts against MySQL counts after completion.

## Running the Migration

```bash
cd campusdesk-api

# 1. Apply Prisma migrations to target MySQL database
npx prisma migrate deploy

# 2. Dry-run against legacy SQLite file
npx tsx scripts/migrate-sqlite-to-mysql.ts --source ../campusdesk-demo/backend/data/campusdesk_erp.db --dry-run

# 3. Execute live migration
npx tsx scripts/migrate-sqlite-to-mysql.ts --source ../campusdesk-demo/backend/data/campusdesk_erp.db
```

Re-running step 3 is safe and idempotent.
