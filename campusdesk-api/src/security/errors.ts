import { unwrapResolverError } from "@apollo/server/errors";
import { GraphQLError, type GraphQLFormattedError } from "graphql";
import { classifyDatabaseError } from "../db/prisma.js";

export type AppErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "BAD_USER_INPUT"
  | "PAYLOAD_TOO_LARGE"
  | "TOO_MANY_REQUESTS"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_SERVER_ERROR";

export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly httpStatus: number;

  constructor(code: AppErrorCode, message: string, httpStatus?: number) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.httpStatus = httpStatus ?? defaultStatusForCode(code);
  }
}

function defaultStatusForCode(code: AppErrorCode): number {
  switch (code) {
    case "UNAUTHENTICATED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "CONFLICT":
      return 409;
    case "BAD_USER_INPUT":
      return 400;
    case "PAYLOAD_TOO_LARGE":
      return 413;
    case "TOO_MANY_REQUESTS":
      return 429;
    case "SERVICE_UNAVAILABLE":
      return 503;
    default:
      return 500;
  }
}

const SAFE_CODES = new Set([
  "GRAPHQL_VALIDATION_FAILED",
  "GRAPHQL_PARSE_FAILED",
  "BAD_USER_INPUT",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "PAYLOAD_TOO_LARGE",
  "TOO_MANY_REQUESTS",
  "SERVICE_UNAVAILABLE",
]);

export function toSafeGraphQLError(
  formattedError: GraphQLFormattedError,
  error: unknown
): GraphQLFormattedError {
  const unwrapped = unwrapResolverError(error);
  if (unwrapped instanceof AppError) {
    return {
      message: unwrapped.message,
      locations: formattedError.locations,
      path: formattedError.path,
      extensions: {
        code: unwrapped.code,
      },
    };
  }
  const code = String(formattedError.extensions?.code ?? "INTERNAL_SERVER_ERROR");
  if (SAFE_CODES.has(code)) {
    return {
      message: formattedError.message,
      locations: formattedError.locations,
      path: formattedError.path,
      extensions: { code },
    };
  }
  if (error instanceof GraphQLError && error.originalError instanceof AppError) {
    return {
      message: error.originalError.message,
      locations: formattedError.locations,
      path: formattedError.path,
      extensions: { code: error.originalError.code },
    };
  }

  const dbError = classifyDatabaseError(unwrapped);
  if (dbError.isDatabaseError) {
    console.error(`[MySQL] Request failed (${dbError.code}): ${dbError.summary} ${dbError.hint}`);
    return {
      message: dbError.userMessage,
      locations: formattedError.locations,
      path: formattedError.path,
      extensions: {
        code: "SERVICE_UNAVAILABLE",
        reason: "DATABASE_UNAVAILABLE",
      },
    };
  }

  if (unwrapped && typeof unwrapped === "object") {
    const prismaCode = (unwrapped as { code?: unknown }).code;
    if (prismaCode === "P2025") {
      return {
        message: "The requested record was not found or was already deleted.",
        locations: formattedError.locations,
        path: formattedError.path,
        extensions: { code: "NOT_FOUND" },
      };
    }
    if (prismaCode === "P2003") {
      return {
        message: "This record cannot be deleted because other records still reference it.",
        locations: formattedError.locations,
        path: formattedError.path,
        extensions: { code: "CONFLICT" },
      };
    }
  }

  console.error("[GraphQL] Unexpected internal error:", unwrapped);
  return {
    message: "An unexpected internal error occurred.",
    extensions: { code: "INTERNAL_SERVER_ERROR" },
  };
}
