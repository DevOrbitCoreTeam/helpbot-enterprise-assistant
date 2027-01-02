import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@apollo/client";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { SubmissionGradingControl } from "../components/SubmissionGradingControl";
import { fetchAssignmentHandoutBlobUrl, fetchSubmissionPdfBlobUrl } from "../graphql/client";
import { COURSE_DETAIL_QUERY, COURSES_QUERY, GRADE_SUBMISSION_MUTATION, UPDATE_ACTIVITY_MUTATION } from "../graphql/operations";

interface AssignmentCourse { id: number; code: string; name: string; departmentName?: string | null; professorName: string; }
interface AssignmentSubmission { id: number; studentName: string; status: string; submittedAt?: string | null; submissionFileName?: string | null; marksAwarded?: number | null; feedback?: string | null; }
interface CourseActivity { id: number; title: string; instructions?: string | null; contentMarkdown?: string | null; attachmentFileName?: string | null; deadline?: string | null; isPublished: boolean; maxMarks: number; mySubmission?: AssignmentSubmission | null; submissions?: AssignmentSubmission[]; }
interface CourseDetail { activities: CourseActivity[]; }
interface AssignmentRecord { course: AssignmentCourse; activity: CourseActivity; }
interface CourseResult { course: CourseDetail | null; loading: boolean; error: string | null; }
interface GradeDraft { marksAwarded: number; feedback: string; status: string; }

const isSubmitted = (status: string) => ["Submitted", "LateSubmission", "Late", "Under Review", "UnderReview", "Evaluated", "Graded"].includes(status);
const isEvaluated = (status: string) => status === "Evaluated" || status === "Graded";
const isUnderReview = (status: string) => status === "Under Review" || status === "UnderReview";

function AssignmentCourseLoader({ courseId, onResult }: { courseId: number; onResult: (courseId: number, result: CourseResult) => void; }) {
  const { data, loading, error } = useQuery<{ course: CourseDetail | null }>(COURSE_DETAIL_QUERY, { variables: { id: courseId } });
  useEffect(() => { onResult(courseId, { course: data?.course ?? null, loading, error: error?.message ?? null }); }, [courseId, data?.course, loading, error?.message, onResult]);
  return null;
}

