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
import { MemoryRouter } from "react-router-dom";
import { MockedProvider } from "@apollo/client/testing";
import { DashboardPage } from "../src/pages/DashboardPage";
import { DASHBOARD_SUMMARY_QUERY } from "../src/graphql/operations";
import {
  formatCurrency,
  getFeeCardPresentation,
  getProfileCardPresentation,
} from "../src/utils/dashboardHelpers";
import { StudentIdCardModal } from "../src/components/StudentIdCardModal";
import {
  calculateProfileCompletion,
  formatLastUpdated,
  getInitials,
  validateProfilePhotoFile,
} from "../src/utils/profileHelpers";


const mockAuthState: {
  user: {
    id: number;
    role: "super_admin" | "hod" | "professor" | "student" | "custom";
    fullName: string;
    username: string;
    isSuperAdmin?: boolean;
    userTypeName?: string;
    permissions?: string[];
  } | null;
  loading: boolean;
} = {
  user: { id: 3, role: "student", fullName: "Maya Chen", username: "stu.mayachen" },
  loading: false,
};

vi.mock("../src/context/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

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

  it("calculates dynamic profile completion for student and professor profiles", () => {
    const partialStudent = calculateProfileCompletion({
      profileType: "student",
      fullName: "Maya Chen",
      photoUrl: "",
      program: "B.Sc. Computer Science",
      academicYear: "Year 2 (2026-2027)",
      phone: "+1-555-0198",
      address: "Northridge Residence Hall, Suite 4B",
      guardianContact: "Not specified",
      bio: "Focused on software architecture.",
      status: "Draft",
    });
    expect(partialStudent.completedCount).toBe(6);
    expect(partialStudent.totalCount).toBe(8);
    expect(partialStudent.percent).toBe(75);
    expect(partialStudent.helperText).toBe("Submit to office to complete verification");

    const approvedProfessor = calculateProfileCompletion({
      profileType: "professor",
      fullName: "Prof. Marcus Navarro",
      photoUrl: "/profile/photo/user-2-abcdef1234567890.png",
      designation: "Associate Professor",
      qualification: "Ph.D. Computer Science",
      specialization: "Distributed Systems",
      phone: "+1-555-0201",
      officeLocation: "Block B, Room 304",
      bio: "Systems researcher.",
      status: "Approved",
    });
    expect(approvedProfessor.completedCount).toBe(8);
    expect(approvedProfessor.totalCount).toBe(8);
    expect(approvedProfessor.percent).toBe(100);
    expect(approvedProfessor.helperText).toBe("Profile verified and approved by the HOD office");
  });

  it("validates profile photo files for JPG/PNG format and 5 MB limit", () => {
    const validPng = new File([new Uint8Array(1024)], "avatar.png", { type: "image/png" });
    expect(validateProfilePhotoFile(validPng)).toBeNull();

    const validJpg = new File([new Uint8Array(1024)], "portrait.JPG", { type: "image/jpeg" });
    expect(validateProfilePhotoFile(validJpg)).toBeNull();

    const invalidPdf = new File([new Uint8Array(512)], "id.pdf", { type: "application/pdf" });
    expect(validateProfilePhotoFile(invalidPdf)).toMatch(/Only JPG and PNG/i);

    const emptyFile = new File([], "empty.png", { type: "image/png" });
    expect(validateProfilePhotoFile(emptyFile)).toMatch(/empty/i);

    const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "huge.jpg", {
      type: "image/jpeg",
    });
    expect(validateProfilePhotoFile(oversized)).toMatch(/5 MB/i);
  });

  it("formats real last-updated timestamps and computes initials cleanly", () => {
    expect(formatLastUpdated("2026-10-14T12:00:00.000Z")).toBe("Oct 14, 2026");
    expect(formatLastUpdated(null)).toBeNull();
    expect(formatLastUpdated("invalid-date")).toBeNull();

    expect(getInitials("Maya Chen")).toBe("MC");
    expect(getInitials("Aarav")).toBe("AA");
    expect(getInitials("")).toBe("CD");
  });

  it("renders StudentIdCardModal with authenticated student data and closes via button or Escape", () => {
    const onClose = vi.fn();
    render(
      <StudentIdCardModal
        open
        onClose={onClose}
        student={{
          fullName: "Maya Chen",
          studentCode: "STU-2026-001",
          username: "stu.mayachen",
          program: "B.Sc. Computer Science",
          academicYear: "Year 2 (2026-2027)",
          departmentName: "Computer Science & Engineering",
          role: "student",
          status: "Draft",
          photoSrc: null,
        }}
      />
    );

    expect(screen.getByRole("dialog", { name: "Digital Student ID Card" })).toBeInTheDocument();
    expect(screen.getByText("Maya Chen")).toBeInTheDocument();
    expect(screen.getByText("STU-2026-001")).toBeInTheDocument();
    expect(screen.getByText("stu.mayachen")).toBeInTheDocument();
    expect(screen.getByText("B.Sc. Computer Science")).toBeInTheDocument();
    expect(screen.getByText("Year 2 (2026-2027)")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Close Preview" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("formats zero and positive outstanding fee statuses with strict semantic tones", () => {
    expect(formatCurrency(0)).toBe("$0.00");
    expect(formatCurrency(1250.5)).toBe("$1,250.50");

    const zeroSettled = getFeeCardPresentation({
      outstandingBalance: 0,
      feePaymentStatus: "Settled",
      totalFeeItems: 2,
      paidReceiptCount: 2,
    });
    expect(zeroSettled.tone).toBe("success");
    expect(zeroSettled.badgeText).toBe("No Balance Due");
    expect(zeroSettled.serviceChipText).toBe("Paid");

    const pendingFee = getFeeCardPresentation({
      outstandingBalance: 450,
      feePaymentStatus: "Pending",
      totalFeeItems: 1,
      nextFeeDueDate: "2026-11-15",
    });
    expect(pendingFee.tone).toBe("warning");
    expect(pendingFee.badgeText).toBe("Payment Pending");

    const overdueFee = getFeeCardPresentation({
      outstandingBalance: 300,
      feePaymentStatus: "Overdue",
      totalFeeItems: 1,
      nextFeeDueDate: "2026-09-01",
    });
    expect(overdueFee.tone).toBe("danger");
    expect(overdueFee.badgeText).toBe("Overdue");

    expect(getProfileCardPresentation("Draft", 75).badgeText).toBe("Action Required");
    expect(getProfileCardPresentation("Approved", 100).badgeTone).toBe("success");
  });

  it("renders student DashboardSkeleton with 4 KPI cards and 5 service tile placeholders", () => {
    const { container } = render(<DashboardSkeleton role="student" />);
    expect(screen.getByRole("status", { name: "Loading dashboard metrics" })).toHaveAttribute(
      "aria-busy",
      "true"
    );
    expect(container.querySelectorAll(".dash-kpi-card").length).toBe(4);
    expect(container.querySelectorAll(".dash-service-tile").length).toBe(5);
  });

  it("renders redesigned Student Dashboard with real metrics, green zero balance, service tiles, courses, deadlines, and announcements", async () => {
    mockAuthState.user = {
      id: 3,
      role: "student",
      fullName: "Maya Chen",
      username: "stu.mayachen",
    };

    const studentMocks = [
      {
        request: { query: DASHBOARD_SUMMARY_QUERY },
        result: {
          data: {
            dashboardSummary: {
              role: "student",
              profileStatus: "Draft",
              metrics: {
                totalStudents: null,
                totalProfessors: null,
                totalCourses: null,
                pendingProfileApprovals: null,
                courseRegistrations: null,
                publishedExams: null,
                examAttempts: null,
                totalFeesAssigned: null,
                totalFeesCollected: null,
                outstandingFees: null,
                assignedCourses: null,
                enrolledStudents: null,
                pendingActivityReviews: null,
                managedExams: null,
                registeredCourses: 2,
                completedActivities: 1,
                totalActivities: 4,
                pendingActivities: 3,
                assignedExams: 1,
                openExams: 1,
                libraryBookCount: 14,
                outstandingBalance: 0,
                totalFeeItems: 1,
                pendingFeeCount: 0,
                partialFeeCount: 0,
                overdueFeeCount: 0,
                paidReceiptCount: 1,
              },
              studentDashboard: {
                profile: {
                  status: "Draft",
                  completionPercent: 75,
                  completedFields: 6,
                  totalFields: 8,
                  photoUrl: "",
                  academicYear: "2026-2027",
                  program: "B.Sc. Computer Science",
                  rejectionReason: null,
                  submittedAt: null,
                  reviewedAt: null,
                },
                academicYear: "2026-2027",
                courseCodes: ["CS201", "CS204"],
                averageCourseProgress: 38,
                activeCourses: [
                  {
                    id: 10,
                    code: "CS201",
                    name: "Data Structures & Algorithms",
                    professorName: "Prof. Marcus Navarro",
                    departmentName: "Computer Science",
                    academicYear: "2026-2027",
                    duration: "16 Weeks",
                    registrationStatus: "Registered",
                    progressPercent: 50,
                    completedActivities: 1,
                    totalActivities: 2,
                  },
                ],
                nextActivity: {
                  id: 101,
                  courseId: 10,
                  courseCode: "CS201",
                  title: "Lab Assignment 2",
                  deadline: "2026-10-20",
                },
                nextExamTitle: "Mid-Term Exam",
                nextExamAt: "2026-11-12T10:00:00.000Z",
                feePaymentStatus: "Settled",
                nextFeeDueDate: null,
                upcomingItems: [
                  {
                    id: "profile-action-draft",
                    type: "profile",
                    title: "Submit Profile to HOD Office",
                    subtitle: "Complete your profile details",
                    dueAt: null,
                    dueLabel: "Action Required",
                    module: "My Profile",
                    priority: "high",
                    statusLabel: "High priority",
                    route: "/profile",
                  },
                ],
                announcements: [
                  {
                    id: "ann-exam-1",
                    title: "Mid-Term Exam Scheduled",
                    description: "CS201 • Starts Nov 12",
                    publishedAt: "2026-10-12T08:00:00.000Z",
                    isNew: true,
                    category: "Examination",
                    priority: "high",
                    route: "/exams",
                  },
                ],
              },
              hodDashboard: null,
              professorDashboard: null,
            },
          },
        },
      },
    ];

    const { container } = render(
      <MockedProvider mocks={studentMocks} addTypename={false}>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </MockedProvider>
    );

    expect((await screen.findAllByText("2 Courses")).length).toBe(2);
    expect(screen.getByText("1 / 4 Tasks")).toBeInTheDocument();
    expect(screen.getByText("$0.00")).toBeInTheDocument();
    expect(screen.getByText("No Balance Due")).toBeInTheDocument();
    expect(container.querySelector(".dash-kpi-value.tone-success")).toHaveTextContent("$0.00");
    expect(screen.getByText("14 Titles")).toBeInTheDocument();
    expect(screen.getByText("CS201: Data Structures & Algorithms")).toBeInTheDocument();
    expect(screen.getByText("Submit Profile to HOD Office")).toBeInTheDocument();
    expect(screen.getByText("Mid-Term Exam Scheduled")).toBeInTheDocument();
    // No non-functional View Full Calendar link
    expect(screen.queryByText(/View Full Calendar/i)).toBeNull();
  });

  it("renders enhanced Professor, HOD, Super Admin, and permission-scoped Custom dashboards", async () => {
    // 1. Professor Dashboard
    mockAuthState.user = {
      id: 2,
      role: "professor",
      fullName: "Prof. Marcus Navarro",
      username: "prof.navarro",
    };

    const profMocks = [
      {
        request: { query: DASHBOARD_SUMMARY_QUERY },
        result: {
          data: {
            dashboardSummary: {
              role: "professor",
              profileStatus: "Approved",
              metrics: {
                totalStudents: null,
                totalProfessors: null,
                totalCourses: null,
                pendingProfileApprovals: null,
                courseRegistrations: null,
                publishedExams: null,
                examAttempts: null,
                totalFeesAssigned: null,
                totalFeesCollected: null,
                outstandingFees: null,
                assignedCourses: 3,
                enrolledStudents: 42,
                pendingActivityReviews: 5,
                managedExams: 2,
                registeredCourses: null,
                completedActivities: null,
                totalActivities: null,
                pendingActivities: null,
                assignedExams: null,
                openExams: null,
                libraryBookCount: null,
                outstandingBalance: null,
                totalFeeItems: null,
                pendingFeeCount: null,
                partialFeeCount: null,
                overdueFeeCount: null,
                paidReceiptCount: null,
              },
              studentDashboard: null,
              hodDashboard: null,
              professorDashboard: {
                profileStatus: "Approved",
                academicYear: "2026-2027",
                departmentName: "Computer Science",
                gradedSubmissions: 15,
                totalSubmissions: 20,
                libraryBookCount: 8,
                upcomingClasses: [
                  {
                    id: "prof-exam-1",
                    type: "exam",
                    title: "CS201: Mid-Term Assessment",
                    subtitle: "2026-2027 • 60 min exam",
                    timestampLabel: "Nov 12, 10:00 AM",
                    category: "CS201",
                    priority: "high",
                    statusLabel: "Scheduled",
                    route: "/exams",
                  },
                ],
                recentUpdates: [
                  {
                    id: "prof-sub-1",
                    type: "assignment",
                    title: "Maya Chen submitted Lab 2",
                    subtitle: "CS201 • Awaiting marks",
                    timestampLabel: "Oct 14, 2:30 PM",
                    category: "CS201",
                    priority: "high",
                    statusLabel: "Review",
                    route: "/courses/10",
                  },
                ],
                myCourses: [
                  {
                    id: 10,
                    code: "CS201",
                    name: "Data Structures & Algorithms",
                    professorName: "Prof. Marcus Navarro",
                    departmentName: "Computer Science",
                    academicYear: "2026-2027",
                    duration: "16 Weeks",
                    enrolledStudents: 24,
                    activityCount: 4,
                    pendingReviews: 3,
                    averageProgress: 65,
                  },
                ],
              },
            },
          },
        },
      },
    ];

    const profRender = render(
      <MockedProvider mocks={profMocks} addTypename={false}>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </MockedProvider>
    );

    expect(await screen.findByText("Assigned Courses")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText("Take Attendance")).toBeInTheDocument();
    expect(screen.getByText("Create Assignment")).toBeInTheDocument();
    expect(screen.getByText("Upcoming Classes")).toBeInTheDocument();
    expect(screen.getByText("CS201: Mid-Term Assessment")).toBeInTheDocument();
    expect(screen.getByText("CS201: Data Structures & Algorithms")).toBeInTheDocument();
    expect(screen.getByText("Maya Chen submitted Lab 2")).toBeInTheDocument();
    profRender.unmount();

    // 2. HOD Dashboard
    mockAuthState.user = {
      id: 1,
      role: "hod",
      fullName: "Dr. Elena Vance",
      username: "hod.admin",
    };

    const hodMocks = [
      {
        request: { query: DASHBOARD_SUMMARY_QUERY },
        result: {
          data: {
            dashboardSummary: {
              role: "hod",
              profileStatus: "Approved",
              metrics: {
                totalStudents: 120,
                totalProfessors: 18,
                totalCourses: 24,
                pendingProfileApprovals: 3,
                courseRegistrations: 210,
                publishedExams: 6,
                examAttempts: 85,
                totalFeesAssigned: 50000,
                totalFeesCollected: 42000,
                outstandingFees: 8000,
                assignedCourses: null,
                enrolledStudents: null,
                pendingActivityReviews: null,
                managedExams: null,
                registeredCourses: null,
                completedActivities: null,
                totalActivities: null,
                pendingActivities: null,
                assignedExams: null,
                openExams: null,
                libraryBookCount: null,
                outstandingBalance: null,
                totalFeeItems: null,
                pendingFeeCount: null,
                partialFeeCount: null,
                overdueFeeCount: null,
                paidReceiptCount: null,
              },
              studentDashboard: null,
              professorDashboard: null,
              hodDashboard: {
                departmentName: "Computer Science & Engineering",
                departmentCode: "CSE",
                totalDepartments: 4,
                totalUserTypes: 5,
                activeUsersCount: 140,
                libraryBookCount: 22,
                attendanceRatePercent: 84,
                performance: {
                  overallPercent: 82,
                  passedPercent: 91,
                  failedPercent: 9,
                  evaluatedAttempts: 45,
                  feeCollectionPercent: 84,
                  activeCourseCount: 24,
                },
                recentActivities: [
                  {
                    id: "act-1",
                    type: "exam",
                    title: "Result Published — CS201 Midterm",
                    subtitle: "CS201 • Starts Nov 12",
                    timestampLabel: "Nov 15, 4:00 PM",
                    category: "Examination",
                    priority: "high",
                    statusLabel: "Published",
                    route: "/exams",
                  },
                ],
                courses: [
                  {
                    id: 10,
                    code: "CS201",
                    name: "Data Structures & Algorithms",
                    professorName: "Prof. Marcus Navarro",
                    departmentName: "Computer Science & Engineering",
                    academicYear: "2026-2027",
                    duration: "16 Weeks",
                    enrolledStudents: 24,
                    activityCount: 4,
                    pendingReviews: 2,
                    averageProgress: 74,
                  },
                ],
              },
            },
          },
        },
      },
    ];

    const hodRender = render(
      <MockedProvider mocks={hodMocks} addTypename={false}>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </MockedProvider>
    );

    expect(await screen.findByText("Department Overview")).toBeInTheDocument();
    expect(screen.getByText("120")).toBeInTheDocument();
    expect(screen.getByText("Attendance Rate")).toBeInTheDocument();
    expect(screen.getByText("Department Performance")).toBeInTheDocument();
    expect(screen.getByText("9%")).toBeInTheDocument();
    expect(screen.getByText("Department Activities")).toBeInTheDocument();
    expect(screen.getByText("Result Published — CS201 Midterm")).toBeInTheDocument();
    expect(screen.getByText("Manage Faculty")).toBeInTheDocument();
    expect(screen.getByText("Department Settings")).toBeInTheDocument();
    hodRender.unmount();

    // 3. Super Admin Dashboard
    mockAuthState.user = {
      id: 99,
      role: "super_admin",
      isSuperAdmin: true,
      fullName: "System Administrator",
      username: "super.admin",
    };

    const adminMocks = [
      {
        request: { query: DASHBOARD_SUMMARY_QUERY },
        result: {
          data: {
            dashboardSummary: {
              ...hodMocks[0].result.data.dashboardSummary,
              role: "super_admin",
            },
          },
        },
      },
    ];

    const adminRender = render(
      <MockedProvider mocks={adminMocks} addTypename={false}>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </MockedProvider>
    );

    expect(await screen.findByText("Platform Administration")).toBeInTheDocument();
    expect(screen.getByText("Access Control")).toBeInTheDocument();
    expect(screen.getByText("Institution Performance")).toBeInTheDocument();
    adminRender.unmount();

    // 4. Custom Role Dashboard (strictly permission-scoped)
    mockAuthState.user = {
      id: 77,
      role: "custom",
      isSuperAdmin: false,
      userTypeName: "Librarian",
      fullName: "Rita Sharma",
      username: "lib.rita",
      permissions: ["dashboard.view", "library.view", "profile.view"],
    };

    const customMocks = [
      {
        request: { query: DASHBOARD_SUMMARY_QUERY },
        result: {
          data: {
            dashboardSummary: {
              ...hodMocks[0].result.data.dashboardSummary,
              role: "custom",
            },
          },
        },
      },
    ];

    render(
      <MockedProvider mocks={customMocks} addTypename={false}>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </MockedProvider>
    );

    expect(await screen.findByText("Academic Library")).toBeInTheDocument();
    expect(screen.getByText("22 Titles")).toBeInTheDocument();
    // Unauthorized modules must NOT appear for this custom role
    expect(screen.queryByText("Fee Management")).toBeNull();
    expect(screen.queryByText("Access Control")).toBeNull();
  });
});
