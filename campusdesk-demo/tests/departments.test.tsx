import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { MockedProvider } from "@apollo/client/testing";
import {
  ACADEMIC_HIERARCHY_OVERVIEW_QUERY,
  CREATE_DEPARTMENT_MUTATION,
  DELETE_DEPARTMENT_MUTATION,
  DEPARTMENTS_MANAGEMENT_QUERY,
  DEPARTMENTS_QUERY,
  UPDATE_DEPARTMENT_MUTATION,
  USER_TYPES_QUERY,
  USERS_QUERY,
} from "../src/graphql/operations";
import { AcademicHierarchyExplorer } from "../src/components/AcademicHierarchyExplorer";
import {
  AcademicHierarchyOverviewSkeleton,
  DepartmentManagementSkeleton,
} from "../src/components/Skeletons";
import { CourseFormPage } from "../src/pages/CourseFormPage";
import { UserFormPage } from "../src/pages/UserFormPage";
import { userHasPermission } from "../src/utils/permissions";

const mockAuth = {
  user: null as null | {
    id: number;
    username: string;
    email: string;
    role: "super_admin" | "hod" | "professor" | "student" | "custom";
    baseRole?: "super_admin" | "hod" | "professor" | "student" | "custom";
    userTypeId?: number;
    userTypeCode?: string;
    userTypeName?: string;
    isSuperAdmin?: boolean;
    permissions?: string[];
    fullName: string;
    departmentId?: number | null;
    departmentName?: string;
    isActive: boolean;
  },
  loading: false,
  helpbotStatus: "idle" as const,
  helpbotMessage: null as string | null,
  isSuperAdmin: false,
  hasPermission: (key: string) => userHasPermission(mockAuth.user, key),
  hasAnyPermission: (keys: readonly string[]) =>
    keys.some((k) => userHasPermission(mockAuth.user, k)),
  login: vi.fn(),
  logout: vi.fn(),
  refreshSession: vi.fn().mockResolvedValue(undefined),
};

vi.mock("../src/context/AuthContext", () => ({
  useAuth: () => mockAuth,
}));

const SUPER_ADMIN_USER = {
  id: 1,
  username: "super.admin",
  email: "super.admin@campusdesk.edu",
  role: "super_admin" as const,
  baseRole: "super_admin" as const,
  userTypeId: 1,
  userTypeCode: "super_admin",
  userTypeName: "Super Admin",
  isSuperAdmin: true,
  permissions: ["users.create", "users.manage_types", "courses.create", "courses.view"],
  fullName: "System Super Admin",
  departmentId: null,
  isActive: true,
};

const HOD_USER = {
  id: 2,
  username: "hod.cs",
  email: "hod.cs@campusdesk.edu",
  role: "hod" as const,
  baseRole: "hod" as const,
  userTypeId: 2,
  userTypeCode: "hod",
  userTypeName: "HOD",
  isSuperAdmin: false,
  permissions: ["users.create", "courses.create", "courses.view"],
  fullName: "Dr. Alan Turing",
  departmentId: 1,
  departmentName: "Computer Science",
  isActive: true,
};

const SAMPLE_DEPARTMENTS = [
  { id: 1, code: "CS", name: "Computer Science" },
  { id: 2, code: "EE", name: "Electrical Engineering" },
];

const SAMPLE_MANAGEMENT_DEPARTMENTS = [
  {
    id: 1,
    code: "CS",
    name: "Computer Science",
    userCount: 5,
    courseCount: 3,
    libraryBookCount: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: 2,
    code: "EE",
    name: "Electrical Engineering",
    userCount: 0,
    courseCount: 0,
    libraryBookCount: 0,
    createdAt: "2026-01-02T00:00:00.000Z",
  },
];

const SAMPLE_USER_TYPES = [
  {
    id: 1,
    code: "super_admin",
    name: "Super Admin",
    description: "Full admin",
    baseRole: "super_admin",
    isSystem: true,
    isSuperAdmin: true,
    isActive: true,
    displayOrder: 1,
  },
  {
    id: 4,
    code: "student",
    name: "Student",
    description: "Student role",
    baseRole: "student",
    isSystem: true,
    isSuperAdmin: false,
    isActive: true,
    displayOrder: 4,
  },
];

const SAMPLE_OVERVIEW = {
  scope: "super_admin",
  kpis: {
    totalHods: 2,
    totalDepartments: 2,
    totalProfessors: 6,
    totalCourses: 8,
    totalStudents: 42,
  },
  hods: [
    {
      hodId: 2,
      hodName: "Dr. Alan Turing",
      hodEmail: "hod.cs@campusdesk.edu",
      hodUsername: "hod.cs",
      photoUrl: null,
      departmentId: 1,
      departmentCode: "CS",
      departmentName: "Computer Science",
      professorCount: 3,
      courseCount: 4,
      studentCount: 22,
    },
  ],
};

