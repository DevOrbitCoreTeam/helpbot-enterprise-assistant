import React, { useState } from "react";
import { ConfirmDialog } from "./ConfirmDialog";

interface GradeDraft {
  marksAwarded: number;
  feedback: string;
  status: string;
}

interface SubmissionGradingControlProps {
  submission: {
    id: number;
    marksAwarded?: number | null;
    feedback?: string | null;
  };
  maxMarks: number;
  draft?: GradeDraft;
  errorMessage: string;
  onDraftChange: (draft: GradeDraft) => void;
  onGrade: () => Promise<boolean>;
}

export const SubmissionGradingControl: React.FC<SubmissionGradingControlProps> = ({
  submission,
  maxMarks,
  draft,
  errorMessage,
  onDraftChange,
  onGrade,
}) => {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState("");
  const marks = draft?.marksAwarded ?? submission.marksAwarded ?? 0;
  const feedback = draft?.feedback ?? submission.feedback ?? "";

  const save = async () => {
    if (!Number.isFinite(marks) || marks < 0 || marks > maxMarks) {
      setValidationError(`Enter marks between 0 and ${maxMarks}.`);
      return;
    }
    setValidationError("");
    setSaving(true);
    try {
      if (await onGrade()) setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen(true)}>
        Grade
      </button>
      <ConfirmDialog
        open={open}
        title="Evaluate student submission"
        description="Enter marks and feedback. AI assistance and plagiarism indicators are not available in the current assignment data."
        confirmLabel="Save Evaluation"
        loadingText="Saving evaluation..."
        busy={saving}
        errorMessage={validationError || errorMessage}
        onConfirm={() => void save()}
        onCancel={() => {
          if (!saving) {
            setOpen(false);
            setValidationError("");
          }
        }}
      >
        <div className="erp-form-grid">
          <label className="erp-field">
            <span className="erp-field-label">Marks (0–{maxMarks})</span>
            <input
              type="number"
              min="0"
              max={maxMarks}
              step="0.5"
              className="erp-input"
              value={marks}
              onChange={(event) =>
                onDraftChange({
                  marksAwarded: event.target.value === "" ? 0 : Number(event.target.value),
                  feedback,
                  status: draft?.status ?? "Graded",
                })
              }
            />
          </label>
          <label className="erp-field full-span">
            <span className="erp-field-label">Feedback</span>
            <textarea
              className="erp-textarea"
              rows={4}
              value={feedback}
              onChange={(event) =>
                onDraftChange({
                  marksAwarded: marks,
                  feedback: event.target.value,
                  status: draft?.status ?? "Graded",
                })
              }
            />
          </label>
        </div>
      </ConfirmDialog>
    </>
  );
};
