import { useFeedbackToast } from "../context/ToastContext";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { DELETE_LIBRARY_BOOK_MUTATION, LIBRARY_BOOKS_QUERY } from "../graphql/operations";
import { fetchLibraryPdfBlobUrl, fetchLibraryPdfBuffer } from "../graphql/client";
import {
  AttachmentPreviewModal,
  type AttachmentPreviewTarget,
} from "../components/AttachmentPreviewModal";
import { useAuth } from "../context/AuthContext";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { TableSkeleton } from "../components/Skeletons";

interface LibraryBookRow {
  id: number;
  title: string;
  description?: string | null;
  subject: string;
  fileName: string;
  uploadedBy: number;
  uploadedByName: string;
  createdAt: string;
}

export const LibraryPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const role = user?.role || "student";
  const hasPerms = Array.isArray(user?.permissions);
  const canUpload = hasPerms ? hasPermission("library.upload") : role === "hod" || role === "professor" || role === "super_admin";
  const canEditLib = hasPerms ? hasPermission("library.edit") : role === "hod" || role === "professor" || role === "super_admin";
  const canDeleteLib = hasPerms ? hasPermission("library.delete") : role === "hod" || role === "professor" || role === "super_admin";
  const canManage = canUpload || canEditLib || canDeleteLib;

  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  useFeedbackToast({ success: successMsg, error });
  const [previewTarget, setPreviewTarget] = useState<AttachmentPreviewTarget | null>(null);
  const [selectedBook, setSelectedBook] = useState<LibraryBookRow | null>(null);
  const [busyBookId, setBusyBookId] = useState<number | null>(null);
  const [dialogError, setDialogError] = useState("");

  const { data, loading, error: queryError, refetch } = useQuery<{
    libraryBooks: LibraryBookRow[];
  }>(LIBRARY_BOOKS_QUERY, {
    variables: { search: search.trim() || undefined },
  });

  const [deleteBookMutation, { loading: dialogBusy }] = useMutation(DELETE_LIBRARY_BOOK_MUTATION);

  const books = data?.libraryBooks ?? [];

  const canManageBook = (b: LibraryBookRow) => {
    if (role === "super_admin" || user?.isSuperAdmin || role === "hod" || role === "custom") return true;
    if (role === "professor") return b.uploadedBy === user?.id;
    return false;
  };

  const openViewer = (book: LibraryBookRow) => {
    setError("");
    setPreviewTarget({
      title: book.title,
      fileName: book.fileName || `${book.title}.pdf`,
      mimeType: "application/pdf",
      loadBuffer: () => fetchLibraryPdfBuffer(book.id),
      onDownload: () => handleDownload(book),
    });
  };

  const handleDownload = async (book: LibraryBookRow) => {
    if (busyBookId === book.id) return;
    setError("");
    setBusyBookId(book.id);
    try {
      const url = await fetchLibraryPdfBlobUrl(book.id, true);
      const a = document.createElement("a");
      a.href = url;
      a.download = book.fileName || `${book.title}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to download PDF.");
    } finally {
      setBusyBookId(null);
    }
  };

  const handleDeleteBook = async () => {
    if (!selectedBook || dialogBusy) return;
    setDialogError("");
    setError("");
    setSuccessMsg("");
    try {
      await deleteBookMutation({ variables: { id: selectedBook.id } });
      setSuccessMsg(`Removed "${selectedBook.title}".`);
      setSelectedBook(null);
      await refetch();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Delete failed.";
      setError(msg);
      setDialogError(msg);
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

      <section className="card">
        <div className="card-header">
          <div>
            <h3>Academic Library &amp; Study Materials</h3>
            <p className="card-subtitle">
              {canManage
                ? "Upload, update, or remove PDF study materials."
                : "Read-only access to departmental PDF books and guides."}
            </p>
          </div>
          <div className="toolbar">
            <input
              type="search"
              className="erp-input erp-input-search"
              aria-label="Search library materials by title or subject"
              placeholder="Search title or subject..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {canUpload && (
              <Link className="btn btn-primary" to="/library/upload">
                Upload PDF
              </Link>
            )}
          </div>
        </div>

        {loading ? (
          <TableSkeleton
            ariaLabel="Loading library materials"
            rows={5}
            columns={[
              { label: "Book / Document Title", kind: "two-line" },
              { label: "Subject", kind: "badge" },
              { label: "Uploaded By", kind: "text" },
              { label: "Date", kind: "text", width: "86px" },
              { label: "Actions", kind: "actions", className: "col-action", actionCount: canManage ? 4 : 2 },
            ]}
          />
        ) : books.length === 0 ? (
          <div className="empty-state">No library materials found.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Book / Document Title</th>
                  <th>Subject</th>
                  <th>Uploaded By</th>
                  <th>Date</th>
                  <th className="col-action">Actions</th>
                </tr>
              </thead>
              <tbody>
                {books.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <div className="cell-primary">{b.title}</div>
                      <div className="muted text-xs">{b.description || b.fileName}</div>
                    </td>
                    <td>
                      <span className="erp-badge erp-badge-info">{b.subject}</span>
                    </td>
                    <td>{b.uploadedByName}</td>
                    <td className="cell-nowrap">{(b.createdAt || "").slice(0, 10)}</td>
                    <td className="col-action">
                      <div className="toolbar toolbar-end">
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => openViewer(b)}
                        >
                          View PDF
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busyBookId === b.id}
                          onClick={() => handleDownload(b)}
                        >
                          {busyBookId === b.id ? "Downloading..." : "Download"}
                        </button>
                        {canEditLib && canManageBook(b) && (
                          <Link className="btn btn-sm" to={`/library/${b.id}/edit`}>
                            Edit
                          </Link>
                        )}
                        {canDeleteLib && canManageBook(b) && (
                          <button
                            type="button"
                            className="btn btn-sm btn-subtle-danger"
                            onClick={() => {
                              setSelectedBook(b);
                              setDialogError("");
                            }}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(selectedBook)}
        title="Delete library material?"
        description={selectedBook ? `Delete ${selectedBook.title} from the library?` : ""}
        confirmLabel="Delete"
        busy={dialogBusy}
        errorMessage={dialogError}
        danger
        onConfirm={handleDeleteBook}
        onCancel={() => {
          if (!dialogBusy) {
            setSelectedBook(null);
            setDialogError("");
          }
        }}
      />

      <AttachmentPreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
};
