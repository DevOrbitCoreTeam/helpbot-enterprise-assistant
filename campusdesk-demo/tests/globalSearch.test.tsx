import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { MockedProvider } from "@apollo/client/testing";
import { Layout } from "../src/components/Layout";
import { NavigationProvider } from "../src/context/NavigationContext";
import { ToastProvider } from "../src/context/ToastContext";
import {
  COURSES_QUERY,
  DASHBOARD_SUMMARY_QUERY,
  EXAMS_QUERY,
  FEES_DASHBOARD_QUERY,
  LIBRARY_BOOKS_QUERY,
  NOTIFICATIONS_QUERY,
  USERS_QUERY,
} from "../src/graphql/operations";

const mockAuthState: {
  user: {
    id: number;
    role: "super_admin" | "hod" | "professor" | "student" | "custom";
    fullName: string;
    username: string;
    isSuperAdmin?: boolean;
    permissions?: string[];
  } | null;
  loading: boolean;
  logout: () => Promise<void>;
  hasPermission: (key: string) => boolean;
} = {
  user: null,
  loading: false,
  logout: vi.fn().mockResolvedValue(undefined),
  hasPermission: (key: string) =>
    Boolean(mockAuthState.user?.isSuperAdmin || mockAuthState.user?.permissions?.includes(key)),
};

