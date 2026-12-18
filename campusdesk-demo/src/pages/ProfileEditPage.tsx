import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { MY_PROFILE_QUERY, UPDATE_MY_PROFILE_MUTATION } from "../graphql/operations";

export const ProfileEditPage: React.FC = () => {
  const navigate = useNavigate();
  const { data, loading } = useQuery(MY_PROFILE_QUERY);
  const [updateProfile, { loading: saving }] = useMutation(UPDATE_MY_PROFILE_MUTATION);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    address: "",
    program: "",
    academicYear: "",
    guardianContact: "",
    officeLocation: "",
    designation: "",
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
      address: profile.address || "",
      program: profile.program || "",
      academicYear: profile.academicYear || "",
      guardianContact: profile.guardianContact || "",
      officeLocation: profile.officeLocation || "",
      designation: profile.designation || "",
      qualification: profile.qualification || "",
      specialization: profile.specialization || "",
      bio: profile.bio || "",
    });
  }, [profile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await updateProfile({ variables: { input: form } });
      navigate("/profile");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update profile.");
    }
  };

  if (loading && !profile) {
    return (
      <div className="cd-page">
        <div className="cd-card">Loading profile...</div>
      </div>
    );
  }

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>Edit Profile</h1>
          <p className="cd-page-subtitle">Update your persisted CampusDesk profile details</p>
        </div>
        <button
          type="button"
          className="cd-btn cd-btn-secondary"
          onClick={() => navigate("/profile")}
        >
          Back to Profile
        </button>
      </div>

      {error && <div className="cd-alert cd-alert-danger">{error}</div>}

      <form onSubmit={handleSubmit} className="cd-card cd-form">
        <div className="cd-form-grid">
          <div className="cd-field">
            <label htmlFor="prof-fullname">Full Name</label>
            <input
              id="prof-fullname"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              required
            />
          </div>
          <div className="cd-field">
            <label htmlFor="prof-phone">Phone</label>
            <input
              id="prof-phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          {profile?.role === "student" ? (
            <>
              <div className="cd-field">
                <label htmlFor="prof-program">Program</label>
                <input
                  id="prof-program"
                  value={form.program}
                  onChange={(e) => setForm({ ...form, program: e.target.value })}
                />
              </div>
              <div className="cd-field">
                <label htmlFor="prof-year">Academic Year</label>
                <input
                  id="prof-year"
                  value={form.academicYear}
                  onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                />
              </div>
              <div className="cd-field">
                <label htmlFor="prof-guardian">Guardian Contact</label>
                <input
                  id="prof-guardian"
                  value={form.guardianContact}
                  onChange={(e) => setForm({ ...form, guardianContact: e.target.value })}
                />
              </div>
              <div className="cd-field">
                <label htmlFor="prof-address">Address</label>
                <input
                  id="prof-address"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>
            </>
          ) : (
            <>
              <div className="cd-field">
                <label htmlFor="prof-desig">Designation</label>
                <input
                  id="prof-desig"
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                />
              </div>
              <div className="cd-field">
                <label htmlFor="prof-office">Office Location</label>
                <input
                  id="prof-office"
                  value={form.officeLocation}
                  onChange={(e) => setForm({ ...form, officeLocation: e.target.value })}
                />
              </div>
              <div className="cd-field">
                <label htmlFor="prof-qual">Qualification</label>
                <input
                  id="prof-qual"
                  value={form.qualification}
                  onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                />
              </div>
              <div className="cd-field">
                <label htmlFor="prof-spec">Specialization</label>
                <input
                  id="prof-spec"
                  value={form.specialization}
                  onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                />
              </div>
            </>
          )}
        </div>
        <div className="cd-field">
          <label htmlFor="prof-bio">Bio</label>
          <textarea
            id="prof-bio"
            rows={3}
            value={form.bio}
            onChange={(e) => setForm({ ...form, bio: e.target.value })}
          />
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button type="submit" className="cd-btn cd-btn-primary" disabled={saving}>
            {saving ? "Saving..." : "Save Changes"}
          </button>
          <button
            type="button"
            className="cd-btn cd-btn-secondary"
            onClick={() => navigate("/profile")}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};
