import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@apollo/client";
import { Link } from "react-router-dom";
import {
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Upload,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { COURSE_DETAIL_QUERY, COURSES_QUERY } from "../graphql/operations";

interface AssignmentCourseSummary {
  id: number;
  code: string;
  name: string;
  professorName: string;
}

interface AssignmentSubmission {
  id: number;
  status: string;
}

interface CourseAssignment {
  id: number;
  title: string;
  deadline?: string | null;
  isPublished: boolean;
  mySubmission?: AssignmentSubmission | null;
  submissions?: AssignmentSubmission[];
}

interface AssignmentCourseDetail {
  id: number;
  enrolledStudents: Array<{ studentId: number }>;
  activities: CourseAssignment[];
}

interface CourseDetailResult {
  course: AssignmentCourseDetail;
}

interface CourseAssignmentResult {
  course: AssignmentCourseDetail | null;
  loading: boolean;
  error: string | null;
}

interface AssignmentRecord {
  activity: CourseAssignment;
  course: AssignmentCourseSummary;
  enrolledCount: number;
}

type AssignmentStatus =
  | "Draft"
  | "Published"
  | "Pending"
  | "Submitted"
  | "Under Review"
  | "Evaluated"
  | "Overdue";

const isEvaluated = (status: string) => status === "Evaluated" || status === "Graded";
const isUnderReview = (status: string) => status === "Under Review" || status === "UnderReview";
const isSubmitted = (status: string) =>
  status === "Submitted" || status === "LateSubmission" || status === "Late";

function deadlineTime(deadline?: string | null): number | null {
  if (!deadline) return null;
  const time = new Date(deadline).getTime();
  return Number.isNaN(time) ? null : time;
}

function getAssignmentStatus(
  record: AssignmentRecord,
  role: string,
  now: number
): AssignmentStatus {
  const { activity, enrolledCount } = record;
  if (!activity.isPublished) return "Draft";

  const deadline = deadlineTime(activity.deadline);
  const overdue = deadline !== null && deadline < now;
  if (role === "student") {
    const submission = activity.mySubmission;
    if (!submission) return overdue ? "Overdue" : "Pending";
    if (isEvaluated(submission.status)) return "Evaluated";
    if (isUnderReview(submission.status)) return "Under Review";
    return "Submitted";
  }

  const submissions = activity.submissions ?? [];
  if (
    enrolledCount > 0 &&
    submissions.length >= enrolledCount &&
    submissions.every((submission) => isEvaluated(submission.status))
  ) {
    return "Evaluated";
  }
  if (submissions.some((submission) => isUnderReview(submission.status))) return "Under Review";
  if (submissions.some((submission) => isSubmitted(submission.status))) return "Submitted";
  if (overdue && submissions.length < enrolledCount) return "Overdue";
  return "Published";
}

function statusTone(status: AssignmentStatus): string {
  switch (status) {
    case "Evaluated":
      return "success";
    case "Pending":
    case "Overdue":
      return "warning";
    case "Under Review":
      return "info";
    case "Submitted":
      return "brand";
    default:
      return "neutral";
  }
}

function formatDeadline(deadline?: string | null): string {
  const time = deadlineTime(deadline);
  return time === null
    ? "No deadline"
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(time);
}

const AssignmentCourseLoader: React.FC<{
  courseId: number;
  onResult: (courseId: number, result: CourseAssignmentResult) => void;
}> = ({ courseId, onResult }) => {
  const { data, loading, error } = useQuery<CourseDetailResult>(COURSE_DETAIL_QUERY, {
    variables: { id: courseId },
  });

  useEffect(() => {
    onResult(courseId, {
      course: data?.course ?? null,
      loading,
      error: error?.message ?? null,
    });
  }, [courseId, data?.course, loading, error?.message, onResult]);

  return null;
};

export const AssignmentDashboard: React.FC = () => {
  const { user } = useAuth();
  const { data, loading: coursesLoading, error: coursesError } = useQuery<{
    courses: AssignmentCourseSummary[];
  }>(COURSES_QUERY);
  const [courseResults, setCourseResults] = useState<Record<number, CourseAssignmentResult>>({});
  const courses = data?.courses ?? [];
  const role = user?.role ?? "student";

  const reportCourseResult = useCallback((courseId: number, result: CourseAssignmentResult) => {
    setCourseResults((current) => {
      const previous = current[courseId];
      if (
        previous?.course === result.course &&
        previous.loading === result.loading &&
        previous.error === result.error
      ) {
        return current;
      }
      return { ...current, [courseId]: result };
    });
  }, []);

  const courseLoaders = !coursesLoading
    ? courses.map((course) => (
        <AssignmentCourseLoader key={course.id} courseId={course.id} onResult={reportCourseResult} />
      ))
    : null;
  const courseDetailsLoading = courses.some(
    (course) => !courseResults[course.id] || courseResults[course.id].loading
  );
  const detailError = courses
    .map((course) => courseResults[course.id]?.error)
    .find((message) => message);

  const assignments = useMemo<AssignmentRecord[]>(() =>
    courses.flatMap((course) => {
      const detail = courseResults[course.id]?.course;
      if (!detail) return [];
      return detail.activities.map((activity) => ({
        activity,
        course,
        enrolledCount: detail.enrolledStudents.length,
      }));
    }), [courses, courseResults]);

  const now = Date.now();
  const statusFor = (record: AssignmentRecord) => getAssignmentStatus(record, role, now);
  const isActive = (record: AssignmentRecord) => {
    const deadline = deadlineTime(record.activity.deadline);
    return record.activity.isPublished && (deadline === null || deadline >= now);
  };
  const isPendingEvaluation = (submission: AssignmentSubmission) =>
    isSubmitted(submission.status) || isUnderReview(submission.status);
  const totalSubmissions = assignments.reduce(
    (total, record) => total + (record.activity.submissions?.length ?? 0),
    0
  );
  const pendingSubmissions = assignments.reduce(
    (total, record) =>
      total + (record.activity.submissions ?? []).filter(isPendingEvaluation).length,
    0
  );

  const studentCounts = assignments.reduce(
    (counts, record) => {
      const status = statusFor(record);
      if (status === "Pending" || status === "Overdue") counts.pending += 1;
      if (status === "Submitted" || status === "Under Review") counts.submitted += 1;
      if (status === "Evaluated") counts.evaluated += 1;
      return counts;
    },
    { pending: 0, submitted: 0, evaluated: 0 }
  );

  const metrics = role === "hod"
    ? [
        { label: "Total Assignments", value: assignments.length, icon: <FileText size={17} />, tone: "brand" },
        { label: "Active Assignments", value: assignments.filter(isActive).length, icon: <CalendarClock size={17} />, tone: "info" },
        { label: "Completed Assignments", value: assignments.filter((record) => statusFor(record) === "Evaluated").length, icon: <CheckCircle2 size={17} />, tone: "success" },
        { label: "Pending Submissions", value: pendingSubmissions, icon: <ClipboardCheck size={17} />, tone: "warning" },
      ]
    : role === "professor"
      ? [
          { label: "Total Assignments", value: assignments.length, icon: <FileText size={17} />, tone: "brand" },
          { label: "Active Assignments", value: assignments.filter(isActive).length, icon: <CalendarClock size={17} />, tone: "info" },
          { label: "Total Submissions", value: totalSubmissions, icon: <Upload size={17} />, tone: "success" },
          { label: "Pending Evaluations", value: pendingSubmissions, icon: <ClipboardCheck size={17} />, tone: "warning" },
        ]
      : [
          { label: "Total Assignments", value: assignments.filter((record) => record.activity.isPublished).length, icon: <FileText size={17} />, tone: "brand" },
          { label: "Pending Assignments", value: studentCounts.pending, icon: <CalendarClock size={17} />, tone: "warning" },
          { label: "Submitted Assignments", value: studentCounts.submitted, icon: <Upload size={17} />, tone: "info" },
          { label: "Evaluated Assignments", value: studentCounts.evaluated, icon: <CheckCircle2 size={17} />, tone: "success" },
        ];

  const courseActivityCounts = courses
    .map((course) => ({
      course,
      count: assignments.filter((record) => record.course.id === course.id && record.activity.isPublished).length,
    }))
    .filter((entry) => entry.count > 0)
    .sort((left, right) => right.count - left.count)
    .slice(0, 5);
  const maxCourseCount = Math.max(1, ...courseActivityCounts.map((entry) => entry.count));
  const upcomingAssignments = assignments
    .filter((record) => statusFor(record) !== "Draft")
    .sort((left, right) => {
      const leftDeadline = deadlineTime(left.activity.deadline) ?? Number.MAX_SAFE_INTEGER;
      const rightDeadline = deadlineTime(right.activity.deadline) ?? Number.MAX_SAFE_INTEGER;
      return leftDeadline - rightDeadline;
    })
    .slice(0, 8);

  if (coursesLoading) {
    return <p className="dash-empty-state" role="status">Loading assignment dashboard…</p>;
  }

  if (coursesError || detailError) {
    return (
      <>
        {courseLoaders}
        <div className="notice-box danger" role="alert">
          Could not load assignment dashboard: {coursesError?.message ?? detailError}
        </div>
      </>
    );
  }

  if (courseDetailsLoading) {
    return (
      <>
        {courseLoaders}
        <p className="dash-empty-state" role="status">Loading assignment activity…</p>
      </>
    );
  }

  const actions = role === "hod"
    ? [
        { label: "Assignment Index", description: "Review department assignments", href: "/assignments" },
        { label: "Student Submissions", description: "Monitor incoming work", href: "/assignments/submissions" },
        { label: "AI Reports", description: "View assignment insights", href: "/assignments/reports" },
      ]
    : role === "professor"
      ? [
          { label: "Create Assignment", description: "Prepare coursework for students", href: "/assignments/create" },
          { label: "Submissions", description: "Review student work", href: "/assignments/submissions" },
          { label: "Grading", description: "Evaluate and publish marks", href: "/assignments/grading" },
        ]
      : [
          { label: "Available Assignments", description: "See published coursework", href: "/assignments" },
          { label: "My Submissions", description: "Check submitted work", href: "/assignments/my-submissions" },
          { label: "Marks & Feedback", description: "Review evaluated work", href: "/assignments/grades" },
        ];

  return (
    <div className="student-dashboard assignment-dashboard">
      <section className="dash-kpi-grid" aria-label={`${role} assignment summary`}>
        {metrics.map((metric) => (
          <article className="dash-kpi-card" key={metric.label}>
            <div className="dash-kpi-top">
              <h2 className="dash-kpi-label">{metric.label}</h2>
              <span className={`dash-kpi-icon tone-${metric.tone}`} aria-hidden="true">{metric.icon}</span>
            </div>
            <div className="dash-kpi-main">
              <div className="dash-kpi-value-row">
                <span className="dash-kpi-value">{metric.value}</span>
              </div>
            </div>
          </article>
        ))}
      </section>

      {role === "student" && assignments.filter((record) => record.activity.isPublished).length > 0 && (
        <div className="notice-box info" role="status">
          {assignments.filter((record) => record.activity.isPublished).length} published assignment(s) are available. <Link to="/assignments">Review assignments</Link>.
        </div>
      )}
      {role === "student" && studentCounts.evaluated > 0 && (
        <div className="notice-box success" role="status">
          Marks and feedback are available for {studentCounts.evaluated} evaluated assignment(s). <Link to="/assignments/grades">View results</Link>.
        </div>
      )}
      {role === "student" && upcomingAssignments
        .filter((record) => {
          const deadline = deadlineTime(record.activity.deadline);
          return statusFor(record) === "Pending" && deadline !== null && deadline >= now && deadline - now <= 3 * 24 * 60 * 60 * 1000;
        })
        .slice(0, 1)
        .map((record) => (
          <div className="notice-box warning" role="status" key={`deadline-${record.activity.id}`}>
            Upcoming deadline: <strong>{record.activity.title}</strong> for {record.course.code} is due {formatDeadline(record.activity.deadline)}.
          </div>
        ))}

      <section className="dash-section-card" aria-labelledby="assignment-actions-title">
        <div className="dash-section-header">
          <div>
            <h2 id="assignment-actions-title" className="dash-section-title">Quick Actions</h2>
            <p className="dash-section-subtitle">Role-specific assignment tools</p>
          </div>
        </div>
        <div className="dash-services-grid cols-3">
          {actions.map((action) => (
            <Link className="dash-service-tile" to={action.href} key={action.href}>
              <div className="dash-service-name">{action.label}</div>
              <div className="dash-service-desc">{action.description}</div>
            </Link>
          ))}
        </div>
      </section>

      <div className="assignment-dashboard-lower-grid">
        <section className="dash-section-card" aria-labelledby="assignment-performance-title">
          <div className="dash-section-header">
            <div>
              <h2 id="assignment-performance-title" className="dash-section-title">Assignment Activity</h2>
              <p className="dash-section-subtitle">Published assignments by course</p>
            </div>
            <BarChart3 size={18} aria-hidden="true" />
          </div>
          {courseActivityCounts.length === 0 ? (
            <div className="dash-empty-state">No published assignments yet.</div>
          ) : (
            <div className="assignment-course-chart" role="img" aria-label="Published assignments by course">
              {courseActivityCounts.map(({ course, count }) => (
                <div className="assignment-chart-row" key={course.id}>
                  <span className="assignment-chart-label" title={`${course.code} — ${course.name}`}>{course.code}</span>
                  <div className="assignment-chart-track">
                    <div className="assignment-chart-bar" style={{ width: `${(count / maxCourseCount) * 100}%` }} />
                  </div>
                  <strong className="assignment-chart-value">{count}</strong>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="dash-section-card" aria-labelledby="assignment-list-title">
          <div className="dash-section-header">
            <div>
              <h2 id="assignment-list-title" className="dash-section-title">Assignment Summary</h2>
              <p className="dash-section-subtitle">Upcoming deadlines and current status</p>
            </div>
          </div>
          {upcomingAssignments.length === 0 ? (
            <div className="dash-empty-state">No assignments available for your courses.</div>
          ) : (
            <div className="assignment-summary-list">
              {upcomingAssignments.map((record) => {
                const status = statusFor(record);
                return (
                  <article className="assignment-summary-row" key={`${record.course.id}-${record.activity.id}`}>
                    <div className="assignment-summary-main">
                      <strong>{record.activity.title}</strong>
                      <span>{record.course.code} · {record.course.professorName}</span>
                    </div>
                    <span className="assignment-summary-deadline">{formatDeadline(record.activity.deadline)}</span>
                    <span className={`dash-pill tone-${statusTone(status)}`}>{status}</span>
                    <Link className="dash-inline-link" to={`/courses/${record.course.id}`}>View course</Link>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
      {courseLoaders}
    </div>
  );
};
