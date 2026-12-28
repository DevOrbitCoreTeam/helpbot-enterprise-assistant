import {
  ApolloClient,
  InMemoryCache,
  createHttpLink,
  from,
} from "@apollo/client";
import { setContext } from "@apollo/client/link/context";
import { onError } from "@apollo/client/link/error";

const TOKEN_STORAGE_KEY = "campusdesk_access_token_v2";

export function getStoredToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
}

export const GRAPHQL_URL =
  import.meta.env.VITE_GRAPHQL_URL || "/graphql";

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "/api";

export const HELPBOT_BRIDGE_URL =
  import.meta.env.VITE_HELPBOT_BRIDGE_URL || "/helpbot";

let onUnauthorizedCallback: (() => void) | null = null;

export function registerUnauthorizedHandler(cb: () => void): void {
  onUnauthorizedCallback = cb;
}

const httpLink = createHttpLink({
  uri: GRAPHQL_URL,
  credentials: "include",
});

const authLink = setContext((_, { headers }) => {
  const token = getStoredToken();
  return {
    headers: {
      ...headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
});

const errorLink = onError(({ graphQLErrors }) => {
  if (!graphQLErrors) return;
  for (const err of graphQLErrors) {
    if (err.extensions?.code === "UNAUTHENTICATED") {
      setStoredToken(null);
      if (onUnauthorizedCallback) {
        onUnauthorizedCallback();
      }
      break;
    }
  }
});

export const apolloClient = new ApolloClient({
  link: from([errorLink, authLink, httpLink]),
  cache: new InMemoryCache({
    typePolicies: {
      Query: {
        fields: {
          users: { merge: false },
          courses: { merge: false },
          libraryBooks: { merge: false },
          exams: { merge: false },
          profilesForReview: { merge: false },
        },
      },
    },
  }),
  defaultOptions: {
    watchQuery: { fetchPolicy: "cache-and-network" },
    query: { fetchPolicy: "network-only" },
  },
});

export async function uploadLibraryPdf(formData: FormData): Promise<{ id: number; title: string }> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}/library`, {
    method: "POST",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Upload failed" }));
    throw new Error(payload.error || "Failed to upload PDF");
  }
  return res.json();
}

export async function fetchLibraryPdfBlobUrl(bookId: number, download = false): Promise<string> {
  const token = getStoredToken();
  const res = await fetch(
    `${API_BASE_URL}/library/${bookId}/file${download ? "?download=1" : ""}`,
    {
      method: "GET",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    throw new Error("Could not load library PDF document.");
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function resolveProfilePhotoUrl(photoUrl?: string | null): string | null {
  const trimmed = (photoUrl || "").trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/profile/photo/")) {
    return `${API_BASE_URL.replace(/\/+$/, "")}${trimmed}`;
  }
  if (trimmed.startsWith("/api/profile/photo/")) {
    return `${API_BASE_URL.replace(/\/api\/?$/, "")}${trimmed}`;
  }
  return trimmed;
}

export async function uploadProfilePhoto(file: File): Promise<{ photoUrl: string }> {
  const token = getStoredToken();
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/profile/photo`, {
    method: "POST",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  const payload = await res.json().catch(() => ({ error: "Failed to upload profile photo." }));
  if (!res.ok) {
    throw new Error(payload.error || "Failed to upload profile photo.");
  }
  return payload;
}

export async function removeProfilePhoto(): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/profile/photo`, {
    method: "DELETE",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Failed to remove profile photo." }));
    throw new Error(payload.error || "Failed to remove profile photo.");
  }
}
