import { useFeedbackToast } from "../context/ToastContext";
import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { HardDrive } from "lucide-react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ManageFileSizesPanel } from "../components/ManageFileSizesPanel";
import { TableSkeleton } from "../components/Skeletons";
import { useAuth } from "../context/AuthContext";
import { isSuperAdminSubject } from "../utils/permissions";
import {
  ACCESS_CONTROL_MATRIX_QUERY,
  UPDATE_ACCESS_CONTROL_MATRIX_MUTATION,
} from "../graphql/operations";

export interface MatrixUserType {
  id: number;
  code: string;
  name: string;
  description: string;
  baseRole: string;
  isSystem: boolean;
  isSuperAdmin: boolean;
  isActive: boolean;
  displayOrder: number;
}

export interface MatrixPermissionItem {
  id: number;
  permissionKey: string;
  module: string;
  moduleLabel: string;
  feature: string;
  description: string;
  displayOrder: number;
  superAdminOnly: boolean;
}

export interface MatrixEntry {
  userTypeId: number;
  permissionKey: string;
  isEnabled: boolean;
}

export interface AccessControlMatrixData {
  accessControlMatrix: {
    userTypes: MatrixUserType[];
    permissions: MatrixPermissionItem[];
    entries: MatrixEntry[];
  };
}

interface PendingModuleDisable {
  userType: MatrixUserType;
  module: string;
  moduleLabel: string;
  permissionKey: string;
}

function pairKey(userTypeId: number, permissionKey: string): string {
  return `${userTypeId}:${permissionKey}`;
}

