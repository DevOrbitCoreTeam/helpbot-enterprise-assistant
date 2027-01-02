import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  Calendar,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  User,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { deleteNoticeAttachment, fetchNoticeAttachmentBlobUrl, fetchNoticeAttachmentBuffer } from "../graphql/client";
import {
  AttachmentPreviewModal,
  type AttachmentPreviewTarget,
} from "../components/AttachmentPreviewModal";
import {
  DELETE_NOTICE_MUTATION,
  DEPARTMENTS_QUERY,
  NOTICES_QUERY,
} from "../graphql/operations";
import { ConfirmDialog } from "../components/ConfirmDialog";
import {
  canAccessAllDepartments,
  formatAssignedDepartmentLabel,
  userHasPermission,
} from "../utils/permissions";

export const NOTICE_CATEGORIES = [
  "Examination Updates",
  "Results Published",
  "Academic Announcements",
  "College Events",
  "Holidays",
  "Assignment Updates",
  "General Notices",
] as const;

type NoticeSortMode = "newest" | "oldest" | "expiring";

const HOURS_48_MS = 48 * 60 * 60 * 1000;
const HOURS_24_MS = 24 * 60 * 60 * 1000;

interface NoticeRecord {
  id: number;
  title: string;
  description: string;
  category: string;
  targetAudience: string;
  departmentId: number | null;
  departmentName: string | null;
  courseId: number | null;
  courseCode: string | null;
  courseName: string | null;
  isPinned: boolean;
  isExpired: boolean;
  publishedAt: string;
  expiresAt: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentBytes: number | null;
  createdBy: number;
  createdByName: string;
  createdByRole: string;
  canManage: boolean;
}

