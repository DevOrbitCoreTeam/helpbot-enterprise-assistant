import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@apollo/server/express4";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express, type Request, type RequestHandler, type Response } from "express";
import helmet from "helmet";
import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "./config/env.js";
import { resolvers, type GraphQLContext } from "./graphql/resolvers.js";
import { typeDefs } from "./graphql/typeDefs.js";
import { createHelpBotBridgeRouter } from "./helpbot-bridge/router.js";
import { createRestRouter } from "./routes/restRoutes.js";
import { toSafeGraphQLError } from "./security/errors.js";
import { LoginRateLimiter, resolveUserFromRequest } from "./security/session.js";

export interface AppInstance {
  app: Express;
  apollo: ApolloServer<GraphQLContext>;
}

export async function createApp(options: {
  prisma: PrismaClient;
  config: AppConfig;
  helpbotFetch?: typeof fetch;
}): Promise<AppInstance> {
  const { prisma, config, helpbotFetch } = options;
  const app = express();
  const loginRateLimiter = new LoginRateLimiter(
    config.loginRateLimitMax,
    config.loginRateLimitWindowMs
  );

  app.disable("x-powered-by");
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error("Origin not allowed by CORS"));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        "X-Requested-With",
        "X-HelpBot-Tenant-Id",
        "X-HelpBot-User-Id",
        "X-HelpBot-User-Role",
      ],
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));

  const apollo = new ApolloServer<GraphQLContext>({
    typeDefs,
    resolvers,
    introspection: !config.isProduction,
    formatError: (formattedError, error) => toSafeGraphQLError(formattedError, error),
  });
  await apollo.start();

  const graphqlHandler = expressMiddleware(apollo, {
    context: async ({ req, res }): Promise<GraphQLContext> => {
      const expressReq = req as unknown as Request;
      const expressRes = res as unknown as Response;
      const user = await resolveUserFromRequest(expressReq, prisma, config);
      return {
        prisma,
        config,
        req: expressReq,
        res: expressRes,
        user,
        loginRateLimiter,
      };
    },
  }) as unknown as RequestHandler;

  app.use("/graphql", graphqlHandler);

  app.use("/api", createRestRouter(prisma, config));

  // External authenticated HelpBot Bridge (strictly outside helpbot-service/)
  app.use(
    "/helpbot",
    express.raw({ type: "multipart/form-data", limit: "15mb" }),
    createHelpBotBridgeRouter(prisma, config, helpbotFetch)
  );

  return { app, apollo };
}
