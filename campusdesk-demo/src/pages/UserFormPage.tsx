import { useFeedbackToast, useToast } from "../context/ToastContext";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  CreateDepartmentModal,
  type CreatedDepartment,
} from "../components/CreateDepartmentModal";
import {
  CreateUserTypeModal,
  type CreatedUserType,
} from "../components/CreateUserTypeModal";
import { useAuth } from "../context/AuthContext";
import {
  CREATE_USER_MUTATION,
  DEPARTMENTS_QUERY,
  RESET_USER_PASSWORD_MUTATION,
  UPDATE_USER_MUTATION,
  USER_QUERY,
  USER_TYPES_QUERY,
  USERS_QUERY,
} from "../graphql/operations";

const CREATE_NEW_TYPE_SENTINEL = "__create_new_user_type__";
const CREATE_NEW_DEPARTMENT_SENTINEL = "__create_new_department__";

interface UserTypeOption {
  id: number;
  code: string;
  name: string;
  description: string;
  baseRole: string;
  isSystem: boolean;
  isSuperAdmin: boolean;
}

export const UserFormPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPermission, isSuperAdmin } = useAuth();
  const userId = id ? Number(id) : null;
  const isEdit = Boolean(userId);

  const canManageTypes = isSuperAdmin && hasPermission("users.manage_types");
  const canResetPassword = hasPermission("users.reset_password");

  const { data: deptData, refetch: refetchDepartments } = useQuery(DEPARTMENTS_QUERY);
  const { data: typesData, refetch: refetchUserTypes } = useQuery<{
    userTypes: UserTypeOption[];
  }>(USER_TYPES_QUERY);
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

  const toast = useToast();
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error });
  const [newPassword, setNewPassword] = useState("");
  const [showCreateTypeModal, setShowCreateTypeModal] = useState(false);
  const [showCreateDepartmentModal, setShowCreateDepartmentModal] = useState(false);

  const [form, setForm] = useState({
    fullName: "",
    username: "",
    email: "",
    userTypeId: "" as string | number,
    departmentId: "" as string | number,
    password: "",
    program: "",
    academicYear: "Year 1 (2026-2027)",
    designation: "Assistant Professor",
  });

  const departments = deptData?.departments ?? [];
  const allUserTypes = typesData?.userTypes ?? [];

  // Only Super Admin can assign the Super Admin user type
  const selectableUserTypes = useMemo(
    () => allUserTypes.filter((ut) => (ut.isSuperAdmin ? isSuperAdmin : true)),
    [allUserTypes, isSuperAdmin]
  );

  const selectedUserType = useMemo(
    () =>
      selectableUserTypes.find((ut) => String(ut.id) === String(form.userTypeId)) ?? null,
    [selectableUserTypes, form.userTypeId]
  );

  useEffect(() => {
    if (!isEdit && departments.length > 0 && form.departmentId === "") {
      setForm((prev) => ({ ...prev, departmentId: departments[0].id }));
    }
  }, [isEdit, departments, form.departmentId]);

  useEffect(() => {
    if (!isEdit && selectableUserTypes.length > 0 && form.userTypeId === "") {
      const studentType = selectableUserTypes.find((ut) => ut.code === "student");
      setForm((prev) => ({
        ...prev,
        userTypeId: studentType?.id ?? selectableUserTypes[0].id,
      }));
    }
  }, [isEdit, selectableUserTypes, form.userTypeId]);

  useEffect(() => {
    const u = userData?.user;
    if (!u) return;
    setForm((prev) => ({
      ...prev,
      fullName: u.fullName || "",
      username: u.username || "",
      email: u.email || "",
      userTypeId: u.userTypeId ?? "",
      departmentId: u.departmentId ?? "",
    }));
  }, [userData]);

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

  const handleUserTypeChange = (value: string) => {
    if (value === CREATE_NEW_TYPE_SENTINEL) {
      setShowCreateTypeModal(true);
      return;
    }
    setForm((prev) => ({ ...prev, userTypeId: value ? Number(value) : "" }));
  };

  const handleUserTypeCreated = async (created: CreatedUserType) => {
    setShowCreateTypeModal(false);
    setSuccessMsg(
      `Custom user type "${created.name}" created. Configure its permissions in Access Control.`
    );
    await refetchUserTypes();
    setForm((prev) => ({ ...prev, userTypeId: created.id }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const deptId = form.departmentId === "" ? null : Number(form.departmentId);
    const utId = form.userTypeId === "" ? null : Number(form.userTypeId);
    if (!utId) {
      setError("Please select a User Type.");
      return;
    }
    const baseRole = selectedUserType?.baseRole;

    try {
      if (isEdit && userId) {
        await updateUser({
          variables: {
            id: userId,
            input: {
              fullName: form.fullName,
              email: form.email,
              userTypeId: utId,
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
              userTypeId: utId,
              departmentId: deptId,
              password: form.password,
              program: baseRole === "student" ? form.program : undefined,
              academicYear: baseRole === "student" ? form.academicYear : undefined,
              designation: baseRole === "professor" ? form.designation : undefined,
            },
          },
        });
      }
      toast.success(isEdit ? "User updated successfully." : "User created successfully.");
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
              All accounts are persisted in the ERP database with hashed credentials and
              user-type-driven permissions.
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
              <span className="erp-field-label">User Type *</span>
              <select
                className="erp-select"
                aria-label="User Type"
                value={form.userTypeId}
                onChange={(e) => handleUserTypeChange(e.target.value)}
                required
              >
                {canManageTypes && (
                  <option value={CREATE_NEW_TYPE_SENTINEL}>+ Create New User Type</option>
                )}
                {selectableUserTypes.map((ut) => (
                  <option key={ut.id} value={ut.id}>
                    {ut.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Department</span>
              <select
                className="erp-select"
                aria-label="Department"
                value={form.departmentId}
                onChange={(e) => handleDepartmentChange(e.target.value)}
              >
                <option value="">Unassigned</option>
                {isSuperAdmin && (
                  <option value={CREATE_NEW_DEPARTMENT_SENTINEL}>+ Add New Department</option>
                )}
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
            {!isEdit && selectedUserType?.baseRole === "student" && (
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
            {!isEdit && selectedUserType?.baseRole === "professor" && (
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

      {isEdit && canResetPassword && (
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

      <CreateUserTypeModal
        open={showCreateTypeModal}
        onClose={() => setShowCreateTypeModal(false)}
        onCreated={handleUserTypeCreated}
      />

      <CreateDepartmentModal
        open={showCreateDepartmentModal}
        onClose={() => setShowCreateDepartmentModal(false)}
        onCreated={handleDepartmentCreated}
      />
    </div>
  );
};