function formatDate(iso?: string | null): string {
  if (!iso) return "No expiry";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatAudience(code: string): string {
  if (code === "STUDENTS") return "Students";
  if (code === "PROFESSORS") return "Professors";
  if (code === "HOD") return "HODs";
  return "All Users";
}

function getExpiryUrgencyLabel(notice: NoticeRecord, nowMs: number): string | null {
  if (notice.isExpired || !notice.expiresAt) return null;
  const expiryMs = new Date(notice.expiresAt).getTime();
  if (Number.isNaN(expiryMs)) return null;
  const remaining = expiryMs - nowMs;
  if (remaining <= 0 || remaining > HOURS_48_MS) return null;
  return remaining <= HOURS_24_MS ? "Expires Today" : "Expires Tomorrow";
}

export const NoticeBoardPage: React.FC = () => {
  const { user } = useAuth();
  const toast = useToast();

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [departmentId, setDepartmentId] = useState<string>("");
  const [sortMode, setSortMode] = useState<NoticeSortMode>("newest");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [includeExpired, setIncludeExpired] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<NoticeRecord | null>(null);
  const [attachmentDeleteTarget, setAttachmentDeleteTarget] = useState<NoticeRecord | null>(null);
  const [removingAttachment, setRemovingAttachment] = useState(false);
  const [busyAttachmentId, setBusyAttachmentId] = useState<number | null>(null);
  const [previewTarget, setPreviewTarget] = useState<AttachmentPreviewTarget | null>(null);

  const canCreate = user
    ? Array.isArray(user.permissions)
      ? userHasPermission(user, "notices.create")
      : user.role !== "student"
    : false;
  const canEdit = user
    ? Array.isArray(user.permissions)
      ? userHasPermission(user, "notices.edit")
      : user.role !== "student"
    : false;
  const canDelete = user
    ? Array.isArray(user.permissions)
      ? userHasPermission(user, "notices.delete")
      : user.role !== "student"
    : false;
  const isStaff = user ? user.role !== "student" : false;
  const canFilterDepartments = canAccessAllDepartments(user);

  const { data: deptData } = useQuery<{
    departments: Array<{ id: number; code?: string; name: string }>;
  }>(DEPARTMENTS_QUERY, {
    fetchPolicy: "cache-first",
    skip: !canFilterDepartments,
  });

  const queryVars = useMemo(
    () => ({
      category: category || null,
      departmentId: canFilterDepartments && departmentId ? Number(departmentId) : null,
      search: search.trim() || null,
      pinnedOnly,
      includeExpired: isStaff ? includeExpired : false,
    }),
    [category, canFilterDepartments, departmentId, search, pinnedOnly, includeExpired, isStaff]
  );

  const { data, loading, error, refetch } = useQuery<{ notices: NoticeRecord[] }>(NOTICES_QUERY, {
    variables: queryVars,
    fetchPolicy: "cache-and-network",
  });

  const [deleteNotice, { loading: deleting }] = useMutation(DELETE_NOTICE_MUTATION);

  const notices = data?.notices ?? [];
  const departments = deptData?.departments ?? [];
  const nowMs = Date.now();

  const summaryCounts = useMemo(() => {
    let active = 0;
    let pinned = 0;
    let expiringSoon = 0;
    for (const n of notices) {
      if (!n.isExpired) active += 1;
      if (n.isPinned) pinned += 1;
      if (getExpiryUrgencyLabel(n, nowMs)) expiringSoon += 1;
    }
    return { active, pinned, expiringSoon };
  }, [notices, nowMs]);

  const quickCategories = useMemo(() => {
    const set = new Set<string>(NOTICE_CATEGORIES);
    for (const n of notices) {
      if (n.category) set.add(n.category);
    }
    return Array.from(set);
  }, [notices]);

  const sortedNotices = useMemo(() => {
    const copy = [...notices];
    if (sortMode === "oldest") {
      copy.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return new Date(a.publishedAt).getTime() - new Date(b.publishedAt).getTime();
      });
    } else if (sortMode === "expiring") {
      copy.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        const aExp = a.expiresAt ? new Date(a.expiresAt).getTime() : Number.POSITIVE_INFINITY;
        const bExp = b.expiresAt ? new Date(b.expiresAt).getTime() : Number.POSITIVE_INFINITY;
        return aExp - bExp;
      });
    } else {
      copy.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
      });
    }
    return copy;
  }, [notices, sortMode]);

  const handleAttachment = async (notice: NoticeRecord, download: boolean) => {
    if (!download) {
      setPreviewTarget({
        title: notice.title,
        fileName: notice.attachmentName || `notice-${notice.id}.pdf`,
        mimeType: notice.attachmentMime,
        fileSizeBytes: notice.attachmentBytes,
        loadBuffer: () => fetchNoticeAttachmentBuffer(notice.id),
        onDownload: () => handleAttachment(notice, true),
      });
      return;
    }

    setBusyAttachmentId(notice.id);
    try {
      const url = await fetchNoticeAttachmentBlobUrl(notice.id, true);
      const a = document.createElement("a");
      a.href = url;
      a.download = notice.attachmentName || `notice-${notice.id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to download attachment.");
    } finally {
      setBusyAttachmentId(null);
    }
  };

  const confirmDeleteAttachment = async () => {
    if (!attachmentDeleteTarget || removingAttachment) return;
    setRemovingAttachment(true);
    try {
      await deleteNoticeAttachment(attachmentDeleteTarget.id);
      toast.success("Notice attachment removed.");
      setAttachmentDeleteTarget(null);
      await refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove attachment.");
    } finally {
      setRemovingAttachment(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteNotice({ variables: { id: deleteTarget.id } });
      toast.success("Notice deleted successfully.");
      setDeleteTarget(null);
      await refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete notice.");
    }
  };

  return (
    <div className="page-stack notice-board-page">
      <div className="notice-header-row">
        <div className="notice-header-copy">
          <h3 className="section-title">Campus Notice Board</h3>
          <p className="muted-copy">
            Official college announcements, examination updates, events, and academic circulars.
          </p>
        </div>

        <div className="notice-header-right">
          <div className="notice-summary-pills" aria-label="Notice summary counts">
            <span className="notice-summary-pill">
              <span className="notice-summary-dot" aria-hidden="true" />
              <span>{summaryCounts.active} Active</span>
            </span>
            <span className="notice-summary-pill">
              <Pin size={12} className="notice-summary-icon-accent" aria-hidden="true" />
              <span>{summaryCounts.pinned} Pinned</span>
            </span>
            <span className="notice-summary-pill">
              <Clock size={12} className="notice-summary-icon-accent" aria-hidden="true" />
              <span>{summaryCounts.expiringSoon} Expiring Soon</span>
            </span>
          </div>

          {canCreate && (
            <Link className="btn btn-primary" to="/notices/new">
              <Plus size={16} aria-hidden="true" />
              <span>Publish Notice</span>
            </Link>
          )}
        </div>
      </div>

      <div className="erp-card notice-toolbar-card">
        <div className="notice-filter-row">
          <div className="notice-search-box">
            <Search size={15} className="notice-search-icon" aria-hidden="true" />
            <input
              type="text"
              className="erp-input notice-search-input"
              placeholder="Search notices by title or description..."
              aria-label="Search notices"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="notice-filter-controls">
            <select
              className="erp-select notice-compact-select"
              aria-label="Filter by category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All Categories</option>
              {quickCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {canFilterDepartments ? (
              <select
                className="erp-select notice-compact-select"
                aria-label="Filter by department"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={String(d.id)}>
                    {d.code ? `${d.code} — ${d.name}` : d.name}
                  </option>
                ))}
              </select>
            ) : (
              isStaff &&
              (user?.departmentName || user?.departmentCode) && (
                <span
                  className="erp-badge erp-badge-neutral notice-dept-scope-pill"
                  aria-label="Assigned department"
                  title="Notices are scoped to your assigned department"
                >
                  {formatAssignedDepartmentLabel(user)}
                </span>
              )
            )}

            <select
              className="erp-select notice-compact-select"
              aria-label="Sort notices"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as NoticeSortMode)}
            >
              <option value="newest">Sort: Newest</option>
              <option value="oldest">Sort: Oldest</option>
              <option value="expiring">Sort: Expiring Soon</option>
            </select>

            <button
              type="button"
              className={`btn btn-secondary notice-pinned-toggle ${
                pinnedOnly ? "is-active" : ""
              }`}
              aria-pressed={pinnedOnly}
              onClick={() => setPinnedOnly((prev) => !prev)}
            >
              <Pin size={14} aria-hidden="true" />
              <span>Pinned Only</span>
            </button>

            {isStaff && (
              <label className="notice-checkbox-label">
                <input
                  type="checkbox"
                  checked={includeExpired}
                  onChange={(e) => setIncludeExpired(e.target.checked)}
                />
                <span>Show Expired</span>
              </label>
            )}
          </div>
        </div>

        <div className="notice-category-pills" role="group" aria-label="Quick category filters">
          <button
            type="button"
            className={`notice-category-pill ${category === "" ? "is-active" : ""}`}
            aria-pressed={category === ""}
            onClick={() => setCategory("")}
          >
            All
          </button>
          {quickCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`notice-category-pill ${category === cat ? "is-active" : ""}`}
              aria-pressed={category === cat}
              onClick={() => setCategory(cat === category ? "" : cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="alert-banner alert-danger" role="alert">
          {error.message || "Unable to load notices."}
        </div>
      )}

      {loading && sortedNotices.length === 0 ? (
        <div className="erp-card notice-empty-state">Loading notices...</div>
      ) : sortedNotices.length === 0 ? (
        <div className="erp-card notice-empty-state">
          <strong>No notices found.</strong>
          <p className="muted-copy">
            Try clearing your filters or check back later for new announcements.
          </p>
        </div>
      ) : (
        <div className="notice-list">
          {sortedNotices.map((notice) => {
            const urgencyLabel = getExpiryUrgencyLabel(notice, nowMs);
            const hasAccentBorder = notice.isPinned || Boolean(urgencyLabel);

            return (
              <article
                key={notice.id}
                className={`erp-card notice-card ${
                  hasAccentBorder ? "notice-card-priority" : ""
                } ${notice.isPinned ? "notice-card-pinned" : ""} ${
                  notice.isExpired ? "notice-card-expired" : ""
                }`}
              >
                <div className="notice-card-top">
                  <div className="notice-badges">
                    <span className="erp-badge notice-badge-category">{notice.category}</span>
                    <span className="erp-badge notice-badge-neutral">
                      {formatAudience(notice.targetAudience)}
                    </span>
                    <span className="erp-badge notice-badge-neutral">
                      {notice.departmentName || "College-Wide"}
                    </span>
                    {notice.courseCode && (
                      <span className="erp-badge notice-badge-neutral">{notice.courseCode}</span>
                    )}
                  </div>

                  <div className="notice-card-status-group">
                    {notice.isPinned && (
                      <span className="erp-badge notice-status-pinned">
                        <Pin size={11} aria-hidden="true" />
                        <span>Pinned</span>
                      </span>
                    )}
                    {urgencyLabel && (
                      <span className="erp-badge notice-status-urgent">
                        <Clock size={11} aria-hidden="true" />
                        <span>{urgencyLabel}</span>
                      </span>
                    )}
                    {notice.isExpired && (
                      <span className="erp-badge notice-badge-expired">Expired</span>
                    )}

                    {notice.canManage && (canEdit || canDelete) && (
                      <div className="notice-card-actions">
                        {canEdit && (
                          <Link
                            className="btn btn-secondary btn-sm"
                            to={`/notices/${notice.id}/edit`}
                            aria-label={`Edit ${notice.title}`}
                          >
                            <Pencil size={13} aria-hidden="true" />
                            <span>Edit</span>
                          </Link>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            aria-label={`Delete ${notice.title}`}
                            onClick={() => setDeleteTarget(notice)}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="notice-card-body">
                  <h4 className="notice-card-title">{notice.title}</h4>
                  <p className="notice-card-desc">{notice.description}</p>
                </div>

                <div className="notice-card-footer">
                  <div className="notice-meta-row">
                    <span className="notice-meta-item">
                      <Calendar size={13} aria-hidden="true" />
                      <span>Published: {formatDate(notice.publishedAt)}</span>
                    </span>
                    <span className="notice-meta-item">
                      <Clock size={13} aria-hidden="true" />
                      <span>Expires: {formatDate(notice.expiresAt)}</span>
                    </span>
                    <span className="notice-meta-item">
                      <User size={13} aria-hidden="true" />
                      <span>By {notice.createdByName}</span>
                    </span>
                  </div>

                  {notice.attachmentName && (
                    <div className="notice-attachment-bar">
                      <span className="notice-attachment-pill" title={notice.attachmentName}>
                        <FileText size={13} aria-hidden="true" />
                        <span className="notice-attachment-filename">{notice.attachmentName}</span>
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busyAttachmentId === notice.id}
                        onClick={() => handleAttachment(notice, false)}
                      >
                        <ExternalLink size={13} aria-hidden="true" />
                        <span>View</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busyAttachmentId === notice.id}
                        onClick={() => handleAttachment(notice, true)}
                      >
                        <Download size={13} aria-hidden="true" />
                        <span>Download</span>
                      </button>
                      {notice.canManage && canEdit && (
                        <button
                          type="button"
                          className="btn btn-sm btn-subtle-danger"
                          disabled={busyAttachmentId === notice.id || removingAttachment}
                          aria-label={`Remove attachment from ${notice.title}`}
                          onClick={() => setAttachmentDeleteTarget(notice)}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <AttachmentPreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(attachmentDeleteTarget)}
        title="Remove Attachment"
        description={`Remove "${attachmentDeleteTarget?.attachmentName || "this attachment"}" from "${attachmentDeleteTarget?.title || ""}"? The notice itself will remain published.`}
        confirmLabel="Remove Attachment"
        cancelLabel="Cancel"
        loadingText="Removing..."
        danger
        busy={removingAttachment}
        onConfirm={confirmDeleteAttachment}
        onCancel={() => {
          if (!removingAttachment) setAttachmentDeleteTarget(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Notice"
        description={`Are you sure you want to delete "${deleteTarget?.title || ""}"? This action cannot be undone.`}
        confirmLabel="Delete Notice"
        cancelLabel="Cancel"
        loadingText="Deleting..."
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
};
