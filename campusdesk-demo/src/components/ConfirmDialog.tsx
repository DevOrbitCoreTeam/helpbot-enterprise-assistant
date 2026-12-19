import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  loadingText?: string;
  danger?: boolean;
  busy?: boolean;
  errorMessage?: string;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  loadingText = "Working...",
  danger = false,
  busy = false,
  errorMessage = "",
  onConfirm,
  onCancel,
  children,
}) => {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        event.preventDefault();
        onCancel();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const content = (
    <div
      className="confirm-dialog-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <section
        ref={dialogRef}
        className="confirm-dialog"
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-busy={busy}
      >
        <header className="confirm-dialog-header">
          <h2 id={titleId} className="confirm-dialog-title">
            {title}
          </h2>
        </header>

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) onConfirm();
          }}
        >
          <div className="confirm-dialog-content">
            <p id={descriptionId} className="confirm-dialog-description">
              {description}
            </p>
            {children}
            {errorMessage && (
              <p className="confirm-dialog-error" role="alert">
                {errorMessage}
              </p>
            )}
            {busy && (
              <div className="confirm-dialog-loading" role="status" aria-live="polite">
                <span className="spinner" aria-hidden="true" />
                <span>{loadingText}</span>
              </div>
            )}
          </div>

          <footer className="confirm-dialog-actions">
            <button type="button" className="btn" disabled={busy} onClick={onCancel}>
              {cancelLabel}
            </button>
            <button
              type="submit"
              className={`btn ${danger ? "btn-danger" : "btn-primary"}`}
              disabled={busy}
            >
              {busy ? loadingText : confirmLabel}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );

  return createPortal(content, document.body);
};
