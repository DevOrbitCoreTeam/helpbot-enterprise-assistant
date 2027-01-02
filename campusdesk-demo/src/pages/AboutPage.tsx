import React from "react";

const PRODUCT_DESCRIPTION =
  "CampusDesk is a role-based Academic ERP for managing profiles, users, courses, library resources, fees, examinations, and institutional workflows.";

export const AboutPage: React.FC = () => {
  const appVersion = import.meta.env.VITE_APP_VERSION || "2.0.0";

  return (
    <section className="card settings-card">
      <div className="card-header">
        <div>
          <h3>About CampusDesk</h3>
          <p className="card-subtitle">Application information</p>
        </div>
      </div>
      <dl className="settings-about-list">
        <div>
          <dt>Application Name</dt>
          <dd>CampusDesk</dd>
        </div>
        <div>
          <dt>Description</dt>
          <dd>{PRODUCT_DESCRIPTION}</dd>
        </div>
        <div>
          <dt>Version</dt>
          <dd>{appVersion}</dd>
        </div>
        <div>
          <dt>Developer / Organization</dt>
          <dd>CampusDesk</dd>
        </div>
        <div>
          <dt>Copyright</dt>
          <dd>© 2026 CampusDesk</dd>
        </div>
      </dl>
    </section>
  );
};