export const AccessControlPage: React.FC = () => {
  const { user, refreshSession } = useAuth();
  const isSuperAdmin = isSuperAdminSubject(user);
  const [showFileSizesModal, setShowFileSizesModal] = useState(false);
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [draftState, setDraftState] = useState<Record<string, boolean>>({});
  const [savedState, setSavedState] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error: errorMsg });
  const [pendingModuleDisable, setPendingModuleDisable] =
    useState<PendingModuleDisable | null>(null);

  const { data, loading, error, refetch } = useQuery<AccessControlMatrixData>(
    ACCESS_CONTROL_MATRIX_QUERY,
    { fetchPolicy: "network-only" }
  );

  const [updateMatrix, { loading: saving }] = useMutation<
    { updateAccessControlMatrix: AccessControlMatrixData["accessControlMatrix"] }
  >(UPDATE_ACCESS_CONTROL_MATRIX_MUTATION);

  const matrix = data?.accessControlMatrix;
  const userTypes = matrix?.userTypes ?? [];
  const permissions = matrix?.permissions ?? [];

  useEffect(() => {
    if (!matrix) return;
    const map: Record<string, boolean> = {};
    for (const entry of matrix.entries) {
      map[pairKey(entry.userTypeId, entry.permissionKey)] = entry.isEnabled;
    }
    setSavedState(map);
    setDraftState(map);
  }, [matrix]);

  const moduleOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of permissions) {
      if (!seen.has(p.module)) {
        seen.set(p.module, p.moduleLabel);
      }
    }
    return Array.from(seen.entries()).map(([value, label]) => ({ value, label }));
  }, [permissions]);

  const groupedModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    const groups = new Map<
      string,
      { module: string; moduleLabel: string; items: MatrixPermissionItem[] }
    >();

    for (const p of permissions) {
      if (moduleFilter && p.module !== moduleFilter) continue;
      if (q) {
        const hay = `${p.moduleLabel} ${p.feature} ${p.description} ${p.permissionKey}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      if (!groups.has(p.module)) {
        groups.set(p.module, {
          module: p.module,
          moduleLabel: p.moduleLabel,
          items: [],
        });
      }
      groups.get(p.module)!.items.push(p);
    }

    return Array.from(groups.values());
  }, [permissions, search, moduleFilter]);

  const changedEntries = useMemo(() => {
    const diffs: Array<{ userTypeId: number; permissionKey: string; isEnabled: boolean }> = [];
    for (const ut of userTypes) {
      if (ut.isSuperAdmin) continue;
      for (const perm of permissions) {
        const key = pairKey(ut.id, perm.permissionKey);
        const current = Boolean(draftState[key]);
        const original = Boolean(savedState[key]);
        if (current !== original) {
          diffs.push({
            userTypeId: ut.id,
            permissionKey: perm.permissionKey,
            isEnabled: current,
          });
        }
      }
    }
    return diffs;
  }, [userTypes, permissions, draftState, savedState]);

  const hasUnsavedChanges = changedEntries.length > 0;

  const applyToggle = (userTypeId: number, permissionKey: string, nextValue: boolean) => {
    setSuccessMsg("");
    setErrorMsg("");
    setDraftState((prev) => ({
      ...prev,
      [pairKey(userTypeId, permissionKey)]: nextValue,
    }));
  };

  const handleToggleClick = (ut: MatrixUserType, perm: MatrixPermissionItem) => {
    if (ut.isSuperAdmin || perm.superAdminOnly) return;
    const key = pairKey(ut.id, perm.permissionKey);
    const currentValue = Boolean(draftState[key]);
    const nextValue = !currentValue;

    // Check if turning this OFF disables the LAST enabled permission in this module for this user type
    if (!nextValue) {
      const modulePerms = permissions.filter((p) => p.module === perm.module);
      const enabledInModule = modulePerms.filter((p) =>
        Boolean(draftState[pairKey(ut.id, p.permissionKey)])
      );
      if (enabledInModule.length === 1 && enabledInModule[0].permissionKey === perm.permissionKey) {
        setPendingModuleDisable({
          userType: ut,
          module: perm.module,
          moduleLabel: perm.moduleLabel,
          permissionKey: perm.permissionKey,
        });
        return;
      }
    }

    applyToggle(ut.id, perm.permissionKey, nextValue);
  };

  const handleCancelChanges = () => {
    setDraftState(savedState);
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSaveChanges = async () => {
    if (!hasUnsavedChanges || saving) return;
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const { data: resData } = await updateMatrix({
        variables: {
          input: {
            updates: changedEntries,
          },
        },
      });
      if (resData?.updateAccessControlMatrix) {
        const nextMap: Record<string, boolean> = {};
        for (const entry of resData.updateAccessControlMatrix.entries) {
          nextMap[pairKey(entry.userTypeId, entry.permissionKey)] = entry.isEnabled;
        }
        setSavedState(nextMap);
        setDraftState(nextMap);
      }
      await refreshSession();
      setSuccessMsg(
        `Saved ${changedEntries.length} permission change${
          changedEntries.length === 1 ? "" : "s"
        } successfully. Updated access rules are now active.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save permission changes."
      );
    }
  };

  return (
    <div>
      {(errorMsg || error) && (
        <div className="notice-box danger" role="alert">
          {errorMsg || error?.message}
          {error && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ marginLeft: "12px" }}
              onClick={() => refetch()}
            >
              Retry
            </button>
          )}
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
                {changedEntries.length} unsaved change
                {changedEntries.length === 1 ? "" : "s"}
              </strong>{" "}
              in the permission matrix.
            </span>
          </div>
          <div className="toolbar">
            <button
              type="button"
              className="btn btn-sm"
              disabled={saving}
              onClick={handleCancelChanges}
            >
              Cancel Changes
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={saving}
              onClick={handleSaveChanges}
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h3>Module &amp; Feature Access Control</h3>
            <p className="card-subtitle">
              Configure granular ON/OFF permissions for built-in and custom user types. Super
              Admin retains unrestricted administrative access.
            </p>
          </div>
          <div className="ac-toolbar">
            <input
              type="search"
              className="erp-input erp-input-search"
              aria-label="Search modules and features"
              placeholder="Search modules or features..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="erp-select erp-select-filter"
              aria-label="Filter by module"
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
            >
              <option value="">All Modules</option>
              {moduleOptions.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            {isSuperAdmin && (
              <button
                type="button"
                className="btn fsize-launch-btn"
                data-testid="manage-file-sizes-btn"
                onClick={() => setShowFileSizesModal(true)}
              >
                <HardDrive size={15} aria-hidden="true" />
                Manage File Sizes
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={!hasUnsavedChanges || saving}
              onClick={handleCancelChanges}
            >
              Cancel Changes
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!hasUnsavedChanges || saving}
              onClick={handleSaveChanges}
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>

        {loading ? (
          <TableSkeleton
            ariaLabel="Loading permission matrix"
            rows={8}
            columns={[
              { label: "Module / Feature", kind: "two-line" },
              { label: "Super Admin", kind: "pill", width: "90px" },
              { label: "HOD", kind: "pill", width: "90px" },
              { label: "Professor", kind: "pill", width: "90px" },
              { label: "Student", kind: "pill", width: "90px" },
            ]}
          />
        ) : groupedModules.length === 0 ? (
          <div className="empty-state">
            No modules or features match your current filter.
          </div>
        ) : (
          <div className="ac-matrix-wrap">
            <table className="ac-matrix-table" aria-label="Permission matrix">
              <thead>
                <tr>
                  <th className="ac-col-feature" scope="col">
                    Module / Feature
                  </th>
                  {userTypes.map((ut) => (
                    <th key={ut.id} scope="col">
                      <div className="ac-col-type-header">
                        <span>{ut.name}</span>
                        <span
                          className={`ac-type-tag ${
                            ut.isSuperAdmin
                              ? "ac-type-tag-super"
                              : ut.isSystem
                              ? "ac-type-tag-system"
                              : "ac-type-tag-custom"
                          }`}
                        >
                          {ut.isSuperAdmin ? "Locked ON" : ut.isSystem ? "Built-in" : "Custom"}
                        </span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groupedModules.map((group) => (
                  <React.Fragment key={group.module}>
                    <tr className="ac-module-row">
                      <td colSpan={userTypes.length + 1}>
                        <div className="ac-module-heading">
                          <span className="ac-module-title">{group.moduleLabel}</span>
                          <span className="ac-module-count">
                            {group.items.length} feature{group.items.length === 1 ? "" : "s"}
                          </span>
                        </div>
                      </td>
                    </tr>
                    {group.items.map((perm) => (
                      <tr key={perm.permissionKey} className="ac-feature-row">
                        <td className="ac-feature-cell">
                          <div className="ac-feature-name">
                            <span>{perm.feature}</span>
                            <code className="ac-feature-key">{perm.permissionKey}</code>
                          </div>
                          <div className="ac-feature-desc">{perm.description}</div>
                        </td>
                        {userTypes.map((ut) => {
                          const key = pairKey(ut.id, perm.permissionKey);
                          const isEnabled = ut.isSuperAdmin
                            ? true
                            : Boolean(draftState[key]);
                          const isDirty =
                            !ut.isSuperAdmin &&
                            Boolean(draftState[key]) !== Boolean(savedState[key]);

                          if (ut.isSuperAdmin) {
                            return (
                              <td key={ut.id} className="ac-toggle-cell">
                                <span
                                  className="ac-locked-pill ac-locked-on"
                                  aria-label={`${perm.feature} for ${ut.name}: ON (read-only)`}
                                  title="Super Admin permissions are always enabled"
                                >
                                  ON
                                </span>
                              </td>
                            );
                          }

                          if (perm.superAdminOnly) {
                            return (
                              <td key={ut.id} className="ac-toggle-cell">
                                <span
                                  className="ac-locked-pill ac-locked-off"
                                  aria-label={`${perm.feature} for ${ut.name}: OFF (Super Admin only)`}
                                  title="Restricted exclusively to Super Admin"
                                >
                                  OFF
                                </span>
                              </td>
                            );
                          }

                          return (
                            <td
                              key={ut.id}
                              className={`ac-toggle-cell ${isDirty ? "ac-cell-dirty" : ""}`}
                            >
                              <button
                                type="button"
                                role="switch"
                                aria-checked={isEnabled}
                                aria-label={`${perm.moduleLabel} — ${perm.feature} for ${ut.name}`}
                                className="ac-switch"
                                disabled={saving}
                                onClick={() => handleToggleClick(ut, perm)}
                              >
                                <span className="ac-switch-thumb" aria-hidden="true" />
                                <span className="ac-switch-label">
                                  {isEnabled ? "ON" : "OFF"}
                                </span>
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingModuleDisable)}
        title="Disable all access to module?"
        description={
          pendingModuleDisable
            ? `Turning off this permission will remove all remaining access to ${pendingModuleDisable.moduleLabel} for "${pendingModuleDisable.userType.name}". Users of this type will no longer see or access ${pendingModuleDisable.moduleLabel} after you save changes.`
            : ""
        }
        confirmLabel="Disable Module Access"
        cancelLabel="Keep Enabled"
        danger
        onConfirm={() => {
          if (pendingModuleDisable) {
            applyToggle(
              pendingModuleDisable.userType.id,
              pendingModuleDisable.permissionKey,
              false
            );
            setPendingModuleDisable(null);
          }
        }}
        onCancel={() => setPendingModuleDisable(null)}
      />

      {isSuperAdmin && showFileSizesModal && (
        <ManageFileSizesPanel
          isModal
          onClose={() => setShowFileSizesModal(false)}
        />
      )}
    </div>
  );
};
