import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@apollo/client";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  FileCheck2,
  GraduationCap,
  Library,
  Megaphone,
  Receipt,
  UserCheck,
  UserCircle2,
} from "lucide-react";
import { DASHBOARD_SUMMARY_QUERY } from "../graphql/operations";
import { resolveProfilePhotoUrl } from "../graphql/client";
import { useAuth } from "../context/AuthContext";
import { DashboardSkeleton } from "../components/Skeletons";
import { getInitials } from "../utils/profileHelpers";
import { loadSettingsPreferences } from "../services/settingsPreferences";
import {
  formatShortDate,
  getFeeCardPresentation,
  getProfileCardPresentation,
} from "../utils/dashboardHelpers";

interface StudentDashboardCourse {
  id: number;
  code: string;
  name: string;
  professorName: string;
  departmentName?: string | null;
  academicYear: string;
  duration: string;
  registrationStatus: string;
  progressPercent: number;
  completedActivities: number;
  totalActivities: number;
}

interface StudentDashboardScheduleItem {
  id: string;
  type: string;
  title: string;
  subtitle?: string | null;
  dueAt?: string | null;
  dueLabel: string;
  module: string;
  priority: string;
  statusLabel: string;
  route: string;
}

interface StudentDashboardAnnouncement {
  id: string;
  title: string;
  description: string;
  publishedAt: string;
  isNew: boolean;
  category: string;
  priority: string;
  route: string;
}

