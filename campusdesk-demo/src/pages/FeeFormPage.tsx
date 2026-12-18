import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import {
  CREATE_FEE_MUTATION,
  FEES_DASHBOARD_QUERY,
  UPDATE_FEE_MUTATION,
  USERS_QUERY,
} from "../graphql/operations";

export const FeeFormPage: React.FC = () => {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const { data: studentsData } = useQuery(USERS_QUERY, { variables: { role: "student" } });
  const { data: feesData } = useQuery(FEES_DASHBOARD_QUERY, { skip: !isEdit });
  const [createFee, { loading: creating }] = useMutation(CREATE_FEE_MUTATION);
  const [updateFee, { loading: updating }] = useMutation(UPDATE_FEE_MUTATION);

  const [form, setForm] = useState({
    studentId: "",
    title: "",
    description: "",
    amount: "",
    dueDate: "2026-09-30",
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isEdit || !feesData?.feesDashboard?.fees) return;
    const match = feesData.feesDashboard.fees.find((f: { id: number }) => f.id === Number(id));
    if (match) {
      setForm({
        studentId: String(match.studentId),
        title: match.title,
        description: match.description || "",
        amount: String(match.amount),
        dueDate: match.dueDate,
      });
    }
  }, [feesData, id, isEdit]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (isEdit) {
        await updateFee({
          variables: {
            id: Number(id),
            input: {
              title: form.title,
              description: form.description,
              amount: Number(form.amount),
              dueDate: form.dueDate,
            },
          },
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
        });
      }
      navigate("/fees");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save fee.");
    }
  };

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>{isEdit ? "Edit Fee Assignment" : "Assign Student Fee"}</h1>
          <p className="cd-page-subtitle">Persisted with exact DECIMAL(12,2) accounting in MySQL</p>
        </div>
        <button
          type="button"
          className="cd-btn cd-btn-secondary"
          onClick={() => navigate("/fees")}
        >
          Back to Fees
        </button>
      </div>

      {error && <div className="cd-alert cd-alert-danger">{error}</div>}

      <form onSubmit={handleSubmit} className="cd-card cd-form">
        <div className="cd-form-grid">
          {!isEdit && (
            <div className="cd-field">
              <label htmlFor="fee-student">Student</label>
              <select
                id="fee-student"
                required
                value={form.studentId}
                onChange={(e) => setForm({ ...form, studentId: e.target.value })}
              >
                <option value="">Select student</option>
                {(studentsData?.users ?? []).map((s: { id: number; fullName: string; memberCode: string }) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.memberCode})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="cd-field">
            <label htmlFor="fee-title">Fee Title</label>
            <input
              id="fee-title"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="fee-amount">Amount (USD)</label>
            <input
              id="fee-amount"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="fee-due">Due Date</label>
            <input
              id="fee-due"
              type="date"
              required
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
            />
          </div>
        </div>

        <div className="cd-field">
          <label htmlFor="fee-desc">Description</label>
          <textarea
            id="fee-desc"
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>

        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button
            type="submit"
            className="cd-btn cd-btn-primary"
            disabled={creating || updating}
          >
            {creating || updating ? "Saving..." : isEdit ? "Update Fee" : "Assign Fee"}
          </button>
          <button
            type="button"
            className="cd-btn cd-btn-secondary"
            onClick={() => navigate("/fees")}
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
};
