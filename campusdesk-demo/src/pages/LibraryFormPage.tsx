import { useFeedbackToast, useToast } from "../context/ToastContext";
import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { uploadLibraryPdf } from "../graphql/client";
import { LIBRARY_BOOKS_QUERY, UPDATE_LIBRARY_BOOK_MUTATION } from "../graphql/operations";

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
    }
  }, [isEdit, bookId, booksData]);

  useEffect(() => {
    if (loadError) {
      setError(loadError.message || "Could not load book metadata.");
    }
  }, [loadError]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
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
          refetchQueries: [{ query: LIBRARY_BOOKS_QUERY }],
        });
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
      toast.success(isEdit ? "Library material updated successfully." : "Library material uploaded successfully.");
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
            {!isEdit && (
              <label className="erp-field full-span">
                <span className="erp-field-label">PDF Document (.pdf) *</span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="erp-input"
                  required
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                />
              </label>
            )}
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
    </div>
  );
};
