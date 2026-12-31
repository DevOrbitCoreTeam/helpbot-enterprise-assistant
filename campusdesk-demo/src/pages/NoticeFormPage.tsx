import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { Eye, FileText, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { resolveNoticeLimitKeyForFile, useUploadLimits } from "../hooks/useUploadLimits";
import {
  apolloClient,
  deleteNoticeAttachment,
  fetchNoticeAttachmentBlobUrl,
  fetchNoticeAttachmentBuffer,
  uploadNoticeAttachment,
} from "../graphql/client";
import {
  COURSES_QUERY,
  CREATE_NOTICE_MUTATION,
  DEPARTMENTS_QUERY,
  NOTICE_QUERY,
  NOTICES_QUERY,
  UPDATE_NOTICE_MUTATION,
} from "../graphql/operations";
import {
  AttachmentPreviewModal,
  type AttachmentPreviewTarget,
} from "../components/AttachmentPreviewModal";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  canAccessAllDepartments,
  formatAssignedDepartmentLabel,
} from "../utils/permissions";
import { NOTICE_CATEGORIES } from "./NoticeBoardPage";

function toDateInputValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

interface CourseOption {
  id: number;
  code: string;
  name: string;
  departmentId?: number | null;
  professorId?: number | null;
}

export const NoticeFormPage: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const noticeId = id ? Number(id) : null;
  const isEdit = Boolean(noticeId);

  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const canSelectDepartment = canAccessAllDepartments(user);
  const isProfessor = user?.role === "professor";

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>("General Notices");
  const [targetAudience, setTargetAudience] = useState<string>("ALL");
  const [departmentId, setDepartmentId] = useState<string>("");
  const [courseId, setCourseId] = useState<string>("");
  const [expiresAt, setExpiresAt] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const { getLimitMb, validateFileSize } = useUploadLimits();
  const noticePdfMaxMb = getLimitMb("notice_pdf");
  const noticeImgMaxMb = getLimitMb("notice_image");
  const noticeDocMaxMb = getLimitMb("notice_document");
  const [existingAttachment, setExistingAttachment] = useState<string | null>(null);
  const [existingAttachmentMime, setExistingAttachmentMime] = useState<string | null>(null);
  const [existingAttachmentBytes, setExistingAttachmentBytes] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [removingAttachment, setRemovingAttachment] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<AttachmentPreviewTarget | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const createdNoticeIdRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { data: deptData } = useQuery<{
    departments: Array<{ id: number; code?: string; name: string }>;
  }>(DEPARTMENTS_QUERY, {
    fetchPolicy: "cache-first",
    skip: !canSelectDepartment,
  });
  const { data: coursesData } = useQuery<{
    courses: CourseOption[];
  }>(COURSES_QUERY, { fetchPolicy: "cache-first" });

  const { data: existingData, loading: loadingExisting, error: loadError } = useQuery(
    NOTICE_QUERY,
    {
      variables: { id: noticeId },
      skip: !isEdit,
      fetchPolicy: "network-only",
    }
  );

  const [createNotice] = useMutation(CREATE_NOTICE_MUTATION);
  const [updateNotice] = useMutation(UPDATE_NOTICE_MUTATION);

  useEffect(() => {
    if (!isEdit && user?.departmentId && !canSelectDepartment) {
      setDepartmentId(String(user.departmentId));
    }
  }, [isEdit, user?.departmentId, canSelectDepartment]);

  useEffect(() => {
    const n = existingData?.notice;
    if (!n) return;
    setTitle(n.title || "");
    setDescription(n.description || "");
    setCategory(n.category || "General Notices");
    setTargetAudience(n.targetAudience || "ALL");
    setDepartmentId(n.departmentId ? String(n.departmentId) : "");
    setCourseId(n.courseId ? String(n.courseId) : "");
    setExpiresAt(toDateInputValue(n.expiresAt));
    setIsPinned(Boolean(n.isPinned));
    setExistingAttachment(n.attachmentName || null);
    setExistingAttachmentMime(n.attachmentMime || null);
    setExistingAttachmentBytes(n.attachmentBytes ?? null);
  }, [existingData]);

  const effectiveDepartmentId = canSelectDepartment
    ? departmentId
      ? Number(departmentId)
      : null
    : user?.departmentId ?? null;

  const filteredCourses = useMemo(() => {
    const allCourses = coursesData?.courses ?? [];
    return allCourses.filter((c) => {
      if (effectiveDepartmentId && c.departmentId && c.departmentId !== effectiveDepartmentId) {
        return false;
      }
      if (isProfessor && user?.id && c.professorId && c.professorId !== user.id) {
        return false;
      }
      return true;
    });
  }, [coursesData?.courses, effectiveDepartmentId, isProfessor, user?.id]);

  const handleDepartmentChange = (nextDeptId: string) => {
    setDepartmentId(nextDeptId);
    if (courseId && nextDeptId) {
      const selected = (coursesData?.courses ?? []).find((c) => String(c.id) === courseId);
      if (selected?.departmentId && String(selected.departmentId) !== nextDeptId) {
        setCourseId("");
      }
    }
  };

  const activeNoticeId = noticeId ?? createdNoticeIdRef.current;

  const handlePreviewExisting = () => {
    if (!activeNoticeId || !existingAttachment) return;
    setPreviewTarget({
      title: title || "Notice Attachment",
      fileName: existingAttachment,
      mimeType: existingAttachmentMime,
      fileSizeBytes: existingAttachmentBytes,
      loadBuffer: () => fetchNoticeAttachmentBuffer(activeNoticeId),
      onDownload: async () => {
        const url = await fetchNoticeAttachmentBlobUrl(activeNoticeId, true);
        const a = document.createElement("a");
        a.href = url;
        a.download = existingAttachment;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
    });
  };

  const handleRemoveExistingAttachment = async () => {
    if (!activeNoticeId || removingAttachment) return;
    setFormError(null);
    setRemovingAttachment(true);
    try {
      await deleteNoticeAttachment(activeNoticeId);
      setExistingAttachment(null);
      setExistingAttachmentMime(null);
      setExistingAttachmentBytes(null);
      setConfirmRemoveOpen(false);
      await apolloClient.refetchQueries({ include: [NOTICES_QUERY] });
      toast.success("Notice attachment removed.");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to remove notice attachment.");
    } finally {
      setRemovingAttachment(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (title.trim().length < 2) {
      setFormError("Notice title must be at least 2 characters.");
      return;
    }
    if (description.trim().length < 4) {
      setFormError("Notice description must be at least 4 characters.");
      return;
    }
    if (!canSelectDepartment && !user?.departmentId) {
      setFormError("Your account must be assigned to a department to publish notices.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        category,
        targetAudience,
        departmentId: effectiveDepartmentId,
        courseId: courseId ? Number(courseId) : null,
        isPinned,
        expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : null,
      };

      let savedId = activeNoticeId;
      if (savedId) {
        await updateNotice({ variables: { id: savedId, input: payload } });
      } else {
        const res = await createNotice({ variables: { input: payload } });
        savedId = res.data?.createNotice?.id ?? null;
        if (savedId) {
          createdNoticeIdRef.current = savedId;
        }
      }

      if (attachmentFile && savedId) {
        const uploaded = await uploadNoticeAttachment(savedId, attachmentFile);
        setExistingAttachment(uploaded.attachmentName || attachmentFile.name);
        setAttachmentFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }

      await apolloClient.refetchQueries({ include: [NOTICES_QUERY] });
      toast.success(isEdit ? "Notice updated successfully." : "Notice published successfully.");
      navigate("/notices");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save notice.");
    } finally {
      setSubmitting(false);
    }
  };

  if (isEdit && loadingExisting) {
    return <div className="erp-card notice-empty-state">Loading notice details...</div>;
  }

  if (isEdit && (loadError || (existingData?.notice && existingData.notice.canManage === false))) {
    return (
      <div className="page-stack">
        <div className="alert-banner alert-danger" role="alert">
          {loadError?.message || "You do not have permission to edit this notice."}
        </div>
        <div>
          <Link className="btn btn-secondary" to="/notices">
            Back to Notice Board
          </Link>
        </div>
      </div>
    );
  }

  const departments = deptData?.departments ?? [];

  return (
    <div className="page-stack">
      <div className="erp-card form-card">
        <h3 className="section-title">{isEdit ? "Edit Notice" : "Publish New Notice"}</h3>
        <p className="muted-copy">
          {canSelectDepartment
            ? "Publish college-wide or department-specific announcements."
            : user?.role === "hod"
            ? "Publish notices scoped to your assigned department."
            : "Publish subject or department notices for your assigned department."}
        </p>

        {formError && (
          <div className="alert-banner alert-danger" role="alert">
            {formError}
          </div>
        )}

        <form className="erp-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="notice-title">Notice Title *</label>
            <input
              id="notice-title"
              type="text"
              className="erp-input"
              required
              maxLength={200}
              placeholder="e.g., Semester End Examination Timetable"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label htmlFor="notice-category">Category *</label>
              <select
                id="notice-category"
                className="erp-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {NOTICE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="notice-audience">Target Audience *</label>
              <select
                id="notice-audience"
                className="erp-select"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
              >
                <option value="ALL">All Users</option>
                <option value="STUDENTS">Students Only</option>
                <option value="PROFESSORS">Professors Only</option>
                {!isProfessor && <option value="HOD">HODs Only</option>}
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label htmlFor="notice-department">Department</label>
              {canSelectDepartment ? (
                <select
                  id="notice-department"
                  className="erp-select"
                  value={departmentId}
                  onChange={(e) => handleDepartmentChange(e.target.value)}
                >
                  <option value="">College-Wide (All Departments)</option>
                  {departments.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.code ? `${d.code} — ${d.name}` : d.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="notice-department"
                  type="text"
                  className="erp-input"
                  readOnly
                  disabled
                  value={formatAssignedDepartmentLabel(user)}
                />
              )}
            </div>

            <div className="form-group">
              <label htmlFor="notice-course">Related Subject / Course (Optional)</label>
              <select
                id="notice-course"
                className="erp-select"
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
              >
                <option value="">None (General)</option>
                {filteredCourses.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label htmlFor="notice-expiry">Expiry Date (Optional)</label>
              <input
                id="notice-expiry"
                type="date"
                className="erp-input"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="notice-attachment">
                {existingAttachment
                  ? "Replace Attachment (PDF, DOC, DOCX, PNG, JPG)"
                  : "Attachment (PDF, DOC, DOCX, PNG, JPG)"}
              </label>
              <input
                ref={fileInputRef}
                id="notice-attachment"
                type="file"
                className="erp-input"
                accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp"
                onChange={(e) => {
                  const picked = e.target.files?.[0] || null;
                  if (picked) {
                    const key = resolveNoticeLimitKeyForFile(picked.name);
                    const check = validateFileSize(picked, key, "Notice attachment");
                    if (!check.ok && check.errorMessage) {
                      setFormError(check.errorMessage);
                      setAttachmentFile(null);
                      e.target.value = "";
                      return;
                    }
                  }
                  setFormError(null);
                  setAttachmentFile(picked);
                }}
              />
              {noticePdfMaxMb !== null && noticeImgMaxMb !== null && noticeDocMaxMb !== null && (
                <span className="upload-limit-hint" data-testid="notice-attachment-limit-hint">
                  {noticePdfMaxMb === noticeImgMaxMb && noticePdfMaxMb === noticeDocMaxMb
                    ? `Maximum allowed file size: ${noticePdfMaxMb} MB`
                    : `Maximum allowed size: PDF ${noticePdfMaxMb} MB · Images ${noticeImgMaxMb} MB · Documents ${noticeDocMaxMb} MB`}
                </span>
              )}
              {existingAttachment && (
                <div className="toolbar" style={{ marginTop: 6, flexWrap: "wrap", gap: 6 }}>
                  <span className="notice-attachment-pill" title={existingAttachment}>
                    <FileText size={13} aria-hidden="true" />
                    <span className="notice-attachment-filename">
                      {attachmentFile
                        ? `Will replace: ${existingAttachment}`
                        : `Current: ${existingAttachment}`}
                    </span>
                  </span>
                  {activeNoticeId && !attachmentFile && (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handlePreviewExisting}
                      >
                        <Eye size={13} aria-hidden="true" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-subtle-danger"
                        disabled={removingAttachment || submitting}
                        onClick={() => setConfirmRemoveOpen(true)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        <span>Remove Attachment</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="notice-description">Description *</label>
            <textarea
              id="notice-description"
              className="erp-textarea"
              rows={5}
              required
              maxLength={5000}
              placeholder="Write the full announcement details..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <label className="notice-checkbox-label">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
            />
            <span>Pin this notice to the top of the Notice Board</span>
          </label>

          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Saving..." : isEdit ? "Save Changes" : "Publish Notice"}
            </button>
            <Link className="btn btn-secondary" to="/notices">
              Cancel
            </Link>
          </div>
        </form>
      </div>

      <AttachmentPreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />

      <ConfirmDialog
        open={confirmRemoveOpen}
        title="Remove Attachment"
        description={`Remove "${existingAttachment || "this attachment"}" from the notice? The notice itself will remain published.`}
        confirmLabel="Remove Attachment"
        cancelLabel="Cancel"
        loadingText="Removing..."
        danger
        busy={removingAttachment}
        onConfirm={handleRemoveExistingAttachment}
        onCancel={() => {
          if (!removingAttachment) setConfirmRemoveOpen(false);
        }}
      />
    </div>
  );
};
