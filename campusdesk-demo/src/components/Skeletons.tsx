import React from "react";

export interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  radius?: string | number;
  variant?: "light" | "dark" | "pill" | "circle";
  inline?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  width = "100%",
  height = 14,
  radius,
  variant = "light",
  inline = false,
  className = "",
  style,
}) => {
  const classes = [
    "erp-skeleton",
    variant === "dark" ? "erp-skeleton--dark" : "",
    variant === "pill" ? "erp-skeleton--pill" : "",
    variant === "circle" ? "erp-skeleton--circle" : "",
    inline ? "erp-skeleton--inline" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span
      className={classes}
      aria-hidden="true"
      style={{
        width,
        height,
        ...(radius !== undefined ? { borderRadius: radius } : {}),
        ...style,
      }}
    />
  );
};

/* ==========================================================================
   Reusable Composite Skeletons
   ========================================================================== */

export type TableSkeletonCellKind =
  | "pill"
  | "text"
  | "two-line"
  | "badge"
  | "numeric"
  | "progress"
  | "actions";

export interface TableSkeletonColumn {
  label: string;
  kind: TableSkeletonCellKind;
  className?: string;
  width?: string;
  actionCount?: number;
}

export const TableSkeleton: React.FC<{
  columns: TableSkeletonColumn[];
  rows?: number;
  ariaLabel?: string;
}> = ({ columns, rows = 5, ariaLabel = "Loading table data" }) => {
  const rowWidths = ["88%", "74%", "92%", "68%", "82%", "78%"];

  return (
    <div
      className="table-wrap"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={ariaLabel}
    >
      <table className="data-table erp-skeleton-table">
        <thead>
          <tr>
            {columns.map((col, idx) => (
              <th key={idx} className={col.className}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }).map((_, rowIdx) => {
            const w = rowWidths[rowIdx % rowWidths.length];
            return (
              <tr key={rowIdx}>
                {columns.map((col, colIdx) => (
                  <td key={colIdx} className={col.className}>
                    {col.kind === "pill" && (
                      <Skeleton width={col.width || 72} height={22} variant="pill" />
                    )}
                    {col.kind === "badge" && (
                      <Skeleton width={col.width || 84} height={22} variant="pill" />
                    )}
                    {col.kind === "numeric" && (
                      <Skeleton
                        width={col.width || 56}
                        height={14}
                        style={{ marginLeft: "auto" }}
                      />
                    )}
                    {col.kind === "text" && (
                      <Skeleton width={col.width || w} height={14} />
                    )}
                    {col.kind === "two-line" && (
                      <div className="erp-skeleton-stack">
                        <Skeleton width={col.width || w} height={14} />
                        <Skeleton width="58%" height={11} />
                      </div>
                    )}
                    {col.kind === "progress" && (
                      <div className="erp-skeleton-progress">
                        <Skeleton width="64%" height={11} />
                        <Skeleton width="100%" height={7} variant="pill" />
                      </div>
                    )}
                    {col.kind === "actions" && (
                      <div className="erp-skeleton-row erp-skeleton-row-end">
                        {Array.from({ length: col.actionCount ?? 2 }).map((__, bIdx) => (
                          <Skeleton key={bIdx} width={60} height={28} radius={6} />
                        ))}
                      </div>
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export const KpiGridSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="kpi-grid" aria-hidden="true">
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} className="kpi-card">
        <Skeleton width="62%" height={12} style={{ marginBottom: 12 }} />
        <Skeleton width="44%" height={28} radius={6} />
      </div>
    ))}
  </div>
);

export const KeyValueListSkeleton: React.FC<{ rows?: number; className?: string }> = ({
  rows = 6,
  className = "",
}) => {
  const valueWidths = ["42%", "28%", "36%", "54%", "48%", "62%", "38%", "50%"];
  return (
    <dl className={`erp-kv-list ${className}`.trim()} aria-hidden="true">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="erp-kv-row">
          <dt>
            <Skeleton width={110} height={13} />
          </dt>
          <dd>
            <Skeleton width={valueWidths[idx % valueWidths.length]} height={14} />
          </dd>
        </div>
      ))}
    </dl>
  );
};

export const FormSkeleton: React.FC<{
  fields?: number;
  hasFullSpanField?: boolean;
  hasTextarea?: boolean;
  ariaLabel?: string;
}> = ({
  fields = 6,
  hasFullSpanField = true,
  hasTextarea = true,
  ariaLabel = "Loading form",
}) => (
  <section
    className="card"
    role="status"
    aria-live="polite"
    aria-busy="true"
    aria-label={ariaLabel}
  >
    <div className="card-header">
      <div className="erp-skeleton-stack" style={{ flex: 1 }}>
        <Skeleton width={210} height={19} />
        <Skeleton width={320} height={13} />
      </div>
    </div>

    <div className="erp-form-grid">
      {Array.from({ length: fields }).map((_, idx) => (
        <div key={idx} className="erp-field">
          <Skeleton width={115} height={12} />
          <Skeleton width="100%" height={38} radius={6} />
        </div>
      ))}
      {hasFullSpanField && (
        <div className="erp-field full-span">
          <Skeleton width={140} height={12} />
          <Skeleton width="100%" height={38} radius={6} />
        </div>
      )}
      {hasTextarea && (
        <div className="erp-field full-span">
          <Skeleton width={90} height={12} />
          <Skeleton width="100%" height={92} radius={6} />
        </div>
      )}
    </div>

    <div className="erp-form-actions">
      <Skeleton width={132} height={38} radius={6} />
      <Skeleton width={92} height={38} radius={6} />
    </div>
  </section>
);

/* ==========================================================================
   Application & Auth Shell Skeletons
   ========================================================================== */

export const AppShellSkeleton: React.FC = () => (
  <div
    className="portal-shell"
    role="status"
    aria-live="polite"
    aria-busy="true"
    aria-label="Loading CampusDesk"
  >
    <aside className="portal-sidebar" aria-hidden="true">
      <div className="brand-block">
        <span className="brand-mark">CD</span>
        <div className="brand-text erp-skeleton-stack">
          <Skeleton width={112} height={15} variant="dark" />
          <Skeleton width={138} height={11} variant="dark" />
        </div>
      </div>

      <div className="erp-skeleton-stack">
        <Skeleton
          width={110}
          height={10}
          variant="dark"
          style={{ marginLeft: 12, marginBottom: 4 }}
        />
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="erp-skeleton-nav-item">
            <Skeleton width={18} height={18} radius={4} variant="dark" />
            <div className="erp-skeleton-stack" style={{ flex: 1 }}>
              <Skeleton width={`${74 - (idx % 3) * 10}%`} height={13} variant="dark" />
              <Skeleton width="52%" height={10} variant="dark" />
            </div>
          </div>
        ))}
      </div>

      <div className="erp-skeleton-sidebar-footer">
        <Skeleton width={92} height={10} variant="dark" />
        <Skeleton width={144} height={13} variant="dark" />
        <Skeleton width={120} height={11} variant="dark" />
      </div>
    </aside>

    <div className="portal-main">
      <header className="portal-header" aria-hidden="true">
        <div className="header-left">
          <div className="header-meta erp-skeleton-stack">
            <Skeleton width={160} height={11} />
            <Skeleton width={136} height={20} />
          </div>
        </div>
        <div className="header-controls">
          <Skeleton width={36} height={36} radius={8} />
          <Skeleton width={120} height={36} radius={8} />
        </div>
      </header>

      <main className="portal-content">
        <KpiGridSkeleton count={4} />
        <section className="card">
          <div className="card-header">
            <div className="erp-skeleton-stack" style={{ flex: 1 }}>
              <Skeleton width={220} height={18} />
              <Skeleton width={310} height={13} />
            </div>
          </div>
          <div className="erp-skeleton-row">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={idx} width={132} height={36} radius={6} />
            ))}
          </div>
        </section>
      </main>
    </div>
  </div>
);