beforeEach(() => {
  mockAuth.user = SUPER_ADMIN_USER;
  mockAuth.isSuperAdmin = true;
});

describe("Department dropdown popup & Super Admin KPI CRUD", () => {
  it("shows + Add New Department in UserFormPage for Super Admin, creates and auto-selects it", async () => {
    const user = userEvent.setup();
    const newDept = {
      id: 3,
      code: "BIO",
      name: "Biotechnology",
      userCount: 0,
      courseCount: 0,
      libraryBookCount: 0,
      createdAt: "2026-02-01T00:00:00.000Z",
    };

    const mocks = [
      {
        request: { query: DEPARTMENTS_QUERY },
        result: { data: { departments: SAMPLE_DEPARTMENTS } },
      },
      {
        request: { query: USER_TYPES_QUERY },
        result: { data: { userTypes: SAMPLE_USER_TYPES } },
      },
      {
        request: {
          query: CREATE_DEPARTMENT_MUTATION,
          variables: { input: { code: "BIO", name: "Biotechnology" } },
        },
        result: { data: { createDepartment: newDept } },
      },
      {
        request: { query: DEPARTMENTS_QUERY },
        result: {
          data: {
            departments: [
              ...SAMPLE_DEPARTMENTS,
              { id: 3, code: "BIO", name: "Biotechnology" },
            ],
          },
        },
      },
      {
        request: { query: DEPARTMENTS_QUERY },
        result: {
          data: {
            departments: [
              ...SAMPLE_DEPARTMENTS,
              { id: 3, code: "BIO", name: "Biotechnology" },
            ],
          },
        },
      },
      {
        request: { query: DEPARTMENTS_MANAGEMENT_QUERY },
        result: { data: { departments: [...SAMPLE_MANAGEMENT_DEPARTMENTS, newDept] } },
      },
      {
        request: { query: ACADEMIC_HIERARCHY_OVERVIEW_QUERY },
        result: { data: { academicHierarchyOverview: SAMPLE_OVERVIEW } },
      },
    ];

    render(
      <MockedProvider mocks={mocks} addTypename={false}>
        <MemoryRouter initialEntries={["/users/new"]}>
          <Routes>
            <Route path="/users/new" element={<UserFormPage />} />
          </Routes>
        </MemoryRouter>
      </MockedProvider>
    );

    const deptSelect = await screen.findByLabelText("Department");
    expect(within(deptSelect).getByText("+ Add New Department")).toBeInTheDocument();

    await user.selectOptions(deptSelect, "__create_new_department__");

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Add New Department")).toBeInTheDocument();

    await user.type(within(dialog).getByPlaceholderText(/e\.g\. CS/i), "bio");
    await user.type(within(dialog).getByPlaceholderText(/Artificial Intelligence/i), "Biotechnology");
    await user.click(within(dialog).getByRole("button", { name: "Add Department" }));

    await waitFor(() => {
      expect(screen.getByText(/Department "BIO — Biotechnology" created and selected/i)).toBeInTheDocument();
    });
    expect((screen.getByLabelText("Department") as HTMLSelectElement).value).toBe("3");
  });

  it("hides + Add New Department in CourseFormPage for non-superadmin users", async () => {
    mockAuth.user = HOD_USER;
    mockAuth.isSuperAdmin = false;

    const mocks = [
      {
        request: { query: DEPARTMENTS_QUERY },
        result: { data: { departments: SAMPLE_DEPARTMENTS } },
      },
      {
        request: { query: USERS_QUERY, variables: { role: "professor" } },
        result: { data: { users: [] } },
      },
    ];

    render(
      <MockedProvider mocks={mocks} addTypename={false}>
        <MemoryRouter initialEntries={["/courses/new"]}>
          <Routes>
            <Route path="/courses/new" element={<CourseFormPage />} />
          </Routes>
        </MemoryRouter>
      </MockedProvider>
    );

    const deptSelect = await screen.findByLabelText("Department");
    expect(within(deptSelect).queryByText("+ Add New Department")).not.toBeInTheDocument();
  });

  it("opens full Department CRUD modal when Super Admin clicks the Departments KPI card", async () => {
    const user = userEvent.setup();
    const updatedDept = {
      ...SAMPLE_MANAGEMENT_DEPARTMENTS[1],
      code: "EEE",
      name: "Electrical & Electronics Engineering",
    };

    const mocks = [
      {
        request: { query: ACADEMIC_HIERARCHY_OVERVIEW_QUERY },
        result: { data: { academicHierarchyOverview: SAMPLE_OVERVIEW } },
      },
      {
        request: { query: DEPARTMENTS_MANAGEMENT_QUERY },
        result: { data: { departments: SAMPLE_MANAGEMENT_DEPARTMENTS } },
      },
      {
        request: {
          query: UPDATE_DEPARTMENT_MUTATION,
          variables: {
            id: 2,
            input: { code: "EEE", name: "Electrical & Electronics Engineering" },
          },
        },
        result: { data: { updateDepartment: updatedDept } },
      },
      {
        request: { query: DEPARTMENTS_MANAGEMENT_QUERY },
        result: {
          data: {
            departments: [SAMPLE_MANAGEMENT_DEPARTMENTS[0], updatedDept],
          },
        },
      },
      {
        request: { query: DEPARTMENTS_MANAGEMENT_QUERY },
        result: {
          data: {
            departments: [SAMPLE_MANAGEMENT_DEPARTMENTS[0], updatedDept],
          },
        },
      },
      {
        request: { query: DEPARTMENTS_QUERY },
        result: {
          data: {
            departments: [
              SAMPLE_DEPARTMENTS[0],
              { id: 2, code: "EEE", name: "Electrical & Electronics Engineering" },
            ],
          },
        },
      },
      {
        request: { query: ACADEMIC_HIERARCHY_OVERVIEW_QUERY },
        result: { data: { academicHierarchyOverview: SAMPLE_OVERVIEW } },
      },
      {
        request: { query: ACADEMIC_HIERARCHY_OVERVIEW_QUERY },
        result: { data: { academicHierarchyOverview: SAMPLE_OVERVIEW } },
      },
      {
        request: {
          query: DELETE_DEPARTMENT_MUTATION,
          variables: { id: 2 },
        },
        result: { data: { deleteDepartment: { deleted: true, id: 2 } } },
      },
      {
        request: { query: DEPARTMENTS_MANAGEMENT_QUERY },
        result: { data: { departments: [SAMPLE_MANAGEMENT_DEPARTMENTS[0]] } },
      },
      {
        request: { query: DEPARTMENTS_MANAGEMENT_QUERY },
        result: { data: { departments: [SAMPLE_MANAGEMENT_DEPARTMENTS[0]] } },
      },
      {
        request: { query: DEPARTMENTS_QUERY },
        result: { data: { departments: [SAMPLE_DEPARTMENTS[0]] } },
      },
      {
        request: { query: ACADEMIC_HIERARCHY_OVERVIEW_QUERY },
        result: {
          data: {
            academicHierarchyOverview: {
              ...SAMPLE_OVERVIEW,
              kpis: { ...SAMPLE_OVERVIEW.kpis, totalDepartments: 1 },
            },
          },
        },
      },
      {
        request: { query: ACADEMIC_HIERARCHY_OVERVIEW_QUERY },
        result: {
          data: {
            academicHierarchyOverview: {
              ...SAMPLE_OVERVIEW,
              kpis: { ...SAMPLE_OVERVIEW.kpis, totalDepartments: 1 },
            },
          },
        },
      },
    ];

    render(
      <MockedProvider mocks={mocks} addTypename={false}>
        <MemoryRouter>
          <AcademicHierarchyExplorer effectiveScope="super_admin" />
        </MemoryRouter>
      </MockedProvider>
    );

    const kpiButton = await screen.findByRole("button", { name: /Manage Departments/i });
    await user.click(kpiButton);

    const modal = await screen.findByRole("dialog", { name: "Manage Departments" });
    expect(within(modal).getByText("Electrical Engineering")).toBeInTheDocument();

    // Update existing department inline
    await user.click(within(modal).getByRole("button", { name: "Edit Electrical Engineering" }));
    const codeInput = within(modal).getByLabelText("Edit code for Electrical Engineering");
    const nameInput = within(modal).getByLabelText("Edit name for EE");
    await user.clear(codeInput);
    await user.type(codeInput, "EEE");
    await user.clear(nameInput);
    await user.type(nameInput, "Electrical & Electronics Engineering");
    await user.click(within(modal).getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(
        within(modal).getByText(/Updated department "EEE — Electrical & Electronics Engineering"/i)
      ).toBeInTheDocument();
    });

    // Delete department via confirmation dialog
    await user.click(
      within(modal).getByRole("button", { name: "Delete Electrical & Electronics Engineering" })
    );
    const confirmBtn = await screen.findByRole("button", { name: "Delete Department" });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(
        within(modal).getByText(/Department "EEE — Electrical & Electronics Engineering" deleted/i)
      ).toBeInTheDocument();
    });
  });

  it("renders the new AcademicHierarchyOverviewSkeleton and DepartmentManagementSkeleton", () => {
    const { rerender } = render(<AcademicHierarchyOverviewSkeleton />);
    expect(screen.getByLabelText("Loading academic hierarchy overview")).toHaveAttribute(
      "aria-busy",
      "true"
    );

    rerender(<DepartmentManagementSkeleton rows={3} />);
    expect(screen.getByLabelText("Loading departments")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByLabelText("Loading department list")).toBeInTheDocument();
  });
});
