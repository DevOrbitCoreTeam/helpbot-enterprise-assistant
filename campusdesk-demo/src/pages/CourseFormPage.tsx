import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { useAuth } from "../context/AuthContext";
import {
  COURSE_DETAIL_QUERY,
  CREATE_COURSE_MUTATION,
  DEPARTMENTS_QUERY,
  UPDATE_COURSE_MUTATION,
  USERS_QUERY,
} from "../graphql/operations";

export const CourseFormPage: React.FC = () => {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();

  const { data: deptData } = useQuery(DEPARTMENTS_QUERY);
  const { data: profData } = useQuery(USERS_QUERY, {
    variables: { role: "professor" },
    skip: user?.role !== "hod",
  });
  const { data: courseData } = useQuery(COURSE_DETAIL_QUERY, {
    variables: { id: Number(id) },
    skip: !isEdit,
  });

  const [createCourse, { loading: creating }] = useMutation(CREATE_COURSE_MUTATION);
  const [updateCourse, { loading: updating }] = useMutation(UPDATE_COURSE_MUTATION);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    code: "",
    name: "",
    description: "",
    departmentId: "",
    professorId: "",
    academicYear: "2026-2027",
    duration: "14 Weeks",
    learningMaterial: "",
    status: "Published" as "Draft" | "Published" | "Archived",
  });

  useEffect(() => {
    const c = courseData?.course;
    if (!c) return;
    setForm({
      code: c.code,
      name: c.name,
      description: c.description || "",
      departmentId: c.departmentId ? String(c.departmentId) : "",
      professorId: c.professorId ? String(c.professorId) : "",
      academicYear: c.academicYear || "",
      duration: c.duration || "",
      learningMaterial: c.learningMaterial || "",
      status: c.status,
    });
  }, [courseData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (isEdit) {
        await updateCourse({
          variables: {
            id: Number(id),
            input: {
              name: form.name,
              description: form.description,
              departmentId: form.departmentId ? Number(form.departmentId) : null,
              professorId: form.professorId ? Number(form.professorId) : undefined,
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
              departmentId: form.departmentId ? Number(form.departmentId) : null,
              professorId: form.professorId ? Number(form.professorId) : undefined,
              academicYear: form.academicYear,
              duration: form.duration,
              learningMaterial: form.learningMaterial,
              status: form.status,
            },
          },
        });
      }
      navigate("/courses");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save course.");
    }
  };

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>{isEdit ? "Edit Course" : "Create Course"}</h1>
          <p className="cd-page-subtitle">Course syllabus, faculty assignment, and publication status</p>
        </div>
        <button
          type="button"
          className="cd-btn cd-btn-secondary"
          onClick={() => navigate("/courses")}
        >
          Back to Courses
        </button>
      </div>

      {error && <div className="cd-alert cd-alert-danger">{error}</div>}

      <form onSubmit={handleSubmit} className="cd-card cd-form">
        <div className="cd-form-grid">
          <div className="cd-field">
            <label htmlFor="c-code">Course Code</label>
            <input
              id="c-code"
              required
              disabled={isEdit}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              placeholder="e.g. CS301"
            />
          </div>
          <div className="cd-field">
            <label htmlFor="c-name">Course Name</label>
            <input
              id="c-name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="c-year">Academic Year</label>
            <input
              id="c-year"
              value={form.academicYear}
              onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="c-duration">Duration</label>
            <input
              id="c-duration"
              value={form.duration}
              onChange={(e) => setForm({ ...form, duration: e.target.value })}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="c-dept">Department</label>
            <select
              id="c-dept"
              value={form.departmentId}
              onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
            >
              <option value="">Select department</option>
              {(deptData?.departments ?? []).map((d: { id: number; code: string; name: string }) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          </div>
          {user?.role === "hod" && (
            <div className="cd-field">
              <label htmlFor="c-prof">Assigned Professor</label>
              <select
                id="c-prof"
                value={form.professorId}
                onChange={(e) => setForm({ ...form, professorId: e.target.value })}
              >
                <option value="">Select professor</option>
                {(profData?.users ?? []).map((p: { id: number; fullName: string }) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="cd-field">
            <label htmlFor="c-status">Status</label>
            <select
              id="c-status"
              value={form.status}
              onChange={(e) =>
                setForm({
                  ...form,
                  status: e.target.value as "Draft" | "Published" | "Archived",
                })
              }
            >
              <option value="Draft">Draft</option>
              <option value="Published">Published</option>
              <option value="Archived">Archived</option>
            </select>
          </div>
        </div>

        <div className="cd-field">
          <label htmlFor="c-desc">Description</label>
          <textarea
            id="c-desc"
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>

        <div className="cd-field">
          <label htmlFor="c-mat">Learning Material / Syllabus</label>
          <textarea
            id="c-mat"
            rows={4}
            value={form.learningMaterial}
            onChange={(e) => setForm({ ...form, learningMaterial: e.target.value })}
          />
        </div>

        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button
            type="submit"
            className="cd-btn cd-btn-primary"
            disabled={creating || updating}
          >
            {creating || updating ? "Saving..." : isEdit ? "Update Course" : "Create Course"}
          </button>
          <button
            type="button"
            className="cd-btn cd-btn-secondary"
            onClick={() => navigate("/courses")}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};
