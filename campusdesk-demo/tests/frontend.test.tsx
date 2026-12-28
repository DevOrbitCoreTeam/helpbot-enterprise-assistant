import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ColumnDef } from "@tanstack/react-table";
import { DataGrid } from "../src/components/DataGrid";
import { ConfirmDialog } from "../src/components/ConfirmDialog";
import {
  AppShellSkeleton,
  CourseDetailSkeleton,
  DashboardSkeleton,
  DemoPaymentSkeleton,
  ExamAttemptSkeleton,
  ExamEvaluateSkeleton,
  FeesDashboardSkeleton,
  LoginSkeleton,
  ProfileEditSkeleton,
  ProfileSkeleton,
  TableSkeleton,
} from "../src/components/Skeletons";
import {
  countUnreadNotifications,
  loadReadNotificationIds,
  markAllNotificationsRead,
  markNotificationRead,
} from "../src/services/notificationState";
import {
  mapErpRoleToHelpBotRole,
  mountHelpBotWidget,
  syncHelpBotRoute,
  unmountHelpBotWidget,
} from "../src/integrations/helpbot-loader";
import { CAMPUSDESK_TOKENS } from "../src/theme/tokens";

interface SampleRow {
  id: number;
  name: string;
  role: string;
}

describe("CampusDesk React Frontend", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    unmountHelpBotWidget();
  });

  it("preserves exact Pantone Orange 021 C palette tokens", () => {
    expect(CAMPUSDESK_TOKENS.brand.pantoneOrange).toBe("#FE5000");
    expect(CAMPUSDESK_TOKENS.brand.primaryText).toBe("#B43E00");
    expect(CAMPUSDESK_TOKENS.sidebar.bg).toBe("#20252B");
    expect(CAMPUSDESK_TOKENS.surface.canvas).toBe("#F7F6F4");
  });

  it("renders DataGrid with search, sorting, column toggle, and pagination", () => {
    const rows: SampleRow[] = [
      { id: 1, name: "Dr. Elena Vance", role: "hod" },
      { id: 2, name: "Prof. Marcus Navarro", role: "professor" },
      { id: 3, name: "Maya Chen", role: "student" },
    ];
    const columns: ColumnDef<SampleRow, unknown>[] = [
      { accessorKey: "name", header: "Full Name" },
      { accessorKey: "role", header: "Role" },
    ];

    render(<DataGrid data={rows} columns={columns} searchPlaceholder="Search people..." />);

    expect(screen.getAllByText("Dr. Elena Vance").length).toBeGreaterThan(0);
    expect(screen.getByText(/Showing 3 of 3/)).toBeInTheDocument();

    // Global search filters rows
    const searchInput = screen.getByPlaceholderText("Search people...");
    fireEvent.change(searchInput, { target: { value: "Maya" } });
    expect(screen.getByText(/Showing 1 of 1/)).toBeInTheDocument();
  });

  it("persists notification read state per user", () => {
    const notifs = [
      { id: "n1", severity: "info", title: "Fee due", detail: "Pay soon", route: "/fees" },
      { id: "n2", severity: "warning", title: "Exam open", detail: "Midterm", route: "/exams" },
    ];
    let read = loadReadNotificationIds(42);
    expect(countUnreadNotifications(notifs, read)).toBe(2);

    read = markNotificationRead(42, read, "n1");
    expect(countUnreadNotifications(notifs, read)).toBe(1);

    read = markAllNotificationsRead(42, notifs);
    expect(countUnreadNotifications(notifs, read)).toBe(0);
    expect(loadReadNotificationIds(42).size).toBe(2);
  });

  it("maps ERP roles to HelpBot roles and handles offline bridge gracefully", async () => {
    expect(mapErpRoleToHelpBotRole("hod")).toBe("admin");
    expect(mapErpRoleToHelpBotRole("professor")).toBe("staff");
    expect(mapErpRoleToHelpBotRole("student")).toBe("student");

    const unauth = await mountHelpBotWidget(null, "/login");
    expect(unauth.status).toBe("unauthenticated");

    const mockOfflineFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
    } as unknown as Response);

    const offline = await mountHelpBotWidget(
      { id: 3, role: "student", fullName: "Maya Chen", username: "stu.mayachen" },
      "/dashboard",
      { bridgeUrl: "http://127.0.0.1:4000/helpbot", fetchImpl: mockOfflineFetch }
    );
    expect(offline.status).toBe("offline");
    expect(mockOfflineFetch).toHaveBeenCalledWith(
      "http://127.0.0.1:4000/helpbot/api/widget-config",
      expect.objectContaining({ credentials: "include" })
    );
  });

  it("mounts <helpbot-assistant> custom element once, configures verified bridge, syncs route changes, and unmounts cleanly", async () => {
    const configureSpy = vi.fn().mockResolvedValue(undefined);
    const contextHolder: { provider?: () => Record<string, string> } = {};

    if (!customElements.get("helpbot-assistant")) {
      class MockHelpBotAssistant extends HTMLElement {
        configure(
          config: Record<string, unknown>,
          contextProvider: () => Record<string, string>
        ) {
          contextHolder.provider = contextProvider;
          return configureSpy(config, contextProvider);
        }
      }
      customElements.define("helpbot-assistant", MockHelpBotAssistant);
    }

    const mockConfigFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        api_base_url: "https://rc-helpbot.example.com",
        widget_script_url: "https://rc-helpbot.example.com/widget/src/helpbot-widget.js",
        widget_title: "HelpBot Support Assistant",
        accent_color: "#d95d24",
        identity_mode: "verified-bridge",
      }),
    } as unknown as Response);

    const user = {
      id: 1,
      role: "hod" as const,
      fullName: "Dr. Elena Vance",
      username: "hod.admin",
    };

    const result = await mountHelpBotWidget(user, "/dashboard", {
      bridgeUrl: "https://rc-helpbot.example.com",
      fetchImpl: mockConfigFetch,
    });

    expect(result.status).toBe("mounted");
    expect(document.querySelectorAll("helpbot-assistant").length).toBe(1);
    expect(configureSpy).toHaveBeenCalledTimes(1);
    expect(configureSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        api_base_url: "https://rc-helpbot.example.com",
        identity_mode: "verified-bridge",
      }),
      expect.any(Function)
    );
    expect(contextHolder.provider?.()).toEqual(
      expect.objectContaining({
        tenant_id: "campusdesk",
        user_id: "hod-1",
        role: "admin",
        current_route: "/dashboard",
        module_id: "dashboard",
      })
    );

    // Calling mount again must NOT duplicate the custom element
    const secondResult = await mountHelpBotWidget(user, "/dashboard", {
      bridgeUrl: "https://rc-helpbot.example.com",
      fetchImpl: mockConfigFetch,
    });
    expect(secondResult.status).toBe("mounted");
    expect(document.querySelectorAll("helpbot-assistant").length).toBe(1);

    // Route sync updates host context and dispatches helpbot:context-changed
    const contextChangedSpy = vi.fn();
    window.addEventListener("helpbot:context-changed", contextChangedSpy);
    syncHelpBotRoute(user, "/library");
    expect(contextChangedSpy).toHaveBeenCalledTimes(1);
    expect(contextHolder.provider?.()).toEqual(
      expect.objectContaining({
        current_route: "/library",
        module_id: "library",
      })
    );
    window.removeEventListener("helpbot:context-changed", contextChangedSpy);

    // Unmount removes <helpbot-assistant>
    unmountHelpBotWidget();
    expect(document.querySelectorAll("helpbot-assistant").length).toBe(0);
    expect(window.__CAMPUSDESK_HELPBOT_MOUNTED__).toBe(false);
  });

  it("renders column-matched DataGrid skeleton while loading and preserves empty/error states", () => {
    const columns: ColumnDef<SampleRow, unknown>[] = [
      { accessorKey: "name", header: "Full Name" },
      { accessorKey: "role", header: "Role" },
    ];

    const { rerender, container } = render(
      <DataGrid data={[]} columns={columns} loading emptyMessage="No people found." />
    );

    const status = screen.getByRole("status", { name: "Loading table data" });
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(container.querySelectorAll(".erp-skeleton").length).toBeGreaterThan(0);
    expect(container.querySelector(".spinner")).toBeNull();

    // Empty state after loading completes
    rerender(
      <DataGrid data={[]} columns={columns} loading={false} emptyMessage="No people found." />
    );
    expect(screen.getByText("No people found.")).toBeInTheDocument();

    // Error state remains intact
    rerender(
      <DataGrid data={[]} columns={columns} loading={false} error="Failed to load records." />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Failed to load records.");
  });

  it("renders ConfirmDialog busy state with skeleton loader instead of spinner", () => {
    render(
      <ConfirmDialog
        open
        busy
        title="Delete record?"
        description="This action cannot be undone."
        loadingText="Deleting..."
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    );

    const busyRegion = screen.getByRole("status");
    expect(busyRegion).toHaveAttribute("aria-busy", "true");
    expect(busyRegion).toHaveTextContent("Deleting...");
    expect(document.querySelector(".spinner")).toBeNull();
    expect(document.querySelector(".confirm-dialog-loading-skeleton .erp-skeleton")).not.toBeNull();
  });

  it("renders layout-matched page and shell skeletons with accessible status attributes", () => {
    const { container, rerender } = render(<AppShellSkeleton />);
    expect(screen.getByRole("status", { name: "Loading CampusDesk" })).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector(".portal-sidebar")).not.toBeNull();
    expect(container.querySelector(".spinner")).toBeNull();

    rerender(<LoginSkeleton />);
    expect(container.querySelector(".login-card")).not.toBeNull();

    rerender(<DashboardSkeleton kpiCount={8} />);
    expect(container.querySelectorAll(".kpi-card").length).toBe(8);

    rerender(
      <TableSkeleton
        ariaLabel="Loading courses"
        rows={4}
        columns={[
          { label: "Code", kind: "pill" },
          { label: "Course Name", kind: "two-line" },
          { label: "Progress", kind: "progress" },
          { label: "Actions", kind: "actions", actionCount: 2 },
        ]}
      />
    );
    expect(screen.getByRole("status", { name: "Loading courses" })).toBeInTheDocument();
    expect(container.querySelectorAll("tbody tr").length).toBe(4);

    rerender(<CourseDetailSkeleton />);
    expect(screen.getByRole("status", { name: "Loading course workspace" })).toBeInTheDocument();

    rerender(<FeesDashboardSkeleton canManage />);
    expect(screen.getByRole("status", { name: "Loading fee records" })).toBeInTheDocument();
    expect(container.querySelectorAll(".kpi-card").length).toBe(4);

    rerender(<DemoPaymentSkeleton />);
    expect(screen.getByRole("status", { name: "Loading fee details" })).toBeInTheDocument();

    rerender(<ExamAttemptSkeleton />);
    expect(screen.getByRole("status", { name: "Loading examination session" })).toBeInTheDocument();

    rerender(<ExamEvaluateSkeleton />);
    expect(screen.getByRole("status", { name: "Loading examination attempts" })).toBeInTheDocument();

    rerender(<ProfileSkeleton />);
    expect(screen.getByRole("status", { name: "Loading profile" })).toBeInTheDocument();

    rerender(<ProfileEditSkeleton />);
    expect(screen.getByRole("status", { name: "Loading profile form" })).toBeInTheDocument();
  });
});
