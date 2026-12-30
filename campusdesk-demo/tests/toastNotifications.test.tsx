import React, { useState } from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider, useFeedbackToast, useToast } from "../src/context/ToastContext";

const ToastHarness: React.FC = () => {
  const toast = useToast();
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  useFeedbackToast({ success: successMsg, error: errorMsg });

  return (
    <div>
      <button type="button" onClick={() => toast.success("Record created successfully.")}>
        Trigger Success
      </button>
      <button type="button" onClick={() => toast.error("Failed to delete record.")}>
        Trigger Error
      </button>
      <button type="button" onClick={() => setErrorMsg("Please select a User Type.")}>
        Trigger Validation
      </button>
      <button type="button" onClick={() => setSuccessMsg("Changes saved.")}>
        Trigger Feedback Success
      </button>
    </div>
  );
};

describe("Global Popup Notifications (ToastProvider)", () => {
  it("shows success, error, and validation warning popups and deduplicates repeated clicks", () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>
    );

    const successBtn = screen.getByRole("button", { name: "Trigger Success" });
    fireEvent.click(successBtn);
    fireEvent.click(successBtn);

    expect(screen.getAllByText("Record created successfully.")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Trigger Error" }));
    expect(screen.getByText("Failed to delete record.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Trigger Validation" }));
    expect(screen.getByText("Please select a User Type.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Trigger Feedback Success" }));
    expect(screen.getByText("Changes saved.")).toBeInTheDocument();
  });

  it("dismisses a popup notification when the close button is clicked", () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Trigger Success" }));
    expect(screen.getByText("Record created successfully.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByText("Record created successfully.")).not.toBeInTheDocument();
  });
});