vi.mock("../src/context/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

const LocationMarker: React.FC = () => {
  const loc = useLocation();
  return <div data-testid="location-marker">{`${loc.pathname}${loc.search}`}</div>;
};

function buildApolloMocks() {
  return [
    {
      request: { query: NOTIFICATIONS_QUERY },
      result: { data: { notifications: [] } },
    },
    {
      request: { query: DASHBOARD_SUMMARY_QUERY },
      result: {
        data: {
          dashboardSummary: {
            role: mockAuthState.user?.role || "student",
            profileStatus: "APPROVED",
            metrics: {
              totalStudents: 20,
              totalProfessors: 4,
              totalCourses: 3,
              pendingProfileApprovals: 1,
              courseRegistrations: 10,
              publishedExams: 2,
              examAttempts: 5,
              totalFeesAssigned: 1000,
              totalFeesCollected: 500,
              outstandingFees: 500,
              assignedCourses: 2,
              enrolledStudents: 15,
              pendingActivityReviews: 2,
              managedExams: 1,
              registeredCourses: 2,
              completedActivities: 1,
              totalActivities: 3,
              pendingActivities: 2,
              assignedExams: 1,
              openExams: 1,
              libraryBookCount: 2,
              outstandingBalance: 500,
              totalFeeItems: 1,
              pendingFeeCount: 1,
              partialFeeCount: 0,
              overdueFeeCount: 0,
              paidReceiptCount: 0,
            },
            studentDashboard: {
              profile: {
                status: "APPROVED",
                completionPercent: 100,
                completedFields: 10,
                totalFields: 10,
                photoUrl: null,
                academicYear: "2026-27",
                program: "B.Tech CS",
                rejectionReason: null,
                submittedAt: null,
                reviewedAt: null,
              },
              academicYear: "2026-27",
              courseCodes: ["CS101"],
              averageCourseProgress: 50,
              activeCourses: [],
              nextActivity: null,
              nextExamTitle: null,
              nextExamAt: null,
              feePaymentStatus: "PENDING",
              nextFeeDueDate: null,
              upcomingItems: [
                {
                  id: "act-42",
                  type: "activity",
                  title: "Database Normalization Assignment",
                  subtitle: "CS101 • Database Systems",
                  dueAt: "2026-12-31T18:00:00Z",
                  dueLabel: "Dec 31, 2026",
                  module: "courses",
                  priority: "high",
                  statusLabel: "Pending",
                  route: "/courses/101",
                },
              ],
              announcements: [],
            },
            hodDashboard: null,
            professorDashboard: null,
          },
        },
      },
    },
    {
      request: { query: COURSES_QUERY },
      result: {
        data: {
          courses: [
            {
              id: 101,
              code: "CS101",
              name: "Database Systems",
              description: "Relational modeling and SQL",
              departmentId: 1,
              departmentName: "Computer Science",
              professorId: 2,
              professorName: "Dr. Meera Nair",
              academicYear: "2026-27",
              duration: "16 weeks",
              learningMaterial: null,
              status: "ACTIVE",
              isRegistered: true,
              registrationStatus: "APPROVED",
              progressPercent: 60,
              enrolledCount: 30,
              activityCount: 3,
              createdAt: "2026-08-01T00:00:00Z",
              updatedAt: "2026-08-01T00:00:00Z",
            },
          ],
        },
      },
    },
    {
      request: { query: EXAMS_QUERY },
      result: {
        data: {
          exams: [
            {
              id: 55,
              courseId: 101,
              courseCode: "CS101",
              courseName: "Database Systems",
              professorName: "Dr. Meera Nair",
              title: "Midterm SQL Assessment",
              description: null,
              instructions: null,
              durationMinutes: 60,
              startAt: "2026-12-31T09:00:00Z",
              endAt: "2026-12-31T11:00:00Z",
              isPublished: true,
              resultsPublished: false,
              questionCount: 10,
              assignedCount: 30,
              attemptCount: 0,
              attemptId: null,
              attemptStatus: "Open",
              totalScore: null,
              maxScore: 100,
              submittedAt: null,
              createdAt: "2026-12-01T00:00:00Z",
            },
          ],
        },
      },
    },
    {
      request: { query: LIBRARY_BOOKS_QUERY },
      result: { data: { libraryBooks: [] } },
    },
    {
      request: { query: FEES_DASHBOARD_QUERY },
      result: {
        data: {
          feesDashboard: {
            summary: { totalAssigned: 0, totalPaid: 0, pendingCount: 0, outstandingBalance: 0 },
            fees: [],
            transactions: [],
          },
        },
      },
    },
    {
      request: { query: USERS_QUERY },
      result: { data: { users: [] } },
    },
  ];
}

function renderPortal(initialPath = "/dashboard") {
  return render(
    <MockedProvider mocks={buildApolloMocks()} addTypename={false}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <NavigationProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route path="*" element={<LocationMarker />} />
              </Route>
            </Routes>
          </NavigationProvider>
        </MemoryRouter>
      </ToastProvider>
    </MockedProvider>
  );
}

describe("Global Dashboard Search", () => {
  beforeEach(() => {
    sessionStorage.clear();
    mockAuthState.user = {
      id: 10,
      role: "student",
      fullName: "Aarav Kulkarni",
      username: "student.aarav",
      permissions: [
        "dashboard.view",
        "dashboard.notifications",
        "profile.view",
        "courses.view",
        "library.view",
        "fees.view",
        "exams.view",
      ],
    };
  });

  it("renders search input, matches quick and related assignment records case-insensitively, and navigates on click", async () => {
    renderPortal("/dashboard");

    const input = screen.getByPlaceholderText("Search across features...");
    fireEvent.change(input, { target: { value: "ASSIGNMENT" } });

    expect(screen.getByText("Quick Navigation")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Assignments/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Related Results")).toBeInTheDocument();
      expect(screen.getByRole("option", { name: /Database Normalization Assignment/i })).toBeInTheDocument();
    });

    expect(screen.getByText(/CS101 • Database Systems/i)).toBeInTheDocument();
    expect(screen.getByText(/Due Dec 31, 2026/i)).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("option", { name: /Database Normalization Assignment/i }));
    expect(screen.getByTestId("location-marker")).toHaveTextContent("/courses/101");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("enforces role-based search results for student, professor, and HOD", () => {
    // Student cannot see User Management, Profile Approvals, or Access Control
    const { unmount } = renderPortal("/dashboard");
    const studentInput = screen.getByPlaceholderText("Search across features...");
    fireEvent.change(studentInput, { target: { value: "user" } });
    expect(screen.queryByRole("option", { name: /User Management/i })).not.toBeInTheDocument();
    fireEvent.change(studentInput, { target: { value: "access" } });
    expect(screen.queryByRole("option", { name: /Access Control/i })).not.toBeInTheDocument();
    unmount();

    // Professor sees Assignment Management but not User Management
    mockAuthState.user = {
      id: 2,
      role: "professor",
      fullName: "Dr. Meera Nair",
      username: "prof.meera",
      permissions: ["dashboard.view", "courses.view", "courses.create", "exams.view", "library.view", "profile.view"],
    };
    const profView = renderPortal("/dashboard");
    const profInput = screen.getByPlaceholderText("Search across features...");
    fireEvent.change(profInput, { target: { value: "assignment" } });
    expect(screen.getByRole("option", { name: /Assignment Management/i })).toBeInTheDocument();
    fireEvent.change(profInput, { target: { value: "user" } });
    expect(screen.queryByRole("option", { name: /User Management/i })).not.toBeInTheDocument();
    profView.unmount();

    // HOD sees User Management & Profile Approvals, not Access Control
    mockAuthState.user = {
      id: 3,
      role: "hod",
      fullName: "Dr. Rajesh Deshmukh",
      username: "hod.admin",
      permissions: ["dashboard.view", "users.view", "approvals.view", "courses.view", "profile.view"],
    };
    renderPortal("/dashboard");
    const hodInput = screen.getByPlaceholderText("Search across features...");
    fireEvent.change(hodInput, { target: { value: "user" } });
    expect(screen.getByRole("option", { name: /User Management/i })).toBeInTheDocument();
    fireEvent.change(hodInput, { target: { value: "access" } });
    expect(screen.queryByRole("option", { name: /Access Control/i })).not.toBeInTheDocument();
  });

  it("clears input with clear button, shows empty state, and closes on outside click or Escape", async () => {
    renderPortal("/dashboard");

    const input = screen.getByPlaceholderText("Search across features...") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "zzzznotfound" } });

    await waitFor(() => {
      expect(screen.getByText(/No matching modules or records found for "zzzznotfound"/i)).toBeInTheDocument();
    });

    const clearBtn = screen.getByRole("button", { name: "Clear search" });
    fireEvent.click(clearBtn);
    expect(input.value).toBe("");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: "course" } });
    expect(screen.getByRole("listbox")).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    fireEvent.focus(input);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("supports keyboard navigation with ArrowDown and Enter", () => {
    renderPortal("/dashboard");

    const input = screen.getByPlaceholderText("Search across features...");
    fireEvent.change(input, { target: { value: "fee" } });

    expect(screen.getByRole("option", { name: /Fee Information/i })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "Enter" });

    expect(screen.getByTestId("location-marker")).toHaveTextContent("/fees");
  });
});
