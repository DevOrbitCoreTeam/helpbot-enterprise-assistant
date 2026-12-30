import { useFeedbackToast } from "../context/ToastContext";
import React, { useEffect, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { Building2, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  ACADEMIC_HIERARCHY_OVERVIEW_QUERY,
  CREATE_DEPARTMENT_MUTATION,
  DELETE_DEPARTMENT_MUTATION,
  DEPARTMENTS_MANAGEMENT_QUERY,
  DEPARTMENTS_QUERY,
  UPDATE_DEPARTMENT_MUTATION,
} from "../graphql/operations";
import { ConfirmDialog } from "./ConfirmDialog";
import { DepartmentManagementSkeleton } from "./Skeletons";

export interface DepartmentManagementItem {
  id: number;
  code: string;
  name: string;
  userCount: number;
  courseCount: number;
  libraryBookCount: number;
  createdAt: string;
}

interface DepartmentManagementModalProps {
  open: boolean;
  onClose: () => void;
  onChanged?: () => void;
}

export const DepartmentManagementModal: React.FC<DepartmentManagementModalProps> = ({
  open,
  onClose,
  onChanged,
}) => {
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editCode, setEditCode] = useState("");
  const [editName, setEditName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DepartmentManagementItem | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  useFeedbackToast({ success: successMessage, error: errorMessage });

  const { data, loading, error, refetch } = useQuery<{
    departments: DepartmentManagementItem[];
  }>(DEPARTMENTS_MANAGEMENT_QUERY, {
    skip: !open,
    fetchPolicy: "cache-and-network",
  });

  const sharedRefetchQueries = [
    DEPARTMENTS_MANAGEMENT_QUERY,
    DEPARTMENTS_QUERY,
    ACADEMIC_HIERARCHY_OVERVIEW_QUERY,
  ];

  const [createDepartment, { loading: creating }] = useMutation(CREATE_DEPARTMENT_MUTATION, {
    refetchQueries: sharedRefetchQueries,
  });

  const [updateDepartment, { loading: updating }] = useMutation(UPDATE_DEPARTMENT_MUTATION, {
    refetchQueries: sharedRefetchQueries,
  });

  const [deleteDepartment, { loading: deleting }] = useMutation(DELETE_DEPARTMENT_MUTATION, {
    refetchQueries: sharedRefetchQueries,
  });

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleteTarget && !creating && !updating && !deleting) {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, deleteTarget, creating, updating, deleting, onClose]);

  if (!open) return null;

  const departments = data?.departments ?? [];
  const busy = creating || updating || deleting;

  const validateDepartmentFields = (codeVal: string, nameVal: string): string | null => {
    const trimmedCode = codeVal.trim().toUpperCase();
    const trimmedName = nameVal.trim();
    if (trimmedCode.length < 2) {
      return "Department code must be at least 2 characters.";
    }
    if (!/^[A-Z0-9_-]+$/.test(trimmedCode)) {
      return "Department code can only contain letters, numbers, hyphens, and underscores.";
    }
    if (trimmedName.length < 2) {
      return "Department name must be at least 2 characters.";
    }
    return null;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    const validationError = validateDepartmentFields(newCode, newName);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    try {
      const { data: res } = await createDepartment({
        variables: {
          input: {
            code: newCode.trim().toUpperCase(),
            name: newName.trim(),
          },
        },
      });
      setNewCode("");
      setNewName("");
      setSuccessMessage(
        `Department "${res?.createDepartment?.code ?? newCode.trim().toUpperCase()} — ${res?.createDepartment?.name ?? newName.trim()}" added.`
      );
      await refetch();
      onChanged?.();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not add department.");
    }
  };

  const startEdit = (dept: DepartmentManagementItem) => {
    setErrorMessage("");
    setSuccessMessage("");
    setEditingId(dept.id);
    setEditCode(dept.code);
    setEditName(dept.name);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditCode("");
    setEditName("");
  };

  const handleSaveEdit = async (id: number) => {
    setErrorMessage("");
    setSuccessMessage("");

    const validationError = validateDepartmentFields(editCode, editName);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    try {
      const { data: res } = await updateDepartment({
        variables: {
          id,
          input: {
            code: editCode.trim().toUpperCase(),
            name: editName.trim(),
          },
        },
      });
      setEditingId(null);
      setSuccessMessage(
        `Updated department "${res?.updateDepartment?.code ?? editCode.trim().toUpperCase()} — ${res?.updateDepartment?.name ?? editName.trim()}".`
      );
      await refetch();
      onChanged?.();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not update department.");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError("");
    setErrorMessage("");
    setSuccessMessage("");

    try {
      await deleteDepartment({ variables: { id: deleteTarget.id } });
      const deletedLabel = `${deleteTarget.code} — ${deleteTarget.name}`;
      setDeleteTarget(null);
      if (editingId === deleteTarget.id) {
        cancelEdit();
      }
      setSuccessMessage(`Department "${deletedLabel}" deleted.`);
      await refetch();
      onChanged?.();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete department.");
    }
  };

  return (
    <>
      <div
        className="lms-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Manage Departments"
        onClick={(e) => {
          if (e.target === e.currentTarget && !busy && !deleteTarget) {
            onClose();
          }
        }}
      >
        <div className="lms-modal lms-dept-modal">
          <div className="lms-modal-header">
            <div>
              <h3 style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                <Building2 size={18} /> Manage Departments
              </h3>
              <p className="card-subtitle">
                Create, rename, or remove academic departments across CampusDesk.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
              disabled={busy}
              aria-label="Close department manager"
            >
              <X size={16} /> Close
            </button>
          </div>

          <div className="lms-modal-scroll">
            {error && (
              <div className="notice-box danger" role="alert">
                {error.message}
              </div>
            )}
            {errorMessage && (
              <div className="notice-box danger" role="alert">
                {errorMessage}
              </div>
            )}
            {successMessage && (
              <div className="notice-box success" role="status">
                {successMessage}
              </div>
            )}

            {loading && departments.length === 0 ? (
              <DepartmentManagementSkeleton rows={4} />
            ) : (
              <>
                <form className="lms-dept-create-form" onSubmit={handleCreate}>
                  <label className="erp-field">
                    <span className="erp-field-label">Code *</span>
                    <input
                      type="text"
                      className="erp-input"
                      placeholder="e.g. ME"
                      value={newCode}
                      onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                      maxLength={32}
                      disabled={busy}
                      aria-label="New Department Code"
                      required
                    />
                  </label>
                  <label className="erp-field">
                    <span className="erp-field-label">Department Name *</span>
                    <input
                      type="text"
                      className="erp-input"
                      placeholder="e.g. Mechanical Engineering"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      maxLength={160}
                      disabled={busy}
                      aria-label="New Department Name"
                      required
                    />
                  </label>
                  <button
                    type="submit"
                    className="btn btn-primary lms-dept-add-btn"
                    disabled={busy}
                  >
                    <Plus size={15} /> {creating ? "Adding..." : "Add Department"}
                  </button>
                </form>

                {departments.length === 0 ? (
                  <p className="muted" style={{ marginTop: "1rem" }}>
                    No departments found yet. Add your first department above.
                  </p>
                ) : (
                  <div className="erp-table-wrap" style={{ marginTop: "1rem" }}>
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th style={{ width: "130px" }}>Code</th>
                          <th>Department Name</th>
                          <th style={{ width: "210px" }}>Linked Records</th>
                          <th style={{ width: "175px", textAlign: "right" }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {departments.map((dept) => {
                          const isEditing = editingId === dept.id;
                          return (
                            <tr key={dept.id}>
                              <td>
                                {isEditing ? (
                                  <input
                                    type="text"
                                    className="erp-input"
                                    value={editCode}
                                    onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                                    maxLength={32}
                                    aria-label={`Edit code for ${dept.name}`}
                                    disabled={busy}
                                  />
                                ) : (
                                  <span className="erp-badge erp-badge-neutral">{dept.code}</span>
                                )}
                              </td>
                              <td>
                                {isEditing ? (
                                  <input
                                    type="text"
                                    className="erp-input"
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    maxLength={160}
                                    aria-label={`Edit name for ${dept.code}`}
                                    disabled={busy}
                                  />
                                ) : (
                                  <strong>{dept.name}</strong>
                                )}
                              </td>
                              <td>
                                <span className="muted" style={{ fontSize: "0.82rem" }}>
                                  {dept.userCount} user{dept.userCount === 1 ? "" : "s"} ·{" "}
                                  {dept.courseCount} course{dept.courseCount === 1 ? "" : "s"}
                                  {dept.libraryBookCount > 0
                                    ? ` · ${dept.libraryBookCount} book${dept.libraryBookCount === 1 ? "" : "s"}`
                                    : ""}
                                </span>
                              </td>
                              <td>
                                <div className="lms-dept-row-actions">
                                  {isEditing ? (
                                    <>
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-primary"
                                        disabled={busy}
                                        onClick={() => handleSaveEdit(dept.id)}
                                      >
                                        <Check size={14} /> {updating ? "Saving..." : "Save"}
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-sm"
                                        disabled={busy}
                                        onClick={cancelEdit}
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        className="btn btn-sm"
                                        disabled={busy}
                                        onClick={() => startEdit(dept)}
                                        aria-label={`Edit ${dept.name}`}
                                      >
                                        <Pencil size={13} /> Edit
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-danger"
                                        disabled={busy}
                                        onClick={() => {
                                          setDeleteError("");
                                          setDeleteTarget(dept);
                                        }}
                                        aria-label={`Delete ${dept.name}`}
                                      >
                                        <Trash2 size={13} /> Delete
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Department"
        description={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.code} — ${deleteTarget.name}"? Departments with linked users, courses, or library resources cannot be deleted until reassigned.`
            : ""
        }
        confirmLabel="Delete Department"
        cancelLabel="Cancel"
        loadingText="Deleting..."
        danger
        busy={deleting}
        errorMessage={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!deleting) {
            setDeleteError("");
            setDeleteTarget(null);
          }
        }}
      />
    </>
  );
};