export const LoginSkeleton: React.FC = () => (
  <div
    className="login-shell"
    role="status"
    aria-live="polite"
    aria-busy="true"
    aria-label="Loading CampusDesk"
  >
    <div className="login-card" aria-hidden="true">
      <div className="login-brand">
        <span className="brand-mark">CD</span>
        <div className="erp-skeleton-stack" style={{ flex: 1 }}>
          <Skeleton width={148} height={20} />
          <Skeleton width={196} height={13} />
        </div>
      </div>

      <div className="login-form">
        <div className="erp-field">
          <Skeleton width={130} height={12} />
          <Skeleton width="100%" height={40} radius={6} />
        </div>
        <div className="erp-field">
          <Skeleton width={88} height={12} />
          <Skeleton width="100%" height={40} radius={6} />
        </div>
        <Skeleton width="100%" height={42} radius={6} />
      </div>

      <div className="login-footer-note erp-skeleton-stack">
        <Skeleton width="92%" height={11} />
        <Skeleton width="68%" height={11} />
      </div>
    </div>
  </div>
);

export const ConfirmDialogLoadingSkeleton: React.FC<{ label: string }> = ({ label }) => (
  <div
    className="confirm-dialog-loading-skeleton"
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <span className="confirm-dialog-loading-label">{label}</span>
    <Skeleton width="100%" height={6} variant="pill" />
  </div>
);

