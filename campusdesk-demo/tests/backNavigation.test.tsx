import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, Link, useLocation, useNavigate } from "react-router-dom";
import { MockedProvider } from "@apollo/client/testing";
import { Layout } from "../src/components/Layout";
import { NavigationProvider } from "../src/context/NavigationContext";
import { ToastProvider } from "../src/context/ToastContext";
import { RequirePermission } from "../src/App";
import { NOTIFICATIONS_QUERY } from "../src/graphql/operations";
import {
  getParentFallbackRoute,
  isPrimaryWorkspaceRoute,
  isSameRoute,
  normalizeInternalRoute,
  resolveBackDestination,
  shouldShowBackButton,
} from "../src/utils/navigation";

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
  user: {
    id: 1,
    role: "super_admin",
    isSuperAdmin: true,
    fullName: "System Administrator",
    username: "super.admin",
    permissions: [
      "dashboard.view",
      "dashboard.notifications",
      "users.view",
      "users.create",
      "users.edit",
      "courses.view",
      "courses.create",
      "courses.edit",
      "library.view",
      "library.upload",
      "library.edit",
      "fees.view",
      "fees.create",
      "fees.edit",
      "fees.process_payment",
      "exams.view",
      "exams.create",
      "exams.edit",
      "exams.attempt",
      "exams.evaluate",
      "profile.view",
      "profile.edit",
      "approvals.view",
      "access_control.manage",
    ],
  },
  loading: false,
  logout: vi.fn().mockResolvedValue(undefined),
  hasPermission: (key: string) => Boolean(mockAuthState.user?.isSuperAdmin || mockAuthState.user?.permissions?.includes(key)),
};

vi.mock("../src/context/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

const NOTIF_MOCK = [
  {
    request: { query: NOTIFICATIONS_QUERY },
    result: { data: { notifications: [] } },
  },
];

const LocationProbe: React.FC<{ label: string }> = ({ label }) => {
  const loc = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <div data-testid="current-page">{label}</div>
      <div data-testid="current-path">{`${loc.pathname}${loc.search}${loc.hash}`}</div>
      <button type="button" data-testid="browser-back" onClick={() => navigate(-1)}>
        Browser Back
      </button>
      <button type="button" data-testid="browser-forward" onClick={() => navigate(1)}>
        Browser Forward
      </button>
    </div>
  );
};

const CourseDetailStub: React.FC = () => {
  const loc = useLocation();
  return (
    <div>
      <LocationProbe label="Course Detail 10" />
      <Link to="/exams/new" state={{ returnTo: loc.pathname }}>
        Create Exam From Course
      </Link>
    </div>
  );
};

const UsersIndexStub: React.FC = () => (
  <div>
    <LocationProbe label="Users Index" />
    <Link to="/users/new">Add User</Link>
  </div>
);

const CoursesIndexStub: React.FC = () => (
  <div>
    <LocationProbe label="Courses Index" />
    <Link to="/courses/10">Open Course 10</Link>
  </div>
);

function renderNavHarness(initialEntries: Array<string | { pathname: string; state?: unknown }>) {
  return render(
    <MockedProvider mocks={NOTIF_MOCK} addTypename={false}>
      <ToastProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <NavigationProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/dashboard" element={<LocationProbe label="Dashboard" />} />
                <Route path="/users" element={<UsersIndexStub />} />
                <Route path="/users/new" element={<LocationProbe label="Create User" />} />
                <Route path="/users/:id/edit" element={<LocationProbe label="Edit User" />} />
                <Route path="/courses" element={<CoursesIndexStub />} />
                <Route path="/courses/new" element={<LocationProbe label="Create Course" />} />
                <Route path="/courses/:id" element={<CourseDetailStub />} />
                <Route path="/courses/:id/edit" element={<LocationProbe label="Edit Course" />} />
                <Route path="/library" element={<LocationProbe label="Library Index" />} />
                <Route path="/library/upload" element={<LocationProbe label="Upload Material" />} />
                <Route path="/library/:id/edit" element={<LocationProbe label="Edit Material" />} />
                <Route path="/fees" element={<LocationProbe label="Fees Index" />} />
                <Route path="/fees/new" element={<LocationProbe label="Assign Fee" />} />
                <Route path="/fees/:id/edit" element={<LocationProbe label="Edit Fee" />} />
                <Route path="/fees/:id/pay" element={<LocationProbe label="Payment Gateway" />} />
                <Route path="/exams" element={<LocationProbe label="Exams Index" />} />
                <Route path="/exams/new" element={<LocationProbe label="Create Examination" />} />
                <Route path="/exams/:id/edit" element={<LocationProbe label="Edit Examination" />} />
                <Route path="/exams/:id/attempt" element={<LocationProbe label="Exam Attempt" />} />
                <Route path="/exams/:id/evaluate" element={<LocationProbe label="Exam Evaluate" />} />
                <Route path="/profile" element={<LocationProbe label="Profile Index" />} />
                <Route path="/profile/edit" element={<LocationProbe label="Edit Profile" />} />
                <Route path="/approvals" element={<LocationProbe label="Approvals Index" />} />
                <Route
                  path="/access-control"
                  element={
                    <RequirePermission permission="access_control.manage" superAdminOnly>
                      <LocationProbe label="Access Control" />
                    </RequirePermission>
                  }
                />
                <Route path="/settings/general" element={<LocationProbe label="Settings" />} />
                <Route path="/change-password" element={<LocationProbe label="Change Password" />} />
                <Route path="/help-support" element={<LocationProbe label="Help & Support" />} />
                <Route path="/about" element={<LocationProbe label="About CampusDesk" />} />
              </Route>
            </Routes>
          </NavigationProvider>
        </MemoryRouter>
      </ToastProvider>
    </MockedProvider>
  );
}

