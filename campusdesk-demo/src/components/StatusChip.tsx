import React from "react";

const STATUS_STYLE_MAP: Record<string, string> = {
  Approved: "cd-chip cd-chip-success",
  Published: "cd-chip cd-chip-success",
  Paid: "cd-chip cd-chip-success",
  Success: "cd-chip cd-chip-success",
  Evaluated: "cd-chip cd-chip-success",
  Graded: "cd-chip cd-chip-success",
  Active: "cd-chip cd-chip-success",
  Submitted: "cd-chip cd-chip-info",
  InProgress: "cd-chip cd-chip-info",
  Partial: "cd-chip cd-chip-warning",
  Pending: "cd-chip cd-chip-warning",
  Draft: "cd-chip cd-chip-neutral",
  Archived: "cd-chip cd-chip-neutral",
  Inactive: "cd-chip cd-chip-neutral",
  Rejected: "cd-chip cd-chip-danger",
  Failed: "cd-chip cd-chip-danger",
};

export const StatusChip: React.FC<{ status: string }> = ({ status }) => {
  const cls = STATUS_STYLE_MAP[status] || "cd-chip cd-chip-neutral";
  return <span className={cls}>{status}</span>;
};
