import { useFeedbackToast } from "../context/ToastContext";
import React, { useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import {
  APPROVE_PROFILE_MUTATION,
  NOTIFICATIONS_QUERY,
  PROFILES_FOR_REVIEW_QUERY,
  REJECT_PROFILE_MUTATION,
  REOPEN_PROFILE_MUTATION,
} from "../graphql/operations";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { TableSkeleton } from "../components/Skeletons";

interface ProfileReviewRow {
  id: number;
  profileType: "student" | "professor";
  fullName: string;
  email: string;
  departmentName?: string | null;
  code: string;
  program?: string | null;
  designation?: string | null;
  status: string;
}

function badgeClass(st: string): string {
  if (st === "Approved") return "erp-badge-success";
  if (st === "Submitted") return "erp-badge-warning";
  if (st === "Rejected") return "erp-badge-danger";
  return "erp-badge-neutral";
}

export const ProfileApprovalsPage: React.FC = () => {
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error });
  const [activeDialog, setActiveDialog] = useState<{
    action: "reject" | "reopen";
    profile: ProfileReviewRow;
  } | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [reasonValidation, setReasonValidation] = useState("");
  const [dialogError, setDialogError] = useState("");

  const { data, loading, error: queryError, refetch } = useQuery<{
    profilesForReview: ProfileReviewRow[];
  }>(PROFILES_FOR_REVIEW_QUERY, {
    variables: {
      profileType: typeFilter || undefined,
      status: statusFilter || undefined,
    },
  });

  const [approveProfileMutation] = useMutation(APPROVE_PROFILE_MUTATION, {
    refetchQueries: [NOTIFICATIONS_QUERY],
  });
  const [rejectProfileMutation, { loading: rejecting }] = useMutation(REJECT_PROFILE_MUTATION, {
    refetchQueries: [NOTIFICATIONS_QUERY],
  });
  const [reopenProfileMutation, { loading: reopening }] = useMutation(REOPEN_PROFILE_MUTATION, {
    refetchQueries: [NOTIFICATIONS_QUERY],
  });

  const dialogBusy = rejecting || reopening;
  const profiles = data?.profilesForReview ?? [];

  const handleApprove = async (p: ProfileReviewRow) => {
    setError("");
    setSuccessMsg("");
    try {
      await approveProfileMutation({
        variables: { profileType: p.profileType, profileId: p.id, reason: "Approved by HOD" },
      });
      setSuccessMsg(`Approved profile for ${p.fullName}.`);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed.");
    }
  };

  const handleConfirmDialog = async () => {
    if (!activeDialog || dialogBusy) return;
    const reason = rejectionReason.trim();
    if (activeDialog.action === "reject" && !reason) {
      setReasonValidation("Enter a rejection reason before continuing.");
      return;
    }
    setDialogError("");
    setError("");
    setSuccessMsg("");
    try {
      if (activeDialog.action === "reject") {
        await rejectProfileMutation({
          variables: {
            profileType: activeDialog.profile.profileType,
            profileId: activeDialog.profile.id,
            reason,
          },
        });
        setSuccessMsg(
          `Rejected profile for ${activeDialog.profile.fullName} and unlocked it for revision.`
        );
      } else {
        await reopenProfileMutation({
          variables: {
            profileType: activeDialog.profile.profileType,
            profileId: activeDialog.profile.id,
            reason: "Reopened by HOD for updates",
          },
        });
        setSuccessMsg(`Reopened profile for ${activeDialog.profile.fullName}.`);
      }
      setActiveDialog(null);
      setRejectionReason("");
      setReasonValidation("");
      await refetch();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : activeDialog.action === "reject"
            ? "Rejection failed."
            : "Reopen failed.";
      setError(msg);
      setDialogError(msg);
    }
  };

  const dialogDescription = !activeDialog
    ? ""
    : activeDialog.action === "reject"
      ? `Reject the submitted profile for ${activeDialog.profile.fullName}. Provide a reason that will be shared with the profile owner.`
      : `Reopen ${activeDialog.profile.fullName}'s profile? It will return to Draft and become editable.`;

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
            <h3>Student &amp; Professor Profile Approvals</h3>
            <p className="card-subtitle">
              Review submitted profiles, approve, reject with feedback, or reopen locked records.
            </p>
          </div>
          <div className="toolbar">
            <select
              className="erp-select erp-select-filter"
              aria-label="Filter by profile type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
            >
              <option value="">All Types</option>
              <option value="student">Students</option>
              <option value="professor">Professors</option>
            </select>
            <select
              className="erp-select erp-select-filter"
              aria-label="Filter by approval status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="Submitted">Submitted</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="Draft">Draft</option>
            </select>
          </div>
        </div>

        {loading ? (
          <TableSkeleton
            ariaLabel="Loading profiles"
            rows={5}
            columns={[
              { label: "Type", kind: "text", width: "74px" },
              { label: "ID Code", kind: "pill" },
              { label: "Name & Email", kind: "two-line" },
              { label: "Department / Details", kind: "two-line" },
              { label: "Status", kind: "badge" },
              { label: "Workflow Actions", kind: "actions", className: "col-action", actionCount: 3 },
            ]}
          />
        ) : profiles.length === 0 ? (
          <div className="empty-state">No profiles match the selected filters.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>ID Code</th>
                  <th>Name &amp; Email</th>
                  <th>Department / Details</th>
                  <th>Status</th>
                  <th className="col-action">Workflow Actions</th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((p) => (
                  <tr key={`${p.profileType}-${p.id}`}>
                    <td className="capitalize">{p.profileType}</td>
                    <td>
                      <span className="erp-code-pill">{p.code}</span>
                    </td>
                    <td>
                      <div className="cell-primary">{p.fullName}</div>
                      <div className="muted text-xs">{p.email}</div>
                    </td>
                    <td>
                      <div>{p.departmentName || "—"}</div>
                      <div className="muted text-xs">
                        {p.profileType === "student"
                          ? p.program || "No program"
                          : p.designation || "No designation"}
                      </div>
                    </td>
                    <td>
                      <span className={`erp-badge ${badgeClass(p.status)}`}>{p.status}</span>
                    </td>
                    <td className="col-action">
                      <div className="toolbar toolbar-end">
                        {p.status === "Submitted" && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => handleApprove(p)}
                          >
                            Approve
                          </button>
                        )}
                        {p.status === "Submitted" && (
                          <button
                            type="button"
                            className="btn btn-sm btn-subtle-danger"
                            onClick={() => {
                              setActiveDialog({ action: "reject", profile: p });
                              setRejectionReason("");
                              setReasonValidation("");
                              setDialogError("");
                            }}
                          >
                            Reject
                          </button>
                        )}
                        {(p.status === "Approved" || p.status === "Submitted") && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setActiveDialog({ action: "reopen", profile: p });
                              setRejectionReason("");
                              setReasonValidation("");
                              setDialogError("");
                            }}
                          >
                            Reopen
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
        open={Boolean(activeDialog)}
        title={activeDialog?.action === "reject" ? "Reject profile?" : "Reopen profile?"}
        description={dialogDescription}
        confirmLabel={activeDialog?.action === "reject" ? "Reject" : "Reopen"}
        busy={dialogBusy}
        errorMessage={dialogError}
        danger={activeDialog?.action === "reject"}
        onConfirm={handleConfirmDialog}
        onCancel={() => {
          if (!dialogBusy) {
            setActiveDialog(null);
            setRejectionReason("");
            setReasonValidation("");
            setDialogError("");
          }
        }}
      >
        {activeDialog?.action === "reject" && (
          <div className="erp-field">
            <label htmlFor="profile-rejection-reason" className="erp-field-label">
              Rejection reason
            </label>
            <input
              id="profile-rejection-reason"
              type="text"
              className="erp-input"
              autoComplete="off"
              value={rejectionReason}
              aria-invalid={Boolean(reasonValidation)}
              aria-describedby={reasonValidation ? "profile-rejection-reason-error" : undefined}
              onChange={(e) => {
                setRejectionReason(e.target.value);
                setReasonValidation("");
              }}
            />
            {reasonValidation && (
              <p
                id="profile-rejection-reason-error"
                className="confirm-dialog-validation"
                role="alert"
              >
                {reasonValidation}
              </p>
            )}
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
};