export const AssignmentWorkspacePage: React.FC<{ title: string }> = ({ title }) => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const { data, loading, error } = useQuery<{ courses: AssignmentCourse[] }>(COURSES_QUERY);
  const [updateActivity] = useMutation(UPDATE_ACTIVITY_MUTATION);
  const [gradeSubmission] = useMutation(GRADE_SUBMISSION_MUTATION);
  const [results, setResults] = useState<Record<number, CourseResult>>({});
  const [resolvedEscalations, setResolvedEscalations] = useState<number[]>([]);
  const [actionError, setActionError] = useState("");
  const [gradeDrafts, setGradeDrafts] = useState<Record<number, GradeDraft>>({});
  const [gradeErrors, setGradeErrors] = useState<Record<number, string>>({});
  const [editingRecord, setEditingRecord] = useState<AssignmentRecord | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editInstructions, setEditInstructions] = useState("");
  const [editDeadline, setEditDeadline] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const courses = data?.courses ?? [];
  const reportResult = useCallback((courseId: number, result: CourseResult) => setResults((current) => ({ ...current, [courseId]: result })), []);
  const records = useMemo<AssignmentRecord[]>(() => courses.flatMap((course) => (results[course.id]?.course?.activities ?? []).map((activity) => ({ course, activity }))), [courses, results]);
  const recordsLoading = courses.some((course) => !results[course.id] || results[course.id].loading);
  const detailsError = courses.map((course) => results[course.id]?.error).find(Boolean);
  const role = user?.role ?? "student";
  const preselectedCourse = courses.find((course) => String(course.id) === searchParams.get("courseId"));
  const isHodIndex = title === "Assignments" && role === "hod";
  const courseUrl = (record: AssignmentRecord) => `/courses/${record.course.id}?tab=assignments`;
  const createUrl = (course: AssignmentCourse) => `/assignments/create?courseId=${course.id}`;
  const statusFor = (record: AssignmentRecord): string => {
    const { activity } = record;
    if (!activity.isPublished) return "Draft";
    const submissions = activity.submissions ?? [];
    if (role === "student") {
      const submission = activity.mySubmission;
      if (submission) return isEvaluated(submission.status) ? "Evaluated" : isUnderReview(submission.status) ? "Under Review" : "Submitted";
      return activity.deadline && new Date(activity.deadline).getTime() < Date.now() ? "Overdue" : "Pending";
    }
    if (submissions.length && submissions.every((submission) => isEvaluated(submission.status))) return "Evaluated";
    if (submissions.some((submission) => isUnderReview(submission.status))) return "Under Review";
    if (submissions.some((submission) => isSubmitted(submission.status))) return "Submitted";
    return activity.deadline && new Date(activity.deadline).getTime() < Date.now() ? "Overdue" : "Published";
  };
  const filteredRecords = useMemo(() => {
    if (title === "My Submissions") return records.filter(({ activity }) => activity.mySubmission && isSubmitted(activity.mySubmission.status));
    if (title === "Marks & Feedback") return records.filter(({ activity }) => activity.mySubmission && isEvaluated(activity.mySubmission.status));
    if (title === "Available Assignments") return records.filter(({ activity }) => activity.isPublished);
    if (title === "Submissions") return records.filter(({ activity }) => (activity.submissions ?? []).some((submission) => isSubmitted(submission.status)));
    if (title === "Grading") return records.filter(({ activity }) => (activity.submissions ?? []).some((submission) => isSubmitted(submission.status) && !isEvaluated(submission.status)));
    if (title === "Escalations") return records.filter((record) => statusFor(record) === "Overdue");
    return records;
  }, [records, title, role]);
  const refetchCourse = (courseId: number) => [{ query: COURSE_DETAIL_QUERY, variables: { id: courseId } }];
  const togglePublish = async (record: AssignmentRecord) => {
    setActionError("");
    try {
      await updateActivity({ variables: { activityId: record.activity.id, input: { isPublished: !record.activity.isPublished } }, refetchQueries: refetchCourse(record.course.id), awaitRefetchQueries: true });
    } catch (updateError) { setActionError(updateError instanceof Error ? updateError.message : "Could not update assignment status."); }
  };
  const beginEdit = (record: AssignmentRecord) => {
    setEditingRecord(record);
    setEditTitle(record.activity.title);
    setEditInstructions(record.activity.contentMarkdown ?? record.activity.instructions ?? "");
    setEditDeadline(record.activity.deadline?.slice(0, 10) ?? "");
    setActionError("");
  };
  const saveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingRecord) return;
    setSavingEdit(true);
    setActionError("");
    try {
      await updateActivity({ variables: { activityId: editingRecord.activity.id, input: { title: editTitle.trim(), contentMarkdown: editInstructions, deadline: editDeadline || null } }, refetchQueries: refetchCourse(editingRecord.course.id), awaitRefetchQueries: true });
      setEditingRecord(null);
    } catch (updateError) { setActionError(updateError instanceof Error ? updateError.message : "Could not save assignment changes."); }
    finally { setSavingEdit(false); }
  };
  const grade = async (submission: AssignmentSubmission, courseId: number): Promise<boolean> => {
    const draft = gradeDrafts[submission.id] ?? { marksAwarded: submission.marksAwarded ?? 0, feedback: submission.feedback ?? "", status: "Graded" };
    setGradeErrors((current) => ({ ...current, [submission.id]: "" }));
    try {
      await gradeSubmission({ variables: { submissionId: submission.id, marksAwarded: draft.marksAwarded, feedback: draft.feedback, status: draft.status }, refetchQueries: refetchCourse(courseId), awaitRefetchQueries: true });
      return true;
    } catch (gradeError) {
      setGradeErrors((current) => ({ ...current, [submission.id]: gradeError instanceof Error ? gradeError.message : "Could not save evaluation." }));
      return false;
    }
  };
  const downloadFile = async (id: number, filename: string, assignmentHandout: boolean) => {
    setActionError("");
    try {
      const url = assignmentHandout ? await fetchAssignmentHandoutBlobUrl(id, true) : await fetchSubmissionPdfBlobUrl(id, true);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (downloadError) { setActionError(downloadError instanceof Error ? downloadError.message : "Could not download the requested file."); }
  };

  if (title === "Create Assignment" && preselectedCourse) return <Navigate to={`/courses/${preselectedCourse.id}?tab=assignments&action=create`} replace />;
  if (title === "AI Reports" || title === "AI Evaluation") return <section className="card"><div className="card-header"><div><h3>{title}</h3></div></div><div className="empty-state">Not implemented yet.</div></section>;

  const isCreate = title === "Create Assignment";
  const isStudent = role === "student";
  const isEscalations = title === "Escalations";
  const tableTitle = isHodIndex ? "Assignment Index" : title;
  const activeCount = records.filter(({ activity }) => activity.isPublished && (!activity.deadline || new Date(activity.deadline).getTime() >= Date.now())).length;
  const completedCount = records.filter((record) => statusFor(record) === "Evaluated").length;
  const pendingSubmissionCount = records.reduce((count, record) => count + (record.activity.submissions ?? []).filter((submission) => isSubmitted(submission.status) && !isEvaluated(submission.status)).length, 0);

  return <>
    {isHodIndex && <section className="dash-kpi-grid" aria-label="HOD assignment summary">{[
      { label: "Total Assignments", value: records.length }, { label: "Active Assignments", value: activeCount },
      { label: "Completed Assignments", value: completedCount }, { label: "Pending Submissions", value: pendingSubmissionCount },
    ].map((metric) => <article className="dash-kpi-card" key={metric.label}><div className="dash-kpi-top"><h2 className="dash-kpi-label">{metric.label}</h2></div><div className="dash-kpi-main"><div className="dash-kpi-value-row"><span className="dash-kpi-value">{metric.value}</span></div></div></article>)}</section>}
    <section className="card">
      <div className="card-header"><div><h3>{tableTitle}</h3><p className="card-subtitle">{isCreate ? "Select a course to open its assignment form." : "Live assignment and submission records from your available courses."}</p></div>{isHodIndex && <Link className="btn btn-sm btn-primary" to="/assignments/create">Create Assignment</Link>}</div>
      {loading && <p role="status">Loading courses…</p>}
      {error && <div className="notice-box danger" role="alert">Could not load courses: {error.message}</div>}
      {!loading && !error && courses.length === 0 && <div className="empty-state">No courses are available for your account.</div>}
      {!loading && !error && courses.length > 0 && <>
        {recordsLoading && <p role="status">Loading assignment records…</p>}
        {detailsError && <div className="notice-box danger" role="alert">Could not load assignment records: {detailsError}</div>}
        {actionError && <div className="notice-box danger" role="alert">{actionError}</div>}
        {isHodIndex && records.some((record) => statusFor(record) === "Overdue") && <div className="notice-box warning" role="status">Overdue assignments need attention. <Link to="/assignments/escalations">Review escalations</Link></div>}
        {editingRecord && isHodIndex && <form className="card-subtle erp-mb-4" onSubmit={(event) => void saveEdit(event)}><h4>Edit {editingRecord.activity.title}</h4><div className="erp-form-grid">
          <label className="erp-field"><span className="erp-field-label">Title</span><input className="erp-input" required value={editTitle} onChange={(event) => setEditTitle(event.target.value)} /></label>
          <label className="erp-field"><span className="erp-field-label">Due Date</span><input className="erp-input" type="date" value={editDeadline} onChange={(event) => setEditDeadline(event.target.value)} /></label>
          <label className="erp-field full-span"><span className="erp-field-label">Instructions</span><textarea className="erp-textarea" rows={4} value={editInstructions} onChange={(event) => setEditInstructions(event.target.value)} /></label>
        </div><div className="erp-form-actions"><button className="btn btn-sm btn-primary" type="submit" disabled={savingEdit}>{savingEdit ? "Saving…" : "Save Changes"}</button><button className="btn btn-sm" type="button" onClick={() => setEditingRecord(null)} disabled={savingEdit}>Cancel</button></div></form>}
        {isCreate ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Course</th><th>Department</th><th>Professor</th><th>Action</th></tr></thead><tbody>{courses.map((course) => <tr key={course.id}><td>{course.name} <span className="erp-code-pill">{course.code}</span></td><td>{course.departmentName || "General"}</td><td>{course.professorName}</td><td><Link className="btn btn-sm btn-primary" to={createUrl(course)}>Create Assignment</Link></td></tr>)}</tbody></table></div>
          : isHodIndex ? !recordsLoading && !detailsError && (records.length === 0 ? <div className="empty-state">No assignments are available for your department.</div> : <div className="table-wrap"><table className="data-table"><thead><tr><th>Title</th><th>Course</th><th>Professor</th><th>Due Date</th><th>Status</th><th>Escalation</th><th>Actions</th></tr></thead><tbody>{records.map((record) => { const status = statusFor(record); return <tr key={`${record.course.id}-${record.activity.id}`}><td>{record.activity.title}</td><td>{record.course.code} · {record.course.name}</td><td>{record.course.professorName}</td><td>{record.activity.deadline ? new Date(record.activity.deadline).toLocaleDateString() : "No deadline"}</td><td><span className={`dash-pill tone-${status === "Evaluated" ? "success" : status === "Overdue" ? "warning" : status === "Submitted" ? "brand" : "neutral"}`}>{status}</span></td><td>{status === "Overdue" ? <Link to="/assignments/escalations">Review</Link> : "—"}</td><td><div className="toolbar"><button className="btn btn-sm btn-secondary" type="button" onClick={() => beginEdit(record)}>Edit</button><button className="btn btn-sm btn-secondary" type="button" onClick={() => void togglePublish(record)}>{record.activity.isPublished ? "Unpublish" : "Publish"}</button></div></td></tr>; })}</tbody></table></div>)
          : !recordsLoading && !detailsError && (filteredRecords.length === 0 ? <div className="empty-state">No {isEscalations ? "overdue or flagged assignments" : title.toLowerCase()} to show.</div> : <div className="table-wrap"><table className="data-table"><thead><tr>{title === "Submissions" || title === "Grading" ? <><th>Student</th><th>Course / Assignment</th><th>Submitted At</th><th>File</th><th>Status</th><th>Action</th></> : title === "My Submissions" ? <><th>Assignment</th><th>Course</th><th>Submitted At</th><th>Status</th><th>Confirmation</th></> : title === "Marks & Feedback" ? <><th>Assignment</th><th>Course</th><th>Marks & Feedback</th></> : <><th>Assignment & Description</th><th>Course</th><th>Due Date</th><th>Status</th><th>Action</th></>}</tr></thead><tbody>{filteredRecords.flatMap((record) => {
            const submissions = record.activity.submissions ?? [];
            const rows = isStudent ? title === "Available Assignments" ? [{ submission: null }] : [record.activity.mySubmission].filter((submission): submission is AssignmentSubmission => Boolean(submission)).map((submission) => ({ submission })) : title === "Submissions" || title === "Grading" ? submissions.filter((submission) => isSubmitted(submission.status) && (title !== "Grading" || !isEvaluated(submission.status))).map((submission) => ({ submission })) : [{ submission: record.activity.mySubmission ?? null }];
            if (isEscalations && resolvedEscalations.includes(record.activity.id)) return [];
            return rows.map(({ submission }, index) => {
              const status = submission ? isEvaluated(submission.status) ? "Evaluated" : isUnderReview(submission.status) ? "Under Review" : "Submitted" : statusFor(record);
              const rowKey = `${record.course.id}-${record.activity.id}-${submission?.id ?? index}`;
              if (title === "Submissions" || title === "Grading") return <tr key={rowKey}><td>{submission?.studentName}</td><td>{record.course.code} · {record.activity.title}</td><td>{submission?.submittedAt ? new Date(submission.submittedAt).toLocaleString() : "—"}</td><td>{submission?.submissionFileName ? <button className="btn btn-sm btn-secondary" type="button" onClick={() => void downloadFile(submission.id, submission.submissionFileName || "submission.pdf", false)}>Download file</button> : "—"}</td><td><span className={`dash-pill tone-${status === "Evaluated" ? "success" : status === "Under Review" ? "info" : "brand"}`}>{status}</span></td><td>{title === "Grading" && submission ? <SubmissionGradingControl submission={submission} maxMarks={record.activity.maxMarks} draft={gradeDrafts[submission.id]} errorMessage={gradeErrors[submission.id] ?? ""} onDraftChange={(draft) => setGradeDrafts((current) => ({ ...current, [submission.id]: draft }))} onGrade={() => grade(submission, record.course.id)} /> : role === "hod" ? "—" : <Link className="btn btn-sm btn-primary" to={courseUrl(record)}>Review</Link>}</td></tr>;
              if (title === "My Submissions") return <tr key={rowKey}><td>{record.activity.title}</td><td>{record.course.code} · {record.course.name}</td><td>{submission?.submittedAt ? new Date(submission.submittedAt).toLocaleString() : "—"}</td><td><span className={`dash-pill tone-${status === "Evaluated" ? "success" : "brand"}`}>{status}</span></td><td>Submission confirmed</td></tr>;
              if (title === "Marks & Feedback") return <tr key={rowKey}><td>{record.activity.title}</td><td>{record.course.code} · {record.course.name}</td><td>{submission?.marksAwarded ?? "—"} / {record.activity.maxMarks}{submission?.feedback ? <div>{submission.feedback}</div> : null}</td></tr>;
              return <tr key={rowKey}><td><div className="cell-primary">{record.activity.title}</div><div className="muted text-xs">{record.activity.instructions || record.activity.contentMarkdown || "No description provided."}</div></td><td>{record.course.code} · {record.course.name}</td><td>{record.activity.deadline ? new Date(record.activity.deadline).toLocaleDateString() : "No deadline"}</td><td><span className={`dash-pill tone-${status === "Evaluated" ? "success" : status === "Overdue" ? "warning" : status === "Submitted" ? "brand" : "neutral"}`}>{status}</span></td><td><Link className="btn btn-sm btn-primary" to={courseUrl(record)}>{isStudent ? "Open / Submit" : isEscalations ? "Review" : "View"}</Link>{record.activity.attachmentFileName && <button className="btn btn-sm btn-secondary" type="button" onClick={() => void downloadFile(record.activity.id, record.activity.attachmentFileName || "assignment-handout.pdf", true)}>Download handout</button>}{isEscalations && <button className="btn btn-sm btn-secondary" type="button" onClick={() => setResolvedEscalations((current) => [...current, record.activity.id])}>Resolve</button>}</td></tr>;
            });
          })}</tbody></table></div>)}
      </>}
    </section>
    {courses.map((course) => <AssignmentCourseLoader key={course.id} courseId={course.id} onResult={reportResult} />)}
  </>;
};
