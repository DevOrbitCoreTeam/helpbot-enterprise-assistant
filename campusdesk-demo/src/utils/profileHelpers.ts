export const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ProfileCompletionResult {
  percent: number;
  completedCount: number;
  totalCount: number;
  helperText: string;
}

export interface ProfileLike {
  profileType?: string | null;
  fullName?: string | null;
  photoUrl?: string | null;
  program?: string | null;
  academicYear?: string | null;
  phone?: string | null;
  address?: string | null;
  guardianContact?: string | null;
  designation?: string | null;
  qualification?: string | null;
  specialization?: string | null;
  officeLocation?: string | null;
  bio?: string | null;
  status?: string | null;
}

function isCompletedValue(val?: string | null): boolean {
  const normalized = (val || "").trim();
  if (!normalized) return false;
  const lower = normalized.toLowerCase();
  if (lower === "not specified" || lower === "n/a" || lower === "—" || lower === "-") {
    return false;
  }
  return true;
}

export function calculateProfileCompletion(profile: ProfileLike): ProfileCompletionResult {
  const fields: Array<string | null | undefined> =
    profile.profileType === "professor"
      ? [
          profile.fullName,
          profile.photoUrl,
          profile.designation,
          profile.qualification,
          profile.specialization,
          profile.phone,
          profile.officeLocation,
          profile.bio,
        ]
      : [
          profile.fullName,
          profile.photoUrl,
          profile.program,
          profile.academicYear,
          profile.phone,
          profile.address,
          profile.guardianContact,
          profile.bio,
        ];

  const totalCount = fields.length;
  const completedCount = fields.filter(isCompletedValue).length;
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  let helperText = "Submit to office to complete verification";
  if (profile.status === "Approved") {
    helperText = "Profile verified and approved by the HOD office";
  } else if (profile.status === "Submitted") {
    helperText = "Submitted to the HOD office for verification";
  } else if (profile.status === "Rejected") {
    helperText = "Update returned details and resubmit for verification";
  } else if (percent < 100) {
    helperText = "Submit to office to complete verification";
  }

  return { percent, completedCount, totalCount, helperText };
}

export function validateProfilePhotoFile(
  file: File,
  maxSizeMb?: number | null
): string | null {
  const allowedMimes = new Set(["image/jpeg", "image/jpg", "image/png"]);
  const lowerName = (file.name || "").toLowerCase();
  const hasValidExt =
    lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg") || lowerName.endsWith(".png");

  if (!hasValidExt || (file.type && !allowedMimes.has(file.type.toLowerCase()))) {
    return "Only JPG and PNG image files are supported.";
  }
  if (file.size <= 0) {
    return "Selected image file is empty.";
  }
  const effectiveMb =
    typeof maxSizeMb === "number" && Number.isFinite(maxSizeMb) && maxSizeMb > 0
      ? maxSizeMb
      : null;
  if (effectiveMb !== null && file.size > effectiveMb * 1024 * 1024) {
    return `Profile photo exceeds the maximum allowed size of ${effectiveMb} MB.`;
  }
  if (effectiveMb === null && file.size > MAX_PROFILE_PHOTO_BYTES) {
    return "Image exceeds the 5 MB maximum file size limit.";
  }
  return null;
}

export function formatLastUpdated(isoTimestamp?: string | null): string | null {
  if (!isoTimestamp) return null;
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

export function getInitials(fullName?: string | null): string {
  const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
