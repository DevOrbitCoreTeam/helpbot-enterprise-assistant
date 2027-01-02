import { useToast } from "../context/ToastContext";
import React from "react";
import { Navigate, useOutletContext, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  DEFAULT_SETTINGS_PREFERENCES,
  type SettingsPreferences,
} from "../services/settingsPreferences";

interface SettingsOutletContext {
  preferences: SettingsPreferences;
  onPreferencesChange: (preferences: SettingsPreferences) => void;
}

const SETTINGS_DESCRIPTION = "CampusDesk workspace preferences.";

export const SettingsPage: React.FC = () => {
  const { section } = useParams<{ section: string }>();
  const { user } = useAuth();
  const toast = useToast();
  const { preferences, onPreferencesChange } = useOutletContext<SettingsOutletContext>();

  if (section === "about") {
    return <Navigate to="/about" replace />;
  }
  if (section !== "general") {
    return <Navigate to="/settings/general" replace />;
  }
  if (!user) return null;

  const roleLabel =
    user.userTypeName ||
    (user.role === "super_admin"
      ? "Super Admin"
      : user.role === "hod"
      ? "HOD"
      : user.role === "professor"
      ? "Professor"
      : user.role === "student"
      ? "Student"
      : "Custom");

  return (
    <div className="settings-page">
      <section className="card settings-card">
        <div className="card-header">
          <div>
            <h3>General Preferences</h3>
            <p className="card-subtitle">
              {SETTINGS_DESCRIPTION} Saved for {roleLabel} accounts.
            </p>
          </div>
        </div>
        <div className="settings-preference">
          <div>
            <strong>Layout Density</strong>
            <p className="card-subtitle">Choose the spacing used across the workspace.</p>
          </div>
          <div className="settings-choice-group" role="group" aria-label="Layout Density">
            <label>
              <input
                type="radio"
                name="layout-density"
                value="comfortable"
                checked={preferences.layoutDensity === "comfortable"}
                onChange={() => {
                  onPreferencesChange({ ...preferences, layoutDensity: "comfortable" });
                  toast.success("Layout density set to Comfortable.");
                }}
              />
              Comfortable
            </label>
            <label>
              <input
                type="radio"
                name="layout-density"
                value="compact"
                checked={preferences.layoutDensity === "compact"}
                onChange={() => {
                  onPreferencesChange({ ...preferences, layoutDensity: "compact" });
                  toast.success("Layout density set to Compact.");
                }}
              />
              Compact
            </label>
          </div>
        </div>
        {user.role === "hod" && (
          <label className="settings-preference settings-toggle">
            <span>
              <strong>Department Defaults</strong>
              <span className="card-subtitle">
                Show department summary cards on the dashboard.
              </span>
            </span>
            <input
              type="checkbox"
              checked={preferences.departmentDefaultsEnabled}
              onChange={(event) => {
                onPreferencesChange({
                  ...preferences,
                  departmentDefaultsEnabled: event.target.checked,
                });
                toast.success("Department dashboard preferences updated.");
              }}
            />
          </label>
        )}
        <div className="settings-actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              onPreferencesChange({ ...DEFAULT_SETTINGS_PREFERENCES });
              toast.info("Preferences reset to defaults.");
            }}
          >
            Reset to defaults
          </button>
        </div>
      </section>
    </div>
  );
};
