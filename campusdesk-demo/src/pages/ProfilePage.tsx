import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { MY_PROFILE_QUERY, SUBMIT_MY_PROFILE_MUTATION } from "../graphql/operations";
import { StatusChip } from "../components/StatusChip";

export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { data, loading, error, refetch } = useQuery(MY_PROFILE_QUERY);
  const [submitProfile, { loading: submitting }] = useMutation(SUBMIT_MY_PROFILE_MUTATION);
  const [feedback, setFeedback] = useState<string | null>(null);

  const profile = data?.myProfile;

  const handleSubmitForApproval = async () => {
    setFeedback(null);
    try {
      await submitProfile();
      await refetch();
      setFeedback("Profile submitted for HOD approval.");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to submit profile.");
    }
  };

  if (loading && !profile) {
    return (
      <div className="cd-page">
        <div className="cd-card">Loading profile...</div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="cd-page">
        <div className="cd-alert cd-alert-danger">{error?.message || "Profile unavailable."}</div>
      </div>
    );
  }

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>My Profile</h1>
          <p className="cd-page-subtitle">
            {profile.fullName} · {profile.studentCode || profile.professorCode || profile.username}
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <StatusChip status={profile.status} />
          {profile.isEditable && (
            <button
              type="button"
              className="cd-btn cd-btn-secondary"
              onClick={() => navigate("/profile/edit")}
            >
              Edit Profile
            </button>
          )}
          {profile.role !== "hod" && profile.isEditable && (
            <button
              type="button"
              className="cd-btn cd-btn-primary"
              onClick={handleSubmitForApproval}
              disabled={submitting}
            >
              {submitting ? "Submitting..." : "Submit for Approval"}
            </button>
          )}
        </div>
      </div>

      {feedback && <div className="cd-alert cd-alert-info">{feedback}</div>}

      {profile.rejectionReason && (
        <div className="cd-alert cd-alert-danger">
          <strong>Rejection Reason:</strong> {profile.rejectionReason}
        </div>
      )}

      <div className="cd-card">
        <div className="cd-detail-grid">
          <div>
            <span className="cd-detail-label">Email</span>
            <div>{profile.email}</div>
          </div>
          <div>
            <span className="cd-detail-label">Department</span>
            <div>{profile.departmentName || "—"}</div>
          </div>
          <div>
            <span className="cd-detail-label">Phone</span>
            <div>{profile.phone || "—"}</div>
          </div>
          {profile.role === "student" ? (
            <>
              <div>
                <span className="cd-detail-label">Program</span>
                <div>{profile.program || "—"}</div>
              </div>
              <div>
                <span className="cd-detail-label">Academic Year</span>
                <div>{profile.academicYear || "—"}</div>
              </div>
              <div>
                <span className="cd-detail-label">Guardian Contact</span>
                <div>{profile.guardianContact || "—"}</div>
              </div>
              <div>
                <span className="cd-detail-label">Address</span>
                <div>{profile.address || "—"}</div>
              </div>
            </>
          ) : (
            <>
              <div>
                <span className="cd-detail-label">Designation</span>
                <div>{profile.designation || "—"}</div>
              </div>
              <div>
                <span className="cd-detail-label">Office Location</span>
                <div>{profile.officeLocation || "—"}</div>
              </div>
              <div>
                <span className="cd-detail-label">Qualification</span>
                <div>{profile.qualification || "—"}</div>
              </div>
              <div>
                <span className="cd-detail-label">Specialization</span>
                <div>{profile.specialization || "—"}</div>
              </div>
            </>
          )}
        </div>
        {profile.bio && (
          <div style={{ marginTop: "1rem" }}>
            <span className="cd-detail-label">Bio</span>
            <p style={{ margin: "0.25rem 0 0" }}>{profile.bio}</p>
          </div>
        )}
      </div>

      {profile.assignedCourses?.length > 0 && (
        <div className="cd-card" style={{ marginTop: "1rem" }}>
          <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Assigned Courses</h2>
          <ul>
            {profile.assignedCourses.map((c: { id: number; code: string; name: string; status: string }) => (
              <li key={c.id} style={{ marginBottom: "0.35rem" }}>
                <button
                  type="button"
                  className="cd-link-btn"
                  onClick={() => navigate(`/courses/${c.id}`)}
                >
                  {c.code} — {c.name}
                </button>{" "}
                <StatusChip status={c.status} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {profile.history?.length > 0 && (
        <div className="cd-card" style={{ marginTop: "1rem" }}>
          <h2 style={{ marginTop: 0, fontSize: "1rem" }}>Approval History</h2>
          <ul className="cd-history-list">
            {profile.history.map(
              (h: { id: number; action: string; actorName?: string; reason: string; createdAt: string }) => (
                <li key={h.id}>
                  <strong>{h.action}</strong> by {h.actorName || "System"} ·{" "}
                  {new Date(h.createdAt).toLocaleString()}
                  {h.reason ? ` — ${h.reason}` : ""}
                </li>
              )
            )}
          </ul>
        </div>
      )}
    </div>
  );
};
