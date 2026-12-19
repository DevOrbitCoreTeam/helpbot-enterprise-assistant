import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@apollo/client";
import { DASHBOARD_SUMMARY_QUERY } from "../graphql/operations";

export const DashboardPage: React.FC = () => {
  const { data, loading, error } = useQuery(DASHBOARD_SUMMARY_QUERY);
  const summary = data?.dashboardSummary;

  return (
    <div>
      {error && (
        <div className="notice-box danger" role="alert">
          {error.message || "Failed to load dashboard."}
        </div>
      )}

      {loading && (
        <div className="loading-state" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span>Loading dashboard metrics...</span>
        </div>
      )}

      {!loading && summary && summary.role === "hod" && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Total Students</div>
              <div className="kpi-value">{summary.metrics.totalStudents ?? 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Total Professors</div>
              <div className="kpi-value">{summary.metrics.totalProfessors ?? 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Active Courses</div>
              <div className="kpi-value">{summary.metrics.totalCourses ?? 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Pending Approvals</div>
              <div className="kpi-value crimson">
                {summary.metrics.pendingProfileApprovals ?? 0}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Course Registrations</div>
              <div className="kpi-value">{summary.metrics.courseRegistrations ?? 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Exam Attempts</div>
              <div className="kpi-value">{summary.metrics.examAttempts ?? 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Fees Collected</div>
              <div className="kpi-value accent">
                ${Number(summary.metrics.totalFeesCollected ?? 0).toFixed(2)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Outstanding Fees</div>
              <div className="kpi-value crimson">
                ${Number(summary.metrics.outstandingFees ?? 0).toFixed(2)}
              </div>
            </div>
          </div>

          <section className="card">
            <div className="card-header">
              <div>
                <h3>Administrative Operations</h3>
                <p className="card-subtitle">
                  Direct access to departmental management workflows.
                </p>
              </div>
            </div>
            <div className="toolbar">
              <Link className="btn btn-primary" to="/users/new">
                Add User Account
              </Link>
              <Link className="btn" to="/approvals">
                Review Profile Approvals
              </Link>
              <Link className="btn" to="/courses">
                Manage Courses
              </Link>
              <Link className="btn" to="/fees">
                Fee Collection Overview
              </Link>
              <Link className="btn" to="/exams">
                Examination Oversight
              </Link>
            </div>
          </section>
        </>
      )}

      {!loading && summary && summary.role === "professor" && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Assigned Courses</div>
              <div className="kpi-value accent">{summary.metrics.assignedCourses ?? 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Enrolled Students</div>
              <div className="kpi-value">{summary.metrics.enrolledStudents ?? 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Pending Activity Reviews</div>
              <div className="kpi-value crimson">
                {summary.metrics.pendingActivityReviews ?? 0}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Managed Examinations</div>
              <div className="kpi-value">{summary.metrics.managedExams ?? 0}</div>
            </div>
          </div>

          <section className="card">
            <div className="card-header">
              <div>
                <h3>Faculty Actions</h3>
                <p className="card-subtitle">
                  Profile verification status: <strong>{summary.profileStatus}</strong>
                </p>
              </div>
            </div>
            <div className="toolbar">
              <Link className="btn btn-primary" to="/courses/new">
                Create Course
              </Link>
              <Link className="btn" to="/exams/new">
                Create Examination
              </Link>
              <Link className="btn" to="/library/upload">
                Upload Library PDF
              </Link>
              <Link className="btn" to="/fees/new">
                Assign Student Fee
              </Link>
              <Link className="btn" to="/profile">
                My Profile
              </Link>
            </div>
          </section>
        </>
      )}

      {!loading && summary && summary.role === "student" && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Profile Status</div>
              <div className="kpi-value accent">{summary.profileStatus}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Registered Courses</div>
              <div className="kpi-value">{summary.metrics.registeredCourses ?? 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Completed Activities</div>
              <div className="kpi-value">{summary.metrics.completedActivities ?? 0}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Outstanding Fees</div>
              <div className="kpi-value crimson">
                ${Number(summary.metrics.outstandingBalance ?? 0).toFixed(2)}
              </div>
            </div>
          </div>

          <section className="card">
            <div className="card-header">
              <div>
                <h3>Student Services</h3>
                <p className="card-subtitle">
                  Access your profile, courses, library materials, fees, and examinations.
                </p>
              </div>
            </div>
            <div className="toolbar">
              <Link className="btn btn-primary" to="/profile">
                View My Profile
              </Link>
              <Link className="btn" to="/courses">
                Course Registration
              </Link>
              <Link className="btn" to="/library">
                Academic Library
              </Link>
              <Link className="btn" to="/fees">
                Fee Dashboard
              </Link>
              <Link className="btn" to="/exams">
                Online Exams
              </Link>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
