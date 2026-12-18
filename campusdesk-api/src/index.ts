import { createApp } from "./app.js";
import { loadConfig } from "./config/env.js";
import { getPrismaClient } from "./db/prisma.js";

async function main() {
  const config = loadConfig();
  const prisma = getPrismaClient();
  const { app, apollo } = await createApp({ prisma, config });

  const server = app.listen(config.port, config.host, () => {
    console.log(
      `CampusDesk GraphQL API running at http://${config.host}:${config.port}/graphql (env=${config.nodeEnv})`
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
