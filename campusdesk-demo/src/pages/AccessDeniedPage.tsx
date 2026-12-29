import React from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

interface AccessDeniedPageProps {
  requiredPermission?: string;
}

export const AccessDeniedPage: React.FC<AccessDeniedPageProps> = ({
  requiredPermission,
}) => {
  const { user, hasPermission } = useAuth();
  const canViewDashboard = hasPermission("dashboard.view");
  const canViewProfile = hasPermission("profile.view");

  return (
    <section className="card" role="alert" aria-labelledby="access-denied-heading">
      <div className="card-header">
        <div>
          <h3 id="access-denied-heading">Access Restricted</h3>
          <p className="card-subtitle">
            Your user type ({user?.userTypeName || user?.role || "Account"}) does not currently
            have permission to access this module or action.
          </p>
        </div>
      </div>

      <div className="notice-box warning" style={{ marginBottom: "16px" }}>
        Contact your Super Admin if you believe this feature should be enabled for your user
        type in Access Control.
        {requiredPermission ? (
          <div className="muted text-xs" style={{ marginTop: "6px" }}>
            Required permission: <code>{requiredPermission}</code>
          </div>
        ) : null}
      </div>

      <div className="toolbar">
        {canViewDashboard && (
          <Link className="btn btn-primary" to="/dashboard">
            Return to Dashboard
          </Link>
        )}
        {!canViewDashboard && canViewProfile && (
          <Link className="btn btn-primary" to="/profile">
            Go to My Profile
          </Link>
        )}
      </div>
    </section>
  );
};
