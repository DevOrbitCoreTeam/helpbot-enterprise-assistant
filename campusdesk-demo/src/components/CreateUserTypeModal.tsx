import { useFeedbackToast, useToast } from "../context/ToastContext";
import React, { useState } from "react";
import { useMutation } from "@apollo/client";
import { ConfirmDialog } from "./ConfirmDialog";
import {
  ACCESS_CONTROL_MATRIX_QUERY,
  CREATE_USER_TYPE_MUTATION,
  USER_TYPES_QUERY,
} from "../graphql/operations";

export interface CreatedUserType {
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

interface CreateUserTypeModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (userType: CreatedUserType) => void;
}

/**
 * Simple modal for creating a custom user type (PBI1016).
 * Intentionally keeps only Name (required) and Description (optional).
 * Permissions are configured separately in the Access Control matrix.
 */
export const CreateUserTypeModal: React.FC<CreateUserTypeModalProps> = ({
  open,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const toast = useToast();
  const [errorMessage, setErrorMessage] = useState("");
  useFeedbackToast({ error: errorMessage });

  const [createUserType, { loading }] = useMutation<{
    createUserType: CreatedUserType;
  }>(CREATE_USER_TYPE_MUTATION, {
    refetchQueries: [USER_TYPES_QUERY, ACCESS_CONTROL_MATRIX_QUERY],
  });

  const handleClose = () => {
    if (loading) return;
    setName("");
    setDescription("");
    setErrorMessage("");
    onClose();
  };

  const handleConfirm = async () => {
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setErrorMessage("User Type Name is required (at least 2 characters).");
      return;
    }
    setErrorMessage("");
    try {
      const { data } = await createUserType({
        variables: {
          input: {
            name: trimmedName,
            description: description.trim(),
          },
        },
      });
      if (data?.createUserType) {
        const created = data.createUserType;
        setName("");
        setDescription("");
        toast.success(`User type "${created.name}" created.`);
        onCreated(created);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not create custom user type."
      );
    }
  };

  return (
    <ConfirmDialog
      open={open}
      title="Create New User Type"
      description="Add a new custom user type. You can configure its module and feature permissions later in Access Control."
      confirmLabel="Create User Type"
      cancelLabel="Cancel"
      loadingText="Creating..."
      busy={loading}
      errorMessage={errorMessage}
      onConfirm={handleConfirm}
      onCancel={handleClose}
    >
      <div className="erp-form-stack" style={{ marginTop: "12px", display: "grid", gap: "12px" }}>
        <label className="erp-field">
          <span className="erp-field-label">User Type Name *</span>
          <input
            type="text"
            className="erp-input"
            placeholder="e.g. Lab Coordinator, Librarian, Accountant"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            autoFocus
            required
          />
        </label>
        <label className="erp-field">
          <span className="erp-field-label">Description (optional)</span>
          <textarea
            className="erp-textarea"
            rows={3}
            placeholder="Brief description of this user type's institutional responsibilities..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={500}
          />
        </label>
      </div>
    </ConfirmDialog>
  );
};
