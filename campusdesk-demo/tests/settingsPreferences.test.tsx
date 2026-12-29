import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS_PREFERENCES,
  loadSettingsPreferences,
  saveSettingsPreferences,
} from "../src/services/settingsPreferences";

const storage = new Map<string, string>();
Object.defineProperty(window, "localStorage", {
  configurable: true,
  value: {
    get length() {
      return storage.size;
    },
    clear: () => storage.clear(),
    getItem: (key: string) => storage.get(key) ?? null,
    key: (index: number) => Array.from(storage.keys())[index] ?? null,
    removeItem: (key: string) => storage.delete(key),
    setItem: (key: string, value: string) => storage.set(key, String(value)),
  },
});

describe("settings preferences", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("returns defaults when there is no saved preference", () => {
    expect(loadSettingsPreferences(7, "hod")).toEqual(DEFAULT_SETTINGS_PREFERENCES);
  });

  it("returns defaults for corrupt or invalid saved data", () => {
    window.localStorage.setItem("campusdesk_settings_preferences_v1_7_hod", "not-json");
    expect(loadSettingsPreferences(7, "hod")).toEqual(DEFAULT_SETTINGS_PREFERENCES);

    window.localStorage.setItem(
      "campusdesk_settings_preferences_v1_7_hod",
      JSON.stringify({ layoutDensity: "spacious", departmentDefaultsEnabled: false })
    );
    expect(loadSettingsPreferences(7, "hod")).toEqual(DEFAULT_SETTINGS_PREFERENCES);
  });

  it("stores preferences separately by user and role", () => {
    const preferences = { layoutDensity: "compact" as const, departmentDefaultsEnabled: false };
    saveSettingsPreferences(7, "hod", preferences);

    expect(loadSettingsPreferences(7, "hod")).toEqual(preferences);
    expect(loadSettingsPreferences(7, "student")).toEqual(DEFAULT_SETTINGS_PREFERENCES);
    expect(loadSettingsPreferences(8, "hod")).toEqual(DEFAULT_SETTINGS_PREFERENCES);
  });
});
