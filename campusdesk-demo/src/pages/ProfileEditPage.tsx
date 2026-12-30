import { useFeedbackToast, useToast } from "../context/ToastContext";
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ProfileEditSkeleton } from "../components/Skeletons";
import { useMutation, useQuery } from "@apollo/client";
import { MY_PROFILE_QUERY, UPDATE_MY_PROFILE_MUTATION } from "../graphql/operations";

export const ProfileEditPage: React.FC = () => {
  const navigate = useNavigate();
  const { data, loading, error: queryError } = useQuery(MY_PROFILE_QUERY);
  const [updateProfile, { loading: saving }] = useMutation(UPDATE_MY_PROFILE_MUTATION, {
    refetchQueries: [MY_PROFILE_QUERY],
  });
  const toast = useToast();
  const [error, setError] = useState("");
  useFeedbackToast({ error });
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    photoUrl: "",
    address: "",
    program: "",
    academicYear: "",
    guardianContact: "",
    designation: "",
    officeLocation: "",
    qualification: "",
    specialization: "",
    bio: "",
  });

  const profile = data?.myProfile;

  useEffect(() => {
    if (!profile) return;
    setForm({
      fullName: profile.fullName || "",
      phone: profile.phone || "",
      photoUrl: profile.photoUrl || "",
      address: profile.address || "",
      program: profile.program || "",
      academicYear: profile.academicYear || "",
      guardianContact: profile.guardianContact || "",
      designation: profile.designation || "",
      officeLocation: profile.officeLocation || "",
      qualification: profile.qualification || "",
      specialization: profile.specialization || "",
      bio: profile.bio || "",
    });
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await updateProfile({ variables: { input: form } });
      toast.success("Profile updated successfully.");
      navigate("/profile");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update profile.");
    }
  };

  return (
    <div>
      {(error || queryError) && (
        <div className="notice-box danger" role="alert">
          {error || queryError?.message}
        </div>
      )}
      {loading && <ProfileEditSkeleton />}

      {!loading && profile && !profile.isEditable && (
        <section className="card">
          <div className="card-header">
            <h3>Profile Locked</h3>
          </div>
          <p className="muted">
            Your profile is currently <strong>{profile.status}</strong> and cannot be modified.
          </p>
          <div className="erp-form-actions">
            <Link className="btn" to="/profile">
              Back to Profile
            </Link>
          </div>
        </section>
      )}

      {!loading && profile && profile.isEditable && (
        <section className="card">
          <div className="card-header">
            <div>
              <h3>
                Edit {profile.profileType === "student" ? "Student" : "Professor"} Profile
              </h3>
              <p className="card-subtitle">
                Update your permitted profile fields, then save and submit to the office.
              </p>
            </div>
          </div>

          <form onSubmit={handleSave}>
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
                <span className="erp-field-label">Phone Number</span>
                <input
                  className="erp-input"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </label>

              {profile.profileType === "student" ? (
                <>
                  <label className="erp-field">
                    <span className="erp-field-label">Course / Program</span>
                    <input
                      className="erp-input"
                      value={form.program}
                      onChange={(e) => setForm({ ...form, program: e.target.value })}
                    />
                  </label>
                  <label className="erp-field">
                    <span className="erp-field-label">Academic Year</span>
                    <input
                      className="erp-input"
                      value={form.academicYear}
                      onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                    />
                  </label>
                  <label className="erp-field">
                    <span className="erp-field-label">Guardian Contact</span>
                    <input
                      className="erp-input"
                      value={form.guardianContact}
                      onChange={(e) => setForm({ ...form, guardianContact: e.target.value })}
                    />
                  </label>
                  <label className="erp-field">
                    <span className="erp-field-label">Profile Photo URL</span>
                    <input
                      className="erp-input"
                      placeholder="https://..."
                      value={form.photoUrl}
                      onChange={(e) => setForm({ ...form, photoUrl: e.target.value })}
                    />
                  </label>
                  <label className="erp-field full-span">
                    <span className="erp-field-label">Residential Address</span>
                    <input
                      className="erp-input"
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className="erp-field">
                    <span className="erp-field-label">Designation</span>
                    <input
                      className="erp-input"
                      value={form.designation}
                      onChange={(e) => setForm({ ...form, designation: e.target.value })}
                    />
                  </label>
                  <label className="erp-field">
                    <span className="erp-field-label">Office Location</span>
                    <input
                      className="erp-input"
                      value={form.officeLocation}
                      onChange={(e) => setForm({ ...form, officeLocation: e.target.value })}
                    />
                  </label>
                  <label className="erp-field">
                    <span className="erp-field-label">Qualification</span>
                    <input
                      className="erp-input"
                      value={form.qualification}
                      onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                    />
                  </label>
                  <label className="erp-field">
                    <span className="erp-field-label">Specialization</span>
                    <input
                      className="erp-input"
                      value={form.specialization}
                      onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                    />
                  </label>
                </>
              )}

              <label className="erp-field full-span">
                <span className="erp-field-label">Bio / Notes</span>
                <textarea
                  className="erp-textarea"
                  value={form.bio}
                  onChange={(e) => setForm({ ...form, bio: e.target.value })}
                />
              </label>
            </div>

            <div className="erp-form-actions">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? "Saving..." : "Save Profile Changes"}
              </button>
              <Link className="btn" to="/profile">
                Cancel
              </Link>
            </div>
          </form>
        </section>
      )}
    </div>
  );
};