/* ==========================================================================
   Page-Specific Layout-Matched Skeletons
   ========================================================================== */

export const DashboardSkeleton: React.FC<{
  kpiCount?: number;
  role?: "super_admin" | "hod" | "professor" | "student" | "custom";
}> = ({ kpiCount = 4, role }) => {
  if (role === "student") {
    return (
      <div
        className="student-dashboard"
        role="status"
        aria-live="polite"
        aria-busy="true"
        aria-label="Loading dashboard metrics"
      >
        <div className="dash-kpi-grid" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="dash-kpi-card">
              <div className="dash-kpi-top">
                <Skeleton width={110} height={12} />
                <Skeleton width={34} height={34} variant="circle" />
              </div>
              <div className="dash-kpi-main">
                <Skeleton width="58%" height={26} radius={6} />
                <Skeleton width="82%" height={13} />
              </div>
              <Skeleton width="100%" height={7} variant="pill" />
            </div>
          ))}
        </div>

        <section className="dash-section-card" aria-hidden="true">
          <div className="dash-section-header">
            <div className="erp-skeleton-stack" style={{ flex: 1 }}>
              <Skeleton width={160} height={17} />
              <Skeleton width={260} height={13} />
            </div>
          </div>
          <div className="dash-services-grid">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="dash-service-tile">
                <div className="dash-service-tile-head">
                  <Skeleton width={30} height={30} radius={8} />
                  <div className="erp-skeleton-stack" style={{ flex: 1 }}>
                    <Skeleton width="76%" height={14} />
                    <Skeleton width="62%" height={11} />
                  </div>
                </div>
                <Skeleton width={74} height={20} variant="pill" />
              </div>
            ))}
          </div>
        </section>

        <div className="dash-lower-grid" aria-hidden="true">
          <section className="dash-section-card">
            <div className="dash-section-header">
              <Skeleton width={190} height={17} />
              <Skeleton width={96} height={14} />
            </div>
            <div className="dash-course-list">
              {Array.from({ length: 2 }).map((_, idx) => (
                <div key={idx} className="dash-course-item">
                  <div className="erp-skeleton-stack" style={{ flex: 1 }}>
                    <Skeleton width="66%" height={15} />
                    <Skeleton width="48%" height={12} />
                  </div>
                  <div style={{ width: 140 }}>
                    <Skeleton width="100%" height={7} variant="pill" />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="dash-lower-right">
            <section className="dash-section-card">
              <div className="dash-section-header">
                <Skeleton width={200} height={17} />
              </div>
              <div className="dash-feed-list">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="dash-feed-item">
                    <Skeleton width="75%" height={14} />
                    <Skeleton width={68} height={20} variant="pill" />
                  </div>
                ))}
              </div>
            </section>
            <section className="dash-section-card">
              <div className="dash-section-header">
                <Skeleton width={180} height={17} />
              </div>
              <div className="dash-feed-list">
                {Array.from({ length: 2 }).map((_, idx) => (
                  <div key={idx} className="dash-announcement-item">
                    <Skeleton width="72%" height={14} />
                    <Skeleton width={48} height={12} />
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading dashboard metrics"
    >
      <KpiGridSkeleton count={kpiCount} />
      <section className="card">
        <div className="card-header">
          <div className="erp-skeleton-stack" style={{ flex: 1 }}>
            <Skeleton width={210} height={18} />
            <Skeleton width={300} height={13} />
          </div>
        </div>
        <div className="toolbar">
          <Skeleton width={144} height={36} radius={6} />
          <Skeleton width={164} height={36} radius={6} />
          <Skeleton width={132} height={36} radius={6} />
          <Skeleton width={152} height={36} radius={6} />
          <Skeleton width={138} height={36} radius={6} />
        </div>
      </section>
    </div>
  );
};

export const CourseDetailSkeleton: React.FC = () => (
  <div
    role="status"
    aria-live="polite"
    aria-busy="true"
    aria-label="Loading course workspace"
  >
    <section className="card">
      <div className="card-header">
        <div className="erp-skeleton-stack" style={{ flex: 1 }}>
          <div className="erp-skeleton-row">
            <Skeleton width={76} height={22} variant="pill" />
            <Skeleton width={240} height={20} />
          </div>
          <Skeleton width={320} height={13} />
        </div>
        <div className="toolbar">
          <Skeleton width={116} height={32} radius={6} />
          <Skeleton width={134} height={32} radius={6} />
        </div>
      </div>

      <div className="erp-skeleton-stack erp-mb-4">
        <Skeleton width="96%" height={14} />
        <Skeleton width="84%" height={14} />
      </div>

      <div className="notice-box erp-skeleton-stack">
        <Skeleton width={130} height={13} />
        <Skeleton width="90%" height={13} />
        <Skeleton width="76%" height={13} />
      </div>

      <div className="erp-progress-box">
        <Skeleton width={210} height={12} style={{ marginBottom: 8 }} />
        <Skeleton width="100%" height={8} variant="pill" />
      </div>
    </section>

    <section className="card">
      <div className="card-header">
        <div className="erp-skeleton-stack" style={{ flex: 1 }}>
          <Skeleton width={230} height={18} />
          <Skeleton width={290} height={13} />
        </div>
      </div>
      {[0, 1].map((idx) => (
        <div key={idx} className="card-subtle erp-skeleton-stack-md">
          <div className="card-header">
            <div className="erp-skeleton-stack" style={{ flex: 1 }}>
              <Skeleton width={220} height={16} />
              <Skeleton width={180} height={12} />
            </div>
            <Skeleton width={88} height={24} variant="pill" />
          </div>
          <Skeleton width="94%" height={14} />
          <Skeleton width="72%" height={14} />
        </div>
      ))}
    </section>
  </div>
);

export const FeesDashboardSkeleton: React.FC<{ canManage?: boolean }> = ({
  canManage = false,
}) => {
  const feeColumns: TableSkeletonColumn[] = [
    ...(canManage ? [{ label: "Student", kind: "two-line" as const }] : []),
    { label: "Fee Title", kind: "two-line" },
    { label: "Assigned", kind: "numeric", className: "col-numeric" },
    { label: "Paid", kind: "numeric", className: "col-numeric" },
    { label: "Balance", kind: "numeric", className: "col-numeric" },
    { label: "Due Date", kind: "text", width: "86px" },
    { label: "Status", kind: "badge" },
    { label: "Action", kind: "actions", className: "col-action", actionCount: 1 },
  ];

  const txColumns: TableSkeletonColumn[] = [
    { label: "Receipt Number", kind: "pill", width: "110px" },
    ...(canManage ? [{ label: "Student", kind: "text" as const }] : []),
    { label: "Fee Item", kind: "text" },
    { label: "Amount", kind: "numeric", className: "col-numeric" },
    { label: "Gateway", kind: "text", width: "130px" },
    { label: "Status", kind: "badge" },
    { label: "Date", kind: "text", width: "110px" },
  ];

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading fee records"
    >
      <KpiGridSkeleton count={4} />

      <section className="card">
        <div className="card-header">
          <div className="erp-skeleton-stack" style={{ flex: 1 }}>
            <Skeleton width={210} height={18} />
            <Skeleton width={340} height={13} />
          </div>
          {canManage && <Skeleton width={108} height={36} radius={6} />}
        </div>
        <TableSkeleton columns={feeColumns} rows={4} ariaLabel="Loading fee assignments" />
      </section>

      <section className="card">
        <div className="card-header">
          <div className="erp-skeleton-stack" style={{ flex: 1 }}>
            <Skeleton width={290} height={18} />
            <Skeleton width={380} height={13} />
          </div>
        </div>
        <TableSkeleton columns={txColumns} rows={3} ariaLabel="Loading payment history" />
      </section>
    </div>
  );
};

