import { useFeedbackToast } from "../context/ToastContext";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { TableSkeleton } from "../components/Skeletons";
import { useAuth } from "../context/AuthContext";
import { DELETE_EXAM_MUTATION, EXAMS_QUERY } from "../graphql/operations";

interface ExamRow {
  id: number;
  title: string;
  courseCode: string;
  professorName: string;
  durationMinutes: number;
  startAt?: string | null;
  endAt?: string | null;
  isPublished: boolean;
  resultsPublished: boolean;
  questionCount: number;
  attemptCount: number;
  attemptStatus?: string | null;
  totalScore?: number | null;
  maxScore?: number | null;
}

export const ExamsPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const role = user?.role || "student";
  const hasPerms = Array.isArray(user?.permissions);
  const canCreateExam = hasPerms ? hasPermission("exams.create") : role === "hod" || role === "professor" || role === "super_admin";
  const canEditExam = hasPerms ? hasPermission("exams.edit") : role === "hod" || role === "professor" || role === "super_admin";
  const canDeleteExam = hasPerms ? hasPermission("exams.delete") : role === "hod" || role === "professor" || role === "super_admin";
  const canEvaluateExam = hasPerms ? hasPermission("exams.evaluate") : role === "hod" || role === "professor" || role === "super_admin";

  const { data, loading, error: loadError, refetch } = useQuery(EXAMS_QUERY, {
    fetchPolicy: "network-only",
  });
  const [deleteExamMutation] = useMutation(DELETE_EXAM_MUTATION);

  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error });
  const [selectedExam, setSelectedExam] = useState<ExamRow | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");

  const exams: ExamRow[] = data?.exams ?? [];
  const activeError = error || loadError?.message || "";

  const openDeleteDialog = (exam: ExamRow) => {
    if (dialogBusy) return;
    setSelectedExam(exam);
    setDialogError("");
  };

  const closeDeleteDialog = () => {
    if (dialogBusy) return;
    setSelectedExam(null);
    setDialogError("");
  };

  const handleDeleteExam = async () => {
    if (!selectedExam || dialogBusy) return;
    setDialogBusy(true);
    setDialogError("");
    setError("");
    setSuccessMsg("");
    try {
      await deleteExamMutation({ variables: { id: selectedExam.id } });
      setSuccessMsg(`Deleted "${selectedExam.title}".`);
      setSelectedExam(null);
      await refetch();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not delete examination.";
      setError(message);
      setDialogError(message);
    } finally {
      setDialogBusy(false);
    }
  };

  return (
    <div>
      {activeError && (
        <div className="notice-box danger" role="alert">
          {activeError}
        </div>
      )}
      {successMsg && (
        <div className="notice-box success" role="status">
          {successMsg}
        </div>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h3>
              {role === "student" ? "My Online Examinations" : "Online Examination Management"}
            </h3>
            <p className="card-subtitle">
              {role === "student"
                ? "Start eligible exams, submit answers, and view released results."
                : "Create, publish, evaluate short-answer responses, and release student results."}
            </p>
          </div>
          {canCreateExam && (
            <Link className="btn btn-primary" to="/exams/new">
              Create Examination
            </Link>
          )}
        </div>

        {loading && !exams.length ? (
          <TableSkeleton
            ariaLabel="Loading examinations"
            rows={5}
            columns={[
              { label: "Examination", kind: "two-line" },
              { label: "Course", kind: "pill" },
              { label: "Duration", kind: "text", width: "70px" },
              { label: "Availability Window", kind: "two-line", width: "130px" },
              {
                label: role === "student" ? "Status / Score" : "Published / Attempts",
                kind: "badge",
                width: "110px",
              },
              { label: "Actions", kind: "actions", className: "col-action", actionCount: role === "student" ? 1 : 3 },
            ]}
          />
        ) : !exams.length ? (
          <div className="empty-state">No examinations found.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Examination</th>
                  <th>Course</th>
                  <th>Duration</th>
                  <th>Availability Window</th>
                  {role === "student" ? <th>Status / Score</th> : <th>Published / Attempts</th>}
                  <th className="col-action">Actions</th>
                </tr>
              </thead>
              <tbody>
                {exams.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <div className="cell-primary">{e.title}</div>
                      <div className="muted text-xs">
                        {e.questionCount} questions · {e.professorName}
                      </div>
                    </td>
                    <td>
                      <span className="erp-code-pill">{e.courseCode}</span>
                    </td>
                    <td className="cell-nowrap">{e.durationMinutes} min</td>
                    <td className="cell-nowrap text-xs">
                      <div>{(e.startAt || "").slice(0, 16).replace("T", " ")}</div>
                      <div className="muted text-xs">
                        to {(e.endAt || "").slice(0, 16).replace("T", " ")}
                      </div>
                    </td>
                    {role === "student" ? (
                      <td>
                        {!e.attemptStatus ? (
                          <span className="erp-badge erp-badge-info">Not Started</span>
                        ) : e.attemptStatus === "InProgress" ? (
                          <span className="erp-badge erp-badge-warning">In Progress</span>
                        ) : e.resultsPublished ? (
                          <span className="erp-badge erp-badge-success">
                            Score: {e.totalScore} / {e.maxScore}
                          </span>
                        ) : (
                          <span className="erp-badge erp-badge-neutral">
                            Submitted (Pending Release)
                          </span>
                        )}
                      </td>
                    ) : (
                      <td>
                        <span
                          className={`erp-badge ${
                            e.isPublished ? "erp-badge-success" : "erp-badge-neutral"
                          }`}
                        >
                          {e.isPublished ? "Published" : "Draft"}
                        </span>
                        <span className="muted text-xs erp-inline-meta">
                          {e.attemptCount} attempts
                        </span>
                      </td>
                    )}
                    <td className="col-action">
                      <div className="toolbar toolbar-end">
                        {role === "student" ? (
                          <Link
                            className={`btn btn-sm ${
                              !e.attemptStatus || e.attemptStatus === "InProgress"
                                ? "btn-primary"
                                : ""
                            }`}
                            to={`/exams/${e.id}/attempt`}
                          >
                            {!e.attemptStatus
                              ? "Start Exam"
                              : e.attemptStatus === "InProgress"
                                ? "Resume"
                                : "View"}
                          </Link>
                        ) : (
                          <>
                            {canEvaluateExam && <Link className="btn btn-sm btn-primary" to={`/exams/${e.id}/evaluate`}>
                              Evaluate
                            </Link>}
                            {canEditExam && <Link className="btn btn-sm" to={`/exams/${e.id}/edit`}>
                              Edit
                            </Link>}
                            {canDeleteExam && <button
                              type="button"
                              className="btn btn-sm btn-subtle-danger"
                              onClick={() => openDeleteDialog(e)}
                            >
                              Delete
                            </button>}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(selectedExam)}
        title="Delete examination?"
        description={selectedExam ? `Delete examination ${selectedExam.title}?` : ""}
        confirmLabel="Delete"
        busy={dialogBusy}
        errorMessage={dialogError}
        danger
        onConfirm={handleDeleteExam}
        onCancel={closeDeleteDialog}
      />
    </div>
  );
};
