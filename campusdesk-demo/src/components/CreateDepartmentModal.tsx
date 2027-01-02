import { useFeedbackToast, useToast } from "../context/ToastContext";
import React, { useState } from "react";
import { useMutation } from "@apollo/client";
import { ConfirmDialog } from "./ConfirmDialog";
import {
  ACADEMIC_HIERARCHY_OVERVIEW_QUERY,
  CREATE_DEPARTMENT_MUTATION,
  DEPARTMENTS_MANAGEMENT_QUERY,
  DEPARTMENTS_QUERY,
} from "../graphql/operations";

export interface CreatedDepartment {
  id: number;
  code: string;
  name: string;
  userCount?: number;
  courseCount?: number;
  libraryBookCount?: number;
  createdAt?: string;
}

interface CreateDepartmentModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (department: CreatedDepartment) => void;
}

export const CreateDepartmentModal: React.FC<CreateDepartmentModalProps> = ({
  open,
  onClose,
  onCreated,
}) => {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const toast = useToast();
  const [errorMessage, setErrorMessage] = useState("");
  useFeedbackToast({ error: errorMessage });

  const [createDepartment, { loading }] = useMutation<{
    createDepartment: CreatedDepartment;
  }>(CREATE_DEPARTMENT_MUTATION, {
    refetchQueries: [
      DEPARTMENTS_QUERY,
      DEPARTMENTS_MANAGEMENT_QUERY,
      ACADEMIC_HIERARCHY_OVERVIEW_QUERY,
    ],
  });

  const handleClose = () => {
    if (loading) return;
    setCode("");
    setName("");
    setErrorMessage("");
    onClose();
  };

  const handleConfirm = async () => {
    const trimmedCode = code.trim().toUpperCase();
    const trimmedName = name.trim();

    if (trimmedCode.length < 2) {
      setErrorMessage("Department code is required (at least 2 characters).");
      return;
    }
    if (!/^[A-Z0-9_-]+$/.test(trimmedCode)) {
      setErrorMessage(
        "Department code can only contain letters, numbers, hyphens, and underscores."
      );
      return;
    }
    if (trimmedName.length < 2) {
      setErrorMessage("Department name is required (at least 2 characters).");
      return;
    }

    setErrorMessage("");
    try {
      const { data } = await createDepartment({
        variables: {
          input: {
            code: trimmedCode,
            name: trimmedName,
          },
        },
      });
      if (data?.createDepartment) {
        const created = data.createDepartment;
        setCode("");
        setName("");
        toast.success(`Department "${created.code} - ${created.name}" created.`);
        onCreated(created);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not create department."
      );
    }
  };

  return (
    <ConfirmDialog
      open={open}
      title="Add New Department"
      description="Create a new academic department. It will immediately appear in department dropdowns and the Academic Hierarchy overview."
      confirmLabel="Add Department"
      cancelLabel="Cancel"
      loadingText="Adding..."
      busy={loading}
      errorMessage={errorMessage}
      onConfirm={handleConfirm}
      onCancel={handleClose}
    >
      <div className="erp-form-stack" style={{ marginTop: "12px", display: "grid", gap: "12px" }}>
        <label className="erp-field">
          <span className="erp-field-label">Department Code *</span>
          <input
            type="text"
            className="erp-input"
            placeholder="e.g. CS, EE, BIO, AI-DS"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={32}
            autoFocus
            required
          />
        </label>
        <label className="erp-field">
          <span className="erp-field-label">Department Name *</span>
          <input
            type="text"
            className="erp-input"
            placeholder="e.g. Artificial Intelligence & Data Science"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={160}
            required
          />
        </label>
      </div>
    </ConfirmDialog>
  );
};
