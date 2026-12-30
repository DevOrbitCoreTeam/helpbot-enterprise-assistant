export interface RouteLocationLike {
  pathname: string;
  search?: string;
  hash?: string;
}

export interface NavigationReturnState {
  returnTo?: string;
}

export type BackResolutionSource = "returnTo" | "history" | "fallback" | "none";

export interface ResolvedBackTarget {
  destination: string | null;
  source: BackResolutionSource;
  useBrowserBack: boolean;
}

const PRIMARY_WORKSPACE_ROUTES = new Set<string>([
  "/dashboard",
  "/users",
  "/courses",
  "/library",
  "/notices",
  "/fees",
  "/exams",
  "/profile",
  "/access-control",
  "/approvals",
]);

interface SecondaryRouteRule {
  pattern: RegExp;
  fallback: string;
}

const SECONDARY_ROUTE_RULES: SecondaryRouteRule[] = [
  // User Management
  { pattern: /^\/users\/new$/, fallback: "/users" },
  { pattern: /^\/users\/[^/]+\/edit$/, fallback: "/users" },

  // Courses
  { pattern: /^\/courses\/new$/, fallback: "/courses" },
  { pattern: /^\/courses\/[^/]+\/edit$/, fallback: "/courses" },
  { pattern: /^\/courses\/[^/]+$/, fallback: "/courses" },

  // Academic Library
  { pattern: /^\/library\/upload$/, fallback: "/library" },
  { pattern: /^\/notices\/new$/, fallback: "/notices" },
  { pattern: /^\/notices\/[^/]+\/edit$/, fallback: "/notices" },
  { pattern: /^\/library\/[^/]+\/edit$/, fallback: "/library" },

  // Fees
  { pattern: /^\/fees\/new$/, fallback: "/fees" },
  { pattern: /^\/fees\/[^/]+\/edit$/, fallback: "/fees" },
  { pattern: /^\/fees\/[^/]+\/pay$/, fallback: "/fees" },

  // Examinations
  { pattern: /^\/exams\/new$/, fallback: "/exams" },
  { pattern: /^\/exams\/[^/]+\/edit$/, fallback: "/exams" },
  { pattern: /^\/exams\/[^/]+\/attempt$/, fallback: "/exams" },
  { pattern: /^\/exams\/[^/]+\/evaluate$/, fallback: "/exams" },

  // Profile
  { pattern: /^\/profile\/edit$/, fallback: "/profile" },

  // Settings & Utility Pages
  { pattern: /^\/settings(?:\/[^/]+)?$/, fallback: "/dashboard" },
  { pattern: /^\/change-password$/, fallback: "/dashboard" },
  { pattern: /^\/help-support$/, fallback: "/dashboard" },
  { pattern: /^\/about$/, fallback: "/dashboard" },
];

const SETTINGS_UTILITY_PATTERN =
  /^\/(?:settings(?:\/[^/]+)?|change-password|help-support|about)$/;

export function normalizePathname(pathname: string): string {
  const trimmed = (pathname || "").trim();
  if (!trimmed || trimmed === "/") return "/";
  return trimmed.endsWith("/") ? trimmed.slice(0, -1) : trimmed;
}

export function buildFullPath(loc: RouteLocationLike): string {
  const pathname = normalizePathname(loc.pathname);
  const search = loc.search || "";
  const hash = loc.hash || "";
  return `${pathname}${search}${hash}`;
}

/**
 * Validates that a candidate return destination is a safe internal app route:
 * - Must start with a single '/'
 * - Must not be protocol-relative ('//...') or contain a URL scheme
 * - Must not redirect to '/login'
 * - Preserves query parameters and hash fragments
 */
