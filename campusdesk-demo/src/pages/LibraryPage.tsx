import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { ColumnDef } from "@tanstack/react-table";
import { useAuth } from "../context/AuthContext";
import { fetchLibraryPdfBlobUrl } from "../graphql/client";
import { DELETE_LIBRARY_BOOK_MUTATION, LIBRARY_BOOKS_QUERY } from "../graphql/operations";
import { DataGrid } from "../components/DataGrid";
import { ConfirmDialog } from "../components/ConfirmDialog";

interface BookRow {
  id: number;
  title: string;
  description: string;
  subject: string;
  fileName: string;
  fileSizeBytes: number;
  uploadedByName: string;
}

export const LibraryPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, loading, error, refetch } = useQuery<{ libraryBooks: BookRow[] }>(
    LIBRARY_BOOKS_QUERY
  );
  const [deleteBook] = useMutation(DELETE_LIBRARY_BOOK_MUTATION);
  const [deleteTarget, setDeleteTarget] = useState<BookRow | null>(null);
  const [preview, setPreview] = useState<{ title: string; url: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canManage = user?.role === "hod" || user?.role === "professor";

  const handleOpenInline = async (book: BookRow) => {
    setNotice(null);
    try {
      const url = await fetchLibraryPdfBlobUrl(book.id, false);
      setPreview({ title: book.title, url });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not load PDF.");
    }
  };

  const handleDownload = async (book: BookRow) => {
    setNotice(null);
    try {
      const url = await fetchLibraryPdfBlobUrl(book.id, true);
      const a = document.createElement("a");
      a.href = url;
      a.download = book.fileName || `${book.title}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not download PDF.");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await deleteBook({ variables: { id: deleteTarget.id } });
    setDeleteTarget(null);
    await refetch();
    setNotice("Library resource deleted.");
  };

  const columns = useMemo<ColumnDef<BookRow, unknown>[]>(
    () => [
      { accessorKey: "title", header: "Title" },
      { accessorKey: "subject", header: "Subject" },
      { accessorKey: "uploadedByName", header: "Uploaded By" },
      {
        accessorKey: "fileSizeBytes",
        header: "Size",
        cell: ({ getValue }) => `${Math.max(1, Math.round(Number(getValue()) / 1024))} KB`,
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        enableColumnFilter: false,
        cell: ({ row }) => (
          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
            <button
              type="button"
              className="cd-btn cd-btn-primary cd-btn-sm"
              onClick={() => handleOpenInline(row.original)}
            >
              Read PDF
            </button>
            <button
              type="button"
              className="cd-btn cd-btn-secondary cd-btn-sm"
              onClick={() => handleDownload(row.original)}
            >
              Download
            </button>
            {canManage && (
              <>
                <button
                  type="button"
                  className="cd-btn cd-btn-secondary cd-btn-sm"
                  onClick={() => navigate(`/library/${row.original.id}/edit`)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="cd-btn cd-btn-danger cd-btn-sm"
                  onClick={() => setDeleteTarget(row.original)}
                >
                  Delete
                </button>
              </>
            )}
          </div>
        ),
      },
    ],
    [canManage, navigate]
  );

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>Digital Library</h1>
          <p className="cd-page-subtitle">Academic reference PDFs served securely inside a single tab</p>
        </div>
        {canManage && (
          <button
            type="button"
            className="cd-btn cd-btn-primary"
            onClick={() => navigate("/library/upload")}
          >
            + Upload PDF
          </button>
        )}
      </div>

      {notice && <div className="cd-alert cd-alert-info">{notice}</div>}

      <DataGrid
        data={data?.libraryBooks ?? []}
        columns={columns}
        loading={loading}
        error={error?.message ?? null}
        searchPlaceholder="Search library by title or subject..."
        exportFilename="campusdesk-library.csv"
      />

      {preview && (
        <div className="cd-modal-backdrop" role="dialog" aria-modal="true">
          <div className="cd-modal-card" style={{ maxWidth: "860px", width: "92vw" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
              <h3 style={{ margin: 0 }}>{preview.title}</h3>
              <button
                type="button"
                className="cd-btn cd-btn-secondary cd-btn-sm"
                onClick={() => {
                  URL.revokeObjectURL(preview.url);
                  setPreview(null);
                }}
              >
                Close Viewer
              </button>
            </div>
            <iframe
              title={preview.title}
              src={preview.url}
              style={{ width: "100%", height: "70vh", border: "1px solid var(--cd-border)" }}
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Library Resource"
        message={`Delete "${deleteTarget?.title}" from the Digital Library?`}
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
