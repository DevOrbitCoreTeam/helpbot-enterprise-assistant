import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { ColumnDef } from "@tanstack/react-table";
import {
  DELETE_USER_MUTATION,
  RESET_USER_PASSWORD_MUTATION,
  USERS_QUERY,
} from "../graphql/operations";
import { DataGrid } from "../components/DataGrid";
import { StatusChip } from "../components/StatusChip";
import { ConfirmDialog } from "../components/ConfirmDialog";

interface UserRow {
  id: number;
  username: string;
  email: string;
  role: string;
  fullName: string;
  departmentName?: string | null;
  isActive: boolean;
  memberCode: string;
  profileStatus: string;
}

export const UsersPage: React.FC = () => {
  const navigate = useNavigate();
  const [roleFilter, setRoleFilter] = useState<string>("");
  const { data, loading, error, refetch } = useQuery<{ users: UserRow[] }>(USERS_QUERY, {
    variables: roleFilter ? { role: roleFilter } : {},
  });
  const [deleteUser] = useMutation(DELETE_USER_MUTATION);
  const [resetPassword] = useMutation(RESET_USER_PASSWORD_MUTATION);

  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setNotice(null);
    try {
      await deleteUser({ variables: { id: deleteTarget.id } });
      setDeleteTarget(null);
      await refetch();
      setNotice(`Deleted user ${deleteTarget.fullName}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to delete user.");
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || newPassword.length < 8) return;
    setNotice(null);
    try {
      await resetPassword({ variables: { id: resetTarget.id, newPassword } });
      setResetTarget(null);
      setNewPassword("");
      setNotice(`Password reset for ${resetTarget.username}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to reset password.");
    }
  };

  const columns = useMemo<ColumnDef<UserRow, unknown>[]>(
    () => [
      { accessorKey: "memberCode", header: "Code" },
      { accessorKey: "fullName", header: "Full Name" },
      { accessorKey: "username", header: "Username" },
      { accessorKey: "email", header: "Email" },
      {
        accessorKey: "role",
        header: "Role",
        cell: ({ getValue }) => <span style={{ textTransform: "capitalize" }}>{String(getValue())}</span>,
      },
      {
        accessorKey: "profileStatus",
        header: "Profile",
        cell: ({ getValue }) => <StatusChip status={String(getValue())} />,
      },
      {
        accessorKey: "isActive",
        header: "Account",
        cell: ({ getValue }) => (
          <StatusChip status={getValue() ? "Active" : "Inactive"} />
        ),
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
              onClick={() => navigate(`/users/${row.original.id}/edit`)}
            >
              Edit
            </button>
            <button
              type="button"
              className="cd-btn cd-btn-secondary cd-btn-sm"
              onClick={() => {
                setResetTarget(row.original);
                setNewPassword("");
              }}
            >
              Reset PW
            </button>
            <button
              type="button"
              className="cd-btn cd-btn-danger cd-btn-sm"
              onClick={() => setDeleteTarget(row.original)}
            >
              Delete
            </button>
          </div>
        ),
      },
    ],
    [navigate]
  );

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>User Management</h1>
          <p className="cd-page-subtitle">Manage HOD, faculty, and student accounts</p>
        </div>
        <button
          type="button"
          className="cd-btn cd-btn-primary"
          onClick={() => navigate("/users/new")}
        >
          + New User
        </button>
      </div>

      {notice && <div className="cd-alert cd-alert-info">{notice}</div>}

      <DataGrid
        data={data?.users ?? []}
        columns={columns}
        loading={loading}
        error={error?.message ?? null}
        searchPlaceholder="Search users by name, email, or code..."
        exportFilename="campusdesk-users.csv"
        toolbarExtra={
          <select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="cd-select-sm"
          >
            <option value="">All roles</option>
            <option value="hod">HOD</option>
            <option value="professor">Professor</option>
            <option value="student">Student</option>
          </select>
        }
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete User Account"
        message={`Are you sure you want to delete ${deleteTarget?.fullName} (${deleteTarget?.username})?`}
        confirmLabel="Delete User"
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {resetTarget && (
        <div className="cd-modal-backdrop" role="dialog" aria-modal="true">
          <form onSubmit={handleResetPassword} className="cd-modal-card cd-form">
            <h3 style={{ marginTop: 0 }}>Reset Password — {resetTarget.username}</h3>
            <div className="cd-field">
              <label htmlFor="reset-pw-input">New Password (min 8 chars)</label>
              <input
                id="reset-pw-input"
                type="password"
                minLength={8}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <button
                type="button"
                className="cd-btn cd-btn-secondary"
                onClick={() => setResetTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className="cd-btn cd-btn-primary">
                Reset Password
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
