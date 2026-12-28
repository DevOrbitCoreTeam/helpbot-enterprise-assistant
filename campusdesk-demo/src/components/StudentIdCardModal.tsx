import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { IdCard, X } from "lucide-react";
import { getInitials } from "../utils/profileHelpers";

export interface StudentIdCardData {
  fullName: string;
  studentCode: string;
  username: string;
  program?: string | null;
  academicYear?: string | null;
  departmentName?: string | null;
  role: string;
  status: string;
  photoSrc?: string | null;
}

interface StudentIdCardModalProps {
  open: boolean;
  student: StudentIdCardData;
  onClose: () => void;
}

export const StudentIdCardModal: React.FC<StudentIdCardModalProps> = ({
  open,
  student,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const modal = (
    <div
      className="confirm-dialog-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="student-id-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="student-id-modal-title"
      >
        <header className="student-id-modal-header">
          <div className="student-id-modal-title-wrap">
            <IdCard size={18} aria-hidden="true" />
            <h2 id="student-id-modal-title">Digital Student ID Card</h2>
          </div>
          <button
            type="button"
            className="profile-icon-btn"
            aria-label="Close Student ID Card preview"
            onClick={onClose}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="student-id-modal-body">
          <div className="student-id-card">
            <div className="student-id-card-banner">
              <div className="student-id-card-brand">
                <span className="brand-mark" aria-hidden="true">
                  CD
                </span>
                <div>
                  <div className="student-id-institution">CampusDesk University</div>
                  <div className="student-id-sub">Official Digital Student Identity</div>
                </div>
              </div>
              <span className="student-id-role-pill capitalize">{student.role}</span>
            </div>

            <div className="student-id-card-content">
              <div className="student-id-photo-box">
                {student.photoSrc ? (
                  <img
                    src={student.photoSrc}
                    alt={`${student.fullName} ID photograph`}
                    className="student-id-photo"
                  />
                ) : (
                  <div className="student-id-photo-placeholder" aria-hidden="true">
                    {getInitials(student.fullName)}
                  </div>
                )}
              </div>

              <div className="student-id-details">
                <div className="student-id-name">{student.fullName}</div>
                <div className="student-id-dept">
                  {student.departmentName || "General Administration"}
                </div>

                <dl className="student-id-grid">
                  <div>
                    <dt>Student ID</dt>
                    <dd>
                      <span className="erp-code-pill">{student.studentCode}</span>
                    </dd>
                  </div>
                  <div>
                    <dt>Username</dt>
                    <dd>
                      <code>{student.username}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>Program</dt>
                    <dd>{student.program || "Not specified"}</dd>
                  </div>
                  <div>
                    <dt>Academic Year</dt>
                    <dd>{student.academicYear || "Not specified"}</dd>
                  </div>
                </dl>
              </div>
            </div>

            <div className="student-id-card-footer">
              <span>Verification Status: {student.status}</span>
              <span>CampusDesk Academic ERP</span>
            </div>
          </div>
        </div>

        <footer className="student-id-modal-footer">
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Close Preview
          </button>
        </footer>
      </section>
    </div>
  );

  return createPortal(modal, document.body);
};
