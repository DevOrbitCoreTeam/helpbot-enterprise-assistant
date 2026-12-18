import React from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;
  return (
    <div
      className="cd-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cd-confirm-title"
    >
      <div className="cd-modal-card">
        <h3 id="cd-confirm-title" style={{ marginTop: 0 }}>
          {title}
        </h3>
        <p style={{ color: "var(--cd-text-secondary)", marginBottom: "1.25rem" }}>
          {message}
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
          <button
            type="button"
            className="cd-btn cd-btn-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={danger ? "cd-btn cd-btn-danger" : "cd-btn cd-btn-primary"}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
