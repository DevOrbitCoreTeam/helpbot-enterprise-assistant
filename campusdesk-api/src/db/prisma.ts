import { PrismaClient } from "@prisma/client";

let sharedPrisma: PrismaClient | null = null;

export interface DatabaseErrorInfo {
  isDatabaseError: boolean;
  code: string;
  summary: string;
  hint: string;
  userMessage: string;
}

export interface DatabaseHealthResult {
  ok: boolean;
  target: string;
  userCount?: number;
  schemaMissing?: boolean;
  code?: string;
  summary?: string;
  hint?: string;
}

export function getPrismaClient(databaseUrl?: string): PrismaClient {
  if (databaseUrl) {
    return new PrismaClient({
      datasources: { db: { url: databaseUrl } },
    });
  }
  if (!sharedPrisma) {
    sharedPrisma = new PrismaClient();
  }
  return sharedPrisma;
}

export function describeDatabaseTarget(databaseUrl?: string): string {
  const raw = (databaseUrl ?? process.env.DATABASE_URL ?? "").trim();
  if (!raw) {
    return "(DATABASE_URL not set)";
  }
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname || "127.0.0.1";
    const port = parsed.port || "3306";
    const dbName = parsed.pathname.replace(/^\/+/, "") || "(no database)";
    return `${host}:${port}/${dbName}`;
  } catch {
    return "(invalid DATABASE_URL format)";
  }
}

export function classifyDatabaseError(err: unknown): DatabaseErrorInfo {
  const fallback: DatabaseErrorInfo = {
    isDatabaseError: false,
    code: "UNKNOWN",
    summary: "",
    hint: "",
    userMessage: "",
  };

  if (!err || typeof err !== "object") {
    return fallback;
  }

  const record = err as {
    name?: unknown;
    code?: unknown;
    errorCode?: unknown;
    message?: unknown;
  };
  const name = typeof record.name === "string" ? record.name : "";
  const code =
    typeof record.code === "string"
      ? record.code
      : typeof record.errorCode === "string"
        ? record.errorCode
        : "";
  const rawMessage = typeof record.message === "string" ? record.message : "";
  const compactMessage = rawMessage.replace(/\s+/g, " ").trim();

  if (code === "P1000" || /Access denied for user|Authentication failed/i.test(compactMessage)) {
    return {
      isDatabaseError: true,
      code: code || "P1000",
      summary: "MySQL authentication failed for the credentials in DATABASE_URL.",
      hint: "Verify the MySQL username/password in campusdesk-api/.env matches your local MySQL server or Docker container.",
      userMessage: "Service is temporarily unavailable. Please try again in a moment.",
    };
  }

  if (
    code === "P1001" ||
    code === "P1002" ||
    code === "P1008" ||
    code === "P1017" ||
    /Can't reach database server|ECONNREFUSED|ETIMEDOUT|Connection refused|Server has closed the connection/i.test(
      compactMessage
    )
  ) {
    return {
      isDatabaseError: true,
      code: code || "P1001",
      summary: "Cannot reach the MySQL database server.",
      hint: "Start MySQL (for example: docker compose -f infrastructure/docker-compose.local.yml up -d mysql) or check that your local MySQL service is running.",
      userMessage: "Service is temporarily unavailable. Please try again in a moment.",
    };
  }

  if (code === "P1003" || /Unknown database|does not exist/i.test(compactMessage)) {
    return {
      isDatabaseError: true,
      code: code || "P1003",
      summary: "Configured MySQL database does not exist.",
      hint: "Create the database named in DATABASE_URL (or start the local Docker MySQL service) and run Prisma migrations.",
      userMessage: "Service is temporarily unavailable. Please try again in a moment.",
    };
  }

  if (
    code === "P2021" ||
    code === "P2022" ||
    /The table .* does not exist|doesn't exist/i.test(compactMessage)
  ) {
    return {
      isDatabaseError: true,
      code: code || "P2021",
      summary: "MySQL is connected, but required Prisma tables or columns are missing.",
      hint: "Run `npx prisma migrate deploy && npm run seed` inside campusdesk-api (or start with `.\\start-dev.ps1 -Migrate`).",
      userMessage: "Service is temporarily unavailable. Please try again in a moment.",
    };
  }

  if (
    name === "PrismaClientInitializationError" ||
    name === "PrismaClientRustPanicError"
  ) {
    return {
      isDatabaseError: true,
      code: code || name,
      summary: compactMessage.slice(0, 220) || "Prisma failed to initialize the MySQL connection.",
      hint: "Check DATABASE_URL in campusdesk-api/.env and verify MySQL is running.",
      userMessage: "Service is temporarily unavailable. Please try again in a moment.",
    };
  }

  return fallback;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function checkDatabaseConnection(
  prisma: PrismaClient,
  databaseUrl?: string,
  options: { retries?: number; delayMs?: number } = {}
): Promise<DatabaseHealthResult> {
  const target = describeDatabaseTarget(databaseUrl);
  const retries = Math.max(1, options.retries ?? 1);
  const delayMs = Math.max(0, options.delayMs ?? 1000);

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      try {
        const userCount = await prisma.user.count();
        return {
          ok: true,
          target,
          userCount,
          schemaMissing: false,
        };
      } catch (countErr) {
        const classifiedCount = classifyDatabaseError(countErr);
        if (classifiedCount.code === "P2021" || classifiedCount.code === "P2022") {
          return {
            ok: false,
            target,
            schemaMissing: true,
            code: classifiedCount.code,
            summary: classifiedCount.summary,
            hint: classifiedCount.hint,
          };
        }
        return {
          ok: true,
          target,
        };
      }
    } catch (err) {
      lastError = err;
      if (attempt < retries && delayMs > 0) {
        await sleep(delayMs);
      }
    }
  }

  const classified = classifyDatabaseError(lastError);
  return {
    ok: false,
    target,
    code: classified.isDatabaseError ? classified.code : "DB_CONNECTION_ERROR",
    summary:
      classified.summary ||
      (lastError instanceof Error ? lastError.message : "Unable to connect to MySQL."),
    hint:
      classified.hint ||
      "Verify MySQL is running and DATABASE_URL in campusdesk-api/.env is correct.",
  };
}
