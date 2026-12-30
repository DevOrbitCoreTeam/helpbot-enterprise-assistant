import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { MockedProvider } from "@apollo/client/testing";
import { Layout } from "../src/components/Layout";
import { NavigationProvider } from "../src/context/NavigationContext";
import { ToastProvider } from "../src/context/ToastContext";
import { NoticeBoardPage } from "../src/pages/NoticeBoardPage";
import { NoticeFormPage } from "../src/pages/NoticeFormPage";
import { canAccessAllDepartments } from "../src/utils/permissions";
import {
  COURSES_QUERY,
  CREATE_NOTICE_MUTATION,
  DEPARTMENTS_QUERY,
  NOTICES_QUERY,
  NOTIFICATIONS_QUERY,
} from "../src/graphql/operations";

const mockAuthState: {
  user: {
    id: number;
    role: "super_admin" | "hod" | "professor" | "student" | "custom";
    fullName: string;
    username: string;
    departmentId?: number | null;
    departmentCode?: string | null;
    departmentName?: string | null;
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

const sampleNotices = [
  {
    id: 1,
    title: "End-Semester Examination Timetable",
    description: "Final exam schedules have been published for all departments.",
    category: "Examination Updates",
    targetAudience: "ALL",
    departmentId: null,
    departmentName: null,
    courseId: null,
    courseCode: null,
    courseName: null,
    isPinned: true,
    isExpired: false,
    publishedAt: "2026-12-28T09:00:00Z",
    expiresAt: "2027-01-15T23:59:59Z",
    attachmentName: "exam-schedule-2026.pdf",
    attachmentMime: "application/pdf",
    attachmentBytes: 42000,
    createdBy: 1,
    createdByName: "System Administrator",
    createdByRole: "super_admin",
    canManage: true,
    createdAt: "2026-12-28T09:00:00Z",
    updatedAt: "2026-12-28T09:00:00Z",
  },
  {
    id: 2,
    title: "Winter Holiday Circular",
    description: "Campus will remain closed on Jan 1.",
    category: "Holidays",
    targetAudience: "STUDENTS",
    departmentId: 1,
    departmentName: "Computer Science",
    courseId: null,
    courseCode: null,
    courseName: null,
    isPinned: false,
    isExpired: false,
    publishedAt: "2026-12-27T09:00:00Z",
    expiresAt: null,
    attachmentName: null,
    attachmentMime: null,
    attachmentBytes: null,
    createdBy: 3,
    createdByName: "Dr. Rajesh Deshmukh",
    createdByRole: "hod",
    canManage: false,
    createdAt: "2026-12-27T09:00:00Z",
    updatedAt: "2026-12-27T09:00:00Z",
  },
];

const sampleCourses = [
  {
    id: 101,
    code: "CS301",
    name: "Algorithms",
    departmentId: 1,
    professorId: 5,
  },
  {
    id: 102,
    code: "CS302",
    name: "Operating Systems",
    departmentId: 1,
    professorId: 6,
  },
  {
    id: 201,
    code: "ME201",
    name: "Thermodynamics",
    departmentId: 2,
    professorId: 7,
  },
];

function buildMocks(includeExpired = false) {
  return [
    { request: { query: NOTIFICATIONS_QUERY }, result: { data: { notifications: [] } } },
    {
      request: { query: DEPARTMENTS_QUERY },
      result: {
        data: {
          departments: [
            { id: 1, code: "CS", name: "Computer Science", createdAt: "2026-01-01" },
            { id: 2, code: "ME", name: "Mechanical Engineering", createdAt: "2026-01-01" },
          ],
        },
      },
    },
    {
      request: { query: COURSES_QUERY },
      result: { data: { courses: sampleCourses } },
    },
    {
      request: {
        query: NOTICES_QUERY,
        variables: {
          category: null,
          departmentId: null,
          search: null,
          pinnedOnly: false,
          includeExpired,
        },
      },
      result: { data: { notices: sampleNotices } },
    },
  ];
}

function renderNoticesApp(initialPath = "/notices", extraMocks: Array<any> = []) {
  return render(
    <MockedProvider mocks={[...buildMocks(false), ...extraMocks]} addTypename={false}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <NavigationProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/notices" element={<NoticeBoardPage />} />
                <Route path="/notices/new" element={<NoticeFormPage />} />
              </Route>
            </Routes>
          </NavigationProvider>
        </MemoryRouter>
      </ToastProvider>
    </MockedProvider>
  );
}

describe("Notice Board Module & Department Visibility", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("evaluates multi-department access strictly from Super Admin status and Access Control matrix", () => {
    expect(canAccessAllDepartments({ role: "super_admin", isSuperAdmin: true })).toBe(true);
    expect(canAccessAllDepartments({ role: "hod", permissions: ["departments.view_all"] })).toBe(false);
    expect(canAccessAllDepartments({ role: "professor", permissions: ["departments.view_all"] })).toBe(false);
    expect(canAccessAllDepartments({ role: "student", permissions: ["departments.view_all"] })).toBe(false);
    expect(canAccessAllDepartments({ role: "custom", permissions: ["notices.view"] })).toBe(false);
    expect(
      canAccessAllDepartments({ role: "custom", permissions: ["notices.view", "departments.view_all"] })
    ).toBe(true);
  });

  it("hides department filter and management actions for students while rendering notices and attachments", async () => {
    mockAuthState.user = {
      id: 10,
      role: "student",
      fullName: "Aarav Kulkarni",
      username: "student.aarav",
      departmentId: 1,
      departmentCode: "CS",
      departmentName: "Computer Science",
      permissions: ["dashboard.view", "notices.view", "courses.view"],
    };

    renderNoticesApp("/notices");

    expect(screen.getByRole("link", { name: /Notice Board/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go back" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Publish Notice/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Filter by department/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Assigned department/i)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("End-Semester Examination Timetable")).toBeInTheDocument();
    });
    expect(screen.getByText("Pinned")).toBeInTheDocument();
    expect(screen.getByText("exam-schedule-2026.pdf")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /View/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete End-Semester/i })).not.toBeInTheDocument();
  });

  it("shows department filter dropdown and management actions for Super Admin", async () => {
    mockAuthState.user = {
      id: 1,
      role: "super_admin",
      isSuperAdmin: true,
      fullName: "System Administrator",
      username: "super.admin",
      permissions: ["dashboard.view", "notices.view", "notices.create", "notices.edit", "notices.delete"],
    };

    renderNoticesApp("/notices");

    expect(screen.getByRole("link", { name: /Publish Notice/i })).toBeInTheDocument();
    const deptFilter = await screen.findByLabelText(/Filter by department/i);
    expect(deptFilter).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("CS — Computer Science")).toBeInTheDocument();
      expect(screen.getByText("ME — Mechanical Engineering")).toBeInTheDocument();
    });
    expect(screen.getByText("End-Semester Examination Timetable")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Edit End-Semester Examination Timetable/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Delete End-Semester Examination Timetable/i })).toBeInTheDocument();
  });

  it("shows read-only assigned department badge for HOD on Notice Board without switching dropdown", async () => {
    mockAuthState.user = {
      id: 3,
      role: "hod",
      fullName: "Dr. Rajesh Deshmukh",
      username: "hod.admin",
      departmentId: 1,
      departmentCode: "CS",
      departmentName: "Computer Science",
      permissions: ["dashboard.view", "notices.view", "notices.create", "notices.edit", "notices.delete"],
    };

    renderNoticesApp("/notices");

    expect(screen.queryByLabelText(/Filter by department/i)).not.toBeInTheDocument();
    const badge = screen.getByLabelText(/Assigned department/i);
    expect(badge).toHaveTextContent("CS — Computer Science");
  });

  it("locks department to assigned department for HOD on /notices/new and submits createNotice", async () => {
    mockAuthState.user = {
      id: 3,
      role: "hod",
      fullName: "Dr. Rajesh Deshmukh",
      username: "hod.admin",
      departmentId: 1,
      departmentCode: "CS",
      departmentName: "Computer Science",
      permissions: ["dashboard.view", "notices.view", "notices.create", "notices.edit", "notices.delete"],
    };

    const createMock = {
      request: {
        query: CREATE_NOTICE_MUTATION,
        variables: {
          input: {
            title: "Lab Practical Schedule",
            description: "Practical exams start Monday at 9 AM.",
            category: "Examination Updates",
            targetAudience: "STUDENTS",
            departmentId: 1,
            courseId: null,
            isPinned: true,
            expiresAt: null,
          },
        },
      },
      result: {
        data: {
          createNotice: {
            id: 99,
            title: "Lab Practical Schedule",
            category: "Examination Updates",
            isPinned: true,
          },
        },
      },
    };

    renderNoticesApp("/notices/new", [
      createMock,
      { request: { query: NOTICES_QUERY }, result: { data: { notices: sampleNotices } } },
    ]);

    expect(screen.getByRole("button", { name: "Go back" })).toBeInTheDocument();
    const deptInput = screen.getByLabelText(/^Department$/i) as HTMLInputElement;
    expect(deptInput.tagName).toBe("INPUT");
    expect(deptInput).toBeDisabled();
    expect(deptInput.value).toBe("CS — Computer Science");

    fireEvent.change(screen.getByLabelText(/Notice Title/i), {
      target: { value: "Lab Practical Schedule" },
    });
    fireEvent.change(screen.getByLabelText(/Category/i), {
      target: { value: "Examination Updates" },
    });
    fireEvent.change(screen.getByLabelText(/Target Audience/i), {
      target: { value: "STUDENTS" },
    });
    fireEvent.change(screen.getByLabelText(/Description/i), {
      target: { value: "Practical exams start Monday at 9 AM." },
    });
    fireEvent.click(screen.getByLabelText(/Pin this notice/i));
    fireEvent.click(screen.getByRole("button", { name: /Publish Notice/i }));

    await waitFor(() => {
      expect(screen.getByText("Campus Notice Board")).toBeInTheDocument();
    });
  });

  it("scopes Professor notice form to assigned department, authorized courses, and allowed audiences", async () => {
    mockAuthState.user = {
      id: 5,
      role: "professor",
      fullName: "Prof. Meera Joshi",
      username: "prof.meera",
      departmentId: 1,
      departmentCode: "CS",
      departmentName: "Computer Science",
      permissions: ["dashboard.view", "notices.view", "notices.create", "notices.edit", "notices.delete"],
    };

    renderNoticesApp("/notices/new");

    const deptInput = screen.getByLabelText(/^Department$/i) as HTMLInputElement;
    expect(deptInput.tagName).toBe("INPUT");
    expect(deptInput).toBeDisabled();
    expect(deptInput.value).toBe("CS — Computer Science");

    // Professor cannot target HODs Only
    const audienceSelect = screen.getByLabelText(/Target Audience/i);
    expect(audienceSelect).not.toHaveTextContent("HODs Only");

    // Professor only sees their own department course (CS301), not another professor's (CS302) or another dept's (ME201)
    await waitFor(() => {
      expect(screen.getByText("CS301 — Algorithms")).toBeInTheDocument();
    });
    expect(screen.queryByText("CS302 — Operating Systems")).not.toBeInTheDocument();
    expect(screen.queryByText("ME201 — Thermodynamics")).not.toBeInTheDocument();
  });

  it("renders dynamic summary pills, urgency cues, sort dropdown, and synced quick category pills", async () => {
    const soonIso = new Date(Date.now() + 30 * 60 * 60 * 1000).toISOString();
    const noticesWithUrgent = [
      { ...sampleNotices[0], expiresAt: soonIso },
      sampleNotices[1],
    ];

    mockAuthState.user = {
      id: 10,
      role: "student",
      fullName: "Aarav Kulkarni",
      username: "student.aarav",
      departmentId: 1,
      departmentCode: "CS",
      departmentName: "Computer Science",
      permissions: ["dashboard.view", "notices.view"],
    };

    render(
      <MockedProvider
        mocks={[
          { request: { query: NOTIFICATIONS_QUERY }, result: { data: { notifications: [] } } },
          {
            request: {
              query: NOTICES_QUERY,
              variables: {
                category: null,
                departmentId: null,
                search: null,
                pinnedOnly: false,
                includeExpired: false,
              },
            },
            result: { data: { notices: noticesWithUrgent } },
          },
          {
            request: {
              query: NOTICES_QUERY,
              variables: {
                category: "Holidays",
                departmentId: null,
                search: null,
                pinnedOnly: false,
                includeExpired: false,
              },
            },
            result: { data: { notices: [sampleNotices[1]] } },
          },
        ]}
        addTypename={false}
      >
        <ToastProvider>
          <MemoryRouter initialEntries={["/notices"]}>
            <NavigationProvider>
              <Routes>
                <Route element={<Layout />}>
                  <Route path="/notices" element={<NoticeBoardPage />} />
                </Route>
              </Routes>
            </NavigationProvider>
          </MemoryRouter>
        </ToastProvider>
      </MockedProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("2 Active")).toBeInTheDocument();
    });
    expect(screen.getByText("1 Pinned")).toBeInTheDocument();
    expect(screen.getByText("1 Expiring Soon")).toBeInTheDocument();
    expect(screen.getByText("Expires Tomorrow")).toBeInTheDocument();

    const sortSelect = screen.getByLabelText(/Sort notices/i) as HTMLSelectElement;
    expect(sortSelect.value).toBe("newest");
    fireEvent.change(sortSelect, { target: { value: "expiring" } });
    expect(sortSelect.value).toBe("expiring");

    const holidaysPill = screen.getByRole("button", { name: "Holidays" });
    fireEvent.click(holidaysPill);
    const categorySelect = screen.getByLabelText(/Filter by category/i) as HTMLSelectElement;
    expect(categorySelect.value).toBe("Holidays");
    expect(holidaysPill).toHaveAttribute("aria-pressed", "true");
  });
});
