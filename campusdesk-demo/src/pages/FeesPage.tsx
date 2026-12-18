import React, { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@apollo/client";
import { ColumnDef } from "@tanstack/react-table";
import { useAuth } from "../context/AuthContext";
import { FEES_DASHBOARD_QUERY } from "../graphql/operations";
import { DataGrid } from "../components/DataGrid";
import { StatusChip } from "../components/StatusChip";

interface FeeRow {
  id: number;
  studentName: string;
  studentCode?: string | null;
  title: string;
  amount: number;
  paidAmount: number;
  balanceDue: number;
  dueDate: string;
  status: string;
}

interface TxRow {
  id: number;
  receiptNumber: string;
  feeTitle: string;
  studentName: string;
  amount: number;
  status: string;
  paymentMethodLabel: string;
  createdAt: string;
}

function fmt(n: number): string {
  return `$${Number(n || 0).toFixed(2)}`;
}

export const FeesPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, loading, error } = useQuery(FEES_DASHBOARD_QUERY);

  const summary = data?.feesDashboard?.summary;
  const fees: FeeRow[] = data?.feesDashboard?.fees ?? [];
  const transactions: TxRow[] = data?.feesDashboard?.transactions ?? [];

  const feeColumns = useMemo<ColumnDef<FeeRow, unknown>[]>(
    () => [
      { accessorKey: "title", header: "Fee Title" },
      ...(user?.role === "hod"
        ? [{ accessorKey: "studentName", header: "Student" } as ColumnDef<FeeRow, unknown>]
        : []),
      {
        accessorKey: "amount",
        header: "Amount",
        cell: ({ getValue }) => fmt(Number(getValue())),
      },
      {
        accessorKey: "paidAmount",
        header: "Paid",
        cell: ({ getValue }) => fmt(Number(getValue())),
      },
      {
        accessorKey: "balanceDue",
        header: "Balance Due",
        cell: ({ getValue }) => <strong>{fmt(Number(getValue()))}</strong>,
      },
      { accessorKey: "dueDate", header: "Due Date" },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <StatusChip status={String(getValue())} />,
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        enableColumnFilter: false,
        cell: ({ row }) => (
          <div style={{ display: "flex", gap: "0.35rem" }}>
            {user?.role === "student" && row.original.balanceDue > 0 && (
              <button
                type="button"
                className="cd-btn cd-btn-primary cd-btn-sm"
                onClick={() => navigate(`/fees/${row.original.id}/pay`)}
              >
                Simulate Payment
              </button>
            )}
            {user?.role === "hod" && (
              <button
                type="button"
                className="cd-btn cd-btn-secondary cd-btn-sm"
                onClick={() => navigate(`/fees/${row.original.id}/edit`)}
              >
                Edit
              </button>
            )}
          </div>
        ),
      },
    ],
    [navigate, user?.role]
  );

  const txColumns = useMemo<ColumnDef<TxRow, unknown>[]>(
    () => [
      { accessorKey: "receiptNumber", header: "Receipt #" },
      { accessorKey: "feeTitle", header: "Fee" },
      { accessorKey: "studentName", header: "Student" },
      {
        accessorKey: "amount",
        header: "Amount",
        cell: ({ getValue }) => fmt(Number(getValue())),
      },
      { accessorKey: "paymentMethodLabel", header: "Method" },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ getValue }) => <StatusChip status={String(getValue())} />,
      },
      {
        accessorKey: "createdAt",
        header: "Timestamp",
        cell: ({ getValue }) => new Date(String(getValue())).toLocaleString(),
      },
    ],
    []
  );

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>Fees & Simulated Payments</h1>
          <p className="cd-page-subtitle">
            Demo ERP ledger — payments are strictly simulated and never charge real cards
          </p>
        </div>
        {user?.role === "hod" && (
          <button
            type="button"
            className="cd-btn cd-btn-primary"
            onClick={() => navigate("/fees/new")}
          >
            + Assign Fee
          </button>
        )}
      </div>

      {summary && (
        <div className="cd-kpi-grid" style={{ marginBottom: "1rem" }}>
          <div className="cd-kpi-card">
            <div className="cd-kpi-label">Total Assigned</div>
            <div className="cd-kpi-value">{fmt(summary.totalAssigned)}</div>
          </div>
          <div className="cd-kpi-card">
            <div className="cd-kpi-label">Total Paid</div>
            <div className="cd-kpi-value">{fmt(summary.totalPaid)}</div>
          </div>
          <div className="cd-kpi-card">
            <div className="cd-kpi-label">Outstanding Balance</div>
            <div className="cd-kpi-value">{fmt(summary.outstandingBalance)}</div>
          </div>
          <div className="cd-kpi-card">
            <div className="cd-kpi-label">Open Fees</div>
            <div className="cd-kpi-value">{summary.pendingCount}</div>
          </div>
        </div>
      )}

      <DataGrid
        data={fees}
        columns={feeColumns}
        loading={loading}
        error={error?.message ?? null}
        searchPlaceholder="Search fee assignments..."
        exportFilename="campusdesk-fees.csv"
      />

      <h2 style={{ marginTop: "1.5rem", fontSize: "1.1rem" }}>Simulated Payment Receipts</h2>
      <DataGrid
        data={transactions}
        columns={txColumns}
        loading={loading}
        emptyMessage="No simulated payment transactions recorded yet."
        searchPlaceholder="Search receipts..."
        exportFilename="campusdesk-receipts.csv"
      />
    </div>
  );
};
