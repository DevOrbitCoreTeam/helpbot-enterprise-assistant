export type DashboardTone = "success" | "warning" | "danger" | "info" | "neutral";

export interface FeeCardPresentation {
  formattedBalance: string;
  tone: DashboardTone;
  badgeText: string;
  helperText: string;
  ctaLabel: string;
  serviceChipText: string;
  serviceChipTone: DashboardTone;
}

export interface ProfileCardPresentation {
  badgeText: string;
  badgeTone: DashboardTone;
  subtitleText: string;
  progressLabel: string;
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return `$${safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatShortDate(isoOrDate?: string | null): string | null {
  if (!isoOrDate) return null;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) {
    const trimmed = isoOrDate.trim();
    return trimmed || null;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(parsed);
}

export function getFeeCardPresentation(params: {
  outstandingBalance: number;
  feePaymentStatus?: string | null;
  totalFeeItems?: number | null;
  paidReceiptCount?: number | null;
  nextFeeDueDate?: string | null;
}): FeeCardPresentation {
  const balance = Number.isFinite(params.outstandingBalance)
    ? Math.max(0, Number(params.outstandingBalance))
    : 0;
  const formattedBalance = formatCurrency(balance);
  const totalFeeItems = params.totalFeeItems ?? 0;
  const paidReceiptCount = params.paidReceiptCount ?? 0;
  const dueShort = formatShortDate(params.nextFeeDueDate);

  if (balance <= 0) {
    return {
      formattedBalance,
      tone: "success",
      badgeText: "No Balance Due",
      helperText:
        totalFeeItems > 0 ? "Current term fully settled" : "No pending fee assessments",
      ctaLabel: paidReceiptCount > 0 ? "View receipts" : "View fees",
      serviceChipText: totalFeeItems > 0 ? "Paid" : "No Balance",
      serviceChipTone: "success",
    };
  }

  if (params.feePaymentStatus === "Overdue") {
    return {
      formattedBalance,
      tone: "danger",
      badgeText: "Overdue",
      helperText: dueShort ? `Past due since ${dueShort}` : "Immediate payment attention needed",
      ctaLabel: "Pay now",
      serviceChipText: `${formattedBalance} Due`,
      serviceChipTone: "danger",
    };
  }

  if (params.feePaymentStatus === "Partial") {
    return {
      formattedBalance,
      tone: "warning",
      badgeText: "Partial Payment",
      helperText: dueShort ? `Remaining balance due ${dueShort}` : "Partial payment recorded",
      ctaLabel: "Complete payment",
      serviceChipText: `${formattedBalance} Due`,
      serviceChipTone: "warning",
    };
  }

  return {
    formattedBalance,
    tone: "warning",
    badgeText: "Payment Pending",
    helperText: dueShort ? `Next payment due ${dueShort}` : "Pending settlement for current term",
    ctaLabel: "View invoices",
    serviceChipText: `${formattedBalance} Due`,
    serviceChipTone: "warning",
  };
}

export function getProfileCardPresentation(
  status: string,
  completionPercent: number
): ProfileCardPresentation {
  const safePercent = Math.max(0, Math.min(100, Math.round(completionPercent)));
  switch (status) {
    case "Approved":
      return {
        badgeText: "Verified",
        badgeTone: "success",
        subtitleText: `${safePercent}% Complete • Verified by HOD office`,
        progressLabel: `${safePercent}% complete`,
      };
    case "Submitted":
      return {
        badgeText: "In Review",
        badgeTone: "info",
        subtitleText: `${safePercent}% Complete • Awaiting HOD office review`,
        progressLabel: `${safePercent}% complete`,
      };
    case "Rejected":
      return {
        badgeText: "Revision Needed",
        badgeTone: "danger",
        subtitleText: `${safePercent}% Complete • Returned for updates`,
        progressLabel: `${safePercent}% complete`,
      };
    default:
      return {
        badgeText: "Action Required",
        badgeTone: "warning",
        subtitleText: `${safePercent}% Complete • Pending submission to office`,
        progressLabel: `${safePercent}% complete`,
      };
  }
}
