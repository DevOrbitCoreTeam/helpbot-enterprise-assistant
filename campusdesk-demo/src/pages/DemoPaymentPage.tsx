import { useFeedbackToast, useToast } from "../context/ToastContext";
import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { DemoPaymentSkeleton } from "../components/Skeletons";
import {
  FEES_DASHBOARD_QUERY,
  NOTIFICATIONS_QUERY,
  PROCESS_DEMO_PAYMENT_MUTATION,
} from "../graphql/operations";

interface ReceiptResult {
  paymentStatus: string;
  message: string;
  transaction: {
    receiptNumber: string;
    paymentMethodLabel?: string;
    amount: number;
    createdAt: string;
  };
  fee: {
    status: string;
  };
}

export const DemoPaymentPage: React.FC = () => {
  const { id } = useParams();
  const feeId = Number(id);

  const { data, loading, error: loadError } = useQuery(FEES_DASHBOARD_QUERY, {
    fetchPolicy: "network-only",
  });
  const [processPayment] = useMutation(PROCESS_DEMO_PAYMENT_MUTATION);

  const fee = (data?.feesDashboard?.fees ?? []).find((f: { id: number }) => f.id === feeId) || null;

  const [payAmount, setPayAmount] = useState<string>("");
  const [processing, setProcessing] = useState(false);
  const toast = useToast();
  const [error, setError] = useState("");
  useFeedbackToast({ error });
  const [receiptResult, setReceiptResult] = useState<ReceiptResult | null>(null);

  useEffect(() => {
    if (fee && payAmount === "") {
      setPayAmount(String(Number(fee.balanceDue)));
    }
  }, [fee, payAmount]);

  useEffect(() => {
    if (loadError) {
      setError(loadError.message || "Could not load fee details.");
    } else if (!loading && data && !fee) {
      setError("Fee assignment not found.");
    }
  }, [loadError, loading, data, fee]);

  const submitPayment = async (outcome: "success" | "failure") => {
    setProcessing(true);
    setError("");
    try {
      const idempotencyKey = `demo-${feeId}-${Date.now()}`;
      const { data: res } = await processPayment({
        variables: {
          feeId,
          input: {
            amount: Number(payAmount),
            outcome,
            idempotencyKey,
          },
        },
        refetchQueries: [{ query: FEES_DASHBOARD_QUERY }, { query: NOTIFICATIONS_QUERY }],
      });
      setReceiptResult(res?.processDemoPayment || null);
      if (outcome === "success") {
        toast.success("Payment processed successfully.");
      } else {
        toast.error("Payment failed. Please try again.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment simulation failed.");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div>
      <div className="notice-box warning" role="note">
        <strong>Simulated Demo Payment Gateway:</strong> No real payment provider is connected. Do
        not enter real card numbers, CVV, or banking credentials. Choose a simulated outcome below
        to test database updates and receipt generation.
      </div>

      {error && (
        <div className="notice-box danger" role="alert">
          {error}
        </div>
      )}

      {loading && !fee ? (
        <DemoPaymentSkeleton />
      ) : receiptResult ? (
        <section className="card">
          <div className="card-header">
            <div>
              <h3>Simulated Payment Receipt</h3>
              <p className="card-subtitle">{receiptResult.message}</p>
            </div>
            <span
              className={`erp-badge ${
                receiptResult.paymentStatus === "Success" ? "erp-badge-success" : "erp-badge-danger"
              }`}
            >
              {receiptResult.paymentStatus} (Demo)
            </span>
          </div>

          <dl className="erp-kv-list">
            <div className="erp-kv-row">
              <dt>Receipt Number</dt>
              <dd>
                <code>{receiptResult.transaction.receiptNumber}</code>
              </dd>
            </div>
            <div className="erp-kv-row">
              <dt>Gateway</dt>
              <dd>
                {receiptResult.transaction.paymentMethodLabel || "Simulated Demo Gateway"}
              </dd>
            </div>
            <div className="erp-kv-row">
              <dt>Amount</dt>
              <dd>${Number(receiptResult.transaction.amount).toFixed(2)}</dd>
            </div>
            <div className="erp-kv-row">
              <dt>Updated Fee Status</dt>
              <dd>{receiptResult.fee.status}</dd>
            </div>
            <div className="erp-kv-row">
              <dt>Timestamp</dt>
              <dd>{receiptResult.transaction.createdAt}</dd>
            </div>
          </dl>

          <div className="erp-form-actions">
            <Link className="btn btn-primary" to="/fees">
              Return to Fee Dashboard
            </Link>
          </div>
        </section>
      ) : fee ? (
        <section className="card">
          <div className="card-header">
            <div>
              <h3>Review &amp; Confirm Simulated Payment</h3>
              <p className="card-subtitle">
                {fee.title} — Due {fee.dueDate}
              </p>
            </div>
          </div>

          <dl className="erp-kv-list erp-mb-4">
            <div className="erp-kv-row">
              <dt>Total Assigned</dt>
              <dd>${Number(fee.amount).toFixed(2)}</dd>
            </div>
            <div className="erp-kv-row">
              <dt>Already Paid</dt>
              <dd>${Number(fee.paidAmount).toFixed(2)}</dd>
            </div>
            <div className="erp-kv-row">
              <dt>Remaining Balance</dt>
              <dd>
                <strong>${Number(fee.balanceDue).toFixed(2)}</strong>
              </dd>
            </div>
          </dl>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitPayment("success");
            }}
          >
            <div className="erp-form-grid">
              <label className="erp-field">
                <span className="erp-field-label">Payment Amount (USD) *</span>
                <input
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  type="number"
                  min="1"
                  max={fee.balanceDue}
                  step="0.01"
                  className="erp-input"
                  required
                />
              </label>
            </div>

            <div className="erp-form-actions">
              <button type="submit" className="btn btn-primary" disabled={processing}>
                {processing ? "Processing..." : "Simulate Successful Payment"}
              </button>
              <button
                type="button"
                className="btn btn-subtle-danger"
                disabled={processing}
                onClick={() => submitPayment("failure")}
              >
                Simulate Payment Failure
              </button>
              <Link className="btn" to="/fees">
                Cancel
              </Link>
            </div>
          </form>
        </section>
      ) : null}
    </div>
  );
};
