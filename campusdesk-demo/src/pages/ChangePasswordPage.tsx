import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export const ChangePasswordPage: React.FC = () => {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const clearForm = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  };

  return (
    <section className="card change-password-card">
      <div className="card-header">
        <div>
          <h3>Change Password</h3>
          <p className="card-subtitle">Update your password to keep your account secure.</p>
        </div>
      </div>

      <form className="change-password-form" onSubmit={(event) => event.preventDefault()}>
        <label className="erp-field" htmlFor="current-password">
          <span className="erp-field-label">Current Password</span>
          <span className="password-input-wrap">
            <input
              id="current-password"
              type={showCurrent ? "text" : "password"}
              className="erp-input"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              placeholder="Enter current password"
            />
            <button
              type="button"
              className="password-toggle-btn"
              aria-label={showCurrent ? "Hide current password" : "Show current password"}
              aria-pressed={showCurrent}
              onClick={() => setShowCurrent((visible) => !visible)}
            >
              {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </span>
        </label>

        <label className="erp-field" htmlFor="new-password">
          <span className="erp-field-label">New Password</span>
          <span className="password-input-wrap">
            <input
              id="new-password"
              type={showNew ? "text" : "password"}
              className="erp-input"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              placeholder="Enter new password"
            />
            <button
              type="button"
              className="password-toggle-btn"
              aria-label={showNew ? "Hide new password" : "Show new password"}
              aria-pressed={showNew}
              onClick={() => setShowNew((visible) => !visible)}
            >
              {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </span>
          <span className="card-subtitle change-password-help">
            Use a strong password that meets your account security requirements.
          </span>
        </label>

        <label className="erp-field" htmlFor="confirm-new-password">
          <span className="erp-field-label">Confirm New Password</span>
          <span className="password-input-wrap">
            <input
              id="confirm-new-password"
              type={showConfirm ? "text" : "password"}
              className="erp-input"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              placeholder="Confirm new password"
            />
            <button
              type="button"
              className="password-toggle-btn"
              aria-label={showConfirm ? "Hide confirmed password" : "Show confirmed password"}
              aria-pressed={showConfirm}
              onClick={() => setShowConfirm((visible) => !visible)}
            >
              {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </span>
        </label>

        <div className="change-password-actions">
          <button type="submit" className="btn btn-primary">Update Password</button>
          <button type="button" className="btn" onClick={clearForm}>Cancel</button>
        </div>
      </form>
    </section>
  );
};