function renderScheduleIcon(type: string) {
  switch (type) {
    case "exam":
      return <FileCheck2 size={15} aria-hidden="true" />;
    case "assignment":
      return <ClipboardCheck size={15} aria-hidden="true" />;
    case "fee":
      return <Receipt size={15} aria-hidden="true" />;
    default:
      return <AlertCircle size={15} aria-hidden="true" />;
  }
}

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { data, loading, error } = useQuery(DASHBOARD_SUMMARY_QUERY);
  const summary = data?.dashboardSummary;
  const [departmentDefaultsEnabled, setDepartmentDefaultsEnabled] = useState(() =>
    user?.role === "hod"
      ? loadSettingsPreferences(user.id, user.role).departmentDefaultsEnabled
      : true
  );

  useEffect(() => {
    if (user?.role === "hod") {
      setDepartmentDefaultsEnabled(
        loadSettingsPreferences(user.id, user.role).departmentDefaultsEnabled
      );
    } else {
      setDepartmentDefaultsEnabled(true);
    }
  }, [user?.id, user?.role]);

  const studentData = summary?.studentDashboard;
  const metrics = summary?.metrics;

  const profileStatus = studentData?.profile?.status ?? summary?.profileStatus ?? "Draft";
  const profileCompletion = studentData?.profile?.completionPercent ?? 0;
  const profilePhotoSrc = resolveProfilePhotoUrl(studentData?.profile?.photoUrl);
  const profilePresentation = getProfileCardPresentation(profileStatus, profileCompletion);

  const registeredCoursesCount = metrics?.registeredCourses ?? 0;
  const completedActivitiesCount = metrics?.completedActivities ?? 0;
  const totalActivitiesCount = metrics?.totalActivities ?? completedActivitiesCount;
  const pendingActivitiesCount =
    metrics?.pendingActivities ?? Math.max(0, totalActivitiesCount - completedActivitiesCount);
  const activityPercent =
    totalActivitiesCount > 0
      ? Math.round((completedActivitiesCount / totalActivitiesCount) * 100)
      : 0;

  const outstandingBalance = Number(metrics?.outstandingBalance ?? 0);
  const feePresentation = getFeeCardPresentation({
    outstandingBalance,
    feePaymentStatus: studentData?.feePaymentStatus,
    totalFeeItems: metrics?.totalFeeItems,
    paidReceiptCount: metrics?.paidReceiptCount,
    nextFeeDueDate: studentData?.nextFeeDueDate,
  });

  const activeCourses: StudentDashboardCourse[] = studentData?.activeCourses ?? [];
  const upcomingItems: StudentDashboardScheduleItem[] = studentData?.upcomingItems ?? [];
  const announcements: StudentDashboardAnnouncement[] = studentData?.announcements ?? [];
  const courseCodes: string[] = studentData?.courseCodes ?? [];
  const academicYear = studentData?.academicYear ?? null;
  const nextActivity = studentData?.nextActivity ?? null;
  const nextExamDate = formatShortDate(studentData?.nextExamAt);

  const libraryBookCount = metrics?.libraryBookCount;
  const libraryChipText =
    typeof libraryBookCount === "number" && libraryBookCount > 0
      ? `${libraryBookCount} ${libraryBookCount === 1 ? "Title" : "Titles"}`
      : "View Details";

  const examsChipText = nextExamDate
    ? `Next: ${nextExamDate}`
    : (metrics?.openExams ?? 0) > 0
      ? `${metrics.openExams} Open`
      : (metrics?.assignedExams ?? 0) > 0
        ? `${metrics.assignedExams} Assigned`
        : "View Details";

  return (
    <div>
      {error && (
        <div className="notice-box danger" role="alert">
          {error.message || "Failed to load dashboard."}
        </div>
      )}

      {loading && (
        <DashboardSkeleton
          kpiCount={user?.role === "hod" || user?.role === "super_admin" || user?.isSuperAdmin || user?.role === "custom" ? 8 : 4}
          role={user?.role}
        />
      )}

      {!loading && summary && (summary.role === "hod" || summary.role === "super_admin" || summary.role === "custom") && (
        <>
          {departmentDefaultsEnabled && (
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
          )}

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
        <div className="student-dashboard">
          {/* 1. Enriched KPI Summary Cards */}
          <section className="dash-kpi-grid" aria-label="Student summary metrics">
            {/* A. Profile Status */}
            <article className="dash-kpi-card">
              <div className="dash-kpi-top">
                <h2 className="dash-kpi-label">Profile Status</h2>
                <span className="dash-kpi-icon tone-brand" aria-hidden="true">
                  <UserCheck size={17} />
                </span>
              </div>

              <div className="dash-kpi-main">
                <div className="dash-kpi-value-row">
                  <span className="dash-kpi-value tone-brand">{profileStatus}</span>
                  <span className={`dash-pill tone-${profilePresentation.badgeTone}`}>
                    {profilePresentation.badgeText}
                  </span>
                </div>
                <p className="dash-kpi-subtitle">{profilePresentation.subtitleText}</p>
              </div>

              <div className="dash-progress-row">
                <div
                  className="dash-progress-track"
                  role="progressbar"
                  aria-valuenow={profileCompletion}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Profile completion percentage"
                >
                  <div
                    className={`dash-progress-fill ${profileStatus === "Approved" ? "tone-success" : ""}`}
                    style={{ width: `${profileCompletion}%` }}
                  />
                </div>
                <Link className="dash-inline-link" to="/profile">
                  {profileStatus === "Approved" ? "View profile" : "Update"}
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
                {profilePhotoSrc ? (
                  <img
                    src={profilePhotoSrc}
                    alt={`${user?.fullName || "Student"} avatar`}
                    className="dash-avatar-mini"
                  />
                ) : (
                  <span className="dash-avatar-initials" aria-hidden="true">
                    {getInitials(user?.fullName)}
                  </span>
                )}
              </div>
            </article>

            {/* B. Registered Courses */}
            <article className="dash-kpi-card">
              <div className="dash-kpi-top">
                <h2 className="dash-kpi-label">Registered Courses</h2>
                <span className="dash-kpi-icon tone-info" aria-hidden="true">
                  <GraduationCap size={17} />
                </span>
              </div>

              <div className="dash-kpi-main">
                <div className="dash-kpi-value-row">
                  <span className="dash-kpi-value">
                    {registeredCoursesCount}{" "}
                    {registeredCoursesCount === 1 ? "Course" : "Courses"}
                  </span>
                </div>
                <div className="dash-kpi-meta-row">
                  {academicYear && (
                    <span className="dash-pill tone-info">{academicYear}</span>
                  )}
                  <span className="dash-pill tone-neutral">
                    {studentData?.averageCourseProgress ?? 0}% Avg. Progress
                  </span>
                </div>
              </div>

              <div className="dash-kpi-footer">
                <span className="dash-kpi-footer-text">
                  {courseCodes.length > 0
                    ? courseCodes.slice(0, 3).join(" • ")
                    : "No active enrollments yet"}
                </span>
                <Link className="dash-inline-link" to="/courses">
                  View courses
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            </article>

            {/* C. Completed Activities */}
            <article className="dash-kpi-card">
              <div className="dash-kpi-top">
                <h2 className="dash-kpi-label">Completed Activities</h2>
                <span className="dash-kpi-icon tone-success" aria-hidden="true">
                  <ClipboardCheck size={17} />
                </span>
              </div>

              <div className="dash-kpi-main">
                <div className="dash-kpi-value-row">
                  <span className="dash-kpi-value">
                    {completedActivitiesCount} / {totalActivitiesCount} Tasks
                  </span>
                </div>
                <div className="dash-kpi-meta-row">
                  {pendingActivitiesCount > 0 ? (
                    <span className="dash-pill tone-warning">
                      {pendingActivitiesCount}{" "}
                      {pendingActivitiesCount === 1 ? "Pending Task" : "Pending Tasks"}
                    </span>
                  ) : (
                    <span className="dash-pill tone-success">
                      {totalActivitiesCount > 0 ? "All Tasks Completed" : "No Tasks Assigned"}
                    </span>
                  )}
                </div>
                <div
                  className="dash-progress-track"
                  role="progressbar"
                  aria-valuenow={activityPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Completed activities progress"
                >
                  <div
                    className={`dash-progress-fill ${activityPercent === 100 && totalActivitiesCount > 0 ? "tone-success" : ""}`}
                    style={{ width: `${activityPercent}%` }}
                  />
                </div>
              </div>

              <div className="dash-kpi-footer">
                {nextActivity ? (
                  <>
                    <span className="dash-kpi-footer-text">
                      Next: {nextActivity.courseCode} {nextActivity.title}
                      {nextActivity.deadline
                        ? ` (Due ${formatShortDate(nextActivity.deadline) ?? nextActivity.deadline})`
                        : ""}
                    </span>
                    <Link
                      className="dash-inline-link"
                      to={`/courses/${nextActivity.courseId}`}
                    >
                      Open
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </>
                ) : (
                  <>
                    <span className="dash-kpi-footer-text">
                      No pending activity deadlines
                    </span>
                    <Link className="dash-inline-link" to="/courses">
                      Courses
                      <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </>
                )}
              </div>
            </article>

            {/* D. Outstanding Fees */}
            <article className="dash-kpi-card">
              <div className="dash-kpi-top">
                <h2 className="dash-kpi-label">Outstanding Fees</h2>
                <span
                  className={`dash-kpi-icon tone-${feePresentation.tone}`}
                  aria-hidden="true"
                >
                  <CreditCard size={17} />
                </span>
              </div>

              <div className="dash-kpi-main">
                <div className="dash-kpi-value-row">
                  <span className={`dash-kpi-value tone-${feePresentation.tone}`}>
                    {feePresentation.formattedBalance}
                  </span>
                </div>
                <div className="dash-kpi-meta-row">
                  <span className={`dash-pill tone-${feePresentation.tone}`}>
                    {outstandingBalance <= 0 && (
                      <CheckCircle2 size={12} aria-hidden="true" />
                    )}
                    {feePresentation.badgeText}
                  </span>
                </div>
              </div>

              <div className="dash-kpi-footer">
                <span className="dash-kpi-footer-text">
                  {feePresentation.helperText}
                </span>
                <Link className="dash-inline-link" to="/fees">
                  {feePresentation.ctaLabel}
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            </article>
          </section>

          {/* 2. Interactive Student Services Tiles */}
          <section className="dash-section-card" aria-labelledby="student-services-heading">
            <div className="dash-section-header">
              <div>
                <h2 id="student-services-heading" className="dash-section-title">
                  Student Services
                </h2>
                <p className="dash-section-subtitle">
                  Quick access to essential modules and portals
                </p>
              </div>
            </div>

            <div className="dash-services-grid">
              <Link className="dash-service-tile" to="/profile">
                <div className="dash-service-tile-top">
                  <div className="dash-service-tile-head">
                    <span className="dash-service-icon" aria-hidden="true">
                      <UserCircle2 size={16} />
                    </span>
                    <div>
                      <div className="dash-service-name">My Profile</div>
                      <div className="dash-service-desc">Identity &amp; Verification</div>
                    </div>
                  </div>
                  <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
                </div>
                <div>
                  <span className={`dash-pill tone-${profilePresentation.badgeTone}`}>
                    {profileStatus} ({profileCompletion}%)
                  </span>
                </div>
              </Link>

              <Link className="dash-service-tile" to="/courses">
                <div className="dash-service-tile-top">
                  <div className="dash-service-tile-head">
                    <span className="dash-service-icon" aria-hidden="true">
                      <BookOpen size={16} />
                    </span>
                    <div>
                      <div className="dash-service-name">Course Registration</div>
                      <div className="dash-service-desc">Enrollment &amp; Schedules</div>
                    </div>
                  </div>
                  <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
                </div>
                <div>
                  <span className="dash-pill tone-neutral">
                    {registeredCoursesCount}{" "}
                    {registeredCoursesCount === 1 ? "Course" : "Courses"}
                  </span>
                </div>
              </Link>

              <Link className="dash-service-tile" to="/library">
                <div className="dash-service-tile-top">
                  <div className="dash-service-tile-head">
                    <span className="dash-service-icon" aria-hidden="true">
                      <Library size={16} />
                    </span>
                    <div>
                      <div className="dash-service-name">Academic Library</div>
                      <div className="dash-service-desc">Books &amp; Reading Lists</div>
                    </div>
                  </div>
                  <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
                </div>
                <div>
                  <span className="dash-pill tone-neutral">{libraryChipText}</span>
                </div>
              </Link>

              <Link className="dash-service-tile" to="/fees">
                <div className="dash-service-tile-top">
                  <div className="dash-service-tile-head">
                    <span className="dash-service-icon" aria-hidden="true">
                      <Receipt size={16} />
                    </span>
                    <div>
                      <div className="dash-service-name">Fee Information</div>
                      <div className="dash-service-desc">Payments &amp; Invoices</div>
                    </div>
                  </div>
                  <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
                </div>
                <div>
                  <span className={`dash-pill tone-${feePresentation.serviceChipTone}`}>
                    {feePresentation.serviceChipText}
                  </span>
                </div>
              </Link>

              <Link className="dash-service-tile" to="/exams">
                <div className="dash-service-tile-top">
                  <div className="dash-service-tile-head">
                    <span className="dash-service-icon" aria-hidden="true">
                      <FileCheck2 size={16} />
                    </span>
                    <div>
                      <div className="dash-service-name">Online Exams</div>
                      <div className="dash-service-desc">Tests &amp; Results</div>
                    </div>
                  </div>
                  <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
                </div>
                <div>
                  <span className="dash-pill tone-neutral">{examsChipText}</span>
                </div>
              </Link>
            </div>
          </section>

          {/* 3. Lower Two-Column Workspace: Active Courses + Schedule & Announcements */}
          <div className="dash-lower-grid">
            {/* Left Column: My Active Courses */}
            <section className="dash-section-card" aria-labelledby="active-courses-heading">
              <div className="dash-section-header">
                <div>
                  <h2 id="active-courses-heading" className="dash-section-title">
                    My Active Courses{academicYear ? ` (${academicYear})` : ""}
                  </h2>
                </div>
                <Link className="dash-inline-link" to="/courses">
                  View All Courses
                </Link>
              </div>

              {activeCourses.length === 0 ? (
                <div className="dash-empty-state">
                  <strong>No active course enrollments</strong>
                  Browse the course catalog to register for your term courses.
                </div>
              ) : (
                <>
                  <div className="dash-course-list">
                    {activeCourses.map((course) => (
                      <Link
                        key={course.id}
                        className="dash-course-item"
                        to={`/courses/${course.id}`}
                      >
                        <div className="dash-course-info">
                          <h3 className="dash-course-title">
                            {course.code}: {course.name}
                          </h3>
                          <div className="dash-course-meta">
                            <span>Instructor: {course.professorName}</span>
                            {course.duration && (
                              <>
                                <span aria-hidden="true">•</span>
                                <span>{course.duration}</span>
                              </>
                            )}
                            {course.departmentName && (
                              <>
                                <span aria-hidden="true">•</span>
                                <span>{course.departmentName}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="dash-course-progress-col">
                          <div className="dash-course-badges">
                            <span className="dash-pill tone-neutral">
                              {course.completedActivities}/{course.totalActivities} Activities
                            </span>
                            <span
                              className={`dash-pill tone-${
                                course.progressPercent >= 100 ? "success" : "info"
                              }`}
                            >
                              {course.progressPercent}% Complete
                            </span>
                          </div>
                          <div
                            className="dash-progress-track dash-course-progress-bar"
                            role="progressbar"
                            aria-valuenow={course.progressPercent}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={`${course.code} completion`}
                          >
                            <div
                              className={`dash-progress-fill ${
                                course.progressPercent >= 100 ? "tone-success" : ""
                              }`}
                              style={{ width: `${course.progressPercent}%` }}
                            />
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>

                  {/* Academic Progress Summary (real DB metrics only) */}
                  <div className="dash-academic-summary">
                    <div className="dash-academic-summary-top">
                      <span>
                        <strong>
                          Academic Progress{academicYear ? `: ${academicYear}` : ""}
                        </strong>
                      </span>
                      <span>
                        {completedActivitiesCount}/{totalActivitiesCount} Activities Completed •{" "}
                        <strong>{studentData?.averageCourseProgress ?? 0}% Overall</strong>
                      </span>
                    </div>
                    <div
                      className="dash-progress-track"
                      role="progressbar"
                      aria-valuenow={studentData?.averageCourseProgress ?? 0}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Overall course progress"
                    >
                      <div
                        className="dash-progress-fill"
                        style={{ width: `${studentData?.averageCourseProgress ?? 0}%` }}
                      />
                    </div>
                  </div>
                </>
              )}
            </section>

            {/* Right Column: Upcoming Schedule & Deadlines + Campus Announcements */}
            <div className="dash-lower-right">
              <section className="dash-section-card" aria-labelledby="upcoming-schedule-heading">
                <div className="dash-section-header">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <CalendarClock size={17} aria-hidden="true" />
                    <h2 id="upcoming-schedule-heading" className="dash-section-title">
                      Upcoming Schedule &amp; Deadlines
                    </h2>
                  </div>
                </div>

                {upcomingItems.length === 0 ? (
                  <div className="dash-empty-state">
                    <strong>All caught up</strong>
                    No upcoming examinations, assignment deadlines, or pending actions right now.
                  </div>
                ) : (
                  <div className="dash-feed-list">
                    {upcomingItems.map((item) => (
                      <Link key={item.id} className="dash-feed-item" to={item.route}>
                        <div className="dash-feed-left">
                          <span className={`dash-feed-icon type-${item.type}`}>
                            {renderScheduleIcon(item.type)}
                          </span>
                          <div>
                            <div className="dash-feed-title">{item.title}</div>
                            <div className="dash-feed-meta">
                              {item.dueLabel} • {item.module}
                            </div>
                          </div>
                        </div>
                        <div className="dash-feed-right">
                          <span
                            className={`dash-pill tone-${
                              item.priority === "high" ? "danger" : "neutral"
                            }`}
                          >
                            {item.statusLabel}
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              <section className="dash-section-card" aria-labelledby="campus-announcements-heading">
                <div className="dash-section-header">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Megaphone size={17} aria-hidden="true" />
                    <h2 id="campus-announcements-heading" className="dash-section-title">
                      Campus Announcements
                    </h2>
                  </div>
                </div>

                {announcements.length === 0 ? (
                  <div className="dash-empty-state">
                    <strong>No recent announcements</strong>
                    Published exam schedules, library additions, and course updates will appear
                    here.
                  </div>
                ) : (
                  <div className="dash-feed-list">
                    {announcements.map((ann) => (
                      <Link key={ann.id} className="dash-announcement-item" to={ann.route}>
                        <div className="dash-announcement-body">
                          <div className="dash-announcement-title-row">
                            <span className="dash-announcement-title">{ann.title}</span>
                            {ann.isNew && <span className="dash-pill tone-warning">New</span>}
                            <span className="dash-pill tone-neutral">{ann.category}</span>
                          </div>
                          <p className="dash-announcement-desc">{ann.description}</p>
                        </div>
                        <span className="dash-announcement-date">
                          {formatShortDate(ann.publishedAt) ?? ""}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
