import React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@apollo/client";
import { useAuth } from "../context/AuthContext";
import { DASHBOARD_SUMMARY_QUERY } from "../graphql/operations";
import { StatusChip } from "../components/StatusChip";

function formatCurrency(val?: number | null): string {
  return `$${Number(val ?? 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, loading, error } = useQuery(DASHBOARD_SUMMARY_QUERY);

  if (!user) return null;

  const summary = data?.dashboardSummary;
  const m = summary?.metrics ?? {};

  const kpis: Array<{ label: string; value: string | number; route: string }> =
    user.role === "hod"
      ? [
          { label: "Total Students", value: m.totalStudents ?? 0, route: "/users" },
          { label: "Total Professors", value: m.totalProfessors ?? 0, route: "/users" },
          { label: "Active Courses", value: m.totalCourses ?? 0, route: "/courses" },
          {
            label: "Pending Approvals",
            value: m.pendingProfileApprovals ?? 0,
            route: "/approvals",
          },
          { label: "Published Exams", value: m.publishedExams ?? 0, route: "/exams" },
          {
            label: "Fees Collected",
            value: formatCurrency(m.totalFeesCollected),
            route: "/fees",
          },
          {
            label: "Outstanding Fees",
            value: formatCurrency(m.outstandingFees),
            route: "/fees",
          },
        ]
      : user.role === "professor"
        ? [
            { label: "Assigned Courses", value: m.assignedCourses ?? 0, route: "/courses" },
            { label: "Enrolled Students", value: m.enrolledStudents ?? 0, route: "/courses" },
            {
              label: "Pending Activity Reviews",
              value: m.pendingActivityReviews ?? 0,
              route: "/courses",
            },
            { label: "Managed Exams", value: m.managedExams ?? 0, route: "/exams" },
          ]
        : [
            {
              label: "Registered Courses",
              value: m.registeredCourses ?? 0,
              route: "/courses",
            },
            {
              label: "Completed Activities",
              value: m.completedActivities ?? 0,
              route: "/courses",
            },
            { label: "Assigned Exams", value: m.assignedExams ?? 0, route: "/exams" },
            {
              label: "Outstanding Balance",
              value: formatCurrency(m.outstandingBalance),
              route: "/fees",
            },
          ];

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>Welcome back, {user.fullName}</h1>
          <p className="cd-page-subtitle">
            {user.departmentName || "CampusDesk Academic ERP"} · Live MySQL workspace metrics
          </p>
        </div>
        {summary?.profileStatus && (
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span style={{ fontSize: "0.82rem", color: "var(--cd-text-secondary)" }}>
              Profile Status:
            </span>
            <StatusChip status={summary.profileStatus} />
          </div>
        )}
      </div>

      {error && (
        <div className="cd-alert cd-alert-danger" role="alert">
          {error.message}
        </div>
      )}

      {loading && !summary ? (
        <div className="cd-kpi-grid">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="cd-card">
              <div className="cd-grid-skeleton-bar" style={{ width: "55%", marginBottom: "0.75rem" }} />
              <div className="cd-grid-skeleton-bar" style={{ width: "35%", height: "26px" }} />
            </div>
          ))}
        </div>
      ) : (
        <div className="cd-kpi-grid">
          {kpis.map((item) => (
            <button
              key={item.label}
              type="button"
              className="cd-kpi-card"
              onClick={() => navigate(item.route)}
            >
              <div className="cd-kpi-label">{item.label}</div>
              <div className="cd-kpi-value">{item.value}</div>
            </button>
          ))}
        </div>
      )}

      <div className="cd-card" style={{ marginTop: "1.25rem" }}>
        <h2 style={{ marginTop: 0, fontSize: "1.05rem" }}>Quick Actions</h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem" }}>
          <button
            type="button"
            className="cd-btn cd-btn-primary"
            onClick={() => navigate("/courses")}
          >
            Browse Courses
          </button>
          <button
            type="button"
            className="cd-btn cd-btn-secondary"
            onClick={() => navigate("/library")}
          >
            Digital Library
          </button>
          <button
            type="button"
            className="cd-btn cd-btn-secondary"
            onClick={() => navigate("/exams")}
          >
            Examinations
          </button>
          {user.role === "hod" && (
            <>
              <button
                type="button"
                className="cd-btn cd-btn-secondary"
                onClick={() => navigate("/users/new")}
              >
                Create User
              </button>
              <button
                type="button"
                className="cd-btn cd-btn-secondary"
                onClick={() => navigate("/approvals")}
              >
                Review Profiles
              </button>
            </>
          )}
          {user.role === "student" && (
            <button
              type="button"
              className="cd-btn cd-btn-secondary"
              onClick={() => navigate("/fees")}
            >
              View Fees & Payments
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
