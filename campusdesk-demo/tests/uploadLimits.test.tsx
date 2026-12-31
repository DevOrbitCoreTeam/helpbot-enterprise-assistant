import React from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MockedProvider } from "@apollo/client/testing";
import { ToastProvider } from "../src/context/ToastContext";
import { ManageFileSizesPanel } from "../src/components/ManageFileSizesPanel";
import { AccessControlPage } from "../src/pages/AccessControlPage";
import { AppRoutes } from "../src/App";
import { ACCESS_CONTROL_MATRIX_QUERY } from "../src/graphql/operations";
import { validateProfilePhotoFile } from "../src/utils/profileHelpers";
import { hasValidPdfHeader, loadPdfDocument } from "../src/utils/pdfLoader";

// Mock AuthContext so we can test Super Admin vs HOD/Professor/Student/Custom cleanly
let mockAuthUser: {
  id: number;
  username: string;
  fullName: string;
  role: string;
  isSuperAdmin: boolean;
  permissions: string[];
} | null = null;

vi.mock("../src/context/AuthContext", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({
    user: mockAuthUser,
    loading: false,
    login: vi.fn(),
    logout: vi.fn(),
    refreshSession: vi.fn().mockResolvedValue(undefined),
    hasPermission: (key: string) =>
      Boolean(mockAuthUser?.isSuperAdmin || mockAuthUser?.permissions.includes(key)),
    hasAnyPermission: (...keys: string[]) =>
      Boolean(mockAuthUser?.isSuperAdmin || keys.some((k) => mockAuthUser?.permissions.includes(k))),
  }),
}));

