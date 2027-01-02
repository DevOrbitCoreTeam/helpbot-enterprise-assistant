import { useFeedbackToast, useToast } from "../context/ToastContext";
import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  COURSE_DETAIL_QUERY,
  COURSES_QUERY,
  CREATE_COURSE_MUTATION,
  DEPARTMENTS_QUERY,
  UPDATE_COURSE_MUTATION,
  USERS_QUERY,
} from "../graphql/operations";
import {
  CreateDepartmentModal,
  type CreatedDepartment,
} from "../components/CreateDepartmentModal";
import { useAuth } from "../context/AuthContext";

const CREATE_NEW_DEPARTMENT_SENTINEL = "__create_new_department__";

export const CourseFormPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isSuperAdmin } = useAuth();
  const canManageDepartments = Boolean(
    isSuperAdmin || user?.isSuperAdmin || user?.role === "super_admin"
  );
  const courseId = id ? Number(id) : null;
  const isEdit = Boolean(courseId);

  const { data: deptData, refetch: refetchDepartments } = useQuery(DEPARTMENTS_QUERY);
  const { data: profData } = useQuery(USERS_QUERY, {
    variables: { role: "professor" },
    skip: user?.role !== "hod" && user?.role !== "super_admin" && !user?.isSuperAdmin,
  });
  const { data: courseData } = useQuery(COURSE_DETAIL_QUERY, {
    variables: { id: courseId },
    skip: !isEdit,
  });

  const [createCourse, { loading: creating }] = useMutation(CREATE_COURSE_MUTATION, {
    refetchQueries: [COURSES_QUERY],
  });
  const [updateCourse, { loading: updating }] = useMutation(UPDATE_COURSE_MUTATION, {
    refetchQueries: [COURSES_QUERY],
  });

  const toast = useToast();
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error });
  const [showCreateDepartmentModal, setShowCreateDepartmentModal] = useState(false);
  const [form, setForm] = useState({
    code: "",
    name: "",
    description: "",
    departmentId: "" as string | number,
    professorId: (user?.id ?? "") as string | number,
    academicYear: "2026-2027",
    duration: "16 Weeks",
    learningMaterial: "",
    status: "Published",
  });

  const departments = deptData?.departments ?? [];
  const professors = profData?.users ?? [];

  useEffect(() => {
    if (!isEdit && departments.length > 0 && form.departmentId === "") {
      setForm((prev) => ({
        ...prev,
        departmentId: user?.departmentId || departments[0].id,
      }));
    }
  }, [isEdit, departments, form.departmentId, user?.departmentId]);

  useEffect(() => {
    if (!isEdit && (user?.role === "hod" || user?.role === "super_admin" || user?.isSuperAdmin) && professors.length > 0 && form.professorId === user.id) {
      setForm((prev) => ({ ...prev, professorId: professors[0].id }));
    }
  }, [isEdit, user?.role, user?.id, professors, form.professorId]);

  useEffect(() => {
    const c = courseData?.course;
    if (!c) return;
    setForm({
      code: c.code || "",
      name: c.name || "",
      description: c.description || "",
      departmentId: c.departmentId ?? "",
      professorId: c.professorId ?? "",
      academicYear: c.academicYear || "2026-2027",
      duration: c.duration || "16 Weeks",
      learningMaterial: c.learningMaterial || "",
      status: c.status || "Published",
    });
  }, [courseData]);

  const saving = creating || updating;

  const handleDepartmentChange = (value: string) => {
    if (value === CREATE_NEW_DEPARTMENT_SENTINEL) {
      setShowCreateDepartmentModal(true);
      return;
    }
    setForm((prev) => ({ ...prev, departmentId: value }));
  };

  const handleDepartmentCreated = async (created: CreatedDepartment) => {
    setShowCreateDepartmentModal(false);
    setSuccessMsg(`Department "${created.code} — ${created.name}" created and selected.`);
    try {
      await refetchDepartments();
    } catch {
      // ignore refetch errors; Apollo mutation refetchQueries also refreshes cache
    }
    setForm((prev) => ({ ...prev, departmentId: created.id }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const deptId = form.departmentId === "" ? null : Number(form.departmentId);
    const profId = form.professorId === "" ? undefined : Number(form.professorId);
    try {
      if (isEdit && courseId) {
        await updateCourse({
          variables: {
            id: courseId,
            input: {
              name: form.name,
              description: form.description,
              departmentId: deptId,
              professorId: profId,
              academicYear: form.academicYear,
              duration: form.duration,
              learningMaterial: form.learningMaterial,
              status: form.status,
            },
          },
        });
      } else {
        await createCourse({
          variables: {
            input: {
              code: form.code,
              name: form.name,
              description: form.description,
              departmentId: deptId,
              professorId: profId,
              academicYear: form.academicYear,
              duration: form.duration,
              learningMaterial: form.learningMaterial,
              status: form.status,
            },
          },
        });
      }
      toast.success(isEdit ? "Course updated successfully." : "Course created successfully.");
      navigate("/courses");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save course.");
    }
  };

  return (
    <div>
      {error && (
        <div className="notice-box danger" role="alert">
          {error}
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
            <h3>{isEdit ? "Edit Course" : "Create New Course"}</h3>
            <p className="card-subtitle">
              Define course details, academic term, learning material, and publication status.
            </p>
          </div>
        </div>

        <form onSubmit={handleSave}>
          <div className="erp-form-grid">
            <label className="erp-field">
              <span className="erp-field-label">Course Code *</span>
              <input
                className="erp-input"
                placeholder="e.g. CS-301"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                disabled={isEdit}
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Course Name *</span>
              <input
                className="erp-input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Department</span>
              <select
                className="erp-select"
                aria-label="Department"
                value={form.departmentId}
                onChange={(e) => handleDepartmentChange(e.target.value)}
              >
                {canManageDepartments && (
                  <option value={CREATE_NEW_DEPARTMENT_SENTINEL}>+ Add New Department</option>
                )}
                {departments.map((d: { id: number; code: string; name: string }) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            </label>
            {(user?.role === "hod" || user?.role === "super_admin" || user?.isSuperAdmin) && (
              <label className="erp-field">
                <span className="erp-field-label">Assigned Professor</span>
                <select
                  className="erp-select"
                  value={form.professorId}
                  onChange={(e) => setForm({ ...form, professorId: e.target.value })}
                >
                  {professors.map((p: { id: number; fullName: string }) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="erp-field">
              <span className="erp-field-label">Academic Year *</span>
              <input
                className="erp-input"
                value={form.academicYear}
                onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Course Duration *</span>
              <input
                className="erp-input"
                value={form.duration}
                onChange={(e) => setForm({ ...form, duration: e.target.value })}
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Course Status</span>
              <select
                className="erp-select"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="Published">Published</option>
                <option value="Draft">Draft</option>
                <option value="Archived">Archived</option>
              </select>
            </label>
            <label className="erp-field full-span">
              <span className="erp-field-label">Course Description</span>
              <textarea
                className="erp-textarea"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </label>
            <label className="erp-field full-span">
              <span className="erp-field-label">Learning Material / Syllabus Notes</span>
              <textarea
                className="erp-textarea"
                value={form.learningMaterial}
                onChange={(e) => setForm({ ...form, learningMaterial: e.target.value })}
              />
            </label>
          </div>

          <div className="erp-form-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Update Course" : "Create Course"}
            </button>
            <Link className="btn" to="/courses">
              Cancel
            </Link>
          </div>
        </form>
      </section>

      <CreateDepartmentModal
        open={showCreateDepartmentModal}
        onClose={() => setShowCreateDepartmentModal(false)}
        onCreated={handleDepartmentCreated}
      />
    </div>
  );
};
