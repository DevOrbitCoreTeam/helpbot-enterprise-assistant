import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const DEMO_ACCOUNTS = [
  { label: "HOD / Admin", identifier: "hod.admin", pass: "HodPass@2026" },
  { label: "Professor", identifier: "prof.navarro", pass: "ProfPass@2026" },
  { label: "Student", identifier: "stu.mayachen", pass: "StudentPass@2026" },
];

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cd-login-page">
      <div className="cd-login-card">
        <div className="cd-login-header">
          <div className="cd-brand-mark cd-brand-mark-lg" aria-hidden="true">
            CD
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: "1.35rem" }}>CampusDesk ERP</h1>
            <p style={{ margin: "0.2rem 0 0", color: "var(--cd-text-secondary)", fontSize: "0.875rem" }}>
              Role-Based Academic Management Portal
            </p>
          </div>
        </div>

        {error && (
          <div className="cd-alert cd-alert-danger" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="cd-form">
          <div className="cd-field">
            <label htmlFor="login-identifier">Username or Email</label>
            <input
              id="login-identifier"
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="e.g. hod.admin"
              required
              autoComplete="username"
            />
          </div>

          <div className="cd-field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
              autoComplete="current-password"
            />
          </div>

          <button
            type="submit"
            className="cd-btn cd-btn-primary"
            style={{ width: "100%" }}
            disabled={submitting}
          >
            {submitting ? "Signing in..." : "Sign in to CampusDesk"}
          </button>
        </form>

        <div className="cd-demo-box">
          <div className="cd-demo-title">Seeded Demo Accounts</div>
          <div className="cd-demo-grid">
            {DEMO_ACCOUNTS.map((acct) => (
              <button
                key={acct.identifier}
                type="button"
                className="cd-btn cd-btn-secondary cd-btn-sm"
                onClick={() => {
                  setIdentifier(acct.identifier);
                  setPassword(acct.pass);
                  setError(null);
                }}
              >
                {acct.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