export const DemoPaymentSkeleton: React.FC = () => (
  <section
    className="card"
    role="status"
    aria-live="polite"
    aria-busy="true"
    aria-label="Loading fee details"
  >
    <div className="card-header">
      <div className="erp-skeleton-stack" style={{ flex: 1 }}>
        <Skeleton width={260} height={19} />
        <Skeleton width={200} height={13} />
      </div>
    </div>

    <KeyValueListSkeleton rows={3} className="erp-mb-4" />

    <div className="erp-form-grid">
      <div className="erp-field">
        <Skeleton width={160} height={12} />
        <Skeleton width="100%" height={38} radius={6} />
      </div>
    </div>

    <div className="erp-form-actions">
      <Skeleton width={204} height={38} radius={6} />
      <Skeleton width={186} height={38} radius={6} />
      <Skeleton width={82} height={38} radius={6} />
    </div>
  </section>
);

export const ExamAttemptSkeleton: React.FC = () => (
  <section
    className="card"
    role="status"
    aria-live="polite"
    aria-busy="true"
    aria-label="Loading examination session"
  >
    <div className="card-header">
      <div className="erp-skeleton-stack" style={{ flex: 1 }}>
        <div className="erp-skeleton-row">
          <Skeleton width={72} height={22} variant="pill" />
          <Skeleton width={240} height={20} />
        </div>
        <Skeleton width={190} height={13} />
      </div>
      <Skeleton width={112} height={32} radius={6} />
    </div>

    <div className="notice-box erp-skeleton-stack">
      <Skeleton width="92%" height={13} />
      <Skeleton width="66%" height={13} />
    </div>

    <div className="toolbar erp-q-nav">
      {Array.from({ length: 5 }).map((_, idx) => (
        <Skeleton key={idx} width={48} height={30} radius={6} />
      ))}
    </div>

    <div className="card-subtle">
      <div className="card-header">
        <Skeleton width={140} height={16} />
        <Skeleton width={76} height={22} variant="pill" />
      </div>
      <div className="erp-skeleton-stack erp-mb-4">
        <Skeleton width="94%" height={15} />
        <Skeleton width="78%" height={15} />
      </div>
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="erp-skeleton-option">
          <Skeleton width={16} height={16} variant="circle" />
          <Skeleton width={`${62 + (idx % 3) * 11}%`} height={14} />
        </div>
      ))}
    </div>

    <div className="erp-form-actions">
      <Skeleton width={116} height={36} radius={6} />
      <Skeleton width={132} height={36} radius={6} />
    </div>
  </section>
);

