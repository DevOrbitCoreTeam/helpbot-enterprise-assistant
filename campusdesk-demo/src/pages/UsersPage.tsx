import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  DELETE_USER_MUTATION,
  UPDATE_USER_MUTATION,
  USERS_QUERY,
} from "../graphql/operations";
import { useAuth } from "../context/AuthContext";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { TableSkeleton } from "../components/Skeletons";

interface UserRow {
  id: number;
  username: string;
  email: string;
  role: string;
  fullName: string;
  departmentName?: string | null;
  memberCode?: string | null;
  profileStatus?: string | null;
  isActive: boolean;
}

function profileBadge(st?: string | null): string {
  if (st === "Approved") return "erp-badge-success";
  if (st === "Submitted") return "erp-badge-warning";
  if (st === "Rejected") return "erp-badge-danger";
  return "erp-badge-neutral";
}

export const UsersPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null);
  const [dialogError, setDialogError] = useState("");

  const { data, loading, error: queryError, refetch } = useQuery<{ users: UserRow[] }>(
    USERS_QUERY,
    {
      variables: {
        role: roleFilter || undefined,
        search: search.trim() || undefined,
      },
    }
  );

  const [updateUser] = useMutation(UPDATE_USER_MUTATION);
  const [deleteUserMutation, { loading: dialogBusy }] = useMutation(DELETE_USER_MUTATION);

  const users = data?.users ?? [];

  const handleToggleActive = async (u: UserRow) => {
    setError("");
    setSuccessMsg("");
    try {
      await updateUser({
        variables: { id: u.id, input: { isActive: !u.isActive } },
      });
      setSuccessMsg(`Account "${u.username}" is now ${!u.isActive ? "Active" : "Inactive"}.`);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update account status.");
    }
  };

  const handleDeleteUser = async () => {
    if (!selectedUser || dialogBusy) return;
    setDialogError("");
    setError("");
    setSuccessMsg("");
    try {
      await deleteUserMutation({ variables: { id: selectedUser.id } });
      setSuccessMsg(`Deleted account "${selectedUser.username}".`);
      setSelectedUser(null);
      await refetch();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not delete account.";
      setError(msg);
      setDialogError(msg);
    }
  };

  return (
    <div>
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
            <h3>User Accounts Directory</h3>
            <p className="card-subtitle">
              Manage student, professor, and administrative accounts.
            </p>
          </div>
          <div className="toolbar">
            <input
              type="search"
              className="erp-input erp-input-search"
              aria-label="Search users by name, email, or username"
              placeholder="Search name, email, username..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="erp-select erp-select-filter"
              aria-label="Filter users by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">All Roles</option>
              <option value="student">Students</option>
              <option value="professor">Professors</option>
              <option value="hod">HOD</option>
            </select>
            <Link className="btn btn-primary" to="/users/new">
              Add User
            </Link>
          </div>
        </div>

        {loading ? (
          <TableSkeleton
            ariaLabel="Loading user accounts"
            rows={6}
            columns={[
              { label: "Code", kind: "pill" },
              { label: "Full Name", kind: "text" },
              { label: "Username / Email", kind: "two-line" },
              { label: "Role", kind: "text", width: "74px" },
              { label: "Department", kind: "text" },
              { label: "Profile", kind: "badge" },
              { label: "Account", kind: "badge", width: "74px" },
              { label: "Actions", kind: "actions", className: "col-action", actionCount: 3 },
            ]}
          />
        ) : users.length === 0 ? (
          <div className="empty-state">No user accounts match your filter.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Full Name</th>
                  <th>Username / Email</th>
                  <th>Role</th>
                  <th>Department</th>
                  <th>Profile</th>
                  <th>Account</th>
                  <th className="col-action">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      {u.memberCode ? (
                        <span className="erp-code-pill">{u.memberCode}</span>
                      ) : (
                        <span>—</span>
                      )}
                    </td>
                    <td className="cell-primary">{u.fullName}</td>
                    <td>
                      <div>
                        <code>{u.username}</code>
                      </div>
                      <div className="muted text-xs">{u.email}</div>
                    </td>
                    <td className="capitalize">{u.role}</td>
                    <td>{u.departmentName || "—"}</td>
                    <td>
                      <span className={`erp-badge ${profileBadge(u.profileStatus)}`}>
                        {u.profileStatus || "—"}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`erp-badge ${
                          u.isActive ? "erp-badge-success" : "erp-badge-danger"
                        }`}
                      >
                        {u.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="col-action">
                      <div className="toolbar toolbar-end">
                        <Link className="btn btn-sm" to={`/users/${u.id}/edit`}>
                          Edit
                        </Link>
                        {u.id !== currentUser?.id && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => handleToggleActive(u)}
                          >
                            {u.isActive ? "Deactivate" : "Activate"}
                          </button>
                        )}
                        {u.id !== currentUser?.id && (
                          <button
                            type="button"
                            className="btn btn-sm btn-subtle-danger"
                            onClick={() => {
                              setSelectedUser(u);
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
        open={Boolean(selectedUser)}
        title="Delete user account?"
        description={
          selectedUser
            ? `Delete ${selectedUser.fullName} (${selectedUser.username})? This action is destructive.`
            : ""
        }
        confirmLabel="Delete"
        busy={dialogBusy}
        errorMessage={dialogError}
        danger
        onConfirm={handleDeleteUser}
        onCancel={() => {
          if (!dialogBusy) {
            setSelectedUser(null);
            setDialogError("");
          }
        }}
      />
    </div>
  );
};
