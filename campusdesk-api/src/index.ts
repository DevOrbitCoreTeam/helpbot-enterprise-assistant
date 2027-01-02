import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { checkDatabaseConnection, getPrismaClient } from "./db/prisma.js";
import { ensurePermissionsInitialized } from "./services/accessControlService.js";

async function main() {
  const config = loadConfig();
  const prisma = getPrismaClient();

  const dbHealth = await checkDatabaseConnection(prisma, config.databaseUrl, {
    retries: config.isProduction ? 1 : 3,
    delayMs: 1500,
  });

  if (dbHealth.ok) {
    const userSummary =
      typeof dbHealth.userCount === "number" ? ` (users: ${dbHealth.userCount})` : "";
    console.log(`[MySQL] Connected -> ${dbHealth.target}${userSummary}`);
    if (dbHealth.userCount === 0) {
      console.warn(
        "[MySQL] WARNING: Connected, but no user accounts exist yet. Run `npm run seed` in campusdesk-api (or `.\\start-dev.ps1 -Migrate`) before logging in."
      );
    }

    try {
      await ensurePermissionsInitialized(prisma);
    } catch (err) {
      console.warn(
        "[MySQL] Warning: Could not initialize permission catalog on startup (ensure Prisma migrations have been applied):",
        err instanceof Error ? err.message : err
      );
    }
  } else {
    console.error(`[MySQL] CONNECTION FAILED -> ${dbHealth.target}`);
    console.error(`[MySQL] Code: ${dbHealth.code ?? "UNKNOWN"} | ${dbHealth.summary ?? "Unable to connect."}`);
    if (dbHealth.hint) {
      console.error(`[MySQL] Fix: ${dbHealth.hint}`);
    }
  }

  const { app, apollo } = await createApp({ prisma, config });

  const server = app.listen(config.port, config.host, () => {
    console.log(
      `CampusDesk GraphQL API running at http://${config.host}:${config.port}/graphql (env=${config.nodeEnv}, mysql=${dbHealth.ok ? "connected" : "disconnected"})`
    );
  });

  const shutdown = async () => {
    console.log("Shutting down CampusDesk GraphQL API...");
    server.close();
    await apollo.stop();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("Failed to start CampusDesk GraphQL API:", err);
  process.exit(1);
});
