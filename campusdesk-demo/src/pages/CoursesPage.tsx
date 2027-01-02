import { useFeedbackToast } from "../context/ToastContext";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { BookOpen, Network } from "lucide-react";
import {
  COURSES_QUERY,
  DELETE_COURSE_MUTATION,
  REGISTER_FOR_COURSE_MUTATION,
} from "../graphql/operations";
import { useAuth } from "../context/AuthContext";
import { AcademicHierarchyExplorer } from "../components/AcademicHierarchyExplorer";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { TableSkeleton } from "../components/Skeletons";

interface CourseRow {
  id: number;
  code: string;
  name: string;
  departmentName?: string | null;
  professorName: string;
  academicYear: string;
  duration: string;
  status: string;
  isRegistered: boolean;
  registrationStatus?: string | null;
  progressPercent: number;
  enrolledCount: number;
}

export const CoursesPage: React.FC = () => {
  const { user, isSuperAdmin, hasPermission } = useAuth();
  const role = user?.role || "student";
  const effectiveScope: "super_admin" | "hod" | "professor" | "student" =
    isSuperAdmin || role === "super_admin"
      ? "super_admin"
      : user?.baseRole === "hod" || role === "hod"
        ? "hod"
        : user?.baseRole === "professor" || role === "professor"
          ? "professor"
          : "student";

  const hasPerms = Array.isArray(user?.permissions);
  const canCreate = hasPerms
    ? hasPermission("courses.create")
    : effectiveScope === "hod" || effectiveScope === "professor" || effectiveScope === "super_admin";
  const canEdit = hasPerms
    ? hasPermission("courses.edit")
    : effectiveScope === "hod" || effectiveScope === "professor" || effectiveScope === "super_admin";
  const canDelete = hasPerms
    ? hasPermission("courses.delete")
    : effectiveScope === "hod" || effectiveScope === "professor" || effectiveScope === "super_admin";
  const canRegister = hasPerms
    ? hasPermission("courses.register")
    : effectiveScope === "student";
  const canViewHierarchy =
    effectiveScope !== "student" &&
    (hasPerms ? hasPermission("hierarchy.view") || hasPermission("courses.view_analysis") : true);
  const canManage = canCreate || canEdit || canDelete;

  const [viewMode, setViewMode] = useState<"hierarchy" | "catalog">(
    canViewHierarchy && (effectiveScope === "super_admin" || effectiveScope === "hod")
      ? "hierarchy"
      : "catalog"
  );

  const { data, loading, error: queryError, refetch } = useQuery<{ courses: CourseRow[] }>(
    COURSES_QUERY
  );
  const [registerCourseMutation] = useMutation(REGISTER_FOR_COURSE_MUTATION);
  const [deleteCourseMutation, { loading: dialogBusy }] = useMutation(DELETE_COURSE_MUTATION);

  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error });
  const [selectedCourse, setSelectedCourse] = useState<CourseRow | null>(null);
  const [dialogError, setDialogError] = useState("");

  const courses = data?.courses ?? [];

  const handleRegister = async (c: CourseRow) => {
    setError("");
    setSuccessMsg("");
    try {
      await registerCourseMutation({ variables: { courseId: c.id } });
      setSuccessMsg(`Successfully registered for ${c.code} — ${c.name}.`);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    }
  };

  const handleDelete = async () => {
    if (!selectedCourse || dialogBusy) return;
    setDialogError("");
    setError("");
    setSuccessMsg("");
    try {
      await deleteCourseMutation({ variables: { id: selectedCourse.id } });
      setSuccessMsg(`Deleted course ${selectedCourse.code}.`);
      setSelectedCourse(null);
      await refetch();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not delete course.";
      setError(msg);
      setDialogError(msg);
    }
  };

  return (
    <div>
      {canViewHierarchy && (
        <div className="lms-mode-tabs" role="tablist" aria-label="Course Management views">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "hierarchy"}
            className={`lms-tab-btn ${viewMode === "hierarchy" ? "active" : ""}`}
            onClick={() => setViewMode("hierarchy")}
          >
            <Network size={16} />
            {effectiveScope === "professor"
              ? "Student Academic Progress"
              : "Academic Hierarchy Explorer"}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "catalog"}
            className={`lms-tab-btn ${viewMode === "catalog" ? "active" : ""}`}
            onClick={() => setViewMode("catalog")}
          >
            <BookOpen size={16} />
            {effectiveScope === "professor" ? "My Assigned Courses" : "Course Catalog"}
          </button>
        </div>
      )}

      {viewMode === "hierarchy" && canViewHierarchy ? (
        <AcademicHierarchyExplorer
          effectiveScope={effectiveScope as "super_admin" | "hod" | "professor"}
          initialDepartmentId={user?.departmentId ?? null}
          initialProfessorId={effectiveScope === "professor" ? user?.id ?? null : null}
        />
      ) : (
        <>
          {(error || queryError) && (
            <div className="notice-box danger" role="alert">
              {error || queryError?.message}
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
                  {effectiveScope === "student"
                    ? "Course Catalog & Registration"
                    : "Managed Courses"}
                </h3>
                <p className="card-subtitle">
                  {effectiveScope === "student"
                    ? "Browse available courses, read study materials, submit PDF assignments, and take online Q&A assessments."
                    : "Manage courses, study materials, Markdown assignments, and student evaluations."}
                </p>
              </div>
              <div className="toolbar">
                {canCreate && (
                  <Link className="btn btn-primary" to="/courses/new">
                    Add Course
                  </Link>
                )}
              </div>
            </div>

            {loading ? (
              <TableSkeleton
                ariaLabel="Loading courses"
                rows={5}
                columns={[
                  { label: "Code", kind: "pill" },
                  { label: "Course Name", kind: "two-line" },
                  { label: "Professor", kind: "text" },
                  { label: "Duration", kind: "text", width: "86px" },
                  effectiveScope === "student"
                    ? { label: "Progress", kind: "progress" }
                    : { label: "Enrolled", kind: "numeric", className: "col-numeric" },
                  { label: "Status", kind: "badge" },
                  {
                    label: "Actions",
                    kind: "actions",
                    className: "col-action",
                    actionCount: canManage ? 3 : 2,
                  },
                ]}
              />
            ) : courses.length === 0 ? (
              <div className="empty-state">No courses found.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Course Name</th>
                      <th>Professor</th>
                      <th>Duration</th>
                      {effectiveScope === "student" ? (
                        <th>Progress</th>
                      ) : (
                        <th className="col-numeric">Enrolled</th>
                      )}
                      <th>Status</th>
                      <th className="col-action">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {courses.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <span className="erp-code-pill">{c.code}</span>
                        </td>
                        <td>
                          <div className="cell-primary">{c.name}</div>
                          <div className="muted text-xs">
                            {c.departmentName || "General"} · {c.academicYear}
                          </div>
                        </td>
                        <td>{c.professorName}</td>
                        <td className="cell-nowrap">{c.duration}</td>
                        {effectiveScope === "student" ? (
                          <td className="erp-progress-cell">
                            {c.isRegistered ? (
                              <>
                                <div className="erp-progress-label">
                                  {c.progressPercent}% ({c.registrationStatus})
                                </div>
                                <div className="progress-track">
                                  <div
                                    className="progress-fill"
                                    style={{ width: `${c.progressPercent}%` }}
                                  />
                                </div>
                              </>
                            ) : (
                              <span className="muted text-xs">Not registered</span>
                            )}
                          </td>
                        ) : (
                          <td className="col-numeric">{c.enrolledCount ?? 0}</td>
                        )}
                        <td>
                          <span
                            className={`erp-badge ${
                              c.status === "Published"
                                ? "erp-badge-success"
                                : "erp-badge-neutral"
                            }`}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="col-action">
                          <div className="toolbar toolbar-end">
                            <Link className="btn btn-sm" to={`/courses/${c.id}`}>
                              View
                            </Link>
                            {canRegister && !c.isRegistered && (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={() => handleRegister(c)}
                              >
                                Register
                              </button>
                            )}
                            {canEdit && (
                              <Link className="btn btn-sm" to={`/courses/${c.id}/edit`}>
                                Edit
                              </Link>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                className="btn btn-sm btn-subtle-danger"
                                onClick={() => {
                                  setSelectedCourse(c);
                                  setDialogError("");
                                }}
                              >
                                Delete
                              </button>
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
            open={Boolean(selectedCourse)}
            title="Delete course?"
            description={
              selectedCourse
                ? `Delete course ${selectedCourse.code} — ${selectedCourse.name}?`
                : ""
            }
            confirmLabel="Delete"
            busy={dialogBusy}
            errorMessage={dialogError}
            danger
            onConfirm={handleDelete}
            onCancel={() => {
              if (!dialogBusy) {
                setSelectedCourse(null);
                setDialogError("");
              }
            }}
          />
        </>
      )}
    </div>
  );
};
