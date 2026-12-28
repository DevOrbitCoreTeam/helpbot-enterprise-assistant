import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { MockedProvider } from "@apollo/client/testing";
import {
  ACCESS_CONTROL_MATRIX_QUERY,
  CREATE_USER_TYPE_MUTATION,
  DEPARTMENTS_QUERY,
  NOTIFICATIONS_QUERY,
  UPDATE_ACCESS_CONTROL_MATRIX_MUTATION,
  USER_TYPES_QUERY,
} from "../src/graphql/operations";
import { AccessControlPage } from "../src/pages/AccessControlPage";
import { UserFormPage } from "../src/pages/UserFormPage";
import { Layout } from "../src/components/Layout";
import { RequirePermission } from "../src/App";
import { userHasPermission } from "../src/utils/permissions";

const mockAuth = {
  user: null as null | {
    id: number;
    username: string;
    email: string;
    role: "super_admin" | "hod" | "professor" | "student" | "custom";
    userTypeId?: number;
    userTypeCode?: string;
    userTypeName?: string;
    isSuperAdmin?: boolean;
    permissions?: string[];
    fullName: string;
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

const SAMPLE_MATRIX = {
  userTypes: [
    {
      id: 1,
      code: "super_admin",
      name: "Super Admin",
      description: "Full platform admin",
      baseRole: "super_admin",
      isSystem: true,
      isSuperAdmin: true,
      isActive: true,
      displayOrder: 1,
    },
    {
      id: 2,
      code: "hod",
      name: "HOD",
      description: "Department head",
      baseRole: "hod",
      isSystem: true,
      isSuperAdmin: false,
      isActive: true,
      displayOrder: 2,
    },
    {
      id: 5,
      code: "lab_coordinator",
      name: "Lab Coordinator",
      description: "Custom lab staff",
      baseRole: "custom",
      isSystem: false,
      isSuperAdmin: false,
      isActive: true,
      displayOrder: 100,
    },
  ],
  permissions: [
    {
      id: 1,
      permissionKey: "courses.view",
      module: "courses",
      moduleLabel: "Courses",
      feature: "View Courses",
      description: "Browse courses.",
      displayOrder: 180,
      superAdminOnly: false,
    },
    {
      id: 2,
      permissionKey: "courses.create",
      module: "courses",
      moduleLabel: "Courses",
      feature: "Create Courses",
      description: "Author new courses.",
      displayOrder: 190,
      superAdminOnly: false,
    },
    {
      id: 3,
      permissionKey: "library.view",
      module: "library",
      moduleLabel: "Academic Library",
      feature: "View & Access Library Materials",
      description: "Browse library PDFs.",
      displayOrder: 270,
      superAdminOnly: false,
    },
    {
      id: 4,
      permissionKey: "access_control.manage",
      module: "access_control",
      moduleLabel: "Access Control",
      feature: "Manage Permission Matrix",
      description: "Super Admin only.",
      displayOrder: 420,
      superAdminOnly: true,
    },
  ],
  entries: [
    { userTypeId: 1, permissionKey: "courses.view", isEnabled: true },
    { userTypeId: 1, permissionKey: "courses.create", isEnabled: true },
    { userTypeId: 1, permissionKey: "library.view", isEnabled: true },
    { userTypeId: 1, permissionKey: "access_control.manage", isEnabled: true },
    { userTypeId: 2, permissionKey: "courses.view", isEnabled: true },
    { userTypeId: 2, permissionKey: "courses.create", isEnabled: true },
    { userTypeId: 2, permissionKey: "library.view", isEnabled: true },
    { userTypeId: 2, permissionKey: "access_control.manage", isEnabled: false },
    { userTypeId: 5, permissionKey: "courses.view", isEnabled: false },
    { userTypeId: 5, permissionKey: "courses.create", isEnabled: false },
    { userTypeId: 5, permissionKey: "library.view", isEnabled: false },
    { userTypeId: 5, permissionKey: "access_control.manage", isEnabled: false },
  ],
};

describe("Super Admin Access Control & Dynamic User Types Frontend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders dynamic user type columns, toggles switches, confirms full-module disable, and bulk saves", async () => {
    mockAuth.user = {
      id: 1,
      username: "super.admin",
      email: "superadmin@campusdesk.edu",
      role: "super_admin",
      userTypeName: "Super Admin",
      isSuperAdmin: true,
      permissions: ["access_control.manage", "courses.view"],
      fullName: "Dr. Vikram Rao",
      isActive: true,
    };
    mockAuth.isSuperAdmin = true;

    const updatedMatrix = {
      ...SAMPLE_MATRIX,
      entries: SAMPLE_MATRIX.entries.map((e) =>
        e.userTypeId === 5 && e.permissionKey === "library.view"
          ? { ...e, isEnabled: true }
          : e.userTypeId === 2 && e.permissionKey === "library.view"
          ? { ...e, isEnabled: false }
          : e
      ),
    };

    const mocks = [
      {
        request: { query: ACCESS_CONTROL_MATRIX_QUERY },
        result: { data: { accessControlMatrix: SAMPLE_MATRIX } },
      },
      {
        request: {
          query: UPDATE_ACCESS_CONTROL_MATRIX_MUTATION,
          variables: {
            input: {
              updates: [
                { userTypeId: 2, permissionKey: "library.view", isEnabled: false },
                { userTypeId: 5, permissionKey: "library.view", isEnabled: true },
              ],
            },
          },
        },
        result: { data: { updateAccessControlMatrix: updatedMatrix } },
      },
    ];

    const user = userEvent.setup();
    render(
      <MockedProvider mocks={mocks} addTypename={false}>
        <MemoryRouter>
          <AccessControlPage />
        </MemoryRouter>
      </MockedProvider>
    );

    // Dynamic columns including custom type "Lab Coordinator"
    expect(await screen.findByText("Lab Coordinator")).toBeInTheDocument();
    expect(screen.getByText("Super Admin")).toBeInTheDocument();
    expect(screen.getByText("HOD")).toBeInTheDocument();

    // Super Admin cell is read-only ON (not a switch button)
    expect(
      screen.getByLabelText("View Courses for Super Admin: ON (read-only)")
    ).toBeInTheDocument();

    // Enable library.view for Lab Coordinator
    const labLibrarySwitch = screen.getByRole("switch", {
      name: "Academic Library — View & Access Library Materials for Lab Coordinator",
    });
    expect(labLibrarySwitch).toHaveAttribute("aria-checked", "false");
    await user.click(labLibrarySwitch);
    expect(labLibrarySwitch).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/1 unsaved change/i)).toBeInTheDocument();

    // Disabling the ONLY enabled permission in Academic Library for HOD triggers confirmation dialog
    const hodLibrarySwitch = screen.getByRole("switch", {
      name: "Academic Library — View & Access Library Materials for HOD",
    });
    await user.click(hodLibrarySwitch);
    expect(await screen.findByText("Disable all access to module?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Disable Module Access" }));

    expect(screen.getByText(/2 unsaved changes/i)).toBeInTheDocument();

    // Bulk save changes
    const saveButtons = screen.getAllByRole("button", { name: "Save Changes" });
    await user.click(saveButtons[0]);

    expect(
      await screen.findByText(/Saved 2 permission changes successfully/i)
    ).toBeInTheDocument();
    expect(mockAuth.refreshSession).toHaveBeenCalled();
  });

  it("shows '+ Create New User Type' in UserFormPage and creates a custom type via simple popup", async () => {
    mockAuth.user = {
      id: 1,
      username: "super.admin",
      email: "superadmin@campusdesk.edu",
      role: "super_admin",
      userTypeName: "Super Admin",
      isSuperAdmin: true,
      permissions: ["users.create", "users.manage_types"],
      fullName: "Dr. Vikram Rao",
      isActive: true,
    };
    mockAuth.isSuperAdmin = true;

    const initialTypes = [
      {
        id: 1,
        code: "super_admin",
        name: "Super Admin",
        description: "",
        baseRole: "super_admin",
        isSystem: true,
        isSuperAdmin: true,
        isActive: true,
        displayOrder: 1,
        createdAt: "2026-01-01T00:00:00Z",
      },
      {
        id: 4,
        code: "student",
        name: "Student",
        description: "",
        baseRole: "student",
        isSystem: true,
        isSuperAdmin: false,
        isActive: true,
        displayOrder: 4,
        createdAt: "2026-01-01T00:00:00Z",
      },
    ];

    const createdType = {
      id: 6,
      code: "accountant",
      name: "Accountant",
      description: "Handles student fees",
      baseRole: "custom",
      isSystem: false,
      isSuperAdmin: false,
      isActive: true,
      displayOrder: 100,
      createdAt: "2026-12-28T00:00:00Z",
    };

    const mocks = [
      {
        request: { query: DEPARTMENTS_QUERY },
        result: { data: { departments: [{ id: 1, code: "CSE", name: "Computer Science" }] } },
      },
      {
        request: { query: USER_TYPES_QUERY },
        result: { data: { userTypes: initialTypes } },
      },
      {
        request: {
          query: CREATE_USER_TYPE_MUTATION,
          variables: {
            input: { name: "Accountant", description: "Handles student fees" },
          },
        },
        result: { data: { createUserType: createdType } },
      },
      {
        request: { query: USER_TYPES_QUERY },
        result: { data: { userTypes: [...initialTypes, createdType] } },
      },
      {
        request: { query: ACCESS_CONTROL_MATRIX_QUERY },
        result: { data: { accessControlMatrix: SAMPLE_MATRIX } },
      },
    ];

    const user = userEvent.setup();
    render(
      <MockedProvider mocks={mocks} addTypename={false}>
        <MemoryRouter initialEntries={["/users/new"]}>
          <UserFormPage />
        </MemoryRouter>
      </MockedProvider>
    );

    const select = await screen.findByLabelText("User Type");
    await user.selectOptions(select, "__create_new_user_type__");

    // Simple modal opens with ONLY Name and Description (no permission checkboxes)
    expect(await screen.findByText("Create New User Type")).toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);

    await user.type(screen.getByPlaceholderText(/Lab Coordinator/i), "Accountant");
    await user.type(
      screen.getByPlaceholderText(/Brief description/i),
      "Handles student fees"
    );
    await user.click(screen.getByRole("button", { name: "Create User Type" }));

    await waitFor(() => {
      expect(
        screen.getByText(/Custom user type "Accountant" created/i)
      ).toBeInTheDocument();
    });
  });

  it("hides restricted sidebar modules and shows AccessDeniedPage on direct restricted URL navigation", async () => {
    mockAuth.user = {
      id: 22,
      username: "lab.coord",
      email: "lab@campusdesk.edu",
      role: "custom",
      userTypeId: 5,
      userTypeCode: "lab_coordinator",
      userTypeName: "Lab Coordinator",
      isSuperAdmin: false,
      permissions: ["courses.view", "library.view"],
      fullName: "Neha Kulkarni",
      isActive: true,
    };
    mockAuth.isSuperAdmin = false;

    const mocks = [
      {
        request: { query: NOTIFICATIONS_QUERY },
        result: { data: { notifications: [] } },
      },
    ];

    render(
      <MockedProvider mocks={mocks} addTypename={false}>
        <MemoryRouter initialEntries={["/access-control"]}>
          <Routes>
            <Route element={<Layout />}>
              <Route
                path="/access-control"
                element={
                  <RequirePermission permission="access_control.manage" superAdminOnly>
                    <div>Matrix Secret</div>
                  </RequirePermission>
                }
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </MockedProvider>
    );

    // Sidebar displays ONLY permitted modules (Courses & Academic Library)
    expect(screen.getByRole("link", { name: /Courses/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Academic Library/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /User Management/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Access Control/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Fee Information/i })).not.toBeInTheDocument();

    // Direct navigation to /access-control shows AccessDeniedPage
    expect(screen.getByText("Access Restricted")).toBeInTheDocument();
    expect(screen.queryByText("Matrix Secret")).not.toBeInTheDocument();
  });
});
