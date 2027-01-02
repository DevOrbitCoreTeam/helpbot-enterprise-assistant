import React from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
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
  Settings,
  ShieldCheck,
  TrendingUp,
  Upload,
  UserCheck,
  UserCircle2,
  Users,
} from "lucide-react";
import { AuthUser } from "../context/AuthContext";
import { formatCurrency } from "../utils/dashboardHelpers";
import { userHasPermission } from "../utils/permissions";

export interface RoleDashboardFeedItem {
  id: string;
  type: string;
  title: string;
  subtitle?: string | null;
  timestampLabel: string;
  category: string;
  priority: string;
  statusLabel: string;
  route: string;
}

export interface RoleDashboardCourseItem {
  id: number;
  code: string;
  name: string;
  professorName: string;
  departmentName?: string | null;
  academicYear: string;
  duration: string;
  enrolledStudents: number;
  activityCount: number;
  pendingReviews: number;
  averageProgress: number;
}

export interface DepartmentPerformanceSummary {
  overallPercent: number;
  passedPercent: number;
  failedPercent: number;
  evaluatedAttempts: number;
  feeCollectionPercent: number;
  activeCourseCount: number;
}

export interface HodDashboardDetails {
  departmentName?: string | null;
  departmentCode?: string | null;
  totalDepartments: number;
  totalUserTypes: number;
  activeUsersCount: number;
  libraryBookCount: number;
  attendanceRatePercent: number;
  performance: DepartmentPerformanceSummary;
  recentActivities: RoleDashboardFeedItem[];
  courses: RoleDashboardCourseItem[];
}

export interface ProfessorDashboardDetails {
  profileStatus: string;
  academicYear?: string | null;
  departmentName?: string | null;
  gradedSubmissions: number;
  totalSubmissions: number;
  libraryBookCount: number;
  upcomingClasses: RoleDashboardFeedItem[];
  recentUpdates: RoleDashboardFeedItem[];
  myCourses: RoleDashboardCourseItem[];
}

export interface DashboardMetricsRecord {
  totalStudents?: number | null;
  totalProfessors?: number | null;
  totalCourses?: number | null;
  pendingProfileApprovals?: number | null;
  courseRegistrations?: number | null;
  publishedExams?: number | null;
  examAttempts?: number | null;
  totalFeesAssigned?: number | null;
  totalFeesCollected?: number | null;
  outstandingFees?: number | null;
  assignedCourses?: number | null;
  enrolledStudents?: number | null;
  pendingActivityReviews?: number | null;
  managedExams?: number | null;
}

function renderFeedIcon(type: string) {
  switch (type) {
    case "exam":
      return <FileCheck2 size={15} aria-hidden="true" />;
    case "assignment":
      return <ClipboardCheck size={15} aria-hidden="true" />;
    case "profile":
      return <UserCheck size={15} aria-hidden="true" />;
    case "notice":
      return <Megaphone size={15} aria-hidden="true" />;
    case "fee":
      return <Receipt size={15} aria-hidden="true" />;
    default:
      return <AlertCircle size={15} aria-hidden="true" />;
  }
}

/* ==========================================================================
   1. HOD Dashboard View
   ========================================================================== */
