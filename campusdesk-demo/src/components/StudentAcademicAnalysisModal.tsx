import React, { useState } from "react";
import { useQuery } from "@apollo/client";
import { BookOpen, CheckCircle2, ClipboardList, Download, FileText, GraduationCap, X } from "lucide-react";
import {
  fetchSubmissionPdfBlobUrl,
  fetchSubmissionPdfBuffer,
  resolveProfilePhotoUrl,
} from "../graphql/client";
import {
  AttachmentPreviewModal,
  type AttachmentPreviewTarget,
} from "./AttachmentPreviewModal";
import { STUDENT_ACADEMIC_ANALYSIS_QUERY } from "../graphql/operations";

interface StudentAcademicAnalysisModalProps {
  studentId: number | null;
  professorId?: number | null;
  courseId?: number | null;
  onClose: () => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "Completed":
    case "Graded":
    case "Evaluated":
      return "erp-badge-success";
    case "InProgress":
    case "Submitted":
    case "UnderReview":
    case "Awaiting Review":
      return "erp-badge-warning";
    case "LateSubmission":
      return "erp-badge-danger";
    default:
      return "erp-badge-neutral";
  }
}

export const StudentAcademicAnalysisModal: React.FC<StudentAcademicAnalysisModalProps> = ({
  studentId,
  professorId,
  courseId,
  onClose,
}) => {
  const [downloadErr, setDownloadErr] = useState("");
  const [previewTarget, setPreviewTarget] = useState<AttachmentPreviewTarget | null>(null);
  const { data, loading, error } = useQuery(STUDENT_ACADEMIC_ANALYSIS_QUERY, {
    variables: {
      studentId: studentId ?? 0,
      professorId: professorId ?? undefined,
      courseId: courseId ?? undefined,
    },
    skip: !studentId,
    fetchPolicy: "network-only",
  });

  if (!studentId) return null;

  const analysis = data?.studentAcademicAnalysis;

  const handleOpenSubmissionPdf = (submissionId: number, fileName: string) => {
    setDownloadErr("");
    setPreviewTarget({
      title: "Student Submission",
      fileName: fileName || "student-submission.pdf",
      mimeType: "application/pdf",
      loadBuffer: () => fetchSubmissionPdfBuffer(submissionId),
      onDownload: async () => {
        const url = await fetchSubmissionPdfBlobUrl(submissionId, true);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName || "student-submission.pdf";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      },
    });
  };

  return (
    <div
      className="lms-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Individual Student Academic Analysis"
    >
      <div className="lms-modal lms-analysis-modal">
        <div className="lms-modal-header">
          <div>
            <h3>Individual Student Academic Analysis</h3>
            <p className="card-subtitle">
              Detailed notes progress, assignments, online Q&amp;A assessments, and academic summary.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close student analysis"
          >
            <X size={16} /> Close
          </button>
        </div>

        <div className="lms-modal-scroll">
          {downloadErr && (
            <div className="notice-box danger" role="alert">
              {downloadErr}
            </div>
          )}
          {error && (
            <div className="notice-box danger" role="alert">
              {error.message}
            </div>
          )}
          {loading && <div className="empty-state">Loading student academic analysis...</div>}

          {!loading && analysis && (
            <>
              {/* Section A: Student Information */}
              <section className="lms-analysis-profile-card">
                <div className="lms-avatar-lg">
                  {resolveProfilePhotoUrl(analysis.student.photoUrl) ? (
                    <img
                      src={resolveProfilePhotoUrl(analysis.student.photoUrl)!}
                      alt={analysis.student.fullName}
                    />
                  ) : (
                    <span>{getInitials(analysis.student.fullName)}</span>
                  )}
                </div>
                <div className="lms-analysis-profile-meta">
                  <h4>{analysis.student.fullName}</h4>
                  <div className="lms-meta-pills">
                    <span className="erp-code-pill">{analysis.student.studentCode}</span>
                    <span>{analysis.student.email}</span>
                    <span>{analysis.student.departmentName}</span>
                    <span>{analysis.student.program}</span>
                    <span>{analysis.student.academicYear}</span>
                  </div>
                  <div className="muted text-xs" style={{ marginTop: 6 }}>
                    Scope: <strong>{analysis.student.selectedSubject}</strong> · Professor:{" "}
                    <strong>{analysis.student.professorName}</strong>
                  </div>
                </div>
              </section>

              {/* Section E: Academic Summary KPI Strip */}
              <section className="lms-kpi-grid lms-kpi-grid-compact" aria-label="Academic Summary">
                <div className="lms-kpi-card">
                  <div className="lms-kpi-label">
                    <BookOpen size={14} /> Notes Progress
                  </div>
                  <div className="lms-kpi-value">{analysis.summary.notesCompletionPercent}%</div>
                  <div className="muted text-xs">{analysis.summary.totalNotes} study files</div>
                </div>
                <div className="lms-kpi-card">
                  <div className="lms-kpi-label">
                    <ClipboardList size={14} /> Assignments
                  </div>
                  <div className="lms-kpi-value">
                    {analysis.summary.completedAssignments}/{analysis.summary.totalAssignments}
                  </div>
                  <div className="muted text-xs">{analysis.summary.pendingAssignments} pending</div>
                </div>
                <div className="lms-kpi-card">
                  <div className="lms-kpi-label">
                    <GraduationCap size={14} /> Online Q&amp;A
                  </div>
                  <div className="lms-kpi-value">
                    {analysis.summary.completedExams}/{analysis.summary.totalExams}
                  </div>
                  <div className="muted text-xs">
                    {analysis.summary.evaluationsPending} awaiting review
                  </div>
                </div>
                <div className="lms-kpi-card">
                  <div className="lms-kpi-label">
                    <CheckCircle2 size={14} /> Published Results
                  </div>
                  <div className="lms-kpi-value">{analysis.summary.publishedExamResults}</div>
                  <div className="muted text-xs">of {analysis.summary.totalExams} assessments</div>
                </div>
              </section>

              {/* Section B: Learning Material Analysis */}
              <section className="lms-analysis-section">
                <h4 className="lms-section-title">
                  <FileText size={16} /> Learning Material Reading Analysis
                </h4>
                {analysis.materials.length === 0 ? (
                  <div className="empty-state">No study materials published for this scope yet.</div>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Material</th>
                          <th>Course</th>
                          <th>Type</th>
                          <th className="col-numeric">Pages Read</th>
                          <th>Progress</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analysis.materials.map(
                          (m: {
                            materialId: number;
                            courseCode: string;
                            title: string;
                            kind: string;
                            uploadDate: string;
                            totalPages: number;
                            pagesRead: number;
                            progressPercent: number;
                            status: string;
                          }) => (
                            <tr key={m.materialId}>
                              <td>
                                <div className="cell-primary">{m.title}</div>
                                <div className="muted text-xs">
                                  Uploaded {new Date(m.uploadDate).toLocaleDateString()}
                                </div>
                              </td>
                              <td>
                                <span className="erp-code-pill">{m.courseCode}</span>
                              </td>
                              <td className="cell-nowrap">{m.kind.toUpperCase()}</td>
                              <td className="col-numeric">
                                {m.kind === "pdf"
                                  ? `${m.pagesRead} / ${m.totalPages}`
                                  : m.pagesRead > 0
                                    ? "Viewed"
                                    : "Not viewed"}
                              </td>
                              <td className="erp-progress-cell">
                                <div className="erp-progress-label">{m.progressPercent}%</div>
                                <div className="progress-track">
                                  <div
                                    className="progress-fill"
                                    style={{ width: `${m.progressPercent}%` }}
                                  />
                                </div>
                              </td>
                              <td>
                                <span className={`erp-badge ${statusBadgeClass(m.status)}`}>
                                  {m.status}
                                </span>
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Section C: Assignment Analysis */}
              <section className="lms-analysis-section">
                <h4 className="lms-section-title">
                  <ClipboardList size={16} /> Assignment Analysis
                </h4>
                {analysis.assignments.length === 0 ? (
                  <div className="empty-state">No assignments created for this scope yet.</div>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Assignment</th>
                          <th>Course</th>
                          <th>Status</th>
                          <th>Submission PDF</th>
                          <th className="col-numeric">Marks</th>
                          <th>Feedback</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analysis.assignments.map(
                          (a: {
                            activityId: number;
                            courseCode: string;
                            title: string;
                            deadline: string | null;
                            maxMarks: number;
                            submissionId: number | null;
                            status: string;
                            submittedAt: string | null;
                            submissionFileName: string | null;
                            marksAwarded: number | null;
                            feedback: string | null;
                          }) => (
                            <tr key={a.activityId}>
                              <td>
                                <div className="cell-primary">{a.title}</div>
                                <div className="muted text-xs">
                                  {a.deadline ? `Due ${a.deadline}` : "No deadline"}
                                  {a.submittedAt
                                    ? ` · Submitted ${new Date(a.submittedAt).toLocaleDateString()}`
                                    : ""}
                                </div>
                              </td>
                              <td>
                                <span className="erp-code-pill">{a.courseCode}</span>
                              </td>
                              <td>
                                <span className={`erp-badge ${statusBadgeClass(a.status)}`}>
                                  {a.status}
                                </span>
                              </td>
                              <td>
                                {a.submissionId && a.submissionFileName ? (
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() =>
                                      void handleOpenSubmissionPdf(
                                        a.submissionId!,
                                        a.submissionFileName!
                                      )
                                    }
                                  >
                                    <Download size={13} /> {a.submissionFileName}
                                  </button>
                                ) : (
                                  <span className="muted text-xs">None</span>
                                )}
                              </td>
                              <td className="col-numeric">
                                {a.marksAwarded !== null
                                  ? `${a.marksAwarded} / ${a.maxMarks}`
                                  : `— / ${a.maxMarks}`}
                              </td>
                              <td>
                                <span className="text-xs">{a.feedback || "—"}</span>
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Section D: Online Q&A Analysis */}
              <section className="lms-analysis-section">
                <h4 className="lms-section-title">
                  <GraduationCap size={16} /> Online Q&amp;A / Assessment Analysis
                </h4>
                {analysis.exams.length === 0 ? (
                  <div className="empty-state">No online assessments scheduled for this scope.</div>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Assessment</th>
                          <th>Course</th>
                          <th className="col-numeric">Questions</th>
                          <th>Submission</th>
                          <th>Evaluation</th>
                          <th className="col-numeric">Score</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analysis.exams.map(
                          (ex: {
                            examId: number;
                            courseCode: string;
                            title: string;
                            questionCount: number;
                            examDate: string;
                            submissionStatus: string;
                            evaluationStatus: string;
                            resultsPublished: boolean;
                            marksAwarded: number | null;
                            maxScore: number | null;
                          }) => (
                            <tr key={ex.examId}>
                              <td>
                                <div className="cell-primary">{ex.title}</div>
                                <div className="muted text-xs">
                                  {new Date(ex.examDate).toLocaleDateString()}
                                </div>
                              </td>
                              <td>
                                <span className="erp-code-pill">{ex.courseCode}</span>
                              </td>
                              <td className="col-numeric">{ex.questionCount}</td>
                              <td>
                                <span className={`erp-badge ${statusBadgeClass(ex.submissionStatus)}`}>
                                  {ex.submissionStatus}
                                </span>
                              </td>
                              <td>
                                <span className={`erp-badge ${statusBadgeClass(ex.evaluationStatus)}`}>
                                  {ex.evaluationStatus}
                                </span>
                              </td>
                              <td className="col-numeric">
                                {ex.marksAwarded !== null && ex.maxScore !== null ? (
                                  <strong>
                                    {ex.marksAwarded} / {ex.maxScore}
                                  </strong>
                                ) : (
                                  <span className="muted text-xs">
                                    {ex.resultsPublished ? "Not attempted" : "Pending publication"}
                                  </span>
                                )}
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
      <AttachmentPreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
};
