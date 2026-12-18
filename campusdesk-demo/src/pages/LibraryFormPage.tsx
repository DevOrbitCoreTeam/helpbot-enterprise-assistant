import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { uploadLibraryPdf } from "../graphql/client";
import { LIBRARY_BOOKS_QUERY, UPDATE_LIBRARY_BOOK_MUTATION } from "../graphql/operations";

export const LibraryFormPage: React.FC = () => {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const { data } = useQuery(LIBRARY_BOOKS_QUERY, { skip: !isEdit });
  const [updateBook, { loading: updating }] = useMutation(UPDATE_LIBRARY_BOOK_MUTATION);

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isEdit || !data?.libraryBooks) return;
    const match = data.libraryBooks.find((b: { id: number }) => b.id === Number(id));
    if (match) {
      setTitle(match.title);
      setSubject(match.subject);
      setDescription(match.description || "");
    }
  }, [data, id, isEdit]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (isEdit) {
        await updateBook({
          variables: {
            id: Number(id),
            input: { title, subject, description },
          },
        });
      } else {
        if (!file) {
          throw new Error("Please select a PDF file to upload.");
        }
        const fd = new FormData();
        fd.append("title", title);
        fd.append("subject", subject);
        fd.append("description", description);
        fd.append("file", file);
        await uploadLibraryPdf(fd);
      }
      navigate("/library");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save library material.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>{isEdit ? "Edit Library Resource" : "Upload Library PDF"}</h1>
          <p className="cd-page-subtitle">PDF files are validated server-side before storage</p>
        </div>
        <button
          type="button"
          className="cd-btn cd-btn-secondary"
          onClick={() => navigate("/library")}
        >
          Back to Library
        </button>
      </div>

      {error && <div className="cd-alert cd-alert-danger">{error}</div>}

      <form onSubmit={handleSubmit} className="cd-card cd-form">
        <div className="cd-form-grid">
          <div className="cd-field">
            <label htmlFor="lib-title">Title</label>
            <input
              id="lib-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="lib-subject">Subject</label>
            <input
              id="lib-subject"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
        </div>

        <div className="cd-field">
          <label htmlFor="lib-desc">Description</label>
          <textarea
            id="lib-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {!isEdit && (
          <div className="cd-field">
            <label htmlFor="lib-file">PDF File (.pdf, max 10 MB)</label>
            <input
              id="lib-file"
              type="file"
              accept="application/pdf,.pdf"
              required
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </div>
        )}

        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button
            type="submit"
            className="cd-btn cd-btn-primary"
            disabled={submitting || updating}
          >
            {submitting || updating ? "Saving..." : isEdit ? "Update Metadata" : "Upload PDF"}
          </button>
          <button
            type="button"
            className="cd-btn cd-btn-secondary"
            onClick={() => navigate("/library")}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};