describe("Context-Aware Back Navigation", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    mockAuthState.user = {
      id: 1,
      role: "super_admin",
      isSuperAdmin: true,
      fullName: "System Administrator",
      username: "super.admin",
    };
  });

  it("enforces visibility rules and parent fallbacks across all primary and secondary routes", () => {
    const primaryRoutes = [
      "/dashboard",
      "/users",
      "/courses",
      "/library",
      "/fees",
      "/exams",
      "/profile",
      "/access-control",
      "/approvals",
    ];
    for (const route of primaryRoutes) {
      expect(isPrimaryWorkspaceRoute(route)).toBe(true);
      expect(shouldShowBackButton(route)).toBe(false);
    }

    const secondaryExpected: Array<[string, string]> = [
      ["/users/new", "/users"],
      ["/users/12/edit", "/users"],
      ["/courses/new", "/courses"],
      ["/courses/10", "/courses"],
      ["/courses/10/edit", "/courses"],
      ["/library/upload", "/library"],
      ["/library/7/edit", "/library"],
      ["/fees/new", "/fees"],
      ["/fees/5/edit", "/fees"],
      ["/fees/5/pay", "/fees"],
      ["/exams/new", "/exams"],
      ["/exams/3/edit", "/exams"],
      ["/exams/3/attempt", "/exams"],
      ["/exams/3/evaluate", "/exams"],
      ["/profile/edit", "/profile"],
      ["/settings/general", "/dashboard"],
      ["/change-password", "/dashboard"],
      ["/help-support", "/dashboard"],
      ["/about", "/dashboard"],
    ];

    for (const [route, fallback] of secondaryExpected) {
      expect(shouldShowBackButton(route)).toBe(true);
      expect(getParentFallbackRoute(route)).toBe(fallback);
    }
  });

  it("rejects external URLs, protocol-relative URLs, and login routes in returnTo validation", () => {
    expect(normalizeInternalRoute("https://evil.example.com/phish")).toBeNull();
    expect(normalizeInternalRoute("//evil.example.com/phish")).toBeNull();
    expect(normalizeInternalRoute("javascript:alert(1)")).toBeNull();
    expect(normalizeInternalRoute("/login")).toBeNull();
    expect(normalizeInternalRoute("/login?next=/dashboard")).toBeNull();
    expect(normalizeInternalRoute("/courses/10?tab=exams#top")).toBe("/courses/10?tab=exams#top");

    const resolved = resolveBackDestination({
      currentLocation: { pathname: "/exams/new" },
      state: { returnTo: "https://evil.example.com" },
      historyStack: ["/exams/new"],
    });
    expect(resolved.destination).toBe("/exams");
    expect(resolved.source).toBe("fallback");
  });

  it("hides Back button on Dashboard and main module index pages", () => {
    const r1 = renderNavHarness(["/dashboard"]);
    expect(screen.queryByRole("button", { name: "Go back" })).toBeNull();
    r1.unmount();

    const r2 = renderNavHarness(["/courses"]);
    expect(screen.queryByRole("button", { name: "Go back" })).toBeNull();
    r2.unmount();

    const r3 = renderNavHarness(["/users"]);
    expect(screen.queryByRole("button", { name: "Go back" })).toBeNull();
    r3.unmount();
  });

  it("displays Back on Create/Edit/Detail/Workflow pages and returns User Form -> User Management & Course Detail -> Courses", async () => {
    renderNavHarness(["/users"]);
    expect(screen.queryByRole("button", { name: "Go back" })).toBeNull();

    fireEvent.click(screen.getByText("Add User"));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/users/new");
    const backBtn = screen.getByRole("button", { name: "Go back" });
    expect(backBtn).toBeInTheDocument();

    fireEvent.click(backBtn);
    expect(screen.getByTestId("current-path")).toHaveTextContent("/users");
    expect(screen.queryByRole("button", { name: "Go back" })).toBeNull();
  });

  it("preserves nested workflow context: Course Workspace -> Create Examination -> Back returns to Course Workspace", () => {
    renderNavHarness(["/courses"]);

    fireEvent.click(screen.getByText("Open Course 10"));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/courses/10");
    expect(screen.getByRole("button", { name: "Go back" })).toBeInTheDocument();

    fireEvent.click(screen.getByText("Create Exam From Course"));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/exams/new");

    // Clicking Back from Create Examination must return to /courses/10 (not /exams)
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/courses/10");

    // Clicking Back again from /courses/10 returns to /courses
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/courses");
  });

  it("uses predefined parent fallback when an edit page is opened directly via URL", () => {
    renderNavHarness(["/users/42/edit"]);
    const backBtn = screen.getByRole("button", { name: "Go back" });
    expect(backBtn).toBeInTheDocument();

    fireEvent.click(backBtn);
    expect(screen.getByTestId("current-path")).toHaveTextContent("/users");
  });

  it("returns to originating page when Settings is opened from the gear menu", () => {
    renderNavHarness(["/courses"]);

    fireEvent.click(screen.getByRole("button", { name: "Open settings menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/settings/general");

    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/courses");
  });

  it("prevents duplicate history entries on repeated active sidebar link clicks while keeping Browser Back & Forward working", () => {
    expect(isSameRoute({ pathname: "/courses", search: "", hash: "" }, "/courses")).toBe(true);
    expect(isSameRoute({ pathname: "/settings/general", search: "", hash: "" }, "/settings")).toBe(true);
    expect(isSameRoute({ pathname: "/courses", search: "?q=1", hash: "" }, "/courses")).toBe(false);

    renderNavHarness(["/dashboard"]);

    // Navigate to Courses via sidebar
    const coursesNav = screen.getByRole("link", { name: /Courses/i });
    fireEvent.click(coursesNav);
    expect(screen.getByTestId("current-path")).toHaveTextContent("/courses");

    // Click already-active Courses link multiple times
    fireEvent.click(coursesNav);
    fireEvent.click(coursesNav);
    expect(screen.getByTestId("current-path")).toHaveTextContent("/courses");

    // A single Browser Back immediately returns to /dashboard (no duplicate /courses entries!)
    fireEvent.click(screen.getByTestId("browser-back"));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/dashboard");

    // Browser Forward returns cleanly to /courses
    fireEvent.click(screen.getByTestId("browser-forward"));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/courses");
  });

  it("preserves navigation context across simulated page refresh on a nested page", () => {
    window.sessionStorage.setItem(
      "campusdesk:nav-history:v1",
      JSON.stringify(["/courses", "/courses/10", "/exams/new"])
    );

    renderNavHarness(["/exams/new"]);
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/courses/10");
  });

  it("enforces route permissions so unauthorized users cannot bypass guards via navigation", () => {
    mockAuthState.user = {
      id: 3,
      role: "student",
      isSuperAdmin: false,
      fullName: "Maya Chen",
      username: "stu.mayachen",
      permissions: ["dashboard.view", "courses.view", "profile.view"],
    };

    renderNavHarness(["/access-control"]);
    expect(screen.queryByTestId("current-page")).toBeNull();
    expect(screen.getByText(/Access Restricted/i)).toBeInTheDocument();
  });

  it("renders accessible Back button structure alongside mobile menu button and header title", async () => {
    const { container } = renderNavHarness(["/profile/edit"]);
    const backBtn = screen.getByRole("button", { name: "Go back" });
    expect(backBtn).toHaveClass("header-back-btn");
    expect(backBtn.querySelector(".header-back-label")).toHaveTextContent("Back");
    expect(container.querySelector(".header-left .mobile-menu-btn")).not.toBeNull();
    expect(container.querySelector(".header-left .header-back-btn")).not.toBeNull();
    expect(container.querySelector(".header-left .header-meta h2")).toHaveTextContent("Edit Profile");

    await waitFor(() => {
      expect(backBtn).toBeVisible();
    });
  });
});
