import { useMutation } from "@apollo/client";
import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { CHANGE_MY_PASSWORD_MUTATION } from "../graphql/operations";

type ValidationErrors = Partial<
  Record<"currentPassword" | "newPassword" | "confirmPassword", string>
>;

export const ChangePasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const toast = useToast();
  const [changeMyPassword] = useMutation<{
    changeMyPassword: { changed: boolean; userId: number };
  }>(CHANGE_MY_PASSWORD_MUTATION);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const clearForm = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setErrors({});
    setSubmitError("");
  };

  const clearError = (field: keyof ValidationErrors) => {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const validateForm = (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const nextErrors: ValidationErrors = {};

    if (!currentPassword) {
      nextErrors.currentPassword = "Current password is required.";
    }
    if (!newPassword) {
      nextErrors.newPassword = "New password is required.";
    } else if (newPassword.length < 8) {
      nextErrors.newPassword = "New password must be at least 8 characters.";
    } else if (newPassword.length > 128) {
      nextErrors.newPassword = "New password must be 128 characters or fewer.";
    } else if (newPassword === currentPassword) {
      nextErrors.newPassword = "New password must be different from your current password.";
    }
    if (!confirmPassword) {
      nextErrors.confirmPassword = "Please confirm your new password.";
    } else if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    void submitPasswordChange();
  };

  const submitPasswordChange = async () => {
    setSubmitting(true);
    setSubmitError("");
    try {
      const { data } = await changeMyPassword({
        variables: {
          currentPassword,
          newPassword,
        },
      });
      if (!data?.changeMyPassword.changed) {
        throw new Error("Password update did not complete. Please try again.");
      }

      clearForm();
      toast.success("Password updated successfully. Please sign in again.");
      await logout();
      navigate("/login", { replace: true });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not update your password. Please try again.";
      if (/current password/i.test(message)) {
        setErrors((current) => ({
          ...current,
          currentPassword: "Current password is incorrect.",
        }));
      } else {
        setSubmitError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card change-password-card">
      <div className="card-header">
        <div>
          <h3>Change Password</h3>
          <p className="card-subtitle">Update your password to keep your account secure.</p>
        </div>
      </div>

      {submitError && (
        <div className="notice-box danger change-password-submit-error" role="alert">
          {submitError}
        </div>
      )}

      <form className="change-password-form" onSubmit={validateForm} noValidate>
        <label className="erp-field" htmlFor="current-password">
          <span className="erp-field-label">Current Password</span>
          <span className="password-input-wrap">
            <input
              id="current-password"
              type={showCurrent ? "text" : "password"}
              className="erp-input"
              value={currentPassword}
              onChange={(event) => {
                setCurrentPassword(event.target.value);
                clearError("currentPassword");
              }}
              autoComplete="current-password"
              placeholder="Enter current password"
              aria-invalid={Boolean(errors.currentPassword)}
              aria-describedby={errors.currentPassword ? "current-password-error" : undefined}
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
          {errors.currentPassword && (
            <span id="current-password-error" className="change-password-field-error" role="alert">
              {errors.currentPassword}
            </span>
          )}
        </label>

        <label className="erp-field" htmlFor="new-password">
          <span className="erp-field-label">New Password</span>
          <span className="password-input-wrap">
            <input
              id="new-password"
              type={showNew ? "text" : "password"}
              className="erp-input"
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                clearError("newPassword");
              }}
              autoComplete="new-password"
              placeholder="Enter new password"
              maxLength={128}
              aria-invalid={Boolean(errors.newPassword)}
              aria-describedby={errors.newPassword ? "new-password-error" : "new-password-help"}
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
          {errors.newPassword ? (
            <span id="new-password-error" className="change-password-field-error" role="alert">
              {errors.newPassword}
            </span>
          ) : (
            <span id="new-password-help" className="card-subtitle change-password-help">
            Use a strong password that meets your account security requirements.
            </span>
          )}
        </label>

        <label className="erp-field" htmlFor="confirm-new-password">
          <span className="erp-field-label">Confirm New Password</span>
          <span className="password-input-wrap">
            <input
              id="confirm-new-password"
              type={showConfirm ? "text" : "password"}
              className="erp-input"
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                clearError("confirmPassword");
              }}
              autoComplete="new-password"
              placeholder="Confirm new password"
              maxLength={128}
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby={errors.confirmPassword ? "confirm-password-error" : undefined}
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
          {errors.confirmPassword && (
            <span id="confirm-password-error" className="change-password-field-error" role="alert">
              {errors.confirmPassword}
            </span>
          )}
        </label>

        <div className="change-password-actions">
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Updating..." : "Update Password"}
          </button>
          <button type="button" className="btn" disabled={submitting} onClick={clearForm}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
};
