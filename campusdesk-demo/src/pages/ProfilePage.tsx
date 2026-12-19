import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  MY_PROFILE_QUERY,
  NOTIFICATIONS_QUERY,
  SUBMIT_MY_PROFILE_MUTATION,
} from "../graphql/operations";
import { ConfirmDialog } from "../components/ConfirmDialog";

function statusClass(st: string): string {
  if (st === "Approved") return "erp-badge-success";
  if (st === "Submitted") return "erp-badge-warning";
  if (st === "Rejected") return "erp-badge-danger";
  return "erp-badge-neutral";
}

export const ProfilePage: React.FC = () => {
  const { data, loading, error: queryError, refetch } = useQuery(MY_PROFILE_QUERY);
  const [submitProfile, { loading: submitting }] = useMutation(SUBMIT_MY_PROFILE_MUTATION, {
    refetchQueries: [MY_PROFILE_QUERY, NOTIFICATIONS_QUERY],
  });
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [dialogError, setDialogError] = useState("");

  const profile = data?.myProfile;

  const handleSubmitToOffice = async () => {
    if (submitting) return;
    setDialogError("");
    setError("");
    setSuccessMsg("");
    try {
      await submitProfile();
      await refetch();
      setSuccessMsg("Profile submitted to the HOD office and locked for verification.");
      setSubmitDialogOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to submit profile.";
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
      {loading && (
        <div className="loading-state" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span>Loading profile...</span>
        </div>
      )}

      {!loading && profile && (
        <>
          {profile.status === "Rejected" && (
            <div className="notice-box danger" role="alert">
              <strong>Profile Returned for Revision:</strong>{" "}
              {profile.rejectionReason ||
                "Please review your details and resubmit to the office."}
            </div>
          )}
          {profile.status === "Submitted" && (
            <div className="notice-box warning" role="status">
              Your profile has been submitted to the HOD Office and is currently locked while
              under review.
            </div>
          )}
          {profile.status === "Approved" && profile.profileType !== "hod" && (
            <div className="notice-box success" role="status">
              Your profile is approved and locked. Contact the HOD office if reopening is
              required.
            </div>
          )}

          <section className="card">
            <div className="card-header">
              <div>
                <h3>{profile.fullName}</h3>
                <p className="card-subtitle">
                  {profile.email} · {profile.departmentName || "General Administration"}
                </p>
              </div>
              <div className="toolbar">
                <span className={`erp-badge ${statusClass(profile.status)}`}>
                  {profile.status}
                </span>
                {profile.isEditable && (
                  <Link className="btn btn-sm" to="/profile/edit">
                    Edit Profile
                  </Link>
                )}
                {profile.isEditable && profile.profileType !== "hod" && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={submitting}
                    onClick={() => setSubmitDialogOpen(true)}
                  >
                    {submitting ? "Submitting..." : "Submit to Office"}
                  </button>
                )}
              </div>
            </div>

            <dl className="erp-kv-list">
              <div className="erp-kv-row">
                <dt>Username</dt>
                <dd>
                  <code>{profile.username}</code>
                </dd>
              </div>
              <div className="erp-kv-row">
                <dt>Role</dt>
                <dd className="capitalize">{profile.role}</dd>
              </div>
              {profile.profileType === "student" && (
                <>
                  <div className="erp-kv-row">
                    <dt>Student ID</dt>
                    <dd>
                      <span className="erp-code-pill">{profile.studentCode}</span>
                    </dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Program</dt>
                    <dd>{profile.program || "Not specified"}</dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Academic Year</dt>
                    <dd>{profile.academicYear || "Not specified"}</dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Phone</dt>
                    <dd>{profile.phone || "Not specified"}</dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Address</dt>
                    <dd>{profile.address || "Not specified"}</dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Guardian Contact</dt>
                    <dd>{profile.guardianContact || "Not specified"}</dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Bio</dt>
                    <dd>{profile.bio || "—"}</dd>
                  </div>
                </>
              )}
              {profile.profileType === "professor" && (
                <>
                  <div className="erp-kv-row">
                    <dt>Professor ID</dt>
                    <dd>
                      <span className="erp-code-pill">{profile.professorCode}</span>
                    </dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Designation</dt>
                    <dd>{profile.designation || "Not specified"}</dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Qualification</dt>
                    <dd>{profile.qualification || "Not specified"}</dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Specialization</dt>
                    <dd>{profile.specialization || "Not specified"}</dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Phone</dt>
                    <dd>{profile.phone || "Not specified"}</dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Office Location</dt>
                    <dd>{profile.officeLocation || "Not specified"}</dd>
                  </div>
                  <div className="erp-kv-row">
                    <dt>Bio</dt>
                    <dd>{profile.bio || "—"}</dd>
                  </div>
                </>
              )}
            </dl>
          </section>

          {profile.assignedCourses?.length > 0 && (
            <section className="card">
              <div className="card-header">
                <h3>Assigned Courses</h3>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Course Name</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profile.assignedCourses.map(
                      (c: { id: number; code: string; name: string; status: string }) => (
                        <tr key={c.id}>
                          <td>
                            <span className="erp-code-pill">{c.code}</span>
                          </td>
                          <td className="cell-primary">{c.name}</td>
                          <td>
                            <span className="erp-badge erp-badge-info">{c.status}</span>
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {profile.history?.length > 0 && (
            <section className="card">
              <div className="card-header">
                <h3>Verification History</h3>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Actor</th>
                      <th>Notes</th>
                      <th>Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profile.history.map(
                      (h: {
                        id: number;
                        action: string;
                        actorName?: string | null;
                        reason?: string | null;
                        createdAt: string;
                      }) => (
                        <tr key={h.id}>
                          <td>
                            <span className={`erp-badge ${statusClass(h.action)}`}>
                              {h.action}
                            </span>
                          </td>
                          <td>{h.actorName || "System"}</td>
                          <td>{h.reason || "—"}</td>
                          <td className="cell-nowrap">{h.createdAt}</td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={submitDialogOpen}
        title="Submit profile to the HOD office?"
        description="Your profile will be locked while it is under review."
        confirmLabel="Submit"
        loadingText="Submitting..."
        busy={submitting}
        errorMessage={dialogError}
        onConfirm={handleSubmitToOffice}
        onCancel={() => {
          if (!submitting) {
            setSubmitDialogOpen(false);
            setDialogError("");
          }
        }}
      />
    </div>
  );
};
