import { useFeedbackToast, useToast } from "../context/ToastContext";
import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  CREATE_FEE_MUTATION,
  FEES_DASHBOARD_QUERY,
  UPDATE_FEE_MUTATION,
  USERS_QUERY,
} from "../graphql/operations";

interface StudentOption {
  id: number;
  fullName: string;
  memberCode?: string | null;
  username: string;
}

export const FeeFormPage: React.FC = () => {
  const { id } = useParams();
  const feeId = id ? Number(id) : null;
  const isEdit = Boolean(feeId);
  const navigate = useNavigate();

  const { data: studentsData, error: studentsError } = useQuery(USERS_QUERY, {
    variables: { role: "student" },
    skip: isEdit,
    fetchPolicy: "network-only",
  });
  const { data: feesData, error: feesError } = useQuery(FEES_DASHBOARD_QUERY, {
    skip: !isEdit,
    fetchPolicy: "network-only",
  });

  const [createFee] = useMutation(CREATE_FEE_MUTATION);
  const [updateFee] = useMutation(UPDATE_FEE_MUTATION);

  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const [error, setError] = useState("");
  useFeedbackToast({ error });
  const [form, setForm] = useState({
    studentId: "" as string | number,
    title: "",
    description: "",
    amount: 100 as number | string,
    dueDate: "",
  });

  const students: StudentOption[] = studentsData?.users ?? [];

  useEffect(() => {
    if (!isEdit && students.length && !form.studentId) {
      setForm((prev) => ({ ...prev, studentId: students[0].id }));
    }
  }, [isEdit, students, form.studentId]);

  useEffect(() => {
    if (!isEdit || !feesData?.feesDashboard?.fees) return;
    const found = feesData.feesDashboard.fees.find((f: { id: number }) => f.id === feeId);
    if (found) {
      setForm({
        studentId: found.studentId,
        title: found.title || "",
        description: found.description || "",
        amount: found.amount,
        dueDate: found.dueDate || "",
      });
    }
  }, [isEdit, feeId, feesData]);

  useEffect(() => {
    if (studentsError) setError(studentsError.message || "Could not load fee form.");
    else if (feesError) setError(feesError.message || "Could not load fee form.");
  }, [studentsError, feesError]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      if (isEdit && feeId) {
        await updateFee({
          variables: {
            id: feeId,
            input: {
              title: form.title,
              description: form.description,
              amount: Number(form.amount),
              dueDate: form.dueDate,
            },
          },
          refetchQueries: [{ query: FEES_DASHBOARD_QUERY }],
        });
      } else {
        await createFee({
          variables: {
            input: {
              studentId: Number(form.studentId),
              title: form.title,
              description: form.description,
              amount: Number(form.amount),
              dueDate: form.dueDate,
            },
          },
          refetchQueries: [{ query: FEES_DASHBOARD_QUERY }],
        });
      }
      toast.success(isEdit ? "Fee assignment updated successfully." : "Fee assignment created successfully.");
      navigate("/fees");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save fee assignment.");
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
            <h3>{isEdit ? "Edit Fee Assignment" : "Assign Fee to Student"}</h3>
            <p className="card-subtitle">
              Assigned fees immediately appear on the selected student's Fee Dashboard.
            </p>
          </div>
        </div>

        <form onSubmit={handleSave}>
          <div className="erp-form-grid">
            {!isEdit && (
              <label className="erp-field">
                <span className="erp-field-label">Select Student *</span>
                <select
                  value={form.studentId}
                  onChange={(e) => setForm({ ...form, studentId: Number(e.target.value) })}
                  className="erp-select"
                  required
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.memberCode || s.username})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="erp-field">
              <span className="erp-field-label">Fee Title *</span>
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="erp-input"
                placeholder="e.g. Semester Tuition Fee"
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Amount (USD) *</span>
              <input
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                type="number"
                min="1"
                step="0.01"
                className="erp-input"
                required
              />
            </label>
            <label className="erp-field">
              <span className="erp-field-label">Due Date *</span>
              <input
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                type="date"
                className="erp-input"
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
          </div>

          <div className="erp-form-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Update Fee" : "Assign Fee"}
            </button>
            <Link className="btn" to="/fees">
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
};
