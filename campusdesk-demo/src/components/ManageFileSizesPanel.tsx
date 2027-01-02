import React, { useCallback, useEffect, useMemo, useState } from "react";
import { HardDrive, Search, X } from "lucide-react";
import { useFeedbackToast } from "../context/ToastContext";
import {
  fetchAdminUploadLimits,
  updateAdminUploadLimits,
  type AdminUploadLimitSetting,
  type UploadFileCategory,
  type UploadLimitSettingKey,
} from "../graphql/client";
import { notifyUploadLimitsUpdated } from "../hooks/useUploadLimits";
import { TableSkeleton } from "./Skeletons";

const CATEGORY_ORDER: Array<{
  key: UploadFileCategory;
  title: string;
  subtitle: string;
}> = [
  {
    key: "pdf",
    title: "PDF Files",
    subtitle: "Maximum size per uploaded PDF across library, notices, courses, and assignments.",
  },
  {
    key: "image",
    title: "Image Files",
    subtitle: "Maximum size per uploaded image across profiles, study materials, and notices.",
  },
  {
    key: "other_documents",
    title: "Other Supported Documents",
    subtitle: "Maximum size per uploaded DOC, DOCX, or TXT attachment.",
  },
];

function validateDraftValue(raw: string, minMb: number, maxMb: number): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "Required";
  }
  if (!/^\d+$/.test(trimmed)) {
    return `Enter a whole number (${minMb}–${maxMb} MB)`;
  }
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < minMb || num > maxMb) {
    return `Must be between ${minMb} and ${maxMb} MB`;
  }
  return null;
}

interface ManageFileSizesPanelProps {
  onClose?: () => void;
  isModal?: boolean;
}

