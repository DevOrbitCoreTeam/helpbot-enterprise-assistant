import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@apollo/client";
import { useAuth } from "../context/AuthContext";
import { FEES_DASHBOARD_QUERY } from "../graphql/operations";
import { FeesDashboardSkeleton } from "../components/Skeletons";

interface FeeRow {
  id: number;
  studentId: number;
  studentName: string;
  studentCode: string;
  title: string;
  description: string;
  amount: number;
  paidAmount: number;
  balanceDue: number;
  dueDate: string;
  status: string;
}

interface TransactionRow {
  id: number;
  receiptNumber: string;
  feeTitle: string;
  studentName: string;
  amount: number;
  status: string;
  paymentMethodLabel: string;
  createdAt: string;
}

function feeBadge(st: string): string {
  if (st === "Paid") return "erp-badge-success";
  if (st === "Partial") return "erp-badge-warning";
  return "erp-badge-danger";
}

export const FeesPage: React.FC = () => {
  const { user, hasPermission } = useAuth();
  const role = user?.role || "student";
  const hasPerms = Array.isArray(user?.permissions);
  const canCreateFee = hasPerms ? hasPermission("fees.create") : role === "hod" || role === "professor" || role === "super_admin";
  const canEditFee = hasPerms ? hasPermission("fees.edit") : role === "hod" || role === "professor" || role === "super_admin";
  const canPayFee = hasPerms ? hasPermission("fees.process_payment") : role === "student";
  const canManage = canCreateFee || canEditFee || role === "hod" || role === "professor" || role === "super_admin";

  const { data: queryData, loading, error } = useQuery(FEES_DASHBOARD_QUERY, {
    fetchPolicy: "network-only",
  });

  const data = queryData?.feesDashboard;
  const fees: FeeRow[] = data?.fees ?? [];
  const transactions: TransactionRow[] = data?.transactions ?? [];

  return (
    <div>
      {error && (
        <div className="notice-box danger" role="alert">
          {error.message || "Could not load fee records."}
        </div>
      )}
      {loading && !data ? (
        <FeesDashboardSkeleton canManage={canManage} />
      ) : data ? (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Total Assigned Fees</div>
              <div className="kpi-value">${Number(data.summary.totalAssigned).toFixed(2)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Paid Fees</div>
              <div className="kpi-value accent">${Number(data.summary.totalPaid).toFixed(2)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Pending Items</div>
              <div className="kpi-value">{data.summary.pendingCount}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Outstanding Balance</div>
              <div className="kpi-value crimson">
                ${Number(data.summary.outstandingBalance).toFixed(2)}
              </div>
            </div>
          </div>

          <section className="card">
            <div className="card-header">
              <div>
                <h3>{role === "student" ? "My Fee Breakdown" : "Student Fee Assignments"}</h3>
                <p className="card-subtitle">
                  All fee records and demo payment statuses are retrieved live from the ERP database.
                </p>
              </div>
              {canCreateFee && (
                <Link className="btn btn-primary" to="/fees/new">
                  Assign Fee
                </Link>
              )}
            </div>

            {!fees.length ? (
              <div className="empty-state">No fee assignments found.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      {canManage && <th>Student</th>}
                      <th>Fee Title</th>
                      <th className="col-numeric">Assigned</th>
                      <th className="col-numeric">Paid</th>
                      <th className="col-numeric">Balance</th>
                      <th>Due Date</th>
                      <th>Status</th>
                      <th className="col-action">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fees.map((f) => (
                      <tr key={f.id}>
                        {canManage && (
                          <td>
                            <div className="cell-primary">{f.studentName}</div>
                            <div className="muted text-xs">{f.studentCode}</div>
                          </td>
                        )}
                        <td>
                          <div className="cell-primary">{f.title}</div>
                          <div className="muted text-xs">{f.description}</div>
                        </td>
                        <td className="col-numeric">${Number(f.amount).toFixed(2)}</td>
                        <td className="col-numeric">${Number(f.paidAmount).toFixed(2)}</td>
                        <td className="col-numeric">${Number(f.balanceDue).toFixed(2)}</td>
                        <td className="cell-nowrap">{f.dueDate}</td>
                        <td>
                          <span className={`erp-badge ${feeBadge(f.status)}`}>{f.status}</span>
                        </td>
                        <td className="col-action">
                          {canPayFee && f.status !== "Paid" ? (
                            <Link className="btn btn-sm btn-primary" to={`/fees/${f.id}/pay`}>
                              Pay Now (Demo)
                            </Link>
                          ) : canEditFee ? (
                            <Link className="btn btn-sm" to={`/fees/${f.id}/edit`}>
                              Edit
                            </Link>
                          ) : (
                            <span className="muted text-xs">Settled</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h3>Payment Transaction History (Simulated / Demo)</h3>
                <p className="card-subtitle">
                  All recorded transactions are simulated demonstration receipts — no real payment
                  provider is used.
                </p>
              </div>
            </div>
            {!transactions.length ? (
              <div className="empty-state">No payment transactions recorded yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Receipt Number</th>
                      {canManage && <th>Student</th>}
                      <th>Fee Item</th>
                      <th className="col-numeric">Amount</th>
                      <th>Gateway</th>
                      <th>Status</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((t) => (
                      <tr key={t.id}>
                        <td>
                          <code>{t.receiptNumber}</code>
                        </td>
                        {canManage && <td>{t.studentName}</td>}
                        <td className="cell-primary">{t.feeTitle}</td>
                        <td className="col-numeric">${Number(t.amount).toFixed(2)}</td>
                        <td>{t.paymentMethodLabel}</td>
                        <td>
                          <span
                            className={`erp-badge ${
                              t.status === "Success" ? "erp-badge-success" : "erp-badge-danger"
                            }`}
                          >
                            {t.status}
                          </span>
                        </td>
                        <td className="cell-nowrap">{t.createdAt}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
};
