export type CampusDeskRole = "hod" | "professor" | "student";
export type LayoutDensity = "comfortable" | "compact";

export interface SettingsPreferences {
  layoutDensity: LayoutDensity;
  departmentDefaultsEnabled: boolean;
}

export const DEFAULT_SETTINGS_PREFERENCES: SettingsPreferences = {
  layoutDensity: "comfortable",
  departmentDefaultsEnabled: true,
};

const SETTINGS_STORAGE_KEY = "campusdesk_settings_preferences_v1";

function storageKey(userId: number | string, role: CampusDeskRole): string {
  return `${SETTINGS_STORAGE_KEY}_${userId}_${role}`;
}

export function loadSettingsPreferences(
  userId: number | string | null | undefined,
  role: CampusDeskRole
): SettingsPreferences {
  if (userId === null || userId === undefined || userId === "") {
    return { ...DEFAULT_SETTINGS_PREFERENCES };
  }

  try {
    const raw = window.localStorage.getItem(storageKey(userId, role));
    if (!raw) return { ...DEFAULT_SETTINGS_PREFERENCES };
    const parsed: unknown = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !("layoutDensity" in parsed) ||
      !("departmentDefaultsEnabled" in parsed) ||
      (parsed.layoutDensity !== "comfortable" && parsed.layoutDensity !== "compact") ||
      typeof parsed.departmentDefaultsEnabled !== "boolean"
    ) {
      return { ...DEFAULT_SETTINGS_PREFERENCES };
    }
    return {
      layoutDensity: parsed.layoutDensity,
      departmentDefaultsEnabled: parsed.departmentDefaultsEnabled,
    };
  } catch {
    return { ...DEFAULT_SETTINGS_PREFERENCES };
  }
}

export function saveSettingsPreferences(
  userId: number | string | null | undefined,
  role: CampusDeskRole,
  preferences: SettingsPreferences
): void {
  if (userId === null || userId === undefined || userId === "") return;
  try {
    window.localStorage.setItem(storageKey(userId, role), JSON.stringify(preferences));
  } catch {
    // Preferences remain usable for the current page if storage is unavailable.
  }
}
