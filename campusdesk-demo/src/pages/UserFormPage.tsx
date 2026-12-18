import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  CREATE_USER_MUTATION,
  DEPARTMENTS_QUERY,
  UPDATE_USER_MUTATION,
  USER_QUERY,
} from "../graphql/operations";

export const UserFormPage: React.FC = () => {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const { data: deptData } = useQuery(DEPARTMENTS_QUERY);
  const { data: userData } = useQuery(USER_QUERY, {
    variables: { id: Number(id) },
    skip: !isEdit,
  });

  const [createUser, { loading: creating }] = useMutation(CREATE_USER_MUTATION);
  const [updateUser, { loading: updating }] = useMutation(UPDATE_USER_MUTATION);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    username: "",
    email: "",
    password: "",
    role: "student" as "hod" | "professor" | "student",
    fullName: "",
    departmentId: "",
    isActive: true,
    program: "B.Sc. Computer Science",
    academicYear: "2026-2027",
    designation: "Assistant Professor",
  });

  useEffect(() => {
    const u = userData?.user;
    if (!u) return;
    setForm((prev) => ({
      ...prev,
      username: u.username,
      email: u.email,
      role: u.role,
      fullName: u.fullName,
      departmentId: u.departmentId ? String(u.departmentId) : "",
      isActive: u.isActive,
    }));
  }, [userData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (isEdit) {
        await updateUser({
          variables: {
            id: Number(id),
            input: {
              email: form.email,
              fullName: form.fullName,
              role: form.role,
              departmentId: form.departmentId ? Number(form.departmentId) : null,
              isActive: form.isActive,
            },
          },
        });
      } else {
        await createUser({
          variables: {
            input: {
              username: form.username,
              email: form.email,
              password: form.password,
              role: form.role,
              fullName: form.fullName,
              departmentId: form.departmentId ? Number(form.departmentId) : null,
              isActive: form.isActive,
              program: form.role === "student" ? form.program : undefined,
              academicYear: form.role === "student" ? form.academicYear : undefined,
              designation: form.role === "professor" ? form.designation : undefined,
            },
          },
        });
      }
      navigate("/users");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save user.");
    }
  };

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>{isEdit ? "Edit User" : "Create User"}</h1>
          <p className="cd-page-subtitle">Persisted directly in MySQL via GraphQL</p>
        </div>
        <button
          type="button"
          className="cd-btn cd-btn-secondary"
          onClick={() => navigate("/users")}
        >
          Back to Users
        </button>
      </div>

      {error && <div className="cd-alert cd-alert-danger">{error}</div>}

      <form onSubmit={handleSubmit} className="cd-card cd-form">
        <div className="cd-form-grid">
          <div className="cd-field">
            <label htmlFor="u-fullname">Full Name</label>
            <input
              id="u-fullname"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="u-username">Username</label>
            <input
              id="u-username"
              required
              disabled={isEdit}
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="u-email">Email</label>
            <input
              id="u-email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          {!isEdit && (
            <div className="cd-field">
              <label htmlFor="u-password">Initial Password (min 8 chars)</label>
              <input
                id="u-password"
                type="password"
                minLength={8}
                required
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
          )}
          <div className="cd-field">
            <label htmlFor="u-role">Role</label>
            <select
              id="u-role"
              value={form.role}
              onChange={(e) =>
                setForm({
                  ...form,
                  role: e.target.value as "hod" | "professor" | "student",
                })
              }
            >
              <option value="student">Student</option>
              <option value="professor">Professor</option>
              <option value="hod">HOD / Admin</option>
            </select>
          </div>
          <div className="cd-field">
            <label htmlFor="u-dept">Department</label>
            <select
              id="u-dept"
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
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
          />
          <span>Account Active</span>
        </label>

        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button
            type="submit"
            className="cd-btn cd-btn-primary"
            disabled={creating || updating}
          >
            {creating || updating ? "Saving..." : isEdit ? "Update User" : "Create User"}
          </button>
          <button
            type="button"
            className="cd-btn cd-btn-secondary"
            onClick={() => navigate("/users")}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};
