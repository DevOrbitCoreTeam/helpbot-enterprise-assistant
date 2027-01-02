import { useFeedbackToast } from "../context/ToastContext";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  DELETE_USER_MUTATION,
  UPDATE_USER_MUTATION,
  USER_TYPES_QUERY,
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
  userTypeId?: number | null;
  userTypeCode?: string;
  userTypeName?: string;
  isSuperAdmin?: boolean;
  fullName: string;
  departmentName?: string | null;
  memberCode?: string | null;
  profileStatus?: string | null;
  isActive: boolean;
}

interface UserTypeOption {
  id: number;
  code: string;
  name: string;
}

function profileBadge(st?: string | null): string {
  if (st === "Approved") return "erp-badge-success";
  if (st === "Submitted") return "erp-badge-warning";
  if (st === "Rejected") return "erp-badge-danger";
  return "erp-badge-neutral";
}

export const UsersPage: React.FC = () => {
  const { user: currentUser, hasPermission, isSuperAdmin } = useAuth();
  const [search, setSearch] = useState("");
  const [userTypeFilter, setUserTypeFilter] = useState("");
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error });
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null);
  const [dialogError, setDialogError] = useState("");

  const canCreate = hasPermission("users.create");
  const canEdit = hasPermission("users.edit");
  const canActivate = hasPermission("users.activate");
  const canDelete = hasPermission("users.delete");

  const { data: typesData } = useQuery<{ userTypes: UserTypeOption[] }>(USER_TYPES_QUERY);

  const { data, loading, error: queryError, refetch } = useQuery<{ users: UserRow[] }>(
    USERS_QUERY,
    {
      variables: {
        userTypeId: userTypeFilter ? Number(userTypeFilter) : undefined,
        search: search.trim() || undefined,
      },
    }
  );

  const [updateUser] = useMutation(UPDATE_USER_MUTATION);
  const [deleteUserMutation, { loading: dialogBusy }] = useMutation(DELETE_USER_MUTATION);

  const users = data?.users ?? [];
  const userTypes = typesData?.userTypes ?? [];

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
              Manage student, professor, administrative, and custom user type accounts.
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
              aria-label="Filter users by user type"
              value={userTypeFilter}
              onChange={(e) => setUserTypeFilter(e.target.value)}
            >
              <option value="">All User Types</option>
              {userTypes.map((ut) => (
                <option key={ut.id} value={ut.id}>
                  {ut.name}
                </option>
              ))}
            </select>
            {canCreate && (
              <Link className="btn btn-primary" to="/users/new">
                Add User
              </Link>
            )}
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
              { label: "User Type", kind: "text", width: "96px" },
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
                  <th>User Type</th>
                  <th>Department</th>
                  <th>Profile</th>
                  <th>Account</th>
                  <th className="col-action">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const protectedTarget = Boolean(u.isSuperAdmin && !isSuperAdmin);
                  return (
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
                      <td>{u.userTypeName || u.role}</td>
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
                          {canEdit && !protectedTarget && (
                            <Link className="btn btn-sm" to={`/users/${u.id}/edit`}>
                              Edit
                            </Link>
                          )}
                          {canActivate && u.id !== currentUser?.id && !protectedTarget && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => handleToggleActive(u)}
                            >
                              {u.isActive ? "Deactivate" : "Activate"}
                            </button>
                          )}
                          {canDelete && u.id !== currentUser?.id && !protectedTarget && (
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
                  );
                })}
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
