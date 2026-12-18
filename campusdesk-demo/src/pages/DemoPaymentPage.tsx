import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { FEES_DASHBOARD_QUERY, PROCESS_DEMO_PAYMENT_MUTATION } from "../graphql/operations";

export const DemoPaymentPage: React.FC = () => {
  const { id } = useParams();
  const feeId = Number(id);
  const navigate = useNavigate();

  const { data, loading, refetch } = useQuery(FEES_DASHBOARD_QUERY);
  const [processPayment, { loading: paying }] = useMutation(PROCESS_DEMO_PAYMENT_MUTATION);

  const fee = (data?.feesDashboard?.fees ?? []).find((f: { id: number }) => f.id === feeId);
  const [amount, setAmount] = useState("");
  const [outcome, setOutcome] = useState<"success" | "failure">("success");
  const [result, setResult] = useState<{
    paymentStatus: string;
    message: string;
    receiptNumber: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (fee && !amount) {
      setAmount(String(fee.balanceDue));
    }
  }, [fee, amount]);

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    try {
      const idempotencyKey = `demo-${feeId}-${Date.now()}`;
      const { data: res } = await processPayment({
        variables: {
          feeId,
          input: {
            amount: Number(amount),
            outcome,
            idempotencyKey,
          },
        },
      });
      const payload = res?.processDemoPayment;
      setResult({
        paymentStatus: payload.paymentStatus,
        message: payload.message,
        receiptNumber: payload.transaction.receiptNumber,
      });
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment simulation failed.");
    }
  };

  if (loading && !fee) {
    return (
      <div className="cd-page">
        <div className="cd-card">Loading fee record...</div>
      </div>
    );
  }

  if (!fee) {
    return (
      <div className="cd-page">
        <div className="cd-alert cd-alert-danger">Fee assignment not found.</div>
      </div>
    );
  }

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>Simulated Demo Payment</h1>
          <p className="cd-page-subtitle">{fee.title}</p>
        </div>
        <button
          type="button"
          className="cd-btn cd-btn-secondary"
          onClick={() => navigate("/fees")}
        >
          Back to Fees
        </button>
      </div>

      <div className="cd-alert cd-alert-warning">
        <strong>Simulated Payment Gateway Only:</strong> No real payment processor is connected and
        no real card or bank details are accepted or stored.
      </div>

      {error && <div className="cd-alert cd-alert-danger">{error}</div>}
      {result && (
        <div
          className={`cd-alert ${
            result.paymentStatus === "Success" ? "cd-alert-success" : "cd-alert-danger"
          }`}
        >
          <strong>{result.paymentStatus}:</strong> {result.message} (Receipt:{" "}
          <code>{result.receiptNumber}</code>)
        </div>
      )}

      <form onSubmit={handlePay} className="cd-card cd-form">
        <div className="cd-detail-grid" style={{ marginBottom: "0.75rem" }}>
          <div>
            <span className="cd-detail-label">Total Fee</span>
            <div>${Number(fee.amount).toFixed(2)}</div>
          </div>
          <div>
            <span className="cd-detail-label">Already Paid</span>
            <div>${Number(fee.paidAmount).toFixed(2)}</div>
          </div>
          <div>
            <span className="cd-detail-label">Remaining Balance</span>
            <div>
              <strong>${Number(fee.balanceDue).toFixed(2)}</strong>
            </div>
          </div>
        </div>

        <div className="cd-form-grid">
          <div className="cd-field">
            <label htmlFor="pay-amount">Simulated Amount (USD)</label>
            <input
              id="pay-amount"
              type="number"
              step="0.01"
              min="0.01"
              max={fee.balanceDue}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div className="cd-field">
            <label htmlFor="pay-outcome">Simulated Gateway Outcome</label>
            <select
              id="pay-outcome"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value as "success" | "failure")}
            >
              <option value="success">Approve (Simulated Success)</option>
              <option value="failure">Decline (Simulated Failure)</option>
            </select>
          </div>
        </div>

        <div>
          <button
            type="submit"
            className="cd-btn cd-btn-primary"
            disabled={paying || fee.balanceDue <= 0}
          >
            {paying ? "Processing Simulation..." : "Run Simulated Payment"}
          </button>
        </div>
      </form>
    </div>
  );
};