export const ManageFileSizesPanel: React.FC<ManageFileSizesPanelProps> = ({
  onClose,
  isModal = false,
}) => {
  const [settings, setSettings] = useState<AdminUploadLimitSetting[]>([]);
  const [minSizeMb, setMinSizeMb] = useState(1);
  const [maxSizeMb, setMaxSizeMb] = useState(100);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingAll, setSavingAll] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error: errorMsg });

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const res = await fetchAdminUploadLimits();
      setSettings(res.settings);
      setMinSizeMb(res.minSizeMb ?? 1);
      setMaxSizeMb(res.maxSizeMb ?? 100);
      const nextDrafts: Record<string, string> = {};
      for (const s of res.settings) {
        nextDrafts[s.settingKey] = String(s.maxSizeMb);
      }
      setDraftValues(nextDrafts);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load file upload size settings."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const validationErrors = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of settings) {
      const raw = draftValues[s.settingKey] ?? String(s.maxSizeMb);
      const err = validateDraftValue(raw, minSizeMb, maxSizeMb);
      if (err) map[s.settingKey] = err;
    }
    return map;
  }, [settings, draftValues, minSizeMb, maxSizeMb]);

  const changedSettings = useMemo(() => {
    return settings.filter((s) => {
      const raw = (draftValues[s.settingKey] ?? String(s.maxSizeMb)).trim();
      return raw !== String(s.maxSizeMb);
    });
  }, [settings, draftValues]);

  const hasUnsavedChanges = changedSettings.length > 0;
  const hasAnyInvalidChanged = changedSettings.some((s) => Boolean(validationErrors[s.settingKey]));

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CATEGORY_ORDER.map((cat) => {
      const items = settings.filter((s) => {
        if (s.fileCategory !== cat.key) return false;
        if (!q) return true;
        const haystack = [
          s.uploadLocation,
          s.module,
          s.fileCategory,
          cat.title,
          s.fileTypeLabel,
          s.acceptedExtensions,
          s.settingKey,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      });
      return { ...cat, items };
    }).filter((group) => group.items.length > 0);
  }, [settings, search]);

  const applySavedSettings = (nextSettings: AdminUploadLimitSetting[]) => {
    setSettings(nextSettings);
    setDraftValues((prev) => {
      const updated = { ...prev };
      for (const s of nextSettings) {
        updated[s.settingKey] = String(s.maxSizeMb);
      }
      return updated;
    });
    notifyUploadLimitsUpdated();
  };

  const handleCancelChanges = () => {
    const reset: Record<string, string> = {};
    for (const s of settings) {
      reset[s.settingKey] = String(s.maxSizeMb);
    }
    setDraftValues(reset);
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSaveSingle = async (item: AdminUploadLimitSetting) => {
    const raw = (draftValues[item.settingKey] ?? String(item.maxSizeMb)).trim();
    const err = validateDraftValue(raw, minSizeMb, maxSizeMb);
    if (err) {
      setErrorMsg(`${item.uploadLocation}: ${err}`);
      return;
    }
    const nextMb = Number(raw);
    if (nextMb === item.maxSizeMb) return;

    setSavingKey(item.settingKey);
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const res = await updateAdminUploadLimits([
        { settingKey: item.settingKey as UploadLimitSettingKey, maxSizeMb: nextMb },
      ]);
      // Preserve other unsaved rows while syncing the saved row
      setSettings(res.settings);
      setDraftValues((prev) => ({ ...prev, [item.settingKey]: String(nextMb) }));
      notifyUploadLimitsUpdated();
      setSuccessMsg(`Saved ${item.uploadLocation} limit (${nextMb} MB).`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Failed to save file size setting.");
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveAll = async () => {
    if (!hasUnsavedChanges || hasAnyInvalidChanged || savingAll) return;
    setSavingAll(true);
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const updates = changedSettings.map((s) => ({
        settingKey: s.settingKey as UploadLimitSettingKey,
        maxSizeMb: Number((draftValues[s.settingKey] ?? String(s.maxSizeMb)).trim()),
      }));
      const res = await updateAdminUploadLimits(updates);
      applySavedSettings(res.settings);
      setSuccessMsg(
        `Saved ${updates.length} file size setting${updates.length === 1 ? "" : "s"} successfully. Updated limits are now active across CampusDesk.`
      );
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Failed to save file size settings.");
    } finally {
      setSavingAll(false);
    }
  };

  const content = (
    <div className="fsize-panel" data-testid="manage-file-sizes-panel">
      <div className="fsize-header">
        <div className="fsize-header-title">
          <span className="fsize-header-icon" aria-hidden="true">
            <HardDrive size={18} />
          </span>
          <div>
            <h3>File Upload Size Management Matrix</h3>
            <p className="card-subtitle">
              Configure the maximum permitted individual file size ({minSizeMb}–{maxSizeMb} MB) for
              each upload location. Changes take effect immediately without restarting the server.
            </p>
          </div>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Close Manage File Sizes"
            onClick={onClose}
          >
            <X size={16} /> Close
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="notice-box danger" role="alert">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="notice-box success" role="status">
          {successMsg}
        </div>
      )}

      {hasUnsavedChanges && (
        <div className="ac-unsaved-bar" role="status" aria-live="polite">
          <div className="ac-unsaved-meta">
            <span className="ac-unsaved-dot" aria-hidden="true" />
            <span>
              You have{" "}
              <strong>
                {changedSettings.length} unsaved file size change
                {changedSettings.length === 1 ? "" : "s"}
              </strong>
              .
            </span>
          </div>
          <div className="toolbar">
            <button
              type="button"
              className="btn btn-sm"
              disabled={savingAll || Boolean(savingKey)}
              onClick={handleCancelChanges}
            >
              Cancel Changes
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={savingAll || Boolean(savingKey) || hasAnyInvalidChanged}
              onClick={() => void handleSaveAll()}
            >
              {savingAll ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>
      )}

      <div className="fsize-toolbar">
        <div className="fsize-search-wrap">
          <Search size={15} className="fsize-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="erp-input fsize-search-input"
            aria-label="Search upload locations"
            placeholder="Search by upload location, file type, format (PDF, JPG, DOCX), or module..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="toolbar">
          <button
            type="button"
            className="btn"
            disabled={!hasUnsavedChanges || savingAll || Boolean(savingKey)}
            onClick={handleCancelChanges}
          >
            Cancel Changes
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!hasUnsavedChanges || hasAnyInvalidChanged || savingAll || Boolean(savingKey)}
            onClick={() => void handleSaveAll()}
          >
            {savingAll ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>

      {loading ? (
        <TableSkeleton
          ariaLabel="Loading file upload size settings"
          rows={6}
          columns={[
            { label: "Upload Location", kind: "two-line" },
            { label: "File Type", kind: "pill", width: "80px" },
            { label: "Accepted Formats", kind: "text" },
            { label: "Maximum Size (MB)", kind: "pill", width: "120px" },
            { label: "Action", kind: "pill", width: "80px" },
          ]}
        />
      ) : filteredGroups.length === 0 ? (
        <div className="empty-state" data-testid="file-sizes-empty-state">
          No upload locations match &ldquo;{search.trim()}&rdquo;. Try searching for PDF, Image,
          Profile Photo, Library, Notice, Course Material, or Assignment.
        </div>
      ) : (
        <div className="fsize-groups">
          {filteredGroups.map((group) => (
            <div key={group.key} className="fsize-group" data-testid={`fsize-group-${group.key}`}>
              <div className="fsize-group-header">
                <div>
                  <h4 className="fsize-group-title">{group.title}</h4>
                  <p className="fsize-group-subtitle">{group.subtitle}</p>
                </div>
                <span className="ac-module-count">
                  {group.items.length} location{group.items.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="ac-matrix-wrap">
                <table className="ac-matrix-table fsize-table" aria-label={`${group.title} upload limits`}>
                  <thead>
                    <tr>
                      <th scope="col">Upload Location</th>
                      <th scope="col">File Type</th>
                      <th scope="col">Accepted Formats</th>
                      <th scope="col">Maximum Size (MB)</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.items.map((item) => {
                      const draftVal = draftValues[item.settingKey] ?? String(item.maxSizeMb);
                      const isDirty = draftVal.trim() !== String(item.maxSizeMb);
                      const rowError = validationErrors[item.settingKey];
                      const isRowSaving = savingKey === item.settingKey;

                      return (
                        <tr
                          key={item.settingKey}
                          className={`ac-feature-row${isDirty ? " fsize-row-dirty" : ""}`}
                          data-testid={`fsize-row-${item.settingKey}`}
                        >
                          <td className="fsize-location-cell">
                            <div className="fsize-location-name">{item.uploadLocation}</div>
                            <div className="fsize-location-meta">
                              <span>{item.module}</span>
                              {item.updatedByName && (
                                <span> · Updated by {item.updatedByName}</span>
                              )}
                            </div>
                          </td>
                          <td>
                            <span className={`fsize-type-badge fsize-type-${item.fileCategory}`}>
                              {item.fileTypeLabel}
                            </span>
                          </td>
                          <td>
                            <code className="ac-feature-key">{item.acceptedExtensions}</code>
                          </td>
                          <td>
                            <div className="fsize-input-group">
                              <input
                                type="number"
                                inputMode="numeric"
                                min={minSizeMb}
                                max={maxSizeMb}
                                step={1}
                                className={`erp-input fsize-num-input${rowError ? " is-invalid" : ""}`}
                                aria-label={`Maximum size in MB for ${item.uploadLocation}`}
                                value={draftVal}
                                disabled={savingAll || isRowSaving}
                                onChange={(e) => {
                                  setErrorMsg("");
                                  setSuccessMsg("");
                                  setDraftValues((prev) => ({
                                    ...prev,
                                    [item.settingKey]: e.target.value,
                                  }));
                                }}
                              />
                              <span className="fsize-unit">MB</span>
                            </div>
                            {rowError ? (
                              <div className="fsize-field-error" role="alert">
                                {rowError}
                              </div>
                            ) : isDirty ? (
                              <div className="fsize-field-unsaved">
                                Unsaved (was {item.maxSizeMb} MB)
                              </div>
                            ) : null}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={!isDirty || Boolean(rowError) || savingAll || isRowSaving}
                              onClick={() => void handleSaveSingle(item)}
                            >
                              {isRowSaving ? "Saving..." : "Save"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  if (!isModal) {
    return <section className="card">{content}</section>;
  }

  return (
    <div
      className="fsize-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Manage File Sizes"
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) {
          onClose();
        }
      }}
    >
      <div className="fsize-modal-card">{content}</div>
    </div>
  );
};
