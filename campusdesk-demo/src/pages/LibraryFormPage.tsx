import { useFeedbackToast, useToast } from "../context/ToastContext";
import { useUploadLimits } from "../hooks/useUploadLimits";
import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { Eye, FileText } from "lucide-react";
import {
  apolloClient,
  fetchLibraryPdfBlobUrl,
  fetchLibraryPdfBuffer,
  replaceLibraryBookFile,
  uploadLibraryPdf,
} from "../graphql/client";
import { LIBRARY_BOOKS_QUERY, UPDATE_LIBRARY_BOOK_MUTATION } from "../graphql/operations";
import {
  AttachmentPreviewModal,
  type AttachmentPreviewTarget,
} from "../components/AttachmentPreviewModal";

export const LibraryFormPage: React.FC = () => {
  const { id } = useParams();
  const bookId = id ? Number(id) : null;
  const isEdit = Boolean(bookId);
  const navigate = useNavigate();

  const { data: booksData, error: loadError } = useQuery(LIBRARY_BOOKS_QUERY, {
    skip: !isEdit,
    fetchPolicy: "network-only",
  });
  const [updateBook] = useMutation(UPDATE_LIBRARY_BOOK_MUTATION);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const { getLimitMb, validateFileSize } = useUploadLimits();
  const libraryMaxMb = getLimitMb("library_pdf");
  const [existingFileName, setExistingFileName] = useState<string>("");
  const [previewTarget, setPreviewTarget] = useState<AttachmentPreviewTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const [error, setError] = useState("");
  useFeedbackToast({ error });
  const [form, setForm] = useState({
    title: "",
    subject: "",
    description: "",
  });

  useEffect(() => {
    if (!isEdit || !booksData?.libraryBooks) return;
    const found = booksData.libraryBooks.find((b: { id: number }) => b.id === bookId);
    if (found) {
      setForm({
        title: found.title || "",
        subject: found.subject || "",
        description: found.description || "",
      });
      setExistingFileName(found.fileName || "");
    }
  }, [isEdit, bookId, booksData]);

  useEffect(() => {
    if (loadError) {
      setError(loadError.message || "Could not load book metadata.");
    }
  }, [loadError]);

  const handlePreviewExisting = () => {
    if (!bookId || !existingFileName) return;
    setPreviewTarget({
      title: form.title || "Library Document",
      fileName: existingFileName,
      mimeType: "application/pdf",
      loadBuffer: () => fetchLibraryPdfBuffer(bookId),
      onDownload: async () => {
        const url = await fetchLibraryPdfBlobUrl(bookId, true);
        const a = document.createElement("a");
        a.href = url;
        a.download = existingFileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (selectedFile) {
      const check = validateFileSize(selectedFile, "library_pdf", "Library PDF");
      if (!check.ok && check.errorMessage) {
        setError(check.errorMessage);
        return;
      }
    }
    setSaving(true);
    setError("");
    try {
      if (isEdit && bookId) {
        await updateBook({
          variables: {
            id: bookId,
            input: {
              title: form.title,
              subject: form.subject,
              description: form.description,
            },
          },
        });
        if (selectedFile) {
          const replaced = await replaceLibraryBookFile(bookId, selectedFile);
          setExistingFileName(replaced.fileName || selectedFile.name);
        }
      } else {
        if (!selectedFile) {
          setError("Please select a PDF file to upload.");
          setSaving(false);
          return;
        }
        const fd = new FormData();
        fd.append("title", form.title);
        fd.append("subject", form.subject);
        fd.append("description", form.description);
        fd.append("file", selectedFile);
        await uploadLibraryPdf(fd);
      }
      await apolloClient.refetchQueries({ include: [LIBRARY_BOOKS_QUERY] });
      toast.success(
        isEdit
          ? selectedFile
            ? "Library material and PDF file updated successfully."
            : "Library material updated successfully."
          : "Library material uploaded successfully."
      );
      navigate("/library");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save library material.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {error && (
        <div className="notice-box danger" role="alert">
          {error}
        </div>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h3>{isEdit ? "Edit Library Material" : "Upload PDF Study Material"}</h3>
            <p className="card-subtitle">
              Only validated PDF files (.pdf) are accepted in the Academic Library.
            </p>
          </div>
        </div>

        <form onSubmit={handleSave}>
          <div className="erp-form-grid">
            <label className="erp-field">
              <span className="erp-field-label">Book / Material Title *</span>
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="erp-input"
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Subject / Category *</span>
              <input
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                className="erp-input"
                placeholder="e.g. Algorithms, Systems"
                required
              />
            </label>
            <label className="erp-field full-span">
              <span className="erp-field-label">Description</span>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="erp-textarea"
              />
            </label>
            <label className="erp-field full-span">
              <span className="erp-field-label">
                {isEdit ? "Replace PDF Document (.pdf, optional)" : "PDF Document (.pdf) *"}
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="erp-input"
                required={!isEdit}
                onChange={(e) => {
                  const picked = e.target.files?.[0] || null;
                  if (picked) {
                    const check = validateFileSize(picked, "library_pdf", "Library PDF");
                    if (!check.ok && check.errorMessage) {
                      setError(check.errorMessage);
                      setSelectedFile(null);
                      e.target.value = "";
                      return;
                    }
                  }
                  setError("");
                  setSelectedFile(picked);
                }}
              />
              {libraryMaxMb !== null && (
                <span className="upload-limit-hint" data-testid="library-pdf-limit-hint">
                  Maximum allowed PDF size: {libraryMaxMb} MB
                </span>
              )}
              {isEdit && existingFileName && (
                <div className="toolbar" style={{ marginTop: 6 }}>
                  <span className="lms-file-pill">
                    <FileText size={13} aria-hidden="true" />{" "}
                    {selectedFile ? `Will replace: ${existingFileName}` : `Current: ${existingFileName}`}
                  </span>
                  {!selectedFile && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={handlePreviewExisting}
                    >
                      <Eye size={13} aria-hidden="true" /> Preview Current PDF
                    </button>
                  )}
                </div>
              )}
            </label>
          </div>

          <div className="erp-form-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Update Material" : "Upload PDF"}
            </button>
            <Link className="btn" to="/library">
              Cancel
            </Link>
          </div>
        </form>
      </section>

      <AttachmentPreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
};
