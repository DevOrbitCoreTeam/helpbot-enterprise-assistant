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
          departments: { merge: false },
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
  const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/library/upload`, {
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

export async function replaceLibraryBookFile(
  bookId: number,
  file: File
): Promise<{ id: number; fileName: string; fileSizeBytes: number }> {
  const token = getStoredToken();
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/library/${bookId}/file`, {
    method: "PUT",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  const payload = await res.json().catch(() => ({ error: "Failed to replace library PDF." }));
  if (!res.ok) {
    throw new Error(payload.error || "Failed to replace library PDF.");
  }
  return payload;
}

export async function fetchLibraryPdfBlobUrl(bookId: number, download = false): Promise<string> {
  const token = getStoredToken();
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/library/${bookId}/file${download ? "?download=1" : ""}`,
    {
      method: "GET",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Could not load library PDF document." }));
    throw new Error(payload.error || "Could not load library PDF document.");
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


/* ==========================================================================
   LMS Protected File Upload & Fetch Helpers
   ========================================================================== */

export async function uploadCourseMaterialFile(
  courseId: number,
  formData: FormData
): Promise<{
  id: number;
  title: string;
  kind: "pdf" | "image";
  totalPages: number;
}> {
  const token = getStoredToken();
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/courses/${courseId}/materials`,
    {
      method: "POST",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    }
  );
  const payload = await res.json().catch(() => ({ error: "Material upload failed." }));
  if (!res.ok) {
    throw new Error(payload.error || "Failed to upload study material.");
  }
  return payload;
}

export async function replaceCourseMaterialFile(
  materialId: number,
  file: File
): Promise<{ id: number; fileName: string; kind: "pdf" | "image"; totalPages: number }> {
  const token = getStoredToken();
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/courses/materials/${materialId}/file`,
    {
      method: "PUT",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    }
  );
  const payload = await res.json().catch(() => ({ error: "Failed to replace study material file." }));
  if (!res.ok) {
    throw new Error(payload.error || "Failed to replace study material file.");
  }
  return payload;
}

export async function fetchCourseMaterialArrayBuffer(materialId: number): Promise<ArrayBuffer> {
  const token = getStoredToken();
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/courses/materials/${materialId}/file`,
    {
      method: "GET",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Could not load study material." }));
    throw new Error(payload.error || "Could not load study material.");
  }
  const contentType = (res.headers.get("Content-Type") || "").toLowerCase();
  if (contentType.includes("application/json") || contentType.includes("text/html")) {
    const payload = await res.json().catch(() => null);
    throw new Error(payload?.error || "Server returned an invalid response instead of the study material file.");
  }
  return res.arrayBuffer();
}

export async function fetchCourseMaterialBlobUrl(
  materialId: number,
  download = false
): Promise<string> {
  const token = getStoredToken();
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/courses/materials/${materialId}/file${download ? "?download=1" : ""}`,
    {
      method: "GET",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Could not load study material." }));
    throw new Error(payload.error || "Could not load study material.");
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function uploadAssignmentHandoutFile(
  activityId: number,
  file: File
): Promise<{ id: number; attachmentFileName: string; attachmentSizeBytes: number }> {
  const token = getStoredToken();
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/assignments/${activityId}/handout`,
    {
      method: "POST",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    }
  );
  const payload = await res.json().catch(() => ({ error: "Failed to upload handout PDF." }));
  if (!res.ok) {
    throw new Error(payload.error || "Failed to upload assignment handout PDF.");
  }
  return payload;
}

