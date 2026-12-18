import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { ColumnDef } from "@tanstack/react-table";
import { useAuth } from "../context/AuthContext";
import {
  COURSES_QUERY,
  DELETE_COURSE_MUTATION,
  REGISTER_FOR_COURSE_MUTATION,
} from "../graphql/operations";
import { DataGrid } from "../components/DataGrid";
import { StatusChip } from "../components/StatusChip";
import { ConfirmDialog } from "../components/ConfirmDialog";

interface CourseRow {
  id: number;
  code: string;
  name: string;
  professorName: string;
  academicYear: string;
  duration: string;
  status: string;
  isRegistered: boolean;
  progressPercent: number;
  enrolledCount: number;
  activityCount: number;
}

export const CoursesPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, loading, error, refetch } = useQuery<{ courses: CourseRow[] }>(COURSES_QUERY);
  const [deleteCourse] = useMutation(DELETE_COURSE_MUTATION);
  const [registerCourse] = useMutation(REGISTER_FOR_COURSE_MUTATION);
  const [deleteTarget, setDeleteTarget] = useState<CourseRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canManage = user?.role === "hod" || user?.role === "professor";

  const handleRegister = async (course: CourseRow) => {
    setNotice(null);
    try {
      await registerCourse({ variables: { courseId: course.id } });
      await refetch();
      setNotice(`Registered for ${course.code} — ${course.name}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not register.");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setNotice(null);
    try {
      await deleteCourse({ variables: { id: deleteTarget.id } });
      setDeleteTarget(null);
      await refetch();
      setNotice(`Deleted course ${deleteTarget.code}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to delete course.");
    }
  };

  const columns = useMemo<ColumnDef<CourseRow, unknown>[]>(
    () => [
      { accessorKey: "code", header: "Code" },
      { accessorKey: "name", header: "Course Name" },
      { accessorKey: "professorName", header: "Professor" },
      { accessorKey: "academicYear", header: "Term" },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <StatusChip status={String(getValue())} />,
      },
      {
        accessorKey: "enrolledCount",
        header: user?.role === "student" ? "Progress" : "Enrolled",
        cell: ({ row }) =>
          user?.role === "student"
            ? row.original.isRegistered
              ? `${row.original.progressPercent}%`
              : "Not enrolled"
            : `${row.original.enrolledCount} student(s)`,
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        enableColumnFilter: false,
        cell: ({ row }) => (
          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
            <button
              type="button"
              className="cd-btn cd-btn-secondary cd-btn-sm"
              onClick={() => navigate(`/courses/${row.original.id}`)}
            >
              Open
            </button>
            {user?.role === "student" && !row.original.isRegistered && (
              <button
                type="button"
                className="cd-btn cd-btn-primary cd-btn-sm"
                onClick={() => handleRegister(row.original)}
              >
                Register
              </button>
            )}
            {canManage && (
              <>
                <button
                  type="button"
                  className="cd-btn cd-btn-secondary cd-btn-sm"
                  onClick={() => navigate(`/courses/${row.original.id}/edit`)}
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
          <h1>Courses</h1>
          <p className="cd-page-subtitle">Course catalog, enrollment, and activities</p>
        </div>
        {canManage && (
          <button
            type="button"
            className="cd-btn cd-btn-primary"
            onClick={() => navigate("/courses/new")}
          >
            + New Course
          </button>
        )}
      </div>

      {notice && <div className="cd-alert cd-alert-info">{notice}</div>}

      <DataGrid
        data={data?.courses ?? []}
        columns={columns}
        loading={loading}
        error={error?.message ?? null}
        searchPlaceholder="Search courses by code, title, or professor..."
        exportFilename="campusdesk-courses.csv"
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Course"
        message={`Delete ${deleteTarget?.code} — ${deleteTarget?.name}?`}
        confirmLabel="Delete Course"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
