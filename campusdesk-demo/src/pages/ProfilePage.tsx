import { useFeedbackToast } from "../context/ToastContext";
import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  Camera,
  Check,
  Copy,
  IdCard,
  Pencil,
  Upload,
} from "lucide-react";
import {
  MY_PROFILE_QUERY,
  NOTIFICATIONS_QUERY,
  SUBMIT_MY_PROFILE_MUTATION,
  UPDATE_MY_PROFILE_MUTATION,
} from "../graphql/operations";
import {
  removeProfilePhoto,
  resolveProfilePhotoUrl,
  uploadProfilePhoto,
} from "../graphql/client";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useUploadLimits } from "../hooks/useUploadLimits";
import { ProfileSkeleton } from "../components/Skeletons";
import { StudentIdCardModal } from "../components/StudentIdCardModal";
import {
  calculateProfileCompletion,
  formatLastUpdated,
  getInitials,
  validateProfilePhotoFile,
} from "../utils/profileHelpers";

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
  const [updateProfile, { loading: savingBio }] = useMutation(UPDATE_MY_PROFILE_MUTATION, {
    refetchQueries: [MY_PROFILE_QUERY],
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { getLimitMb } = useUploadLimits();
  const profilePhotoMaxMb = getLimitMb("profile_photo");

  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error });
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [dialogError, setDialogError] = useState("");

  // Photo management state
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [photoStatusMsg, setPhotoStatusMsg] = useState("");
  const [removePhotoDialogOpen, setRemovePhotoDialogOpen] = useState(false);

  // Student ID Card modal state
  const [idCardOpen, setIdCardOpen] = useState(false);

  // Copy-to-clipboard feedback state
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Inline Bio editing state
  const [editingBio, setEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState("");
  const [bioError, setBioError] = useState("");
  const [bioSuccess, setBioSuccess] = useState("");

  const profile = data?.myProfile;
  const resolvedPhotoSrc = resolveProfilePhotoUrl(profile?.photoUrl);
  const hasPhoto = Boolean(resolvedPhotoSrc);
  const isTwoColumnRole =
    profile?.profileType === "student" || profile?.profileType === "professor";
  const isStudent = profile?.profileType === "student";
  const isProfessor = profile?.profileType === "professor";
  const completion = profile ? calculateProfileCompletion(profile) : null;
  const lastUpdatedLabel = formatLastUpdated(profile?.updatedAt);
  const isPhoneVerified = Boolean(profile?.phone?.trim()) && profile?.status === "Approved";

  const handleCopy = async (fieldKey: string, value?: string | null) => {
    const clean = (value || "").trim();
    if (!clean) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(clean);
      } else {
        const temp = document.createElement("textarea");
        temp.value = clean;
        temp.setAttribute("readonly", "");
        temp.style.position = "absolute";
        temp.style.left = "-9999px";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        temp.remove();
      }
      setCopiedField(fieldKey);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === fieldKey ? null : prev));
      }, 1800);
    } catch {
      setError("Unable to copy to clipboard.");
    }
  };

  const triggerPhotoPicker = () => {
    if (!profile?.isEditable || photoBusy) return;
    setPhotoError("");
    setPhotoStatusMsg("");
    fileInputRef.current?.click();
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setPhotoError("");
    setPhotoStatusMsg("");

    const validationError = validateProfilePhotoFile(file, profilePhotoMaxMb);
    if (validationError) {
      setPhotoError(validationError);
      return;
    }

    setPhotoBusy(true);
    try {
      await uploadProfilePhoto(file);
      await refetch();
      setPhotoStatusMsg("Photo Uploaded");
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Failed to upload profile photo.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!profile?.isEditable || !hasPhoto || photoBusy) return;
    setPhotoError("");
    setPhotoStatusMsg("");
    setPhotoBusy(true);
    try {
      await removeProfilePhoto();
      await refetch();
      setPhotoStatusMsg("");
      setRemovePhotoDialogOpen(false);
      setSuccessMsg("Profile photo removed.");
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Failed to remove profile photo.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const startBioEdit = () => {
    if (!profile?.isEditable) return;
    setBioDraft(profile.bio || "");
    setBioError("");
    setBioSuccess("");
    setEditingBio(true);
  };

  const cancelBioEdit = () => {
    setEditingBio(false);
    setBioError("");
  };

  const handleSaveBio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.isEditable || savingBio) return;
    setBioError("");
    setBioSuccess("");
    try {
      await updateProfile({
        variables: { input: { bio: bioDraft.trim() } },
      });
      await refetch();
      setEditingBio(false);
      setBioSuccess("Bio updated.");
      window.setTimeout(() => setBioSuccess(""), 2500);
    } catch (err) {
      setBioError(err instanceof Error ? err.message : "Failed to update bio.");
    }
  };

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
      {loading && <ProfileSkeleton />}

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

          {isTwoColumnRole ? (
            <section className="profile-layout-card" aria-label="My Profile">
              {/* Left Column: Photo, Completion Tracker, Student ID Preview */}
              <div className="profile-col-left">
                <h4 className="profile-section-kicker">Profile Picture</h4>

                <div className="profile-photo-wrap">
                  <div className="profile-photo-frame">
                    {resolvedPhotoSrc ? (
                      <img
                        src={resolvedPhotoSrc}
                        alt={`${profile.fullName} profile photo`}
                        className="profile-photo-img"
                      />
                    ) : (
                      <div className="profile-photo-placeholder">
                        <span className="profile-photo-initials" aria-hidden="true">
                          {getInitials(profile.fullName)}
                        </span>
                        <span className="profile-photo-placeholder-text">No photo uploaded</span>
                      </div>
                    )}
                  </div>

                  {profile.isEditable && (
                    <button
                      type="button"
                      className="profile-camera-fab"
                      aria-label="Change profile photo"
                      title="Change profile photo"
                      disabled={photoBusy}
                      onClick={triggerPhotoPicker}
                    >
                      <Camera size={17} aria-hidden="true" />
                    </button>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png"
                  aria-label="Select profile photo file"
                  style={{ display: "none" }}
                  onChange={handlePhotoFileChange}
                />

                {profile.isEditable && (
                  <div className="profile-photo-actions">
                    <button
                      type="button"
                      className="btn btn-sm profile-upload-btn"
                      disabled={photoBusy}
                      onClick={triggerPhotoPicker}
                    >
                      <Upload size={14} aria-hidden="true" />
                      {photoBusy ? "Uploading..." : "Upload Photo"}
                    </button>
                    {hasPhoto && (
                      <button
                        type="button"
                        className="profile-remove-btn"
                        disabled={photoBusy}
                        onClick={() => setRemovePhotoDialogOpen(true)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                )}
                {profile.isEditable && profilePhotoMaxMb !== null && (
                  <span className="upload-limit-hint" data-testid="profile-photo-limit-hint">
                    Maximum allowed file size: {profilePhotoMaxMb} MB
                  </span>
                )}

                <p className="profile-photo-helper">
                  JPG or PNG up to 5MB. Head-and-shoulders ID format.
                </p>

                {photoError && (
                  <div className="profile-photo-error" role="alert">
                    {photoError}
                  </div>
                )}

                {hasPhoto && !photoError && (
                  <div className="profile-photo-status-pill" role="status">
                    <Check size={14} aria-hidden="true" />
                    <span>{photoStatusMsg || "Photo Uploaded"}</span>
                  </div>
                )}

                {completion && (
                  <div className="profile-completion-box">
                    <p className="profile-completion-title">
                      Profile Completion: {completion.percent}%
                    </p>
                    <div
                      className="profile-completion-track"
                      role="progressbar"
                      aria-label="Profile completion percentage"
                      aria-valuenow={completion.percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="profile-completion-fill"
                        style={{ width: `${completion.percent}%` }}
                      />
                    </div>
                    <p className="profile-completion-helper">{completion.helperText}</p>
                  </div>
                )}

                {isStudent && (
                  <button
                    type="button"
                    className="btn profile-id-preview-btn"
                    onClick={() => setIdCardOpen(true)}
                  >
                    <IdCard size={16} aria-hidden="true" />
                    Preview Student ID Card
                  </button>
                )}
              </div>

              {/* Right Column: Header, Academic/Faculty Identity, Contact & Personal Details, Last Updated */}
              <div className="profile-col-right">
                <div className="profile-right-header">
                  <div>
                    <div className="profile-name-row">
                      <h3>{profile.fullName}</h3>
                      <span className={`erp-badge ${statusClass(profile.status)}`}>
                        {profile.status}
                      </span>
                    </div>
                    <p className="profile-subtitle">
                      {profile.email} · {profile.departmentName || "General Administration"}
                    </p>
                  </div>

                  <div className="profile-header-actions">
                    {profile.isEditable && (
                      <Link className="btn btn-sm" to="/profile/edit">
                        <Pencil size={14} aria-hidden="true" />
                        Edit Profile
                      </Link>
                    )}
                    {profile.isEditable && (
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

                {/* Identity Section */}
                <div className="profile-detail-section">
                  <h4 className="profile-section-kicker">
                    {isStudent ? "Academic Identity" : "Faculty Identity"}
                  </h4>

                  <dl className="profile-detail-list">
                    <div className="profile-detail-row">
                      <dt>Username</dt>
                      <dd>
                        <span className="profile-pill-group">
                          <span>{profile.username}</span>
                          <button
                            type="button"
                            className="profile-pill-copy-btn"
                            aria-label="Copy username"
                            title="Copy username"
                            onClick={() => handleCopy("username", profile.username)}
                          >
                            {copiedField === "username" ? (
                              <Check size={13} aria-hidden="true" />
                            ) : (
                              <Copy size={13} aria-hidden="true" />
                            )}
                          </button>
                        </span>
                        {copiedField === "username" && (
                          <span className="profile-copy-feedback" role="status">
                            Copied
                          </span>
                        )}
                      </dd>
                    </div>

                    <div className="profile-detail-row">
                      <dt>Role</dt>
                      <dd>
                        <span className="profile-role-badge">{profile.role}</span>
                      </dd>
                    </div>

                    {isStudent && (
                      <>
                        <div className="profile-detail-row">
                          <dt>Student ID</dt>
                          <dd>
                            <span className="profile-pill-group">
                              <span>{profile.studentCode || "Not assigned"}</span>
                              {profile.studentCode && (
                                <button
                                  type="button"
                                  className="profile-pill-copy-btn"
                                  aria-label="Copy Student ID"
                                  title="Copy Student ID"
                                  onClick={() => handleCopy("studentCode", profile.studentCode)}
                                >
                                  {copiedField === "studentCode" ? (
                                    <Check size={13} aria-hidden="true" />
                                  ) : (
                                    <Copy size={13} aria-hidden="true" />
                                  )}
                                </button>
                              )}
                            </span>
                            <button
                              type="button"
                              className="profile-icon-btn profile-icon-btn--accent"
                              aria-label="Open Student ID Card preview"
                              title="Preview Student ID Card"
                              onClick={() => setIdCardOpen(true)}
                            >
                              <IdCard size={16} aria-hidden="true" />
                            </button>
                            {copiedField === "studentCode" && (
                              <span className="profile-copy-feedback" role="status">
                                Copied
                              </span>
                            )}
                          </dd>
                        </div>

                        <div className="profile-detail-row">
                          <dt>Program</dt>
                          <dd>{profile.program || "Not specified"}</dd>
                        </div>

                        <div className="profile-detail-row">
                          <dt>Academic Year</dt>
                          <dd>{profile.academicYear || "Not specified"}</dd>
                        </div>
                      </>
                    )}

                    {isProfessor && (
                      <>
                        <div className="profile-detail-row">
                          <dt>Professor ID</dt>
                          <dd>
                            <span className="profile-pill-group">
                              <span>{profile.professorCode || "Not assigned"}</span>
                              {profile.professorCode && (
                                <button
                                  type="button"
                                  className="profile-pill-copy-btn"
                                  aria-label="Copy Professor ID"
                                  title="Copy Professor ID"
                                  onClick={() => handleCopy("professorCode", profile.professorCode)}
                                >
                                  {copiedField === "professorCode" ? (
                                    <Check size={13} aria-hidden="true" />
                                  ) : (
                                    <Copy size={13} aria-hidden="true" />
                                  )}
                                </button>
                              )}
                            </span>
                            {copiedField === "professorCode" && (
                              <span className="profile-copy-feedback" role="status">
                                Copied
                              </span>
                            )}
                          </dd>
                        </div>

                        <div className="profile-detail-row">
                          <dt>Designation</dt>
                          <dd>{profile.designation || "Not specified"}</dd>
                        </div>

                        <div className="profile-detail-row">
                          <dt>Qualification</dt>
                          <dd>{profile.qualification || "Not specified"}</dd>
                        </div>

                        <div className="profile-detail-row">
                          <dt>Specialization</dt>
                          <dd>{profile.specialization || "Not specified"}</dd>
                        </div>
                      </>
                    )}
                  </dl>
                </div>

                {/* Contact & Personal Details Section */}
                <div className="profile-detail-section">
                  <h4 className="profile-section-kicker">Contact &amp; Personal Details</h4>

                  <dl className="profile-detail-list">
                    <div className="profile-detail-row">
                      <dt>Phone</dt>
                      <dd>
                        <span>{profile.phone || "Not specified"}</span>
                        {isPhoneVerified && (
                          <span className="profile-verified-badge">
                            <Check size={12} aria-hidden="true" />
                            Verified
                          </span>
                        )}
                      </dd>
                    </div>

                    {isStudent && (
                      <>
                        <div className="profile-detail-row">
                          <dt>Address</dt>
                          <dd>
                            <span>{profile.address || "Not specified"}</span>
                            {profile.address && (
                              <button
                                type="button"
                                className="profile-icon-btn"
                                aria-label="Copy address"
                                title="Copy address"
                                onClick={() => handleCopy("address", profile.address)}
                              >
                                {copiedField === "address" ? (
                                  <Check size={14} aria-hidden="true" />
                                ) : (
                                  <Copy size={14} aria-hidden="true" />
                                )}
                              </button>
                            )}
                            {copiedField === "address" && (
                              <span className="profile-copy-feedback" role="status">
                                Copied
                              </span>
                            )}
                          </dd>
                        </div>

                        <div className="profile-detail-row">
                          <dt>Guardian Contact</dt>
                          <dd>{profile.guardianContact || "Not specified"}</dd>
                        </div>
                      </>
                    )}

                    {isProfessor && (
                      <div className="profile-detail-row">
                        <dt>Office Location</dt>
                        <dd>
                          <span>{profile.officeLocation || "Not specified"}</span>
                          {profile.officeLocation && (
                            <button
                              type="button"
                              className="profile-icon-btn"
                              aria-label="Copy office location"
                              title="Copy office location"
                              onClick={() => handleCopy("officeLocation", profile.officeLocation)}
                            >
                              {copiedField === "officeLocation" ? (
                                <Check size={14} aria-hidden="true" />
                              ) : (
                                <Copy size={14} aria-hidden="true" />
                              )}
                            </button>
                          )}
                          {copiedField === "officeLocation" && (
                            <span className="profile-copy-feedback" role="status">
                              Copied
                            </span>
                          )}
                        </dd>
                      </div>
                    )}

                    <div className="profile-detail-row">
                      <dt>Bio</dt>
                      <dd>
                        {editingBio ? (
                          <form className="profile-bio-editor" onSubmit={handleSaveBio}>
                            <textarea
                              className="erp-textarea"
                              aria-label="Edit bio"
                              maxLength={1000}
                              value={bioDraft}
                              onChange={(e) => setBioDraft(e.target.value)}
                              placeholder="Write a brief academic bio..."
                            />
                            {bioError && (
                              <div className="profile-photo-error" role="alert">
                                {bioError}
                              </div>
                            )}
                            <div className="profile-bio-actions">
                              <button
                                type="submit"
                                className="btn btn-sm btn-primary"
                                disabled={savingBio}
                              >
                                {savingBio ? "Saving..." : "Save Bio"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={savingBio}
                                onClick={cancelBioEdit}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="profile-bio-inline-text">
                            <span>{profile.bio || "—"}</span>
                            {profile.isEditable && (
                              <button
                                type="button"
                                className="profile-icon-btn"
                                aria-label="Edit bio"
                                title="Edit bio inline"
                                onClick={startBioEdit}
                              >
                                <Pencil size={14} aria-hidden="true" />
                              </button>
                            )}
                            {bioSuccess && (
                              <span className="profile-copy-feedback" role="status">
                                {bioSuccess}
                              </span>
                            )}
                          </div>
                        )}
                      </dd>
                    </div>
                  </dl>
                </div>

                {lastUpdatedLabel && (
                  <div className="profile-last-updated">Last updated: {lastUpdatedLabel}</div>
                )}
              </div>
            </section>
          ) : (
            /* HOD Role: Preserve existing HOD profile layout and permissions */
            <section className="card">
              <div className="card-header">
                <div>
                  <div className="profile-name-row">
                    <h3>{profile.fullName}</h3>
                    <span className={`erp-badge ${statusClass(profile.status)}`}>
                      {profile.status}
                    </span>
                  </div>
                  <p className="card-subtitle">
                    {profile.email} · {profile.departmentName || "General Administration"}
                  </p>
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
                <div className="erp-kv-row">
                  <dt>Designation</dt>
                  <dd>{profile.designation || "Head of Department"}</dd>
                </div>
              </dl>

              {lastUpdatedLabel && (
                <div className="profile-last-updated">Last updated: {lastUpdatedLabel}</div>
              )}
            </section>
          )}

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

          {isStudent && (
            <StudentIdCardModal
              open={idCardOpen}
              onClose={() => setIdCardOpen(false)}
              student={{
                fullName: profile.fullName,
                studentCode: profile.studentCode || "Not assigned",
                username: profile.username,
                program: profile.program,
                academicYear: profile.academicYear,
                departmentName: profile.departmentName,
                role: profile.role,
                status: profile.status,
                photoSrc: resolvedPhotoSrc,
              }}
            />
          )}
        </>
      )}

      <ConfirmDialog
        open={removePhotoDialogOpen}
        title="Remove Profile Photo"
        description="Are you sure you want to remove your profile photo? Your profile details will remain intact."
        confirmLabel="Remove Photo"
        cancelLabel="Cancel"
        loadingText="Removing..."
        danger
        busy={photoBusy}
        onConfirm={handleRemovePhoto}
        onCancel={() => {
          if (!photoBusy) setRemovePhotoDialogOpen(false);
        }}
      />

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
