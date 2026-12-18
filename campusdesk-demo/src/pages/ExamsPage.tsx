import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { ColumnDef } from "@tanstack/react-table";
import { useAuth } from "../context/AuthContext";
import { DELETE_EXAM_MUTATION, EXAMS_QUERY } from "../graphql/operations";
import { DataGrid } from "../components/DataGrid";
import { StatusChip } from "../components/StatusChip";
import { ConfirmDialog } from "../components/ConfirmDialog";

interface ExamRow {
  id: number;
  courseCode: string;
  courseName: string;
  title: string;
  durationMinutes: number;
  isPublished: boolean;
  resultsPublished: boolean;
  questionCount: number;
  attemptCount: number;
  attemptStatus?: string | null;
  totalScore?: number | null;
  maxScore?: number | null;
}

export const ExamsPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, loading, error, refetch } = useQuery<{ exams: ExamRow[] }>(EXAMS_QUERY);
  const [deleteExam] = useMutation(DELETE_EXAM_MUTATION);
  const [deleteTarget, setDeleteTarget] = useState<ExamRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canManage = user?.role === "hod" || user?.role === "professor";

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteExam({ variables: { id: deleteTarget.id } });
    setDeleteTarget(null);
    await refetch();
    setNotice("Examination deleted.");
  };

  const columns = useMemo<ColumnDef<ExamRow, unknown>[]>(
    () => [
      { accessorKey: "courseCode", header: "Course" },
      { accessorKey: "title", header: "Exam Title" },
      {
        accessorKey: "durationMinutes",
        header: "Duration",
        cell: ({ getValue }) => `${getValue()} min`,
      },
      { accessorKey: "questionCount", header: "Questions" },
      {
        id: "status",
        header: "Status",
        accessorFn: (row) =>
          user?.role === "student"
            ? row.attemptStatus || (row.isPublished ? "Published" : "Draft")
            : row.isPublished
              ? "Published"
              : "Draft",
        cell: ({ getValue }) => <StatusChip status={String(getValue())} />,
      },
      ...(user?.role === "student"
        ? [
            {
              id: "score",
              header: "Result",
              accessorFn: (row: ExamRow) =>
                row.resultsPublished && row.totalScore !== null && row.totalScore !== undefined
                  ? `${row.totalScore} / ${row.maxScore}`
                  : "Pending",
            } as ColumnDef<ExamRow, unknown>,
          ]
        : [
            {
              accessorKey: "attemptCount",
              header: "Attempts",
            } as ColumnDef<ExamRow, unknown>,
          ]),
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        enableColumnFilter: false,
        cell: ({ row }) => (
          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
            {user?.role === "student" && (
              <button
                type="button"
                className="cd-btn cd-btn-primary cd-btn-sm"
                onClick={() => navigate(`/exams/${row.original.id}/attempt`)}
              >
                {row.original.attemptStatus === "Submitted" ||
                row.original.attemptStatus === "Evaluated"
                  ? "View Attempt"
                  : "Take Exam"}
              </button>
            )}
            {canManage && (
              <>
                <button
                  type="button"
                  className="cd-btn cd-btn-primary cd-btn-sm"
                  onClick={() => navigate(`/exams/${row.original.id}/evaluate`)}
                >
                  Evaluate
                </button>
                <button
                  type="button"
                  className="cd-btn cd-btn-secondary cd-btn-sm"
                  onClick={() => navigate(`/exams/${row.original.id}/edit`)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="cd-btn cd-btn-danger cd-btn-sm"
                  onClick={() => setDeleteTarget(row.original)}
                >
                  Delete
                </button>
              </>
            )}
          </div>
        ),
      },
    ],
    [canManage, navigate, user?.role]
  );

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>Examinations</h1>
          <p className="cd-page-subtitle">Exam schedules, student attempts, evaluation, and result publication</p>
        </div>
        {canManage && (
          <button
            type="button"
            className="cd-btn cd-btn-primary"
            onClick={() => navigate("/exams/new")}
          >
            + Create Exam
          </button>
        )}
      </div>

      {notice && <div className="cd-alert cd-alert-info">{notice}</div>}

      <DataGrid
        data={data?.exams ?? []}
        columns={columns}
        loading={loading}
        error={error?.message ?? null}
        searchPlaceholder="Search exams by course or title..."
        exportFilename="campusdesk-exams.csv"
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Examination"
        message={`Delete "${deleteTarget?.title}"?`}
        confirmLabel="Delete Exam"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