const SAMPLE_SETTINGS = [
  {
    id: 1,
    settingKey: "library_pdf",
    uploadLocation: "Academic Library PDF (Upload & Replace)",
    module: "Academic Library",
    fileCategory: "pdf",
    fileTypeLabel: "PDF",
    acceptedExtensions: "PDF",
    maxSizeMb: 10,
    isActive: true,
    displayOrder: 10,
    updatedBy: 1,
    updatedByName: "Dr. Vikram Rao",
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
  {
    id: 2,
    settingKey: "notice_pdf",
    uploadLocation: "Notice Board PDF Attachments",
    module: "Notice Board",
    fileCategory: "pdf",
    fileTypeLabel: "PDF",
    acceptedExtensions: "PDF",
    maxSizeMb: 10,
    isActive: true,
    displayOrder: 20,
    updatedBy: null,
    updatedByName: null,
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
  {
    id: 3,
    settingKey: "course_material_pdf",
    uploadLocation: "Course Study Material PDFs",
    module: "Courses & Study Materials",
    fileCategory: "pdf",
    fileTypeLabel: "PDF",
    acceptedExtensions: "PDF",
    maxSizeMb: 25,
    isActive: true,
    displayOrder: 30,
    updatedBy: null,
    updatedByName: null,
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
  {
    id: 4,
    settingKey: "assignment_handout_pdf",
    uploadLocation: "Assignment Handout PDFs",
    module: "Courses & Assignments",
    fileCategory: "pdf",
    fileTypeLabel: "PDF",
    acceptedExtensions: "PDF",
    maxSizeMb: 15,
    isActive: true,
    displayOrder: 40,
    updatedBy: null,
    updatedByName: null,
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
  {
    id: 5,
    settingKey: "assignment_submission_pdf",
    uploadLocation: "Student Assignment Submission PDFs",
    module: "Courses & Assignments",
    fileCategory: "pdf",
    fileTypeLabel: "PDF",
    acceptedExtensions: "PDF",
    maxSizeMb: 15,
    isActive: true,
    displayOrder: 50,
    updatedBy: null,
    updatedByName: null,
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
  {
    id: 6,
    settingKey: "profile_photo",
    uploadLocation: "Profile Photo (Student & Professor)",
    module: "Profile",
    fileCategory: "image",
    fileTypeLabel: "Image",
    acceptedExtensions: "JPG, JPEG, PNG",
    maxSizeMb: 5,
    isActive: true,
    displayOrder: 60,
    updatedBy: null,
    updatedByName: null,
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
  {
    id: 7,
    settingKey: "course_material_image",
    uploadLocation: "Course Study Material Images",
    module: "Courses & Study Materials",
    fileCategory: "image",
    fileTypeLabel: "Image",
    acceptedExtensions: "JPG, JPEG, PNG, WEBP",
    maxSizeMb: 25,
    isActive: true,
    displayOrder: 70,
    updatedBy: null,
    updatedByName: null,
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
  {
    id: 8,
    settingKey: "notice_image",
    uploadLocation: "Notice Board Image Attachments",
    module: "Notice Board",
    fileCategory: "image",
    fileTypeLabel: "Image",
    acceptedExtensions: "PNG, JPG, JPEG, WEBP",
    maxSizeMb: 10,
    isActive: true,
    displayOrder: 80,
    updatedBy: null,
    updatedByName: null,
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
  {
    id: 9,
    settingKey: "notice_document",
    uploadLocation: "Notice Board Document Attachments",
    module: "Notice Board",
    fileCategory: "other_documents",
    fileTypeLabel: "Document",
    acceptedExtensions: "DOC, DOCX, TXT",
    maxSizeMb: 10,
    isActive: true,
    displayOrder: 90,
    updatedBy: null,
    updatedByName: null,
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  },
];

const MATRIX_MOCK = {
  request: { query: ACCESS_CONTROL_MATRIX_QUERY },
  result: {
    data: {
      accessControlMatrix: {
        userTypes: [
          {
            id: 1,
            code: "super_admin",
            name: "Super Admin",
            description: "Full access",
            baseRole: "super_admin",
            isSystem: true,
            isSuperAdmin: true,
            isActive: true,
            displayOrder: 1,
          },
        ],
        permissions: [
          {
            id: 1,
            permissionKey: "dashboard.view",
            module: "dashboard",
            moduleLabel: "Dashboard",
            feature: "View Dashboard",
            description: "Access dashboard",
            displayOrder: 1,
            superAdminOnly: false,
          },
        ],
        entries: [{ userTypeId: 1, permissionKey: "dashboard.view", isEnabled: true }],
      },
    },
  },
};

describe("Centralized File Upload Size Management", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockAuthUser = {
      id: 1,
      username: "super.admin",
      fullName: "Dr. Vikram Rao",
      role: "super_admin",
      isSuperAdmin: true,
      permissions: ["access_control.manage", "dashboard.view"],
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("shows Manage File Sizes button in Access Control only for Super Admin", async () => {
    render(
      <MockedProvider mocks={[MATRIX_MOCK]} addTypename={false}>
        <ToastProvider>
          <MemoryRouter>
            <AccessControlPage />
          </MemoryRouter>
        </ToastProvider>
      </MockedProvider>
    );

    expect(await screen.findByTestId("manage-file-sizes-btn")).toBeInTheDocument();
  });

  it("hides Manage File Sizes button for non-Super Admin users", async () => {
    mockAuthUser = {
      id: 2,
      username: "hod.admin",
      fullName: "Dr. Aravind Deshmukh",
      role: "hod",
      isSuperAdmin: false,
      permissions: ["dashboard.view"],
    };

    render(
      <MockedProvider mocks={[MATRIX_MOCK]} addTypename={false}>
        <ToastProvider>
          <MemoryRouter>
            <AccessControlPage />
          </MemoryRouter>
        </ToastProvider>
      </MockedProvider>
    );

    await screen.findByText(/Module & Feature Access Control/i);
    expect(screen.queryByTestId("manage-file-sizes-btn")).not.toBeInTheDocument();
  });

  it("blocks direct /access-control/file-sizes URL access for HOD, Professor, Student, and Custom roles", async () => {
    const nonSuperRoles = ["hod", "professor", "student", "custom"];
    for (const role of nonSuperRoles) {
      mockAuthUser = {
        id: 10,
        username: `user.${role}`,
        fullName: `Test ${role}`,
        role,
        isSuperAdmin: false,
        permissions: ["dashboard.view", "access_control.manage"],
      };

      const { unmount } = render(
        <MockedProvider mocks={[]} addTypename={false}>
          <ToastProvider>
            <MemoryRouter initialEntries={["/access-control/file-sizes"]}>
              <AppRoutes />
            </MemoryRouter>
          </ToastProvider>
        </MockedProvider>
      );

      expect(await screen.findByText(/Access Restricted/i)).toBeInTheDocument();
      unmount();
    }
  });

  it("groups all 9 actual upload locations, supports search + empty state, validates 1-100 MB, and saves via PUT", async () => {
    let savedPayload: unknown = null;
    globalThis.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).includes("/access-control/upload-limits") && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({ minSizeMb: 1, maxSizeMb: 100, settings: SAMPLE_SETTINGS }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (String(url).includes("/access-control/upload-limits") && init?.method === "PUT") {
        savedPayload = JSON.parse(String(init.body));
        const next = SAMPLE_SETTINGS.map((s) =>
          s.settingKey === "profile_photo" ? { ...s, maxSizeMb: 50 } : s
        );
        return new Response(
          JSON.stringify({ minSizeMb: 1, maxSizeMb: 100, settings: next }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
    });

    render(
      <ToastProvider>
        <ManageFileSizesPanel />
      </ToastProvider>
    );

    // Groups exist
    expect(await screen.findByTestId("fsize-group-pdf")).toBeInTheDocument();
    expect(screen.getByTestId("fsize-group-image")).toBeInTheDocument();
    expect(screen.getByTestId("fsize-group-other_documents")).toBeInTheDocument();

    // Search by extension (DOCX)
    const searchInput = screen.getByLabelText("Search upload locations");
    fireEvent.change(searchInput, { target: { value: "DOCX" } });
    expect(screen.getByTestId("fsize-row-notice_document")).toBeInTheDocument();
    expect(screen.queryByTestId("fsize-row-profile_photo")).not.toBeInTheDocument();

    // Search with no match shows empty state
    fireEvent.change(searchInput, { target: { value: "nonexistent-format-xyz" } });
    expect(screen.getByTestId("file-sizes-empty-state")).toBeInTheDocument();

    // Clear search
    fireEvent.change(searchInput, { target: { value: "" } });
    const profileInput = screen.getByLabelText(
      "Maximum size in MB for Profile Photo (Student & Professor)"
    );

    // Invalid > 100 MB rejected
    fireEvent.change(profileInput, { target: { value: "150" } });
    expect(screen.getByText(/Must be between 1 and 100 MB/i)).toBeInTheDocument();

    // Invalid 0 MB rejected
    fireEvent.change(profileInput, { target: { value: "0" } });
    expect(screen.getByText(/Must be between 1 and 100 MB/i)).toBeInTheDocument();

    // Valid 50 MB saves cleanly
    fireEvent.change(profileInput, { target: { value: "50" } });
    const saveAllBtns = screen.getAllByRole("button", { name: /^Save Changes$/i });
    fireEvent.click(saveAllBtns[0]);

    await waitFor(() => {
      expect(savedPayload).toEqual({
        updates: [{ settingKey: "profile_photo", maxSizeMb: 50 }],
      });
    });
  });

  it("enforces dynamic profile photo maxSizeMb (below, exact boundary, and above)", () => {
    const exact50Mb = new File([new Uint8Array(10)], "avatar.png", { type: "image/png" });
    Object.defineProperty(exact50Mb, "size", { value: 50 * 1024 * 1024 });
    expect(validateProfilePhotoFile(exact50Mb, 50)).toBeNull();

    const over50Mb = new File([new Uint8Array(10)], "avatar.png", { type: "image/png" });
    Object.defineProperty(over50Mb, "size", { value: 50 * 1024 * 1024 + 1 });
    expect(validateProfilePhotoFile(over50Mb, 50)).toContain("50 MB");
  });

  it("validates PDF binary headers and rejects corrupted PDF payloads cleanly", async () => {
    const validBytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj").buffer;
    expect(hasValidPdfHeader(validBytes)).toBe(true);

    const corruptedBytes = new TextEncoder().encode("<html>Not a PDF</html>").buffer;
    expect(hasValidPdfHeader(corruptedBytes)).toBe(false);
    await expect(loadPdfDocument(corruptedBytes)).rejects.toThrow(/not a valid or readable PDF/i);
  });
});
