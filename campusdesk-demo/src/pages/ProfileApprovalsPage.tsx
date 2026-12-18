import React, { useMemo, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { ColumnDef } from "@tanstack/react-table";
import {
  APPROVE_PROFILE_MUTATION,
  PROFILES_FOR_REVIEW_QUERY,
  REJECT_PROFILE_MUTATION,
  REOPEN_PROFILE_MUTATION,
} from "../graphql/operations";
import { DataGrid } from "../components/DataGrid";
import { StatusChip } from "../components/StatusChip";

interface ReviewRow {
  id: number;
  profileType: "student" | "professor";
  fullName: string;
  email: string;
  code: string;
  departmentName?: string | null;
  status: string;
  rejectionReason: string;
}

export const ProfileApprovalsPage: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState<string>("");
  const { data, loading, error, refetch } = useQuery<{ profilesForReview: ReviewRow[] }>(
    PROFILES_FOR_REVIEW_QUERY,
    { variables: statusFilter ? { status: statusFilter } : {} }
  );

  const [approveProfile] = useMutation(APPROVE_PROFILE_MUTATION);
  const [rejectProfile] = useMutation(REJECT_PROFILE_MUTATION);
  const [reopenProfile] = useMutation(REOPEN_PROFILE_MUTATION);

  const [rejectTarget, setRejectTarget] = useState<ReviewRow | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const runApprove = async (row: ReviewRow) => {
    setNotice(null);
    await approveProfile({
      variables: { profileType: row.profileType, profileId: row.id, reason: "Approved by HOD" },
    });
    await refetch();
    setNotice(`Approved ${row.fullName}'s profile.`);
  };

  const runReopen = async (row: ReviewRow) => {
    setNotice(null);
    await reopenProfile({
      variables: { profileType: row.profileType, profileId: row.id, reason: "Reopened for edits" },
    });
    await refetch();
    setNotice(`Reopened ${row.fullName}'s profile for editing.`);
  };

  const runReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || !reason.trim()) return;
    setNotice(null);
    await rejectProfile({
      variables: {
        profileType: rejectTarget.profileType,
        profileId: rejectTarget.id,
        reason: reason.trim(),
      },
    });
    setRejectTarget(null);
    setReason("");
    await refetch();
    setNotice("Profile rejected and returned to user.");
  };

  const columns = useMemo<ColumnDef<ReviewRow, unknown>[]>(
    () => [
      { accessorKey: "code", header: "Code" },
      { accessorKey: "fullName", header: "Name" },
      {
        accessorKey: "profileType",
        header: "Type",
        cell: ({ getValue }) => <span style={{ textTransform: "capitalize" }}>{String(getValue())}</span>,
      },
      { accessorKey: "email", header: "Email" },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <StatusChip status={String(getValue())} />,
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        enableColumnFilter: false,
        cell: ({ row }) => (
          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
            {row.original.status !== "Approved" && (
              <button
                type="button"
                className="cd-btn cd-btn-primary cd-btn-sm"
                onClick={() => runApprove(row.original)}
              >
                Approve
              </button>
            )}
            {row.original.status !== "Rejected" && (
              <button
                type="button"
                className="cd-btn cd-btn-danger cd-btn-sm"
                onClick={() => {
                  setRejectTarget(row.original);
                  setReason("");
                }}
              >
                Reject
              </button>
            )}
            {row.original.status !== "Draft" && (
              <button
                type="button"
                className="cd-btn cd-btn-secondary cd-btn-sm"
                onClick={() => runReopen(row.original)}
              >
                Reopen
              </button>
            )}
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>Profile Approvals</h1>
          <p className="cd-page-subtitle">Review and verify faculty and student profiles</p>
        </div>
      </div>

      {notice && <div className="cd-alert cd-alert-info">{notice}</div>}

      <DataGrid
        data={data?.profilesForReview ?? []}
        columns={columns}
        loading={loading}
        error={error?.message ?? null}
        searchPlaceholder="Search profiles..."
        exportFilename="campusdesk-profile-approvals.csv"
        toolbarExtra={
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="cd-select-sm"
          >
            <option value="">All statuses</option>
            <option value="Submitted">Submitted</option>
            <option value="Draft">Draft</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        }
      />

      {rejectTarget && (
        <div className="cd-modal-backdrop" role="dialog" aria-modal="true">
          <form onSubmit={runReject} className="cd-modal-card cd-form">
            <h3 style={{ marginTop: 0 }}>Reject Profile — {rejectTarget.fullName}</h3>
            <div className="cd-field">
              <label htmlFor="reject-reason">Rejection Reason (required)</label>
              <textarea
                id="reject-reason"
                rows={3}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <button
                type="button"
                className="cd-btn cd-btn-secondary"
                onClick={() => setRejectTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className="cd-btn cd-btn-danger">
                Reject Profile
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
