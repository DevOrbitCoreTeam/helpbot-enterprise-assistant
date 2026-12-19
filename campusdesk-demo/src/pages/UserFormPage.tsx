import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  CREATE_USER_MUTATION,
  DEPARTMENTS_QUERY,
  RESET_USER_PASSWORD_MUTATION,
  UPDATE_USER_MUTATION,
  USER_QUERY,
  USERS_QUERY,
} from "../graphql/operations";

export const UserFormPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const userId = id ? Number(id) : null;
  const isEdit = Boolean(userId);

  const { data: deptData } = useQuery(DEPARTMENTS_QUERY);
  const { data: userData } = useQuery(USER_QUERY, {
    variables: { id: userId },
    skip: !isEdit,
  });

  const [createUser, { loading: creating }] = useMutation(CREATE_USER_MUTATION, {
    refetchQueries: [USERS_QUERY],
  });
  const [updateUser, { loading: updating }] = useMutation(UPDATE_USER_MUTATION, {
    refetchQueries: [USERS_QUERY],
  });
  const [resetPassword, { loading: resetting }] = useMutation(RESET_USER_PASSWORD_MUTATION);

  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [form, setForm] = useState({
    fullName: "",
    username: "",
    email: "",
    role: "student",
    departmentId: "" as string | number,
    password: "",
    program: "",
    academicYear: "Year 1 (2026-2027)",
    designation: "Assistant Professor",
  });

  const departments = deptData?.departments ?? [];

  useEffect(() => {
    if (!isEdit && departments.length > 0 && form.departmentId === "") {
      setForm((prev) => ({ ...prev, departmentId: departments[0].id }));
    }
  }, [isEdit, departments, form.departmentId]);

  useEffect(() => {
    const u = userData?.user;
    if (!u) return;
    setForm((prev) => ({
      ...prev,
      fullName: u.fullName || "",
      username: u.username || "",
      email: u.email || "",
      role: u.role || "student",
      departmentId: u.departmentId ?? "",
    }));
  }, [userData]);

  const saving = creating || updating;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const deptId = form.departmentId === "" ? null : Number(form.departmentId);
    try {
      if (isEdit && userId) {
        await updateUser({
          variables: {
            id: userId,
            input: {
              fullName: form.fullName,
              email: form.email,
              role: form.role,
              departmentId: deptId,
            },
          },
        });
      } else {
        await createUser({
          variables: {
            input: {
              fullName: form.fullName,
              username: form.username,
              email: form.email,
              role: form.role,
              departmentId: deptId,
              password: form.password,
              program: form.role === "student" ? form.program : undefined,
              academicYear: form.role === "student" ? form.academicYear : undefined,
              designation: form.role === "professor" ? form.designation : undefined,
            },
          },
        });
      }
      navigate("/users");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save user.");
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    setError("");
    setSuccessMsg("");
    try {
      await resetPassword({
        variables: { id: userId, newPassword },
      });
      setNewPassword("");
      setSuccessMsg("Password reset completed and active sessions revoked.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reset password.");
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
            <h3>{isEdit ? "Edit User Account" : "Create New User Account"}</h3>
            <p className="card-subtitle">
              All accounts are persisted in the ERP database with hashed credentials.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="erp-form-grid">
            <label className="erp-field">
              <span className="erp-field-label">Full Name *</span>
              <input
                className="erp-input"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Username *</span>
              <input
                className="erp-input"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                disabled={isEdit}
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Institutional Email *</span>
              <input
                type="email"
                className="erp-input"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Role *</span>
              <select
                className="erp-select"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                required
              >
                <option value="student">Student</option>
                <option value="professor">Professor</option>
                <option value="hod">HOD</option>
              </select>
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Department</span>
              <select
                className="erp-select"
                value={form.departmentId}
                onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
              >
                <option value="">Unassigned</option>
                {departments.map((d: { id: number; code: string; name: string }) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            </label>
            {!isEdit && (
              <label className="erp-field">
                <span className="erp-field-label">Initial Password (min 8 chars) *</span>
                <input
                  type="password"
                  className="erp-input"
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                />
              </label>
            )}
            {!isEdit && form.role === "student" && (
              <>
                <label className="erp-field">
                  <span className="erp-field-label">Academic Program</span>
                  <input
                    className="erp-input"
                    placeholder="e.g. B.Sc. Computer Science"
                    value={form.program}
                    onChange={(e) => setForm({ ...form, program: e.target.value })}
                  />
                </label>
                <label className="erp-field">
                  <span className="erp-field-label">Academic Year</span>
                  <input
                    className="erp-input"
                    placeholder="e.g. Year 1 (2026-2027)"
                    value={form.academicYear}
                    onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                  />
                </label>
              </>
            )}
            {!isEdit && form.role === "professor" && (
              <label className="erp-field">
                <span className="erp-field-label">Designation</span>
                <input
                  className="erp-input"
                  placeholder="e.g. Assistant Professor"
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                />
              </label>
            )}
          </div>

          <div className="erp-form-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Save Changes" : "Create Account"}
            </button>
            <Link className="btn" to="/users">
              Cancel
            </Link>
          </div>
        </form>
      </section>

      {isEdit && (
        <section className="card">
          <div className="card-header">
            <div>
              <h3>Reset User Password</h3>
              <p className="card-subtitle">
                Revokes existing active sessions and sets a newly hashed password.
              </p>
            </div>
          </div>
          <form className="erp-form-grid" onSubmit={handlePasswordReset}>
            <label className="erp-field">
              <span className="erp-field-label">New Password (min 8 characters) *</span>
              <input
                type="password"
                className="erp-input"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </label>
            <div className="erp-field erp-field-action-end">
              <button type="submit" className="btn btn-danger" disabled={resetting}>
                {resetting ? "Resetting..." : "Reset Password"}
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
};
