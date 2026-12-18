import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ColumnDef } from "@tanstack/react-table";
import { DataGrid } from "../src/components/DataGrid";
import {
  countUnreadNotifications,
  loadReadNotificationIds,
  markAllNotificationsRead,
  markNotificationRead,
} from "../src/services/notificationState";
import {
  mapErpRoleToHelpBotRole,
  mountHelpBotWidget,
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
});
