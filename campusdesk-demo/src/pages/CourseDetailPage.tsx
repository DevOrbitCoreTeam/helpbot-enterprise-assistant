import { useFeedbackToast } from "../context/ToastContext";
import {
  resolveCourseMaterialLimitKeyForFile,
  useUploadLimits,
} from "../hooks/useUploadLimits";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Download,
  Eye,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import {
  COURSE_DETAIL_QUERY,
  COURSE_MATERIALS_QUERY,
  CREATE_ACTIVITY_MUTATION,
  DELETE_COURSE_MATERIAL_MUTATION,
  EXAMS_QUERY,
  GRADE_SUBMISSION_MUTATION,
  REGISTER_FOR_COURSE_MUTATION,
  UPDATE_COURSE_MATERIAL_MUTATION,
} from "../graphql/operations";
import {
  fetchAssignmentHandoutBlobUrl,
  fetchAssignmentHandoutBuffer,
  fetchSubmissionPdfBlobUrl,
  fetchSubmissionPdfBuffer,
  removeAssignmentHandoutFile,
  removeSubmissionAttachment,
  replaceCourseMaterialFile,
  submitAssignmentPdfForm,
  uploadAssignmentHandoutFile,
  uploadCourseMaterialFile,
} from "../graphql/client";
import { useAuth } from "../context/AuthContext";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  AttachmentPreviewModal,
  type AttachmentPreviewTarget,
} from "../components/AttachmentPreviewModal";
import {
  PdfMaterialViewerModal,
  type ViewableMaterial,
} from "../components/PdfMaterialViewerModal";
import { MarkdownEditor, SafeMarkdown } from "../components/SafeMarkdown";
import { CourseDetailSkeleton } from "../components/Skeletons";
import { StudentAcademicAnalysisModal } from "../components/StudentAcademicAnalysisModal";

type WorkspaceTab =
  | "overview"
  | "materials"
  | "assignments"
  | "exams"
  | "students"
  | "progress";

interface ActivitySubmission {
  id: number;
  studentId?: number;
  studentName: string;
  studentCode?: string | null;
  answers: string[];
  writtenResponse?: string;
  submissionFileName?: string | null;
  submissionSizeBytes?: number | null;
  isLate?: boolean;
  status: string;
  marksAwarded?: number | null;
  feedback?: string | null;
  submittedAt?: string;
  gradedAt?: string | null;
}

interface CourseActivity {
  id: number;
  title: string;
  instructions?: string | null;
  contentMarkdown?: string | null;
  attachmentFileName?: string | null;
  attachmentSizeBytes?: number | null;
  questions: string[];
  maxMarks: number;
  deadline?: string | null;
  isPublished: boolean;
  mySubmission?: ActivitySubmission | null;
  submissions?: ActivitySubmission[];
}

interface CourseMaterial extends ViewableMaterial {
  description: string;
  mimeType: string;
  fileSizeBytes: number;
  isPublished: boolean;
  uploadedByName: string;
  createdAt: string;
  averageProgressPercent: number;
  studentsStartedCount: number;
}