export const ExamEvaluateSkeleton: React.FC = () => {
  const evalColumns: TableSkeletonColumn[] = [
    { label: "Question", kind: "text" },
    { label: "Type", kind: "text", width: "74px" },
    { label: "Student Answer", kind: "text" },
    { label: "Marks Awarded", kind: "text", width: "92px" },
    { label: "Feedback", kind: "text", width: "160px" },
  ];

  return (
    <section
      className="card"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading examination attempts"
    >
      <div className="card-header">
        <div className="erp-skeleton-stack" style={{ flex: 1 }}>
          <Skeleton width={250} height={19} />
          <Skeleton width={290} height={13} />
        </div>
        <div className="toolbar">
          <Skeleton width={108} height={32} radius={6} />
          <Skeleton width={122} height={32} radius={6} />
        </div>
      </div>

      {[0, 1].map((idx) => (
        <div key={idx} className="card-subtle">
          <div className="card-header">
            <div className="erp-skeleton-row">
              <Skeleton width={150} height={15} />
              <Skeleton width={78} height={12} />
            </div>
            <div className="toolbar">
              <Skeleton width={82} height={22} variant="pill" />
              <Skeleton width={104} height={22} variant="pill" />
            </div>
          </div>
          <TableSkeleton
            columns={evalColumns}
            rows={3}
            ariaLabel="Loading attempt evaluation rows"
          />
          <div className="erp-form-actions">
            <Skeleton width={174} height={32} radius={6} />
          </div>
        </div>
      ))}
    </section>
  );
};