export const HodDashboardView: React.FC<{
  metrics: DashboardMetricsRecord;
  hodData?: HodDashboardDetails | null;
  departmentDefaultsEnabled: boolean;
}> = ({ metrics, hodData, departmentDefaultsEnabled }) => {
  const totalStudents = metrics.totalStudents ?? 0;
  const totalProfessors = metrics.totalProfessors ?? 0;
  const totalCourses = metrics.totalCourses ?? 0;
  const pendingApprovals = metrics.pendingProfileApprovals ?? 0;
  const courseRegistrations = metrics.courseRegistrations ?? 0;
  const publishedExams = metrics.publishedExams ?? 0;
  const examAttempts = metrics.examAttempts ?? 0;
  const totalCollected = Number(metrics.totalFeesCollected ?? 0);
  const outstandingFees = Number(metrics.outstandingFees ?? 0);

  const departmentName = hodData?.departmentName || "Department";
  const attendanceRate = hodData?.attendanceRatePercent ?? 0;
  const performance = hodData?.performance ?? {
    overallPercent: attendanceRate,
    passedPercent: attendanceRate,
    failedPercent: 0,
    evaluatedAttempts: 0,
    feeCollectionPercent:
      totalCollected + outstandingFees > 0
        ? Math.round((totalCollected / (totalCollected + outstandingFees)) * 100)
        : 100,
    activeCourseCount: totalCourses,
  };
  const recentActivities = hodData?.recentActivities ?? [];
  const courses = hodData?.courses ?? [];

  return (
    <div className="student-dashboard">
      {departmentDefaultsEnabled && (
        <section className="dash-kpi-grid" aria-label="Department summary metrics">
          {/* 1. Department Overview */}
          <article className="dash-kpi-card">
            <div className="dash-kpi-top">
              <h2 className="dash-kpi-label">Department Overview</h2>
              <span className="dash-kpi-icon tone-brand" aria-hidden="true">
                <Building2 size={17} />
              </span>
            </div>
            <div className="dash-kpi-main">
              <div className="dash-kpi-value-row">
                <span className="dash-kpi-value tone-brand">
                  {totalCourses} {totalCourses === 1 ? "Course" : "Courses"}
                </span>
              </div>
              <div className="dash-kpi-meta-row">
                <span className="dash-pill tone-info">{departmentName}</span>
                {hodData?.departmentCode && (
                  <span className="dash-pill tone-neutral">{hodData.departmentCode}</span>
                )}
              </div>
            </div>
            <div className="dash-kpi-footer">
              <span className="dash-kpi-footer-text">
                {courseRegistrations} active registrations
              </span>
              <Link className="dash-inline-link" to="/courses">
                View courses
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </article>

          {/* 2. Total Professors */}
          <article className="dash-kpi-card">
            <div className="dash-kpi-top">
              <h2 className="dash-kpi-label">Total Professors</h2>
              <span className="dash-kpi-icon tone-info" aria-hidden="true">
                <Users size={17} />
              </span>
            </div>
            <div className="dash-kpi-main">
              <div className="dash-kpi-value-row">
                <span className="dash-kpi-value">{totalProfessors}</span>
              </div>
              <div className="dash-kpi-meta-row">
                <span className="dash-pill tone-success">Active Faculty</span>
                {pendingApprovals > 0 && (
                  <span className="dash-pill tone-warning">
                    {pendingApprovals} Pending
                  </span>
                )}
              </div>
            </div>
            <div className="dash-kpi-footer">
              <span className="dash-kpi-footer-text">Faculty directory &amp; assignments</span>
              <Link className="dash-inline-link" to="/users">
                Manage faculty
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </article>

          {/* 3. Total Students */}
          <article className="dash-kpi-card">
            <div className="dash-kpi-top">
              <h2 className="dash-kpi-label">Total Students</h2>
              <span className="dash-kpi-icon tone-success" aria-hidden="true">
                <GraduationCap size={17} />
              </span>
            </div>
            <div className="dash-kpi-main">
              <div className="dash-kpi-value-row">
                <span className="dash-kpi-value">{totalStudents}</span>
              </div>
              <div className="dash-kpi-meta-row">
                <span className="dash-pill tone-neutral">
                  {courseRegistrations} Enrollments
                </span>
                <span className="dash-pill tone-info">{publishedExams} Exams</span>
              </div>
            </div>
            <div className="dash-kpi-footer">
              <span className="dash-kpi-footer-text">Student roster &amp; enrollment</span>
              <Link className="dash-inline-link" to="/users">
                Manage students
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </article>

          {/* 4. Attendance Rate */}
          <article className="dash-kpi-card">
            <div className="dash-kpi-top">
              <h2 className="dash-kpi-label">Attendance Rate</h2>
              <span
                className={`dash-kpi-icon tone-${attendanceRate >= 70 ? "success" : "warning"}`}
                aria-hidden="true"
              >
                <TrendingUp size={17} />
              </span>
            </div>
            <div className="dash-kpi-main">
              <div className="dash-kpi-value-row">
                <span
                  className={`dash-kpi-value tone-${attendanceRate >= 70 ? "success" : "brand"}`}
                >
                  {attendanceRate}%
                </span>
                <span
                  className={`dash-pill tone-${attendanceRate >= 70 ? "success" : "warning"}`}
                >
                  {attendanceRate >= 70 ? "On Track" : "In Progress"}
                </span>
              </div>
              <div
                className="dash-progress-track"
                role="progressbar"
                aria-valuenow={attendanceRate}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Department attendance and course participation rate"
              >
                <div
                  className={`dash-progress-fill ${attendanceRate >= 70 ? "tone-success" : ""}`}
                  style={{ width: `${attendanceRate}%` }}
                />
              </div>
            </div>
            <div className="dash-kpi-footer">
              <span className="dash-kpi-footer-text">Active course participation</span>
              <Link className="dash-inline-link" to="/courses">
                Details
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </article>
        </section>
      )}

      {/* Quick Access */}
      <section className="dash-section-card" aria-labelledby="hod-quick-access-heading">
        <div className="dash-section-header">
          <div>
            <h2 id="hod-quick-access-heading" className="dash-section-title">
              Quick Access
            </h2>
            <p className="dash-section-subtitle">
              Direct access to departmental management workflows
            </p>
          </div>
        </div>

        <div className="dash-services-grid cols-3">
          <Link className="dash-service-tile" to="/users">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <Users size={16} />
                </span>
                <div>
                  <div className="dash-service-name">Manage Faculty</div>
                  <div className="dash-service-desc">Professors &amp; Staff Accounts</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-info">{totalProfessors} Professors</span>
            </div>
          </Link>

          <Link className="dash-service-tile" to="/users">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <GraduationCap size={16} />
                </span>
                <div>
                  <div className="dash-service-name">Manage Students</div>
                  <div className="dash-service-desc">Student Directory &amp; Records</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-neutral">{totalStudents} Students</span>
            </div>
          </Link>

          <Link className="dash-service-tile" to="/approvals">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <Megaphone size={16} />
                </span>
                <div>
                  <div className="dash-service-name">Post Notice &amp; Approvals</div>
                  <div className="dash-service-desc">Profile Reviews &amp; Updates</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span
                className={`dash-pill tone-${pendingApprovals > 0 ? "warning" : "success"}`}
              >
                {pendingApprovals > 0 ? `${pendingApprovals} Pending` : "All Reviewed"}
              </span>
            </div>
          </Link>

          <Link className="dash-service-tile" to="/exams">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <BarChart3 size={16} />
                </span>
                <div>
                  <div className="dash-service-name">View Reports</div>
                  <div className="dash-service-desc">Examinations &amp; Results</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-neutral">{examAttempts} Attempts</span>
            </div>
          </Link>

          <Link className="dash-service-tile" to="/courses">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <BookOpen size={16} />
                </span>
                <div>
                  <div className="dash-service-name">View Assignments</div>
                  <div className="dash-service-desc">Courses &amp; Coursework</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-neutral">{totalCourses} Courses</span>
            </div>
          </Link>

          <Link className="dash-service-tile" to="/settings/general">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <Settings size={16} />
                </span>
                <div>
                  <div className="dash-service-name">Department Settings</div>
                  <div className="dash-service-desc">Preferences &amp; Defaults</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-neutral">Configure</span>
            </div>
          </Link>
        </div>
      </section>

      {/* Lower Two-Column Workspace */}
      <div className="dash-lower-grid">
        {/* Left Column: Department Performance + Department Courses */}
        <div className="dash-lower-right">
          <section className="dash-section-card" aria-labelledby="hod-performance-heading">
            <div className="dash-section-header">
              <div>
                <h2 id="hod-performance-heading" className="dash-section-title">
                  Department Performance
                </h2>
                <p className="dash-section-subtitle">
                  Overall student performance, pass ratio, and fee collection overview
                </p>
              </div>
              <Link className="dash-inline-link" to="/exams">
                View Details
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>

            <div className="dash-perf-grid">
              <div className="dash-perf-stat">
                <span className="dash-perf-stat-label">Overall Performance</span>
                <span className="dash-perf-stat-value tone-brand">
                  {performance.overallPercent}%
                </span>
                <span className="dash-perf-stat-meta">
                  {performance.evaluatedAttempts > 0
                    ? `${performance.evaluatedAttempts} evaluated attempts`
                    : "Coursework progress avg."}
                </span>
              </div>

              <div className="dash-perf-stat">
                <span className="dash-perf-stat-label">Passed Students</span>
                <span className="dash-perf-stat-value tone-success">
                  {performance.passedPercent}%
                </span>
                <span className="dash-perf-stat-meta">Meeting pass threshold</span>
              </div>

              <div className="dash-perf-stat">
                <span className="dash-perf-stat-label">Failed Students</span>
                <span
                  className={`dash-perf-stat-value ${
                    performance.failedPercent > 0 ? "tone-danger" : ""
                  }`}
                >
                  {performance.failedPercent}%
                </span>
                <span className="dash-perf-stat-meta">
                  {performance.failedPercent > 0 ? "Requires academic support" : "No failing records"}
                </span>
              </div>
            </div>

            <div className="dash-perf-bars">
              <div className="dash-perf-bar-block">
                <div className="dash-perf-bar-head">
                  <span>Student Pass Rate</span>
                  <strong>{performance.passedPercent}%</strong>
                </div>
                <div
                  className="dash-progress-track"
                  role="progressbar"
                  aria-valuenow={performance.passedPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Passed student percentage"
                >
                  <div
                    className="dash-progress-fill tone-success"
                    style={{ width: `${performance.passedPercent}%` }}
                  />
                </div>
              </div>

              <div className="dash-perf-bar-block">
                <div className="dash-perf-bar-head">
                  <span>
                    Fee Collection ({formatCurrency(totalCollected)} collected •{" "}
                    {formatCurrency(outstandingFees)} pending)
                  </span>
                  <strong>{performance.feeCollectionPercent}%</strong>
                </div>
                <div
                  className="dash-progress-track"
                  role="progressbar"
                  aria-valuenow={performance.feeCollectionPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Department fee collection rate"
                >
                  <div
                    className="dash-progress-fill"
                    style={{ width: `${performance.feeCollectionPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="dash-section-card" aria-labelledby="hod-courses-heading">
            <div className="dash-section-header">
              <div>
                <h2 id="hod-courses-heading" className="dash-section-title">
                  Department Courses
                </h2>
              </div>
              <Link className="dash-inline-link" to="/courses">
                View All Courses
              </Link>
            </div>

            {courses.length === 0 ? (
              <div className="dash-empty-state">
                <strong>No active department courses</strong>
                Create or assign courses to track enrollment and student progress here.
              </div>
            ) : (
              <div className="dash-course-list">
                {courses.slice(0, 4).map((course) => (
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
                        <span aria-hidden="true">•</span>
                        <span>{course.academicYear}</span>
                      </div>
                    </div>
                    <div className="dash-course-progress-col">
                      <div className="dash-course-badges">
                        <span className="dash-pill tone-neutral">
                          {course.enrolledStudents} Enrolled
                        </span>
                        <span className="dash-pill tone-info">
                          {course.averageProgress}% Avg.
                        </span>
                      </div>
                      <div
                        className="dash-progress-track dash-course-progress-bar"
                        role="progressbar"
                        aria-valuenow={course.averageProgress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${course.code} average progress`}
                      >
                        <div
                          className={`dash-progress-fill ${
                            course.averageProgress >= 100 ? "tone-success" : ""
                          }`}
                          style={{ width: `${course.averageProgress}%` }}
                        />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Department Activities */}
        <section className="dash-section-card" aria-labelledby="hod-activities-heading">
          <div className="dash-section-header">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Activity size={17} aria-hidden="true" />
              <h2 id="hod-activities-heading" className="dash-section-title">
                Department Activities
              </h2>
            </div>
          </div>

          {recentActivities.length === 0 ? (
            <div className="dash-empty-state">
              <strong>No recent department activities</strong>
              New assignment submissions, published exam results, and profile updates will appear
              here.
            </div>
          ) : (
            <div className="dash-feed-list">
              {recentActivities.map((item) => (
                <Link key={item.id} className="dash-feed-item" to={item.route}>
                  <div className="dash-feed-left">
                    <span className={`dash-feed-icon type-${item.type}`}>
                      {renderFeedIcon(item.type)}
                    </span>
                    <div>
                      <div className="dash-feed-title">{item.title}</div>
                      <div className="dash-feed-meta">
                        {item.subtitle ? `${item.subtitle} • ` : ""}
                        {item.timestampLabel}
                      </div>
                    </div>
                  </div>
                  <div className="dash-feed-right">
                    <span
                      className={`dash-pill tone-${
                        item.priority === "high" ? "warning" : "neutral"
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
      </div>
    </div>
  );
};

/* ==========================================================================
   2. Professor Dashboard View
   ========================================================================== */
export const ProfessorDashboardView: React.FC<{
  metrics: DashboardMetricsRecord;
  profileStatus: string;
  profData?: ProfessorDashboardDetails | null;
}> = ({ metrics, profileStatus, profData }) => {
  const assignedCourses = metrics.assignedCourses ?? 0;
  const enrolledStudents = metrics.enrolledStudents ?? 0;
  const pendingReviews = metrics.pendingActivityReviews ?? 0;
  const managedExams = metrics.managedExams ?? 0;

  const myCourses = profData?.myCourses ?? [];
  const upcomingClasses = profData?.upcomingClasses ?? [];
  const recentUpdates = profData?.recentUpdates ?? [];
  const gradedSubmissions = profData?.gradedSubmissions ?? 0;
  const totalSubmissions = profData?.totalSubmissions ?? pendingReviews;
  const gradingPercent =
    totalSubmissions > 0 ? Math.round((gradedSubmissions / totalSubmissions) * 100) : 100;
  const libraryBookCount = profData?.libraryBookCount ?? 0;
  const academicYear = profData?.academicYear ?? null;
  const primaryCourseRoute = myCourses.length > 0 ? `/courses/${myCourses[0].id}` : "/courses";

  return (
    <div className="student-dashboard">
      {/* 1. Professor KPI Summary Cards */}
      <section className="dash-kpi-grid" aria-label="Professor summary metrics">
        {/* A. Assigned Courses */}
        <article className="dash-kpi-card">
          <div className="dash-kpi-top">
            <h2 className="dash-kpi-label">Assigned Courses</h2>
            <span className="dash-kpi-icon tone-brand" aria-hidden="true">
              <BookOpen size={17} />
            </span>
          </div>
          <div className="dash-kpi-main">
            <div className="dash-kpi-value-row">
              <span className="dash-kpi-value tone-brand">{assignedCourses}</span>
              {academicYear && <span className="dash-pill tone-info">{academicYear}</span>}
            </div>
            <p className="dash-kpi-subtitle">
              {myCourses.length > 0
                ? myCourses
                    .slice(0, 3)
                    .map((c) => c.code)
                    .join(" • ")
                : "Courses assigned to your faculty profile"}
            </p>
          </div>
          <div className="dash-kpi-footer">
            <span className="dash-kpi-footer-text">Active teaching load</span>
            <Link className="dash-inline-link" to="/courses">
              View courses
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </article>

        {/* B. Enrolled Students */}
        <article className="dash-kpi-card">
          <div className="dash-kpi-top">
            <h2 className="dash-kpi-label">Enrolled Students</h2>
            <span className="dash-kpi-icon tone-info" aria-hidden="true">
              <Users size={17} />
            </span>
          </div>
          <div className="dash-kpi-main">
            <div className="dash-kpi-value-row">
              <span className="dash-kpi-value">{enrolledStudents}</span>
            </div>
            <div className="dash-kpi-meta-row">
              {profData?.departmentName && (
                <span className="dash-pill tone-neutral">{profData.departmentName}</span>
              )}
              <span className="dash-pill tone-info">Active Roster</span>
            </div>
          </div>
          <div className="dash-kpi-footer">
            <span className="dash-kpi-footer-text">Across your assigned courses</span>
            <Link className="dash-inline-link" to="/courses">
              View students
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </article>

        {/* C. Pending Activity Reviews */}
        <article className="dash-kpi-card">
          <div className="dash-kpi-top">
            <h2 className="dash-kpi-label">Pending Activity Reviews</h2>
            <span
              className={`dash-kpi-icon tone-${pendingReviews > 0 ? "warning" : "success"}`}
              aria-hidden="true"
            >
              <ClipboardCheck size={17} />
            </span>
          </div>
          <div className="dash-kpi-main">
            <div className="dash-kpi-value-row">
              <span
                className={`dash-kpi-value tone-${pendingReviews > 0 ? "warning" : "success"}`}
              >
                {pendingReviews}
              </span>
              <span
                className={`dash-pill tone-${pendingReviews > 0 ? "warning" : "success"}`}
              >
                {pendingReviews > 0 ? "Awaiting Review" : "All Graded"}
              </span>
            </div>
            <div
              className="dash-progress-track"
              role="progressbar"
              aria-valuenow={gradingPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Activity grading completion"
            >
              <div
                className={`dash-progress-fill ${pendingReviews === 0 ? "tone-success" : ""}`}
                style={{ width: `${gradingPercent}%` }}
              />
            </div>
          </div>
          <div className="dash-kpi-footer">
            <span className="dash-kpi-footer-text">
              {gradedSubmissions}/{totalSubmissions} submissions reviewed
            </span>
            <Link className="dash-inline-link" to={primaryCourseRoute}>
              Review
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </article>

        {/* D. Managed Examinations */}
        <article className="dash-kpi-card">
          <div className="dash-kpi-top">
            <h2 className="dash-kpi-label">Managed Examinations</h2>
            <span className="dash-kpi-icon tone-success" aria-hidden="true">
              <FileCheck2 size={17} />
            </span>
          </div>
          <div className="dash-kpi-main">
            <div className="dash-kpi-value-row">
              <span className="dash-kpi-value">{managedExams}</span>
            </div>
            <div className="dash-kpi-meta-row">
              <span
                className={`dash-pill tone-${
                  profileStatus === "Approved" ? "success" : "warning"
                }`}
              >
                Profile: {profileStatus}
              </span>
            </div>
          </div>
          <div className="dash-kpi-footer">
            <span className="dash-kpi-footer-text">Assessments &amp; evaluations</span>
            <Link className="dash-inline-link" to="/exams">
              Manage exams
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </article>
      </section>

      {/* 2. Quick Access */}
      <section className="dash-section-card" aria-labelledby="prof-quick-access-heading">
        <div className="dash-section-header">
          <div>
            <h2 id="prof-quick-access-heading" className="dash-section-title">
              Quick Access
            </h2>
            <p className="dash-section-subtitle">
              Faculty actions and teaching workflows
            </p>
          </div>
        </div>

        <div className="dash-services-grid">
          <Link className="dash-service-tile" to="/courses">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <UserCheck size={16} />
                </span>
                <div>
                  <div className="dash-service-name">Take Attendance</div>
                  <div className="dash-service-desc">Course Sessions &amp; Roster</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-info">{assignedCourses} Courses</span>
            </div>
          </Link>

          <Link className="dash-service-tile" to={primaryCourseRoute}>
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <ClipboardCheck size={16} />
                </span>
                <div>
                  <div className="dash-service-name">Create Assignment</div>
                  <div className="dash-service-desc">Publish Course Tasks</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-neutral">Coursework</span>
            </div>
          </Link>

          <Link className="dash-service-tile" to="/courses">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <Users size={16} />
                </span>
                <div>
                  <div className="dash-service-name">View Students</div>
                  <div className="dash-service-desc">Enrolled Learners &amp; Progress</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-neutral">{enrolledStudents} Students</span>
            </div>
          </Link>

          <Link className="dash-service-tile" to="/exams">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <FileCheck2 size={16} />
                </span>
                <div>
                  <div className="dash-service-name">View Results</div>
                  <div className="dash-service-desc">Exams &amp; Evaluations</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-neutral">{managedExams} Exams</span>
            </div>
          </Link>

          <Link className="dash-service-tile" to="/library/upload">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <Upload size={16} />
                </span>
                <div>
                  <div className="dash-service-name">Library PDFs</div>
                  <div className="dash-service-desc">Upload Study Materials</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-neutral">
                {libraryBookCount > 0 ? `${libraryBookCount} Titles` : "Upload"}
              </span>
            </div>
          </Link>
        </div>
      </section>

      {/* 3. Lower Two-Column Workspace */}
      <div className="dash-lower-grid">
        {/* Left Column: My Courses */}
        <section className="dash-section-card" aria-labelledby="prof-courses-heading">
          <div className="dash-section-header">
            <div>
              <h2 id="prof-courses-heading" className="dash-section-title">
                My Courses{academicYear ? ` (${academicYear})` : ""}
              </h2>
            </div>
            <Link className="dash-inline-link" to="/courses">
              View All Courses
            </Link>
          </div>

          {myCourses.length === 0 ? (
            <div className="dash-empty-state">
              <strong>No courses assigned yet</strong>
              Create a new course or contact your HOD office to receive course assignments.
            </div>
          ) : (
            <>
              <div className="dash-course-list">
                {myCourses.map((course) => (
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
                        <span>{course.academicYear}</span>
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
                          {course.enrolledStudents} Students
                        </span>
                        {course.pendingReviews > 0 ? (
                          <span className="dash-pill tone-warning">
                            {course.pendingReviews} To Grade
                          </span>
                        ) : (
                          <span className="dash-pill tone-info">
                            {course.activityCount} Tasks
                          </span>
                        )}
                      </div>
                      <div
                        className="dash-progress-track dash-course-progress-bar"
                        role="progressbar"
                        aria-valuenow={course.averageProgress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${course.code} class progress`}
                      >
                        <div
                          className={`dash-progress-fill ${
                            course.averageProgress >= 100 ? "tone-success" : ""
                          }`}
                          style={{ width: `${course.averageProgress}%` }}
                        />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>

              <div className="dash-academic-summary">
                <div className="dash-academic-summary-top">
                  <span>
                    <strong>Submission Grading Progress</strong>
                  </span>
                  <span>
                    {gradedSubmissions}/{totalSubmissions} Reviewed •{" "}
                    <strong>{gradingPercent}% Complete</strong>
                  </span>
                </div>
                <div
                  className="dash-progress-track"
                  role="progressbar"
                  aria-valuenow={gradingPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Overall grading progress"
                >
                  <div
                    className={`dash-progress-fill ${
                      gradingPercent === 100 ? "tone-success" : ""
                    }`}
                    style={{ width: `${gradingPercent}%` }}
                  />
                </div>
              </div>
            </>
          )}
        </section>

        {/* Right Column: Upcoming Classes + Recent Submissions */}
        <div className="dash-lower-right">
          <section className="dash-section-card" aria-labelledby="prof-upcoming-heading">
            <div className="dash-section-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <CalendarClock size={17} aria-hidden="true" />
                <h2 id="prof-upcoming-heading" className="dash-section-title">
                  Upcoming Classes
                </h2>
              </div>
              <Link className="dash-inline-link" to="/courses">
                View All
              </Link>
            </div>

            {upcomingClasses.length === 0 ? (
              <div className="dash-empty-state">
                <strong>No upcoming scheduled sessions</strong>
                Published course activities and upcoming examinations will appear here.
              </div>
            ) : (
              <div className="dash-feed-list">
                {upcomingClasses.map((item) => (
                  <Link key={item.id} className="dash-feed-item" to={item.route}>
                    <div className="dash-feed-left">
                      <span className={`dash-feed-icon type-${item.type}`}>
                        {renderFeedIcon(item.type)}
                      </span>
                      <div>
                        <div className="dash-feed-title">{item.title}</div>
                        <div className="dash-feed-meta">
                          {item.timestampLabel}
                          {item.subtitle ? ` • ${item.subtitle}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="dash-feed-right">
                      <span
                        className={`dash-pill tone-${
                          item.priority === "high" ? "warning" : "neutral"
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

          <section className="dash-section-card" aria-labelledby="prof-updates-heading">
            <div className="dash-section-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Activity size={17} aria-hidden="true" />
                <h2 id="prof-updates-heading" className="dash-section-title">
                  Recent Submissions
                </h2>
              </div>
            </div>

            {recentUpdates.length === 0 ? (
              <div className="dash-empty-state">
                <strong>No recent student submissions</strong>
                New assignment submissions from your enrolled students will appear here.
              </div>
            ) : (
              <div className="dash-feed-list">
                {recentUpdates.map((item) => (
                  <Link key={item.id} className="dash-feed-item" to={item.route}>
                    <div className="dash-feed-left">
                      <span className={`dash-feed-icon type-${item.type}`}>
                        {renderFeedIcon(item.type)}
                      </span>
                      <div>
                        <div className="dash-feed-title">{item.title}</div>
                        <div className="dash-feed-meta">
                          {item.subtitle ? `${item.subtitle} • ` : ""}
                          {item.timestampLabel}
                        </div>
                      </div>
                    </div>
                    <div className="dash-feed-right">
                      <span
                        className={`dash-pill tone-${
                          item.priority === "high" ? "warning" : "success"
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
        </div>
      </div>
    </div>
  );
};

/* ==========================================================================
   3. Super Admin Dashboard View
   ========================================================================== */
export const SuperAdminDashboardView: React.FC<{
  metrics: DashboardMetricsRecord;
  hodData?: HodDashboardDetails | null;
}> = ({ metrics, hodData }) => {
  const totalStudents = metrics.totalStudents ?? 0;
  const totalProfessors = metrics.totalProfessors ?? 0;
  const totalCourses = metrics.totalCourses ?? 0;
  const pendingApprovals = metrics.pendingProfileApprovals ?? 0;
  const courseRegistrations = metrics.courseRegistrations ?? 0;
  const publishedExams = metrics.publishedExams ?? 0;
  const examAttempts = metrics.examAttempts ?? 0;
  const totalCollected = Number(metrics.totalFeesCollected ?? 0);
  const outstandingFees = Number(metrics.outstandingFees ?? 0);

  const totalDepartments = hodData?.totalDepartments ?? 0;
  const totalUserTypes = hodData?.totalUserTypes ?? 0;
  const activeUsersCount = hodData?.activeUsersCount ?? totalStudents + totalProfessors;
  const feeCollectionPercent =
    hodData?.performance?.feeCollectionPercent ??
    (totalCollected + outstandingFees > 0
      ? Math.round((totalCollected / (totalCollected + outstandingFees)) * 100)
      : 100);
  const performance = hodData?.performance ?? {
    overallPercent: hodData?.attendanceRatePercent ?? 0,
    passedPercent: hodData?.attendanceRatePercent ?? 0,
    failedPercent: 0,
    evaluatedAttempts: 0,
    feeCollectionPercent,
    activeCourseCount: totalCourses,
  };
  const recentActivities = hodData?.recentActivities ?? [];
  const courses = hodData?.courses ?? [];

  return (
    <div className="student-dashboard">
      {/* 1. Platform KPI Summary Cards */}
      <section className="dash-kpi-grid" aria-label="Institution summary metrics">
        <article className="dash-kpi-card">
          <div className="dash-kpi-top">
            <h2 className="dash-kpi-label">Total Students</h2>
            <span className="dash-kpi-icon tone-brand" aria-hidden="true">
              <GraduationCap size={17} />
            </span>
          </div>
          <div className="dash-kpi-main">
            <div className="dash-kpi-value-row">
              <span className="dash-kpi-value tone-brand">{totalStudents}</span>
            </div>
            <div className="dash-kpi-meta-row">
              <span className="dash-pill tone-info">
                {courseRegistrations} Enrollments
              </span>
            </div>
          </div>
          <div className="dash-kpi-footer">
            <span className="dash-kpi-footer-text">{activeUsersCount} active accounts</span>
            <Link className="dash-inline-link" to="/users">
              Manage users
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </article>

        <article className="dash-kpi-card">
          <div className="dash-kpi-top">
            <h2 className="dash-kpi-label">Total Professors</h2>
            <span className="dash-kpi-icon tone-info" aria-hidden="true">
              <Users size={17} />
            </span>
          </div>
          <div className="dash-kpi-main">
            <div className="dash-kpi-value-row">
              <span className="dash-kpi-value">{totalProfessors}</span>
            </div>
            <div className="dash-kpi-meta-row">
              <span className="dash-pill tone-neutral">
                {totalDepartments} {totalDepartments === 1 ? "Department" : "Departments"}
              </span>
              <span className="dash-pill tone-info">{totalUserTypes} Roles</span>
            </div>
          </div>
          <div className="dash-kpi-footer">
            <span className="dash-kpi-footer-text">Faculty &amp; role governance</span>
            <Link className="dash-inline-link" to="/access-control">
              Access control
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </article>

        <article className="dash-kpi-card">
          <div className="dash-kpi-top">
            <h2 className="dash-kpi-label">Active Courses</h2>
            <span className="dash-kpi-icon tone-success" aria-hidden="true">
              <BookOpen size={17} />
            </span>
          </div>
          <div className="dash-kpi-main">
            <div className="dash-kpi-value-row">
              <span className="dash-kpi-value">{totalCourses}</span>
            </div>
            <div className="dash-kpi-meta-row">
              <span className="dash-pill tone-neutral">{publishedExams} Published Exams</span>
              {pendingApprovals > 0 && (
                <span className="dash-pill tone-warning">{pendingApprovals} Approvals</span>
              )}
            </div>
          </div>
          <div className="dash-kpi-footer">
            <span className="dash-kpi-footer-text">{examAttempts} total exam attempts</span>
            <Link className="dash-inline-link" to="/courses">
              View courses
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </article>

        <article className="dash-kpi-card">
          <div className="dash-kpi-top">
            <h2 className="dash-kpi-label">Fee Collection</h2>
            <span
              className={`dash-kpi-icon tone-${outstandingFees <= 0 ? "success" : "warning"}`}
              aria-hidden="true"
            >
              <CreditCard size={17} />
            </span>
          </div>
          <div className="dash-kpi-main">
            <div className="dash-kpi-value-row">
              <span className="dash-kpi-value tone-success">
                {formatCurrency(totalCollected)}
              </span>
            </div>
            <div className="dash-kpi-meta-row">
              <span
                className={`dash-pill tone-${outstandingFees <= 0 ? "success" : "warning"}`}
              >
                {outstandingFees <= 0 && <CheckCircle2 size={12} aria-hidden="true" />}
                {feeCollectionPercent}% Collected
              </span>
            </div>
            <div
              className="dash-progress-track"
              role="progressbar"
              aria-valuenow={feeCollectionPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Institution fee collection rate"
            >
              <div
                className="dash-progress-fill tone-success"
                style={{ width: `${feeCollectionPercent}%` }}
              />
            </div>
          </div>
          <div className="dash-kpi-footer">
            <span className="dash-kpi-footer-text">
              {formatCurrency(outstandingFees)} outstanding
            </span>
            <Link className="dash-inline-link" to="/fees">
              View fees
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </article>
      </section>

      {/* 2. Platform Administration Quick Access */}
      <section className="dash-section-card" aria-labelledby="admin-quick-access-heading">
        <div className="dash-section-header">
          <div>
            <h2 id="admin-quick-access-heading" className="dash-section-title">
              Platform Administration
            </h2>
            <p className="dash-section-subtitle">
              System-wide governance, user management, and academic oversight
            </p>
          </div>
        </div>

        <div className="dash-services-grid cols-3">
          <Link className="dash-service-tile" to="/access-control">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <ShieldCheck size={16} />
                </span>
                <div>
                  <div className="dash-service-name">Access Control</div>
                  <div className="dash-service-desc">User Types &amp; Permission Matrix</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-info">{totalUserTypes} Roles</span>
            </div>
          </Link>

          <Link className="dash-service-tile" to="/users">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <Users size={16} />
                </span>
                <div>
                  <div className="dash-service-name">User Management</div>
                  <div className="dash-service-desc">Accounts &amp; Department Directory</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-neutral">{activeUsersCount} Active</span>
            </div>
          </Link>

          <Link className="dash-service-tile" to="/approvals">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <UserCheck size={16} />
                </span>
                <div>
                  <div className="dash-service-name">Profile Approvals</div>
                  <div className="dash-service-desc">Verification &amp; Lock Control</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span
                className={`dash-pill tone-${pendingApprovals > 0 ? "warning" : "success"}`}
              >
                {pendingApprovals > 0 ? `${pendingApprovals} Pending` : "All Reviewed"}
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
                  <div className="dash-service-name">Courses &amp; LMS</div>
                  <div className="dash-service-desc">Curriculum &amp; Activities</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-neutral">{totalCourses} Courses</span>
            </div>
          </Link>

          <Link className="dash-service-tile" to="/fees">
            <div className="dash-service-tile-top">
              <div className="dash-service-tile-head">
                <span className="dash-service-icon" aria-hidden="true">
                  <Receipt size={16} />
                </span>
                <div>
                  <div className="dash-service-name">Fee Management</div>
                  <div className="dash-service-desc">Billing &amp; Settlement Tracking</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-success">{feeCollectionPercent}% Collected</span>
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
                  <div className="dash-service-desc">Schedules &amp; Evaluations</div>
                </div>
              </div>
              <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
            </div>
            <div>
              <span className="dash-pill tone-neutral">{examAttempts} Attempts</span>
            </div>
          </Link>
        </div>
      </section>

      {/* 3. Lower Two-Column Workspace */}
      <div className="dash-lower-grid">
        <div className="dash-lower-right">
          <section className="dash-section-card" aria-labelledby="admin-perf-heading">
            <div className="dash-section-header">
              <div>
                <h2 id="admin-perf-heading" className="dash-section-title">
                  Institution Performance
                </h2>
                <p className="dash-section-subtitle">
                  Academic pass metrics and fee collection across all departments
                </p>
              </div>
              <Link className="dash-inline-link" to="/exams">
                View Details
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>

            <div className="dash-perf-grid">
              <div className="dash-perf-stat">
                <span className="dash-perf-stat-label">Overall Score</span>
                <span className="dash-perf-stat-value tone-brand">
                  {performance.overallPercent}%
                </span>
                <span className="dash-perf-stat-meta">Institution average</span>
              </div>
              <div className="dash-perf-stat">
                <span className="dash-perf-stat-label">Passed Rate</span>
                <span className="dash-perf-stat-value tone-success">
                  {performance.passedPercent}%
                </span>
                <span className="dash-perf-stat-meta">Evaluated assessments</span>
              </div>
              <div className="dash-perf-stat">
                <span className="dash-perf-stat-label">Failed Rate</span>
                <span
                  className={`dash-perf-stat-value ${
                    performance.failedPercent > 0 ? "tone-danger" : ""
                  }`}
                >
                  {performance.failedPercent}%
                </span>
                <span className="dash-perf-stat-meta">Needs follow-up</span>
              </div>
            </div>
          </section>

          <section className="dash-section-card" aria-labelledby="admin-courses-heading">
            <div className="dash-section-header">
              <div>
                <h2 id="admin-courses-heading" className="dash-section-title">
                  Active Courses
                </h2>
              </div>
              <Link className="dash-inline-link" to="/courses">
                View All Courses
              </Link>
            </div>
            {courses.length === 0 ? (
              <div className="dash-empty-state">
                <strong>No courses available</strong>
                Courses created across departments will appear here.
              </div>
            ) : (
              <div className="dash-course-list">
                {courses.slice(0, 4).map((course) => (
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
                        <span>{course.professorName}</span>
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
                          {course.enrolledStudents} Enrolled
                        </span>
                        <span className="dash-pill tone-info">
                          {course.averageProgress}% Avg.
                        </span>
                      </div>
                      <div
                        className="dash-progress-track dash-course-progress-bar"
                        role="progressbar"
                        aria-valuenow={course.averageProgress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${course.code} average progress`}
                      >
                        <div
                          className="dash-progress-fill"
                          style={{ width: `${course.averageProgress}%` }}
                        />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>

        <section className="dash-section-card" aria-labelledby="admin-activities-heading">
          <div className="dash-section-header">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Activity size={17} aria-hidden="true" />
              <h2 id="admin-activities-heading" className="dash-section-title">
                Recent Platform Activities
              </h2>
            </div>
          </div>

          {recentActivities.length === 0 ? (
            <div className="dash-empty-state">
              <strong>No recent platform activity</strong>
              Coursework, exam publications, profile reviews, and library updates will appear here.
            </div>
          ) : (
            <div className="dash-feed-list">
              {recentActivities.map((item) => (
                <Link key={item.id} className="dash-feed-item" to={item.route}>
                  <div className="dash-feed-left">
                    <span className={`dash-feed-icon type-${item.type}`}>
                      {renderFeedIcon(item.type)}
                    </span>
                    <div>
                      <div className="dash-feed-title">{item.title}</div>
                      <div className="dash-feed-meta">
                        {item.subtitle ? `${item.subtitle} • ` : ""}
                        {item.timestampLabel}
                      </div>
                    </div>
                  </div>
                  <div className="dash-feed-right">
                    <span
                      className={`dash-pill tone-${
                        item.priority === "high" ? "warning" : "neutral"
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
      </div>
    </div>
  );
};

/* ==========================================================================
   4. Custom Role Dashboard View (Strictly Permission-Scoped)
   ========================================================================== */
export const CustomRoleDashboardView: React.FC<{
  user: AuthUser | null;
  metrics: DashboardMetricsRecord;
  hodData?: HodDashboardDetails | null;
}> = ({ user, metrics, hodData }) => {
  const canViewUsers = userHasPermission(user, "users.view");
  const canViewApprovals = userHasPermission(user, "approvals.view");
  const canViewCourses = userHasPermission(user, "courses.view");
  const canViewLibrary = userHasPermission(user, "library.view");
  const canViewFees = userHasPermission(user, "fees.view");
  const canViewExams = userHasPermission(user, "exams.view");
  const canViewProfile = userHasPermission(user, "profile.view");

  const recentActivities = (hodData?.recentActivities ?? []).filter((item) => {
    if (item.route.startsWith("/courses")) return canViewCourses;
    if (item.route.startsWith("/exams")) return canViewExams;
    if (item.route.startsWith("/approvals")) return canViewApprovals;
    if (item.route.startsWith("/library")) return canViewLibrary;
    if (item.route.startsWith("/fees")) return canViewFees;
    return true;
  });

  return (
    <div className="student-dashboard">
      <section className="dash-kpi-grid" aria-label="Workspace summary metrics">
        {canViewUsers && (
          <article className="dash-kpi-card">
            <div className="dash-kpi-top">
              <h2 className="dash-kpi-label">Active Users</h2>
              <span className="dash-kpi-icon tone-brand" aria-hidden="true">
                <Users size={17} />
              </span>
            </div>
            <div className="dash-kpi-main">
              <div className="dash-kpi-value-row">
                <span className="dash-kpi-value tone-brand">
                  {hodData?.activeUsersCount ??
                    (metrics.totalStudents ?? 0) + (metrics.totalProfessors ?? 0)}
                </span>
              </div>
              <div className="dash-kpi-meta-row">
                <span className="dash-pill tone-neutral">
                  {metrics.totalStudents ?? 0} Students • {metrics.totalProfessors ?? 0} Faculty
                </span>
              </div>
            </div>
            <div className="dash-kpi-footer">
              <span className="dash-kpi-footer-text">Directory access</span>
              <Link className="dash-inline-link" to="/users">
                View users
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </article>
        )}

        {canViewCourses && (
          <article className="dash-kpi-card">
            <div className="dash-kpi-top">
              <h2 className="dash-kpi-label">Active Courses</h2>
              <span className="dash-kpi-icon tone-info" aria-hidden="true">
                <BookOpen size={17} />
              </span>
            </div>
            <div className="dash-kpi-main">
              <div className="dash-kpi-value-row">
                <span className="dash-kpi-value">{metrics.totalCourses ?? 0}</span>
              </div>
              <div className="dash-kpi-meta-row">
                <span className="dash-pill tone-info">
                  {metrics.courseRegistrations ?? 0} Registrations
                </span>
              </div>
            </div>
            <div className="dash-kpi-footer">
              <span className="dash-kpi-footer-text">Course catalog</span>
              <Link className="dash-inline-link" to="/courses">
                Open courses
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </article>
        )}

        {canViewApprovals && (
          <article className="dash-kpi-card">
            <div className="dash-kpi-top">
              <h2 className="dash-kpi-label">Pending Approvals</h2>
              <span className="dash-kpi-icon tone-warning" aria-hidden="true">
                <UserCheck size={17} />
              </span>
            </div>
            <div className="dash-kpi-main">
              <div className="dash-kpi-value-row">
                <span className="dash-kpi-value">{metrics.pendingProfileApprovals ?? 0}</span>
              </div>
              <div className="dash-kpi-meta-row">
                <span className="dash-pill tone-warning">Verification Queue</span>
              </div>
            </div>
            <div className="dash-kpi-footer">
              <span className="dash-kpi-footer-text">Profile review queue</span>
              <Link className="dash-inline-link" to="/approvals">
                Review
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </article>
        )}

        {canViewFees && (
          <article className="dash-kpi-card">
            <div className="dash-kpi-top">
              <h2 className="dash-kpi-label">Fees Collected</h2>
              <span className="dash-kpi-icon tone-success" aria-hidden="true">
                <CreditCard size={17} />
              </span>
            </div>
            <div className="dash-kpi-main">
              <div className="dash-kpi-value-row">
                <span className="dash-kpi-value tone-success">
                  {formatCurrency(Number(metrics.totalFeesCollected ?? 0))}
                </span>
              </div>
              <div className="dash-kpi-meta-row">
                <span className="dash-pill tone-neutral">
                  {formatCurrency(Number(metrics.outstandingFees ?? 0))} Pending
                </span>
              </div>
            </div>
            <div className="dash-kpi-footer">
              <span className="dash-kpi-footer-text">Fee management</span>
              <Link className="dash-inline-link" to="/fees">
                View fees
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </article>
        )}

        {!canViewUsers && !canViewCourses && !canViewApprovals && !canViewFees && (
          <article className="dash-kpi-card">
            <div className="dash-kpi-top">
              <h2 className="dash-kpi-label">Workspace Role</h2>
              <span className="dash-kpi-icon tone-brand" aria-hidden="true">
                <UserCircle2 size={17} />
              </span>
            </div>
            <div className="dash-kpi-main">
              <div className="dash-kpi-value-row">
                <span className="dash-kpi-value tone-brand">
                  {user?.userTypeName || "Custom User"}
                </span>
              </div>
              <p className="dash-kpi-subtitle">Scoped to your assigned permissions</p>
            </div>
            <div className="dash-kpi-footer">
              <span className="dash-kpi-footer-text">Account settings</span>
              <Link className="dash-inline-link" to="/settings/general">
                Settings
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </article>
        )}
      </section>

      <section className="dash-section-card" aria-labelledby="custom-quick-access-heading">
        <div className="dash-section-header">
          <div>
            <h2 id="custom-quick-access-heading" className="dash-section-title">
              Quick Access
            </h2>
            <p className="dash-section-subtitle">
              Modules available for your {user?.userTypeName || "assigned"} role
            </p>
          </div>
        </div>

        <div className="dash-services-grid cols-3">
          {canViewProfile && (
            <Link className="dash-service-tile" to="/profile">
              <div className="dash-service-tile-top">
                <div className="dash-service-tile-head">
                  <span className="dash-service-icon" aria-hidden="true">
                    <UserCircle2 size={16} />
                  </span>
                  <div>
                    <div className="dash-service-name">My Profile</div>
                    <div className="dash-service-desc">Account Identity</div>
                  </div>
                </div>
                <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
              </div>
              <div>
                <span className="dash-pill tone-neutral">Profile</span>
              </div>
            </Link>
          )}
          {canViewUsers && (
            <Link className="dash-service-tile" to="/users">
              <div className="dash-service-tile-top">
                <div className="dash-service-tile-head">
                  <span className="dash-service-icon" aria-hidden="true">
                    <Users size={16} />
                  </span>
                  <div>
                    <div className="dash-service-name">User Management</div>
                    <div className="dash-service-desc">Directory &amp; Accounts</div>
                  </div>
                </div>
                <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
              </div>
              <div>
                <span className="dash-pill tone-neutral">Users</span>
              </div>
            </Link>
          )}
          {canViewCourses && (
            <Link className="dash-service-tile" to="/courses">
              <div className="dash-service-tile-top">
                <div className="dash-service-tile-head">
                  <span className="dash-service-icon" aria-hidden="true">
                    <BookOpen size={16} />
                  </span>
                  <div>
                    <div className="dash-service-name">Courses</div>
                    <div className="dash-service-desc">Catalog &amp; Coursework</div>
                  </div>
                </div>
                <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
              </div>
              <div>
                <span className="dash-pill tone-neutral">{metrics.totalCourses ?? 0} Courses</span>
              </div>
            </Link>
          )}
          {canViewLibrary && (
            <Link className="dash-service-tile" to="/library">
              <div className="dash-service-tile-top">
                <div className="dash-service-tile-head">
                  <span className="dash-service-icon" aria-hidden="true">
                    <Library size={16} />
                  </span>
                  <div>
                    <div className="dash-service-name">Academic Library</div>
                    <div className="dash-service-desc">Books &amp; Study PDFs</div>
                  </div>
                </div>
                <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
              </div>
              <div>
                <span className="dash-pill tone-neutral">
                  {hodData?.libraryBookCount ?? 0} Titles
                </span>
              </div>
            </Link>
          )}
          {canViewFees && (
            <Link className="dash-service-tile" to="/fees">
              <div className="dash-service-tile-top">
                <div className="dash-service-tile-head">
                  <span className="dash-service-icon" aria-hidden="true">
                    <Receipt size={16} />
                  </span>
                  <div>
                    <div className="dash-service-name">Fee Information</div>
                    <div className="dash-service-desc">Billing &amp; Records</div>
                  </div>
                </div>
                <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
              </div>
              <div>
                <span className="dash-pill tone-neutral">Fees</span>
              </div>
            </Link>
          )}
          {canViewExams && (
            <Link className="dash-service-tile" to="/exams">
              <div className="dash-service-tile-top">
                <div className="dash-service-tile-head">
                  <span className="dash-service-icon" aria-hidden="true">
                    <FileCheck2 size={16} />
                  </span>
                  <div>
                    <div className="dash-service-name">Online Exams</div>
                    <div className="dash-service-desc">Assessments &amp; Results</div>
                  </div>
                </div>
                <ChevronRight className="dash-service-chevron" size={16} aria-hidden="true" />
              </div>
              <div>
                <span className="dash-pill tone-neutral">{metrics.publishedExams ?? 0} Open</span>
              </div>
            </Link>
          )}
        </div>
      </section>

      {recentActivities.length > 0 && (
        <section className="dash-section-card" aria-labelledby="custom-activities-heading">
          <div className="dash-section-header">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Activity size={17} aria-hidden="true" />
              <h2 id="custom-activities-heading" className="dash-section-title">
                Recent Activities
              </h2>
            </div>
          </div>
          <div className="dash-feed-list">
            {recentActivities.map((item) => (
              <Link key={item.id} className="dash-feed-item" to={item.route}>
                <div className="dash-feed-left">
                  <span className={`dash-feed-icon type-${item.type}`}>
                    {renderFeedIcon(item.type)}
                  </span>
                  <div>
                    <div className="dash-feed-title">{item.title}</div>
                    <div className="dash-feed-meta">
                      {item.subtitle ? `${item.subtitle} • ` : ""}
                      {item.timestampLabel}
                    </div>
                  </div>
                </div>
                <div className="dash-feed-right">
                  <span className="dash-pill tone-neutral">{item.statusLabel}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