interface EnrolledStudentRow {
  id: number;
  studentId: number;
  studentName: string;
  studentEmail: string;
  studentCode?: string | null;
  status: string;
  progressPercent: number;
  registeredAt: string;
}

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const CourseDetailPage: React.FC = () => {
  const { id } = useParams();
  const courseId = Number(id);
  const { user, isSuperAdmin, hasPermission } = useAuth();
  const role = user?.role || "student";
  const effectiveScope =
    isSuperAdmin || role === "super_admin"
      ? "super_admin"
      : user?.baseRole === "hod" || role === "hod"
        ? "hod"
        : user?.baseRole === "professor" || role === "professor"
          ? "professor"
          : "student";

  const hasPerms = Array.isArray(user?.permissions);
  const canManageAssignments = hasPerms
    ? hasPermission("courses.manage_activities")
    : effectiveScope !== "student";
  const canManageMaterials = hasPerms
    ? hasPermission("courses.manage_materials")
    : effectiveScope !== "student";
  const canGradeSubmissions = hasPerms
    ? hasPermission("courses.grade_submissions") || hasPermission("courses.review_submissions")
    : effectiveScope !== "student";
  const canManage = canManageAssignments || canManageMaterials || effectiveScope !== "student";

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("overview");
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error });

  // GraphQL queries
  const { data, loading, error: queryError, refetch } = useQuery(COURSE_DETAIL_QUERY, {
    variables: { id: courseId },
  });
  const {
    data: materialsData,
    loading: materialsLoading,
    refetch: refetchMaterials,
  } = useQuery<{ courseMaterials: CourseMaterial[] }>(COURSE_MATERIALS_QUERY, {
    variables: { courseId },
    skip: !Number.isFinite(courseId) || courseId <= 0,
  });
  const { data: examsData } = useQuery(EXAMS_QUERY);

  const [registerForCourse] = useMutation(REGISTER_FOR_COURSE_MUTATION);
  const [createActivityMutation] = useMutation(CREATE_ACTIVITY_MUTATION);
  const [gradeSubmissionMutation] = useMutation(GRADE_SUBMISSION_MUTATION);
  const [updateMaterialMutation] = useMutation(UPDATE_COURSE_MATERIAL_MUTATION);
  const [deleteMaterialMutation, { loading: deletingMaterial }] = useMutation(
    DELETE_COURSE_MATERIAL_MUTATION
  );

  // Study material state
  const [showUploadMaterial, setShowUploadMaterial] = useState(false);
  const [matTitle, setMatTitle] = useState("");
  const [matDescription, setMatDescription] = useState("");
  const [matPublished, setMatPublished] = useState(true);
  const [matFile, setMatFile] = useState<File | null>(null);
  const { getLimitMb, validateFileSize } = useUploadLimits();
  const matPdfMaxMb = getLimitMb("course_material_pdf");
  const matImgMaxMb = getLimitMb("course_material_image");
  const handoutMaxMb = getLimitMb("assignment_handout_pdf");
  const submissionMaxMb = getLimitMb("assignment_submission_pdf");
  const [matUploading, setMatUploading] = useState(false);
  const [viewingMaterial, setViewingMaterial] = useState<ViewableMaterial | null>(null);
  const [previewTarget, setPreviewTarget] = useState<AttachmentPreviewTarget | null>(null);
  const [materialToDelete, setMaterialToDelete] = useState<CourseMaterial | null>(null);
  const [editingMaterialId, setEditingMaterialId] = useState<number | null>(null);
  const [editMatTitle, setEditMatTitle] = useState("");
  const [editMatDescription, setEditMatDescription] = useState("");
  const [editMatFile, setEditMatFile] = useState<File | null>(null);
  const [savingMaterialEdit, setSavingMaterialEdit] = useState(false);
  const [busyMaterialId, setBusyMaterialId] = useState<number | null>(null);
  const [busyHandoutActivityId, setBusyHandoutActivityId] = useState<number | null>(null);
  const [handoutToDelete, setHandoutToDelete] = useState<CourseActivity | null>(null);
  const [removingHandout, setRemovingHandout] = useState(false);
  const [submissionFileToDelete, setSubmissionFileToDelete] = useState<CourseActivity | null>(null);
  const [removingSubmissionFile, setRemovingSubmissionFile] = useState(false);
  const [submissionInputKeys, setSubmissionInputKeys] = useState<Record<number, number>>({});

  // Assignment creation & submission state
  const [showNewActivity, setShowNewActivity] = useState(false);
  const [newAct, setNewAct] = useState({
    title: "",
    instructions: "",
    contentMarkdown: "",
    questionsText: "",
    maxMarks: 20,
    deadline: "",
    isPublished: true,
  });
  const [newActHandoutFile, setNewActHandoutFile] = useState<File | null>(null);
  const [creatingActivity, setCreatingActivity] = useState(false);

  const [studentAnswers, setStudentAnswers] = useState<Record<number, string[]>>({});
  const [writtenDrafts, setWrittenDrafts] = useState<Record<number, string>>({});
  const [submissionFiles, setSubmissionFiles] = useState<Record<number, File | null>>({});
  const [submittingActivityId, setSubmittingActivityId] = useState<number | null>(null);
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<number, { marksAwarded: number; feedback: string; status: string }>
  >({});

  // Student analysis modal target
  const [analysisStudentId, setAnalysisStudentId] = useState<number | null>(null);

  const course = data?.course;
  const materials = materialsData?.courseMaterials ?? [];
  const courseExams = useMemo(() => {
    const all = examsData?.exams ?? [];
    return all.filter((ex: { courseId: number }) => ex.courseId === courseId);
  }, [examsData, courseId]);

  useEffect(() => {
    if (!course) return;
    const nextAnswers: Record<number, string[]> = {};
    const nextWritten: Record<number, string> = {};
    const nextGrades: Record<
      number,
      { marksAwarded: number; feedback: string; status: string }
    > = {};
    for (const act of (course.activities || []) as CourseActivity[]) {
      const existing = act.mySubmission?.answers || [];
      nextAnswers[act.id] = act.questions.map((_, i) => existing[i] || "");
      nextWritten[act.id] = act.mySubmission?.writtenResponse || "";
      for (const sub of act.submissions || []) {
        nextGrades[sub.id] = {
          marksAwarded: sub.marksAwarded ?? 0,
          feedback: sub.feedback || "",
          status: sub.status === "UnderReview" ? "UnderReview" : "Graded",
        };
      }
    }
    setStudentAnswers(nextAnswers);
    setWrittenDrafts(nextWritten);
    setGradeDrafts(nextGrades);
  }, [course]);

  const handleRegisterNow = async () => {
    setError("");
    setSuccessMsg("");
    try {
      await registerForCourse({ variables: { courseId } });
      setSuccessMsg("Registered for course.");
      await refetch();
      await refetchMaterials();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    }
  };

  const handleUploadMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matFile) {
      setError("Please select a PDF, JPG, PNG, or WEBP file.");
      return;
    }
    setError("");
    setSuccessMsg("");
    setMatUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", matFile);
      formData.append("title", matTitle.trim() || matFile.name);
      formData.append("description", matDescription.trim());
      formData.append("isPublished", String(matPublished));
      await uploadCourseMaterialFile(courseId, formData);
      setMatTitle("");
      setMatDescription("");
      setMatFile(null);
      setShowUploadMaterial(false);
      setSuccessMsg("Study material uploaded successfully.");
      await refetchMaterials();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload study material.");
    } finally {
      setMatUploading(false);
    }
  };

  const startEditMaterial = (m: CourseMaterial) => {
    setEditingMaterialId(m.id);
    setEditMatTitle(m.title);
    setEditMatDescription(m.description || "");
    setEditMatFile(null);
    setError("");
    setSuccessMsg("");
  };

  const handleSaveMaterialEdit = async (e: React.FormEvent, m: CourseMaterial) => {
    e.preventDefault();
    if (savingMaterialEdit) return;
    if (editMatTitle.trim().length < 2) {
      setError("Material title must be at least 2 characters.");
      return;
    }
    setError("");
    setSuccessMsg("");
    setSavingMaterialEdit(true);
    try {
      await updateMaterialMutation({
        variables: {
          materialId: m.id,
          input: {
            title: editMatTitle.trim(),
            description: editMatDescription.trim(),
          },
        },
      });
      if (editMatFile) {
        await replaceCourseMaterialFile(m.id, editMatFile);
      }
      setEditingMaterialId(null);
      setEditMatFile(null);
      setSuccessMsg(
        editMatFile
          ? `Updated "${editMatTitle.trim()}" and replaced file.`
          : `Updated "${editMatTitle.trim()}".`
      );
      await refetchMaterials();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update study material.");
    } finally {
      setSavingMaterialEdit(false);
    }
  };

  const handleToggleMaterialPublish = async (m: CourseMaterial) => {
    if (busyMaterialId === m.id) return;
    setError("");
    setSuccessMsg("");
    setBusyMaterialId(m.id);
    try {
      await updateMaterialMutation({
        variables: {
          materialId: m.id,
          input: { isPublished: !m.isPublished },
        },
      });
      setSuccessMsg(
        `"${m.title}" ${m.isPublished ? "moved to Draft" : "published to enrolled students"}.`
      );
      await refetchMaterials();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update material.");
    } finally {
      setBusyMaterialId(null);
    }
  };

  const handleDeleteMaterial = async () => {
    if (!materialToDelete) return;
    setError("");
    setSuccessMsg("");
    try {
      await deleteMaterialMutation({ variables: { materialId: materialToDelete.id } });
      setSuccessMsg(`Deleted study material "${materialToDelete.title}".`);
      setMaterialToDelete(null);
      await refetchMaterials();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete study material.");
    }
  };

  const handleCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setCreatingActivity(true);
    const questions = newAct.questionsText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const res = await createActivityMutation({
        variables: {
          courseId,
          input: {
            title: newAct.title,
            instructions: newAct.instructions,
            contentMarkdown: newAct.contentMarkdown,
            questions,
            maxMarks: Number(newAct.maxMarks),
            deadline: newAct.deadline || undefined,
            isPublished: newAct.isPublished,
          },
        },
      });
      const createdId = res.data?.createActivity?.id;
      if (createdId && newActHandoutFile) {
        await uploadAssignmentHandoutFile(createdId, newActHandoutFile);
      }
      setNewAct({
        title: "",
        instructions: "",
        contentMarkdown: "",
        questionsText: "",
        maxMarks: 20,
        deadline: "",
        isPublished: true,
      });
      setNewActHandoutFile(null);
      setShowNewActivity(false);
      setSuccessMsg("Assignment created successfully.");
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create assignment.");
    } finally {
      setCreatingActivity(false);
    }
  };

  const handleSubmitAssignment = async (act: CourseActivity) => {
    if (submittingActivityId === act.id) return;
    setError("");
    setSuccessMsg("");
    setSubmittingActivityId(act.id);
    try {
      await submitAssignmentPdfForm(act.id, {
        writtenResponse: writtenDrafts[act.id] || "",
        answers: studentAnswers[act.id] || [],
        file: submissionFiles[act.id] ?? null,
      });
      setSubmissionFiles((prev) => ({ ...prev, [act.id]: null }));
      setSubmissionInputKeys((prev) => ({ ...prev, [act.id]: (prev[act.id] || 0) + 1 }));
      setSuccessMsg(`Assignment "${act.title}" submitted successfully.`);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assignment submission failed.");
    } finally {
      setSubmittingActivityId(null);
    }
  };

  const handleConfirmRemoveSubmissionFile = async () => {
    if (!submissionFileToDelete || removingSubmissionFile) return;
    setError("");
    setSuccessMsg("");
    setRemovingSubmissionFile(true);
    try {
      await removeSubmissionAttachment(submissionFileToDelete.id);
      setSubmissionFileToDelete(null);
      setSuccessMsg("Submitted PDF attachment removed.");
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove submission PDF.");
    } finally {
      setRemovingSubmissionFile(false);
    }
  };

  const handleOpenHandout = (activityId: number, fileName: string) => {
    setError("");
    setPreviewTarget({
      title: "Assignment Handout",
      fileName: fileName || "assignment-handout.pdf",
      mimeType: "application/pdf",
      loadBuffer: () => fetchAssignmentHandoutBuffer(activityId),
      onDownload: async () => {
        const url = await fetchAssignmentHandoutBlobUrl(activityId, true);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName || "assignment-handout.pdf";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      },
    });
  };

  const handleReplaceHandoutFile = async (activityId: number, file: File | null) => {
    if (!file || busyHandoutActivityId === activityId) return;
    setError("");
    setSuccessMsg("");
    setBusyHandoutActivityId(activityId);
    try {
      await uploadAssignmentHandoutFile(activityId, file);
      setSuccessMsg("Assignment handout PDF saved.");
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload assignment handout PDF.");
    } finally {
      setBusyHandoutActivityId(null);
    }
  };

  const handleConfirmRemoveHandout = async () => {
    if (!handoutToDelete || removingHandout) return;
    setError("");
    setSuccessMsg("");
    setRemovingHandout(true);
    try {
      await removeAssignmentHandoutFile(handoutToDelete.id);
      setHandoutToDelete(null);
      setSuccessMsg("Assignment handout PDF removed.");
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove handout PDF.");
    } finally {
      setRemovingHandout(false);
    }
  };

  const handleOpenSubmissionPdf = (submissionId: number, fileName: string) => {
    setError("");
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

  const handleGradeSub = async (subId: number) => {
    setError("");
    setSuccessMsg("");
    const draft = gradeDrafts[subId] || { marksAwarded: 0, feedback: "", status: "Graded" };
    try {
      await gradeSubmissionMutation({
        variables: {
          submissionId: subId,
          marksAwarded: Number(draft.marksAwarded),
          feedback: draft.feedback,
          status: draft.status,
        },
      });
      setSuccessMsg("Evaluation and feedback saved.");
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save evaluation.");
    }
  };

  return (
    <div>
      {(error || queryError) && (
        <div className="notice-box danger" role="alert">
          {error || queryError?.message}
        </div>
      )}
      {successMsg && (
        <div className="notice-box success" role="status">
          {successMsg}
        </div>
      )}
      {loading && <CourseDetailSkeleton />}

      {!loading && course && (
        <>
          <section className="card">
            <div className="card-header">
              <div>
                <h3>
                  <span className="erp-code-pill">{course.code}</span> {course.name}
                </h3>
                <p className="card-subtitle">
                  Professor: {course.professorName} · {course.departmentName || "General"} ·{" "}
                  {course.academicYear} · {course.duration}
                </p>
              </div>
              <div className="toolbar">
                {effectiveScope === "student" && !course.isRegistered && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={handleRegisterNow}
                  >
                    Register for Course
                  </button>
                )}
                {effectiveScope === "student" && course.isRegistered && user?.id && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setAnalysisStudentId(user.id)}
                  >
                    <BarChart3 size={15} /> My Academic Summary
                  </button>
                )}
              </div>
            </div>

            {/* 6-Tab Workspace Navigation */}
            <div className="lms-workspace-tabs" role="tablist" aria-label="Course workspace sections">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "overview"}
                className={`lms-tab-btn ${activeTab === "overview" ? "active" : ""}`}
                onClick={() => setActiveTab("overview")}
              >
                <BookOpen size={15} /> Overview
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "materials"}
                className={`lms-tab-btn ${activeTab === "materials" ? "active" : ""}`}
                onClick={() => setActiveTab("materials")}
              >
                <FileText size={15} /> Study Materials ({materials.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "assignments"}
                className={`lms-tab-btn ${activeTab === "assignments" ? "active" : ""}`}
                onClick={() => setActiveTab("assignments")}
              >
                <ClipboardList size={15} /> Assignments ({course.activities?.length ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "exams"}
                className={`lms-tab-btn ${activeTab === "exams" ? "active" : ""}`}
                onClick={() => setActiveTab("exams")}
              >
                <GraduationCap size={15} /> Online Q&amp;A ({courseExams.length})
              </button>
              {canManage && (
                <>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "students"}
                    className={`lms-tab-btn ${activeTab === "students" ? "active" : ""}`}
                    onClick={() => setActiveTab("students")}
                  >
                    <Users size={15} /> Students ({course.enrolledStudents?.length ?? 0})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "progress"}
                    className={`lms-tab-btn ${activeTab === "progress" ? "active" : ""}`}
                    onClick={() => setActiveTab("progress")}
                  >
                    <BarChart3 size={15} /> Academic Progress
                  </button>
                </>
              )}
            </div>

            {/* TAB 1: OVERVIEW */}
            {activeTab === "overview" && (
              <div>
                <p className="erp-mb-4">{course.description || "No description provided."}</p>
                {course.learningMaterial && (
                  <div className="notice-box erp-prewrap">
                    <strong>Syllabus &amp; Course Notes:</strong>
                    <br />
                    {course.learningMaterial}
                  </div>
                )}

                <div className="lms-kpi-grid lms-kpi-grid-compact" style={{ marginTop: "1rem" }}>
                  <div className="lms-kpi-card">
                    <div className="lms-kpi-label">Study Materials</div>
                    <div className="lms-kpi-value">{materials.length}</div>
                  </div>
                  <div className="lms-kpi-card">
                    <div className="lms-kpi-label">Assignments</div>
                    <div className="lms-kpi-value">{course.activities?.length ?? 0}</div>
                  </div>
                  <div className="lms-kpi-card">
                    <div className="lms-kpi-label">Online Q&amp;A Tests</div>
                    <div className="lms-kpi-value">{courseExams.length}</div>
                  </div>
                  {canManage ? (
                    <div className="lms-kpi-card">
                      <div className="lms-kpi-label">Enrolled Students</div>
                      <div className="lms-kpi-value">{course.enrolledStudents?.length ?? 0}</div>
                    </div>
                  ) : (
                    <div className="lms-kpi-card">
                      <div className="lms-kpi-label">Course Progress</div>
                      <div className="lms-kpi-value">{course.progressPercent || 0}%</div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: STUDY MATERIALS */}
            {activeTab === "materials" && (
              <div>
                <div className="card-header" style={{ paddingLeft: 0, paddingRight: 0 }}>
                  <div>
                    <h4>Course Study Materials (PDFs &amp; Visual Notes)</h4>
                    <p className="card-subtitle">
                      {effectiveScope === "student"
                        ? "Open any PDF in the built-in reader to track your page-by-page reading progress automatically."
                        : "Upload lecture notes (PDF, JPG, PNG, WEBP), toggle visibility, and track student reading progress."}
                    </p>
                  </div>
                  {canManageMaterials && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => setShowUploadMaterial((prev) => !prev)}
                    >
                      <Upload size={15} /> {showUploadMaterial ? "Close Upload" : "Upload Material"}
                    </button>
                  )}
                </div>

                {canManageMaterials && showUploadMaterial && (
                  <form onSubmit={handleUploadMaterial} className="card-subtle erp-mb-4">
                    <div className="erp-form-grid">
                      <label className="erp-field">
                        <span className="erp-field-label">Material Title *</span>
                        <input
                          className="erp-input"
                          value={matTitle}
                          onChange={(e) => setMatTitle(e.target.value)}
                          placeholder="e.g., Week 3 — Normalization & BCNF Slides"
                          required
                        />
                      </label>
                      <label className="erp-field">
                        <span className="erp-field-label">Visibility</span>
                        <select
                          className="erp-select"
                          value={String(matPublished)}
                          onChange={(e) => setMatPublished(e.target.value === "true")}
                        >
                          <option value="true">Published</option>
                          <option value="false">Draft (Hidden from students)</option>
                        </select>
                      </label>
                      <label className="erp-field full-span">
                        <span className="erp-field-label">Description</span>
                        <textarea
                          className="erp-textarea"
                          rows={2}
                          value={matDescription}
                          onChange={(e) => setMatDescription(e.target.value)}
                          placeholder="Optional summary of topics covered in this file..."
                        />
                      </label>
                      <label className="erp-field full-span">
                        <span className="erp-field-label">
                          File (PDF, JPG, PNG, WEBP) *
                        </span>
                        <input
                          type="file"
                          className="erp-input"
                          accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                          onChange={(e) => {
                            const picked = e.target.files?.[0] ?? null;
                            if (picked) {
                              const key = resolveCourseMaterialLimitKeyForFile(picked.name);
                              const check = validateFileSize(picked, key, "Study material");
                              if (!check.ok && check.errorMessage) {
                                setError(check.errorMessage);
                                setMatFile(null);
                                e.target.value = "";
                                return;
                              }
                            }
                            setError("");
                            setMatFile(picked);
                          }}
                          required
                        />
                        {matPdfMaxMb !== null && matImgMaxMb !== null && (
                          <span className="upload-limit-hint" data-testid="course-material-limit-hint">
                            {matPdfMaxMb === matImgMaxMb
                              ? `Maximum allowed file size: ${matPdfMaxMb} MB`
                              : `Maximum allowed size: PDF ${matPdfMaxMb} MB · Images ${matImgMaxMb} MB`}
                          </span>
                        )}
                      </label>
                    </div>
                    <div className="erp-form-actions">
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={matUploading}
                      >
                        {matUploading ? "Uploading..." : "Upload Study Material"}
                      </button>
                    </div>
                  </form>
                )}

                {materialsLoading ? (
                  <div className="empty-state">Loading study materials...</div>
                ) : materials.length === 0 ? (
                  <div className="empty-state">No study materials uploaded for this course yet.</div>
                ) : (
                  <div className="lms-material-grid">
                    {materials.map((m) => (
                      <div key={m.id} className="lms-material-card">
                        <div className="lms-material-card-head">
                          <div>
                            <div className="cell-primary">{m.title}</div>
                            <div className="muted text-xs">
                              {m.kind === "pdf" ? (
                                <FileText size={12} style={{ verticalAlign: "middle" }} />
                              ) : (
                                <ImageIcon size={12} style={{ verticalAlign: "middle" }} />
                              )}{" "}
                              {m.fileName} · {formatBytes(m.fileSizeBytes)}
                              {m.kind === "pdf" ? ` · ${m.totalPages} pages` : ""}
                            </div>
                          </div>
                          <span
                            className={`erp-badge ${
                              m.isPublished ? "erp-badge-success" : "erp-badge-neutral"
                            }`}
                          >
                            {m.isPublished ? "Published" : "Draft"}
                          </span>
                        </div>

                        {m.description && <p className="text-xs muted">{m.description}</p>}

                        {effectiveScope === "student" ? (
                          <div className="erp-progress-cell">
                            <div className="erp-progress-label">
                              {m.kind === "pdf"
                                ? `${m.myProgress?.pagesReadCount ?? 0} / ${m.myProgress?.totalPages ?? m.totalPages} pages (${m.myProgress?.progressPercent ?? 0}%)`
                                : m.myProgress?.status === "Completed"
                                  ? "Viewed"
                                  : "Not viewed"}
                            </div>
                            <div className="progress-track">
                              <div
                                className="progress-fill"
                                style={{ width: `${m.myProgress?.progressPercent ?? 0}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="muted text-xs">
                            Avg student progress: <strong>{m.averageProgressPercent}%</strong> (
                            {m.studentsStartedCount} started)
                          </div>
                        )}

                        <div className="toolbar">
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => setViewingMaterial(m)}
                          >
                            {m.kind === "pdf" ? "Open PDF Reader" : "Preview Image"}
                          </button>
                          {canManageMaterials && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() =>
                                  editingMaterialId === m.id
                                    ? setEditingMaterialId(null)
                                    : startEditMaterial(m)
                                }
                              >
                                <Pencil size={13} /> {editingMaterialId === m.id ? "Close" : "Edit / Replace"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={busyMaterialId === m.id}
                                onClick={() => void handleToggleMaterialPublish(m)}
                              >
                                {m.isPublished ? "Unpublish" : "Publish"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-subtle-danger"
                                aria-label={`Delete ${m.title}`}
                                onClick={() => setMaterialToDelete(m)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>

                        {canManageMaterials && editingMaterialId === m.id && (
                          <form
                            onSubmit={(e) => void handleSaveMaterialEdit(e, m)}
                            className="card-subtle"
                            style={{ marginTop: 10 }}
                          >
                            <div className="erp-form-grid">
                              <label className="erp-field full-span">
                                <span className="erp-field-label">Material Title *</span>
                                <input
                                  className="erp-input"
                                  value={editMatTitle}
                                  onChange={(e) => setEditMatTitle(e.target.value)}
                                  required
                                />
                              </label>
                              <label className="erp-field full-span">
                                <span className="erp-field-label">Description</span>
                                <textarea
                                  className="erp-textarea"
                                  rows={2}
                                  value={editMatDescription}
                                  onChange={(e) => setEditMatDescription(e.target.value)}
                                />
                              </label>
                              <label className="erp-field full-span">
                                <span className="erp-field-label">
                                  Replace File (PDF, JPG, PNG, WEBP — optional)
                                </span>
                                <input
                                  type="file"
                                  className="erp-input"
                                  accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                                  onChange={(e) => {
                                    const picked = e.target.files?.[0] ?? null;
                                    if (picked) {
                                      const key = resolveCourseMaterialLimitKeyForFile(picked.name);
                                      const check = validateFileSize(picked, key, "Study material");
                                      if (!check.ok && check.errorMessage) {
                                        setError(check.errorMessage);
                                        setEditMatFile(null);
                                        e.target.value = "";
                                        return;
                                      }
                                    }
                                    setError("");
                                    setEditMatFile(picked);
                                  }}
                                />
                                {matPdfMaxMb !== null && matImgMaxMb !== null && (
                                  <span className="upload-limit-hint">
                                    {matPdfMaxMb === matImgMaxMb
                                      ? `Maximum allowed file size: ${matPdfMaxMb} MB`
                                      : `Maximum allowed size: PDF ${matPdfMaxMb} MB · Images ${matImgMaxMb} MB`}
                                  </span>
                                )}
                              </label>
                            </div>
                            <div className="erp-form-actions">
                              <button
                                type="submit"
                                className="btn btn-primary btn-sm"
                                disabled={savingMaterialEdit}
                              >
                                {savingMaterialEdit ? "Saving..." : "Save Changes"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={savingMaterialEdit}
                                onClick={() => setEditingMaterialId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: ASSIGNMENTS (MARKDOWN + PDF HANDOUT + STUDENT PDF SUBMISSION) */}
            {activeTab === "assignments" && (
              <div>
                <div className="card-header" style={{ paddingLeft: 0, paddingRight: 0 }}>
                  <div>
                    <h4>Course Assignments</h4>
                    <p className="card-subtitle">
                      Markdown-formatted assignment briefs with optional PDF handouts and PDF student submissions.
                    </p>
                  </div>
                  {canManageAssignments && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => setShowNewActivity((prev) => !prev)}
                    >
                      <Plus size={15} /> {showNewActivity ? "Close Form" : "Create Assignment"}
                    </button>
                  )}
                </div>

                {canManageAssignments && showNewActivity && (
                  <form onSubmit={handleCreateActivity} className="card-subtle erp-mb-4">
                    <div className="erp-form-grid">
                      <label className="erp-field">
                        <span className="erp-field-label">Assignment Title *</span>
                        <input
                          className="erp-input"
                          value={newAct.title}
                          onChange={(e) => setNewAct({ ...newAct, title: e.target.value })}
                          placeholder="e.g., Assignment 2: SQL Query Optimization Report"
                          required
                        />
                      </label>
                      <label className="erp-field">
                        <span className="erp-field-label">Maximum Marks *</span>
                        <input
                          type="number"
                          min="1"
                          step="0.5"
                          className="erp-input"
                          value={newAct.maxMarks}
                          onChange={(e) =>
                            setNewAct({ ...newAct, maxMarks: Number(e.target.value) })
                          }
                          required
                        />
                      </label>
                      <label className="erp-field">
                        <span className="erp-field-label">Due Date</span>
                        <input
                          type="date"
                          className="erp-input"
                          value={newAct.deadline}
                          onChange={(e) => setNewAct({ ...newAct, deadline: e.target.value })}
                        />
                      </label>
                      <label className="erp-field">
                        <span className="erp-field-label">Status</span>
                        <select
                          className="erp-select"
                          value={String(newAct.isPublished)}
                          onChange={(e) =>
                            setNewAct({ ...newAct, isPublished: e.target.value === "true" })
                          }
                        >
                          <option value="true">Published</option>
                          <option value="false">Draft</option>
                        </select>
                      </label>
                      <div className="erp-field full-span">
                        <MarkdownEditor
                          value={newAct.contentMarkdown}
                          onChange={(next) => setNewAct({ ...newAct, contentMarkdown: next })}
                        />
                      </div>
                      <label className="erp-field full-span">
                        <span className="erp-field-label">
                          Optional Assignment Handout PDF (Max 1 PDF)
                        </span>
                        <input
                          type="file"
                          accept=".pdf,application/pdf"
                          className="erp-input"
                          onChange={(e) => {
                            const picked = e.target.files?.[0] ?? null;
                            if (picked) {
                              const check = validateFileSize(picked, "assignment_handout_pdf", "Assignment handout PDF");
                              if (!check.ok && check.errorMessage) {
                                setError(check.errorMessage);
                                setNewActHandoutFile(null);
                                e.target.value = "";
                                return;
                              }
                            }
                            setError("");
                            setNewActHandoutFile(picked);
                          }}
                        />
                        {handoutMaxMb !== null && (
                          <span className="upload-limit-hint" data-testid="assignment-handout-limit-hint">
                            Maximum allowed PDF size: {handoutMaxMb} MB
                          </span>
                        )}
                      </label>
                      <label className="erp-field full-span">
                        <span className="erp-field-label">
                          Optional Quick Questions (one per line)
                        </span>
                        <textarea
                          className="erp-textarea"
                          rows={2}
                          placeholder="Optional short prompts..."
                          value={newAct.questionsText}
                          onChange={(e) =>
                            setNewAct({ ...newAct, questionsText: e.target.value })
                          }
                        />
                      </label>
                    </div>
                    <div className="erp-form-actions">
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={creatingActivity}
                      >
                        {creatingActivity ? "Saving..." : "Save Assignment"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setShowNewActivity(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {!course.activities?.length ? (
                  <div className="empty-state">No assignments created for this course yet.</div>
                ) : (
                  (course.activities as CourseActivity[]).map((act) => (
                    <div key={act.id} className="lms-assignment-card">
                      <div className="lms-material-card-head">
                        <div>
                          <h4 style={{ margin: 0 }}>{act.title}</h4>
                          <div className="muted text-xs">
                            Max Marks: <strong>{act.maxMarks}</strong>
                            {act.deadline ? ` · Due: ${act.deadline}` : ""}
                          </div>
                        </div>
                        <span
                          className={`erp-badge ${
                            act.isPublished ? "erp-badge-success" : "erp-badge-neutral"
                          }`}
                        >
                          {act.isPublished ? "Published" : "Draft"}
                        </span>
                      </div>

                      {act.contentMarkdown ? (
                        <SafeMarkdown content={act.contentMarkdown} />
                      ) : act.instructions ? (
                        <p className="erp-prewrap">{act.instructions}</p>
                      ) : null}

                      {(act.attachmentFileName || canManageAssignments) && (
                        <div className="toolbar" style={{ flexWrap: "wrap", gap: 8 }}>
                          {act.attachmentFileName && (
                            <>
                              <span className="lms-file-pill">
                                <FileText size={14} /> Handout: {act.attachmentFileName}{" "}
                                {formatBytes(act.attachmentSizeBytes)}
                              </span>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() =>
                                  void handleOpenHandout(act.id, act.attachmentFileName!)
                                }
                              >
                                <Download size={13} /> Open Handout PDF
                              </button>
                            </>
                          )}
                          {canManageAssignments && (
                            <label
                              className="btn btn-sm"
                              style={{
                                cursor: busyHandoutActivityId === act.id ? "not-allowed" : "pointer",
                                opacity: busyHandoutActivityId === act.id ? 0.65 : 1,
                              }}
                            >
                              <Upload size={13} />{" "}
                              {busyHandoutActivityId === act.id
                                ? "Uploading..."
                                : act.attachmentFileName
                                  ? "Replace Handout"
                                  : "Upload Handout PDF"}
                              <input
                                type="file"
                                accept=".pdf,application/pdf"
                                style={{ display: "none" }}
                                disabled={busyHandoutActivityId === act.id}
                                onChange={(e) => {
                                  const file = e.target.files?.[0] ?? null;
                                  e.target.value = "";
                                  if (file) {
                                    const check = validateFileSize(file, "assignment_handout_pdf", "Assignment handout PDF");
                                    if (!check.ok && check.errorMessage) {
                                      setError(check.errorMessage);
                                      return;
                                    }
                                  }
                                  void handleReplaceHandoutFile(act.id, file);
                                }}
                              />
                            </label>
                          )}
                          {canManageAssignments && act.attachmentFileName && (
                            <button
                              type="button"
                              className="btn btn-sm btn-subtle-danger"
                              disabled={removingHandout || busyHandoutActivityId === act.id}
                              onClick={() => setHandoutToDelete(act)}
                            >
                              Remove Handout
                            </button>
                          )}
                        </div>
                      )}

                      {/* Student Submission Form */}
                      {effectiveScope === "student" && course.isRegistered && (
                        <div className="card-subtle">
                          <div className="lms-material-card-head" style={{ marginBottom: 8 }}>
                            <strong>Your Submission</strong>
                            <span className="erp-badge erp-badge-neutral">
                              {act.mySubmission?.status || "NotStarted"}
                            </span>
                          </div>

                          {act.mySubmission?.submissionFileName && (
                            <div className="toolbar" style={{ marginBottom: 8 }}>
                              <span className="lms-file-pill">
                                <FileText size={14} /> Submitted PDF:{" "}
                                {act.mySubmission.submissionFileName}
                              </span>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() =>
                                  void handleOpenSubmissionPdf(
                                    act.mySubmission!.id,
                                    act.mySubmission!.submissionFileName!
                                  )
                                }
                              >
                                <Download size={13} /> View My PDF
                              </button>
                              {act.mySubmission.status !== "Graded" && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-subtle-danger"
                                  disabled={removingSubmissionFile || submittingActivityId === act.id}
                                  onClick={() => setSubmissionFileToDelete(act)}
                                >
                                  <Trash2 size={13} /> Remove PDF
                                </button>
                              )}
                            </div>
                          )}

                          {act.mySubmission?.marksAwarded !== null &&
                            act.mySubmission?.marksAwarded !== undefined && (
                              <div className="notice-box success" style={{ marginBottom: 8 }}>
                                <strong>
                                  Grade: {act.mySubmission.marksAwarded} / {act.maxMarks}
                                </strong>
                                {act.mySubmission.feedback
                                  ? ` — ${act.mySubmission.feedback}`
                                  : ""}
                              </div>
                            )}

                          {act.questions.length > 0 && (
                            <div className="erp-mb-4">
                              {act.questions.map((q, idx) => (
                                <label key={idx} className="erp-field" style={{ marginBottom: 8 }}>
                                  <span className="erp-field-label">
                                    Q{idx + 1}: {q}
                                  </span>
                                  <textarea
                                    className="erp-textarea"
                                    rows={2}
                                    value={studentAnswers[act.id]?.[idx] || ""}
                                    onChange={(e) => {
                                      const next = [...(studentAnswers[act.id] || [])];
                                      next[idx] = e.target.value;
                                      setStudentAnswers((prev) => ({ ...prev, [act.id]: next }));
                                    }}
                                  />
                                </label>
                              ))}
                            </div>
                          )}

                          <div className="erp-form-grid">
                            <label className="erp-field full-span">
                              <span className="erp-field-label">
                                Upload Submission PDF (PDF only, max 1 file)
                              </span>
                              <input
                                key={submissionInputKeys[act.id] || 0}
                                type="file"
                                accept=".pdf,application/pdf"
                                className="erp-input"
                                onChange={(e) => {
                                  const picked = e.target.files?.[0] ?? null;
                                  if (picked) {
                                    const check = validateFileSize(picked, "assignment_submission_pdf", "Submission PDF");
                                    if (!check.ok && check.errorMessage) {
                                      setError(check.errorMessage);
                                      e.target.value = "";
                                      setSubmissionFiles((prev) => ({
                                        ...prev,
                                        [act.id]: null,
                                      }));
                                      return;
                                    }
                                  }
                                  setError("");
                                  setSubmissionFiles((prev) => ({
                                    ...prev,
                                    [act.id]: picked,
                                  }));
                                }}
                              />
                              {submissionMaxMb !== null && (
                                <span className="upload-limit-hint" data-testid="assignment-submission-limit-hint">
                                  Maximum allowed PDF size: {submissionMaxMb} MB
                                </span>
                              )}
                            </label>
                            <label className="erp-field full-span">
                              <span className="erp-field-label">
                                Written Notes / Response (optional)
                              </span>
                              <textarea
                                className="erp-textarea"
                                rows={2}
                                placeholder="Add optional notes for your professor..."
                                value={writtenDrafts[act.id] || ""}
                                onChange={(e) =>
                                  setWrittenDrafts((prev) => ({
                                    ...prev,
                                    [act.id]: e.target.value,
                                  }))
                                }
                              />
                            </label>
                          </div>
                          <div className="erp-form-actions">
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={submittingActivityId === act.id}
                              onClick={() => void handleSubmitAssignment(act)}
                            >
                              {submittingActivityId === act.id
                                ? "Submitting..."
                                : act.mySubmission
                                  ? "Resubmit Assignment"
                                  : "Submit Assignment"}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Professor Review & Grading Panel */}
                      {canGradeSubmissions && (
                        <div>
                          <div className="muted text-xs" style={{ marginBottom: 6 }}>
                            Submissions ({act.submissions?.length ?? 0})
                          </div>
                          {!act.submissions?.length ? (
                            <p className="muted text-xs">No student submissions yet.</p>
                          ) : (
                            <div className="table-wrap">
                              <table className="data-table">
                                <thead>
                                  <tr>
                                    <th>Student</th>
                                    <th>Status</th>
                                    <th>Submitted File / Notes</th>
                                    <th>Marks</th>
                                    <th>Feedback</th>
                                    <th className="col-action">Save</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {act.submissions.map((sub) => (
                                    <tr key={sub.id}>
                                      <td>
                                        <div className="cell-primary">{sub.studentName}</div>
                                        <div className="muted text-xs">
                                          {sub.studentCode || ""}
                                        </div>
                                      </td>
                                      <td>
                                        <span className="erp-badge erp-badge-neutral">
                                          {sub.status}
                                        </span>
                                      </td>
                                      <td>
                                        {sub.submissionFileName && (
                                          <button
                                            type="button"
                                            className="btn btn-sm"
                                            onClick={() =>
                                              void handleOpenSubmissionPdf(
                                                sub.id,
                                                sub.submissionFileName!
                                              )
                                            }
                                          >
                                            <Download size={13} /> {sub.submissionFileName}
                                          </button>
                                        )}
                                        {sub.writtenResponse && (
                                          <div className="text-xs muted" style={{ marginTop: 4 }}>
                                            {sub.writtenResponse}
                                          </div>
                                        )}
                                      </td>
                                      <td>
                                        <input
                                          type="number"
                                          min="0"
                                          max={act.maxMarks}
                                          step="0.5"
                                          className="erp-input"
                                          style={{ width: 80 }}
                                          value={gradeDrafts[sub.id]?.marksAwarded ?? 0}
                                          onChange={(e) =>
                                            setGradeDrafts((prev) => ({
                                              ...prev,
                                              [sub.id]: {
                                                ...(prev[sub.id] || {
                                                  feedback: "",
                                                  status: "Graded",
                                                }),
                                                marksAwarded: Number(e.target.value),
                                              },
                                            }))
                                          }
                                        />
                                      </td>
                                      <td>
                                        <input
                                          className="erp-input"
                                          placeholder="Feedback..."
                                          value={gradeDrafts[sub.id]?.feedback ?? ""}
                                          onChange={(e) =>
                                            setGradeDrafts((prev) => ({
                                              ...prev,
                                              [sub.id]: {
                                                ...(prev[sub.id] || {
                                                  marksAwarded: 0,
                                                  status: "Graded",
                                                }),
                                                feedback: e.target.value,
                                              },
                                            }))
                                          }
                                        />
                                      </td>
                                      <td className="col-action">
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-primary"
                                          onClick={() => void handleGradeSub(sub.id)}
                                        >
                                          Grade
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 4: ONLINE Q&A / EXAMINATIONS */}
            {activeTab === "exams" && (
              <div>
                <div className="card-header" style={{ paddingLeft: 0, paddingRight: 0 }}>
                  <div>
                    <h4>Online Q&amp;A Assessments</h4>
                    <p className="card-subtitle">
                      Submitted answers enter review first; scores stay hidden from students until results are explicitly published.
                    </p>
                  </div>
                  {canManage && (
                    <Link className="btn btn-sm btn-primary" to="/exams/new" state={{ returnTo: `/courses/${course.id}` }}>
                      <Plus size={15} /> Create Online Q&amp;A
                    </Link>
                  )}
                </div>

                {courseExams.length === 0 ? (
                  <div className="empty-state">No online Q&amp;A tests created for this course yet.</div>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Assessment</th>
                          <th className="col-numeric">Questions</th>
                          <th>Duration</th>
                          <th>Status</th>
                          <th className="col-action">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {courseExams.map(
                          (ex: {
                            id: number;
                            title: string;
                            questionCount: number;
                            durationMinutes: number;
                            isPublished: boolean;
                            resultsPublished: boolean;
                            attemptStatus?: string | null;
                            totalScore?: number | null;
                            maxScore?: number | null;
                          }) => (
                            <tr key={ex.id}>
                              <td>
                                <div className="cell-primary">{ex.title}</div>
                              </td>
                              <td className="col-numeric">{ex.questionCount}</td>
                              <td>{ex.durationMinutes} min</td>
                              <td>
                                {effectiveScope === "student" ? (
                                  ex.resultsPublished && ex.totalScore !== null ? (
                                    <span className="erp-badge erp-badge-success">
                                      Score: {ex.totalScore}/{ex.maxScore}
                                    </span>
                                  ) : (
                                    <span className="erp-badge erp-badge-warning">
                                      {ex.attemptStatus === "Submitted"
                                        ? "Awaiting Review"
                                        : ex.attemptStatus || "Open"}
                                    </span>
                                  )
                                ) : (
                                  <span
                                    className={`erp-badge ${
                                      ex.resultsPublished
                                        ? "erp-badge-success"
                                        : "erp-badge-neutral"
                                    }`}
                                  >
                                    {ex.resultsPublished
                                      ? "Results Published"
                                      : ex.isPublished
                                        ? "Published"
                                        : "Draft"}
                                  </span>
                                )}
                              </td>
                              <td className="col-action">
                                {effectiveScope === "student" ? (
                                  <Link
                                    className="btn btn-sm btn-primary"
                                    to={`/exams/${ex.id}/attempt`} state={{ returnTo: `/courses/${course.id}` }}
                                  >
                                    {ex.attemptStatus ? "View Attempt" : "Take Test"}
                                  </Link>
                                ) : (
                                  <Link
                                    className="btn btn-sm btn-primary"
                                    to={`/exams/${ex.id}/evaluate`} state={{ returnTo: `/courses/${course.id}` }}
                                  >
                                    Review &amp; Publish
                                  </Link>
                                )}
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB 5 & 6: ENROLLED STUDENTS & ACADEMIC PROGRESS */}
            {canManage && (activeTab === "students" || activeTab === "progress") && (
              <div>
                <div className="card-header" style={{ paddingLeft: 0, paddingRight: 0 }}>
                  <div>
                    <h4>
                      {activeTab === "students"
                        ? "Enrolled Students"
                        : "Course Academic Progress"}
                    </h4>
                    <p className="card-subtitle">
                      Click the eye icon on any student to open their full reading, assignment, and online Q&amp;A analysis.
                    </p>
                  </div>
                </div>

                {!course.enrolledStudents?.length ? (
                  <div className="empty-state">No students enrolled in this course yet.</div>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Student</th>
                          <th>Student ID</th>
                          <th>Status</th>
                          <th>Course Progress</th>
                          <th className="col-action">Analysis</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(course.enrolledStudents as EnrolledStudentRow[]).map((st) => (
                          <tr key={st.id}>
                            <td>
                              <div className="cell-primary">{st.studentName}</div>
                              <div className="muted text-xs">{st.studentEmail}</div>
                            </td>
                            <td>
                              <span className="erp-code-pill">
                                {st.studentCode || `STU-${st.studentId}`}
                              </span>
                            </td>
                            <td>
                              <span className="erp-badge erp-badge-neutral">{st.status}</span>
                            </td>
                            <td className="erp-progress-cell">
                              <div className="erp-progress-label">{st.progressPercent}%</div>
                              <div className="progress-track">
                                <div
                                  className="progress-fill"
                                  style={{ width: `${st.progressPercent}%` }}
                                />
                              </div>
                            </td>
                            <td className="col-action">
                              <button
                                type="button"
                                className="btn btn-sm lms-eye-btn"
                                aria-label={`Inspect academic analysis for ${st.studentName}`}
                                onClick={() => setAnalysisStudentId(st.studentId)}
                              >
                                <Eye size={15} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>

          <AttachmentPreviewModal
            target={previewTarget}
            onClose={() => setPreviewTarget(null)}
          />

          <PdfMaterialViewerModal
            material={viewingMaterial}
            trackProgress={effectiveScope === "student"}
            onClose={() => setViewingMaterial(null)}
            onProgressUpdated={() => void refetchMaterials()}
          />

          <StudentAcademicAnalysisModal
            studentId={analysisStudentId}
            courseId={courseId}
            onClose={() => setAnalysisStudentId(null)}
          />

          <ConfirmDialog
            open={Boolean(handoutToDelete)}
            title="Remove Assignment Handout"
            description={
              handoutToDelete
                ? `Remove "${handoutToDelete.attachmentFileName || "handout PDF"}" from "${handoutToDelete.title}"? The assignment itself will remain.`
                : ""
            }
            confirmLabel="Remove Handout"
            cancelLabel="Cancel"
            loadingText="Removing..."
            danger
            busy={removingHandout}
            onConfirm={handleConfirmRemoveHandout}
            onCancel={() => {
              if (!removingHandout) setHandoutToDelete(null);
            }}
          />

          <ConfirmDialog
            open={Boolean(submissionFileToDelete)}
            title="Remove Submitted PDF"
            description={
              submissionFileToDelete
                ? `Remove your submitted PDF "${submissionFileToDelete.mySubmission?.submissionFileName || ""}" from "${submissionFileToDelete.title}"? You can upload a replacement before grading.`
                : ""
            }
            confirmLabel="Remove PDF"
            cancelLabel="Cancel"
            loadingText="Removing..."
            danger
            busy={removingSubmissionFile}
            onConfirm={handleConfirmRemoveSubmissionFile}
            onCancel={() => {
              if (!removingSubmissionFile) setSubmissionFileToDelete(null);
            }}
          />

          <ConfirmDialog
            open={Boolean(materialToDelete)}
            title="Delete study material?"
            description={
              materialToDelete
                ? `Permanently delete "${materialToDelete.title}" and its reading progress records?`
                : ""
            }
            confirmLabel="Delete"
            busy={deletingMaterial}
            danger
            onConfirm={handleDeleteMaterial}
            onCancel={() => {
              if (!deletingMaterial) setMaterialToDelete(null);
            }}
          />
        </>
      )}
    </div>
  );
};