export const ProfileSkeleton: React.FC = () => (
  <div
    role="status"
    aria-live="polite"
    aria-busy="true"
    aria-label="Loading profile"
  >
    <section className="card">
      <div className="card-header">
        <div className="erp-skeleton-stack" style={{ flex: 1 }}>
          <Skeleton width={200} height={20} />
          <Skeleton width={290} height={13} />
        </div>
        <div className="toolbar">
          <Skeleton width={84} height={24} variant="pill" />
          <Skeleton width={96} height={32} radius={6} />
          <Skeleton width={128} height={32} radius={6} />
        </div>
      </div>
      <KeyValueListSkeleton rows={8} />
    </section>

    <section className="card">
      <div className="card-header">
        <div className="erp-skeleton-stack" style={{ flex: 1 }}>
          <Skeleton width={210} height={18} />
          <Skeleton width={280} height={13} />
        </div>
      </div>
      <KeyValueListSkeleton rows={3} />
    </section>
  </div>
);

export const ProfileEditSkeleton: React.FC = () => (
  <FormSkeleton
    fields={6}
    hasFullSpanField
    hasTextarea
    ariaLabel="Loading profile form"
  />
);

/* ==========================================================================
   Academic Hierarchy & Department Management Skeletons
   ========================================================================== */

interface AcademicHierarchyOverviewSkeletonProps {
  kpiCount?: number;
  hodCards?: number;
  showDepartmentActionHint?: boolean;
}

export const AcademicHierarchyOverviewSkeleton: React.FC<AcademicHierarchyOverviewSkeletonProps> = ({
  kpiCount = 5,
  hodCards = 3,
  showDepartmentActionHint = true,
}) => (
  <div
    className="lms-hierarchy-shell"
    role="status"
    aria-live="polite"
    aria-busy="true"
    aria-label="Loading academic hierarchy overview"
  >
    <div className="lms-kpi-grid" aria-hidden="true">
      {Array.from({ length: kpiCount }).map((_, idx) => (
        <div
          key={idx}
          className={`lms-kpi-card${idx === 1 && showDepartmentActionHint ? " lms-kpi-card-skeleton-interactive" : ""}`}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
            <Skeleton width={idx === 1 ? 104 : 92 + (idx % 2) * 18} height={12} />
            {idx === 1 && showDepartmentActionHint && (
              <Skeleton width={64} height={18} variant="pill" />
            )}
          </div>
          <Skeleton width={54} height={28} style={{ marginTop: 4 }} />
        </div>
      ))}
    </div>

    <section className="card" aria-hidden="true">
      <div className="card-header">
        <div className="erp-skeleton-stack" style={{ flex: 1 }}>
          <Skeleton width={235} height={18} />
          <Skeleton width={340} height={13} />
        </div>
      </div>

      <div className="lms-entity-grid">
        {Array.from({ length: hodCards }).map((_, idx) => (
          <div key={idx} className="lms-entity-card" style={{ cursor: "default" }}>
            <div className="lms-entity-card-top">
              <Skeleton width={44} height={44} variant="circle" />
              <div className="erp-skeleton-stack" style={{ flex: 1 }}>
                <Skeleton width="72%" height={15} />
                <Skeleton width="56%" height={12} />
              </div>
            </div>
            <div className="erp-skeleton-row" style={{ justifyContent: "space-between" }}>
              <Skeleton width={76} height={22} variant="pill" />
              <Skeleton width={72} height={22} variant="pill" />
              <Skeleton width={74} height={22} variant="pill" />
            </div>
          </div>
        ))}
      </div>
    </section>
  </div>
);

export const DepartmentManagementSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div
    role="status"
    aria-live="polite"
    aria-busy="true"
    aria-label="Loading departments"
  >
    <div className="lms-dept-create-form" aria-hidden="true">
      <div className="erp-field">
        <Skeleton width={54} height={12} />
        <Skeleton width="100%" height={38} radius={6} />
      </div>
      <div className="erp-field">
        <Skeleton width={128} height={12} />
        <Skeleton width="100%" height={38} radius={6} />
      </div>
      <Skeleton width={144} height={38} radius={6} />
    </div>

    <div style={{ marginTop: "1rem" }}>
      <TableSkeleton
        columns={[
          { label: "Code", kind: "badge" },
          { label: "Department Name", kind: "text" },
          { label: "Linked Records", kind: "text" },
          { label: "Actions", kind: "actions" },
        ]}
        rows={rows}
        ariaLabel="Loading department list"
      />
    </div>
  </div>
);