export async function removeAssignmentHandoutFile(activityId: number): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/assignments/${activityId}/handout`,
    {
      method: "DELETE",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Failed to remove handout PDF." }));
    throw new Error(payload.error || "Failed to remove assignment handout PDF.");
  }
}

export async function fetchAssignmentHandoutBlobUrl(
  activityId: number,
  download = false
): Promise<string> {
  const token = getStoredToken();
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/assignments/${activityId}/handout${download ? "?download=1" : ""}`,
    {
      method: "GET",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Could not load assignment handout PDF." }));
    throw new Error(payload.error || "Could not load assignment handout PDF.");
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function submitAssignmentPdfForm(
  activityId: number,
  params: { writtenResponse?: string; answers?: string[]; file?: File | null }
): Promise<{ id: number; status: string; submissionFileName?: string | null; isLate: boolean }> {
  const token = getStoredToken();
  const formData = new FormData();
  if (params.writtenResponse) {
    formData.append("writtenResponse", params.writtenResponse);
  }
  if (params.answers && params.answers.length > 0) {
    formData.append("answers", JSON.stringify(params.answers));
  }
  if (params.file) {
    formData.append("file", params.file);
  }
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/assignments/${activityId}/submit`,
    {
      method: "POST",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    }
  );
  const payload = await res.json().catch(() => ({ error: "Assignment submission failed." }));
  if (!res.ok) {
    throw new Error(payload.error || "Failed to submit assignment.");
  }
  return payload;
}

export async function removeSubmissionAttachment(activityId: number): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/assignments/${activityId}/submission/file`,
    {
      method: "DELETE",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Failed to remove submission PDF." }));
    throw new Error(payload.error || "Failed to remove submission PDF.");
  }
}

export async function fetchSubmissionPdfBlobUrl(
  submissionId: number,
  download = false
): Promise<string> {
  const token = getStoredToken();
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/submissions/${submissionId}/file${download ? "?download=1" : ""}`,
    {
      method: "GET",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Could not load student submission PDF." }));
    throw new Error(payload.error || "Could not load student submission PDF.");
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function uploadNoticeAttachment(noticeId: number, file: File): Promise<{ id: number; attachmentName: string | null }> {
  const token = getStoredToken();
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/notices/${noticeId}/attachment`, {
    method: "POST",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Attachment upload failed" }));
    throw new Error(payload.error || "Failed to upload attachment");
  }
  return res.json();
}

export async function deleteNoticeAttachment(noticeId: number): Promise<{ id: number; attachmentName: string | null }> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/notices/${noticeId}/attachment`, {
    method: "DELETE",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Failed to remove notice attachment." }));
    throw new Error(payload.error || "Failed to remove notice attachment.");
  }
  return res.json();
}

export async function fetchNoticeAttachmentBlobUrl(noticeId: number, download = false): Promise<string> {
  const token = getStoredToken();
  const res = await fetch(
    `${API_BASE_URL.replace(/\/+$/, "")}/notices/${noticeId}/attachment${download ? "?download=1" : ""}`,
    {
      method: "GET",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: "Could not load notice attachment." }));
    throw new Error(payload.error || "Could not load notice attachment.");
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

/* ==========================================================================
   Shared Binary Attachment Fetch & Download Helpers
   ========================================================================== */

export interface FetchedAttachment {
  buffer: ArrayBuffer;
  mimeType: string;
  fileName: string | null;
}

function parseContentDispositionFileName(header: string | null): string | null {
  if (!header) return null;
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return utf8Match[1].trim();
    }
  }
  const basicMatch = /filename="?([^";]+)"?/i.exec(header);
  return basicMatch?.[1]?.trim() || null;
}

export function triggerBlobDownload(
  buffer: ArrayBuffer,
  fileName: string,
  mimeType = "application/octet-stream"
): void {
  const blob = new Blob([buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName || "attachment";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function fetchProtectedAttachment(
  endpointPath: string,
  fallbackError: string
): Promise<FetchedAttachment> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}${endpointPath}`, {
    method: "GET",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({ error: fallbackError }));
    throw new Error(payload.error || fallbackError);
  }
  const mimeType = res.headers.get("Content-Type") || "application/octet-stream";
  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.includes("application/json") || lowerMime.includes("text/html")) {
    const payload = await res.json().catch(() => null);
    throw new Error(payload?.error || fallbackError);
  }
  const fileName = parseContentDispositionFileName(res.headers.get("Content-Disposition"));
  const buffer = await res.arrayBuffer();
  return { buffer, mimeType, fileName };
}

export async function fetchNoticeAttachmentBuffer(noticeId: number): Promise<FetchedAttachment> {
  return fetchProtectedAttachment(
    `/notices/${noticeId}/attachment`,
    "Could not load notice attachment."
  );
}

export async function fetchLibraryPdfBuffer(bookId: number): Promise<FetchedAttachment> {
  return fetchProtectedAttachment(
    `/library/${bookId}/file`,
    "Could not load library PDF document."
  );
}

export async function fetchAssignmentHandoutBuffer(activityId: number): Promise<FetchedAttachment> {
  return fetchProtectedAttachment(
    `/assignments/${activityId}/handout`,
    "Could not load assignment handout PDF."
  );
}

export async function fetchSubmissionPdfBuffer(submissionId: number): Promise<FetchedAttachment> {
  return fetchProtectedAttachment(
    `/submissions/${submissionId}/file`,
    "Could not load student submission PDF."
  );
}

/* ==========================================================================
   Centralized File Upload Size Management API Helpers
   ========================================================================== */

export type UploadFileCategory = "pdf" | "image" | "other_documents";

export type UploadLimitSettingKey =
  | "library_pdf"
  | "notice_pdf"
  | "course_material_pdf"
  | "assignment_handout_pdf"
  | "assignment_submission_pdf"
  | "profile_photo"
  | "course_material_image"
  | "notice_image"
  | "notice_document";

export interface EffectiveUploadLimit {
  settingKey: UploadLimitSettingKey;
  uploadLocation: string;
  module: string;
  fileCategory: UploadFileCategory;
  fileTypeLabel: string;
  acceptedExtensions: string;
  maxSizeMb: number;
  isActive: boolean;
  displayOrder: number;
}

export interface AdminUploadLimitSetting extends EffectiveUploadLimit {
  id: number;
  updatedBy: number | null;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function fetchEffectiveUploadLimits(): Promise<{
  minSizeMb: number;
  maxSizeMb: number;
  limits: EffectiveUploadLimit[];
}> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/upload-limits`, {
    method: "GET",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const payload = await res.json().catch(() => ({ error: "Failed to load upload size limits." }));
  if (!res.ok) {
    throw new Error(payload.error || "Failed to load upload size limits.");
  }
  return payload;
}

export async function fetchAdminUploadLimits(): Promise<{
  minSizeMb: number;
  maxSizeMb: number;
  settings: AdminUploadLimitSetting[];
}> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/access-control/upload-limits`, {
    method: "GET",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const payload = await res.json().catch(() => ({ error: "Failed to load file size settings." }));
  if (!res.ok) {
    throw new Error(payload.error || "Failed to load file size settings.");
  }
  return payload;
}

export async function updateAdminUploadLimits(
  updates: Array<{ settingKey: UploadLimitSettingKey; maxSizeMb: number }>
): Promise<{
  minSizeMb: number;
  maxSizeMb: number;
  settings: AdminUploadLimitSetting[];
}> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL.replace(/\/+$/, "")}/access-control/upload-limits`, {
    method: "PUT",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ updates }),
  });
  const payload = await res.json().catch(() => ({ error: "Failed to save file size settings." }));
  if (!res.ok) {
    throw new Error(payload.error || "Failed to save file size settings.");
  }
  return payload;
}
