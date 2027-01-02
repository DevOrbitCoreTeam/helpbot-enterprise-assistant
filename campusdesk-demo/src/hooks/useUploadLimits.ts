import { useCallback, useEffect, useState } from "react";
import {
  fetchEffectiveUploadLimits,
  type EffectiveUploadLimit,
  type UploadLimitSettingKey,
} from "../graphql/client";

export const UPLOAD_LIMITS_UPDATED_EVENT = "campusdesk:upload-limits-updated";

export function notifyUploadLimitsUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(UPLOAD_LIMITS_UPDATED_EVENT));
  }
}

export function resolveNoticeLimitKeyForFile(fileName: string): UploadLimitSettingKey {
  const lower = (fileName || "").trim().toLowerCase();
  if (lower.endsWith(".pdf")) return "notice_pdf";
  if (
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".webp")
  ) {
    return "notice_image";
  }
  if (lower.endsWith(".doc") || lower.endsWith(".docx") || lower.endsWith(".txt")) {
    return "notice_document";
  }
  return "notice_pdf";
}

export function resolveCourseMaterialLimitKeyForFile(fileName: string): UploadLimitSettingKey {
  const lower = (fileName || "").trim().toLowerCase();
  if (
    lower.endsWith(".png") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".webp")
  ) {
    return "course_material_image";
  }
  return "course_material_pdf";
}

export interface FileSizeValidationResult {
  ok: boolean;
  maxSizeMb: number | null;
  errorMessage: string | null;
}

export function useUploadLimits() {
  const [limitsByKey, setLimitsByKey] = useState<Partial<Record<UploadLimitSettingKey, EffectiveUploadLimit>>>({});
  const [loading, setLoading] = useState(true);

  const loadLimits = useCallback(async () => {
    try {
      const res = await fetchEffectiveUploadLimits();
      const map: Partial<Record<UploadLimitSettingKey, EffectiveUploadLimit>> = {};
      for (const item of res.limits) {
        map[item.settingKey] = item;
      }
      setLimitsByKey(map);
    } catch {
      // Non-blocking: backend still enforces authoritative database limits
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLimits();
    const handleUpdated = () => {
      void loadLimits();
    };
    window.addEventListener(UPLOAD_LIMITS_UPDATED_EVENT, handleUpdated);
    return () => window.removeEventListener(UPLOAD_LIMITS_UPDATED_EVENT, handleUpdated);
  }, [loadLimits]);

  const getLimitMb = useCallback(
    (key: UploadLimitSettingKey): number | null => {
      const entry = limitsByKey[key];
      return entry ? entry.maxSizeMb : null;
    },
    [limitsByKey]
  );

  const validateFileSize = useCallback(
    (file: File, key: UploadLimitSettingKey, label?: string): FileSizeValidationResult => {
      const maxSizeMb = getLimitMb(key);
      if (maxSizeMb === null) {
        return { ok: true, maxSizeMb: null, errorMessage: null };
      }
      const maxBytes = maxSizeMb * 1024 * 1024;
      if (file.size > maxBytes) {
        const prefix = label || limitsByKey[key]?.uploadLocation || "File";
        return {
          ok: false,
          maxSizeMb,
          errorMessage: `${prefix} exceeds the maximum allowed size of ${maxSizeMb} MB.`,
        };
      }
      return { ok: true, maxSizeMb, errorMessage: null };
    },
    [getLimitMb, limitsByKey]
  );

  return {
    limitsByKey,
    loading,
    getLimitMb,
    validateFileSize,
    refreshLimits: loadLimits,
  };
}