export function normalizeInternalRoute(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return null;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed, "https://campusdesk.local");
    if (parsed.origin !== "https://campusdesk.local") {
      return null;
    }
    const cleanPath = normalizePathname(parsed.pathname);
    if (cleanPath === "/login") {
      return null;
    }
    return `${cleanPath}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

export function isPrimaryWorkspaceRoute(pathname: string): boolean {
  return PRIMARY_WORKSPACE_ROUTES.has(normalizePathname(pathname));
}

export function isSettingsUtilityRoute(pathname: string): boolean {
  return SETTINGS_UTILITY_PATTERN.test(normalizePathname(pathname));
}

export function shouldShowBackButton(pathname: string): boolean {
  const clean = normalizePathname(pathname);
  if (isPrimaryWorkspaceRoute(clean) || clean === "/login" || clean === "/") {
    return false;
  }
  return SECONDARY_ROUTE_RULES.some((rule) => rule.pattern.test(clean));
}

export function getParentFallbackRoute(pathname: string): string | null {
  const clean = normalizePathname(pathname);
  for (const rule of SECONDARY_ROUTE_RULES) {
    if (rule.pattern.test(clean)) {
      return rule.fallback;
    }
  }
  return null;
}

/**
 * Resolves a target path alias (e.g., `/settings` -> `/settings/general`) so
 * active-link duplicate checks match the canonical rendered route.
 */
export function canonicalizeNavTarget(target: string): string {
  const normalized = normalizeInternalRoute(target);
  if (!normalized) return target;
  if (normalized === "/settings") return "/settings/general";
  return normalized;
}

export function isSameRoute(current: RouteLocationLike, target: string): boolean {
  const currentFull = buildFullPath(current);
  const canonicalCurrent = canonicalizeNavTarget(currentFull);
  const canonicalTarget = canonicalizeNavTarget(target);
  return canonicalCurrent === canonicalTarget;
}

export function extractReturnToFromState(state: unknown): string | null {
  if (!state || typeof state !== "object") return null;
  const candidate = (state as NavigationReturnState).returnTo;
  return normalizeInternalRoute(candidate);
}

/**
 * Priority order for Back navigation:
 * 1. Valid internal `returnTo` from React Router navigation state.
 * 2. Most recent distinct valid route from the tracked in-app navigation history.
 * 3. Predefined parent route fallback for the current route.
 * 4. None (hide Back button).
 */
export function resolveBackDestination(params: {
  currentLocation: RouteLocationLike;
  state?: unknown;
  historyStack: string[];
}): ResolvedBackTarget {
  const currentFull = buildFullPath(params.currentLocation);
  const currentPath = normalizePathname(params.currentLocation.pathname);

  if (!shouldShowBackButton(currentPath)) {
    return { destination: null, source: "none", useBrowserBack: false };
  }

  // Find immediate previous distinct entry in tracked in-app history
  let prevHistoryEntry: string | null = null;
  for (let i = params.historyStack.length - 1; i >= 0; i -= 1) {
    const candidate = normalizeInternalRoute(params.historyStack[i]);
    if (candidate && candidate !== currentFull) {
      prevHistoryEntry = candidate;
      break;
    }
  }

  // 1. Explicit valid internal `returnTo` from navigation state
  const stateReturnTo = extractReturnToFromState(params.state);
  if (stateReturnTo && stateReturnTo !== currentFull) {
    return {
      destination: stateReturnTo,
      source: "returnTo",
      useBrowserBack:
        prevHistoryEntry !== null &&
        prevHistoryEntry === stateReturnTo &&
        params.historyStack.length > 1,
    };
  }

  // 2. Tracked in-app navigation history
  if (prevHistoryEntry) {
    return {
      destination: prevHistoryEntry,
      source: "history",
      useBrowserBack: params.historyStack.length > 1,
    };
  }

  // 3. Parent route fallback (e.g., direct URL access)
  const fallback = getParentFallbackRoute(currentPath);
  if (fallback && fallback !== currentFull) {
    return {
      destination: fallback,
      source: "fallback",
      useBrowserBack: false,
    };
  }

  return { destination: null, source: "none", useBrowserBack: false };
}
