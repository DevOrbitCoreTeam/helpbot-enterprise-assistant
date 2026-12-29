import React from "react";
import { Link, Navigate, useOutletContext, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  DEFAULT_SETTINGS_PREFERENCES,
  type SettingsPreferences,
} from "../services/settingsPreferences";

interface SettingsOutletContext {
  preferences: SettingsPreferences;
  onPreferencesChange: (preferences: SettingsPreferences) => void;
}

const PRODUCT_DESCRIPTION =
  "CampusDesk is a modular, role-based Academic ERP system featuring HOD, Professor, and Student workspaces, persistent SQLite storage with versioned SQL migrations, backend-enforced RBAC, and an independent Shadow DOM AI HelpBot powered by the Google Gemini API with dynamic current-page analysis.";

export const SettingsPage: React.FC = () => {
  const { section } = useParams<{ section: string }>();
  const { user } = useAuth();
  const { preferences, onPreferencesChange } = useOutletContext<SettingsOutletContext>();

  if (section !== "about" && section !== "general") {
    return <Navigate to="/settings/general" replace />;
  }
  if (!user) return null;

  const appVersion = import.meta.env.VITE_APP_VERSION || "2.0.0";

  return (
    <div className="settings-page">
      <nav className="settings-nav" aria-label="Settings sections">
        <Link
          className={section === "general" ? "settings-nav-link active" : "settings-nav-link"}
          to="/settings/general"
        >
          General Preferences
        </Link>
        <Link
          className={section === "about" ? "settings-nav-link active" : "settings-nav-link"}
          to="/settings/about"
        >
          About CampusDesk
        </Link>
      </nav>

      <section className="card settings-card">
        {section === "about" ? (
          <>
            <div className="card-header">
              <div>
                <h3>About CampusDesk</h3>
                <p className="card-subtitle">Application information</p>
              </div>
            </div>
            <dl className="settings-about-list">
              <div>
                <dt>Product Name</dt>
                <dd>CampusDesk</dd>
              </div>
              <div>
                <dt>Version</dt>
                <dd>{appVersion}</dd>
              </div>
              <div>
                <dt>Description</dt>
                <dd>{PRODUCT_DESCRIPTION}</dd>
              </div>
            </dl>
          </>
        ) : (
          <>
            <div className="card-header">
              <div>
                <h3>General Preferences</h3>
                <p className="card-subtitle">Preferences are saved for this account and role.</p>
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
                    onChange={() =>
                      onPreferencesChange({ ...preferences, layoutDensity: "comfortable" })
                    }
                  />
                  Comfortable
                </label>
                <label>
                  <input
                    type="radio"
                    name="layout-density"
                    value="compact"
                    checked={preferences.layoutDensity === "compact"}
                    onChange={() =>
                      onPreferencesChange({ ...preferences, layoutDensity: "compact" })
                    }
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
                  onChange={(event) =>
                    onPreferencesChange({
                      ...preferences,
                      departmentDefaultsEnabled: event.target.checked,
                    })
                  }
                />
              </label>
            )}
            <div className="settings-actions">
              <button
                type="button"
                className="btn"
                onClick={() => onPreferencesChange({ ...DEFAULT_SETTINGS_PREFERENCES })}
              >
                Reset to defaults
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
