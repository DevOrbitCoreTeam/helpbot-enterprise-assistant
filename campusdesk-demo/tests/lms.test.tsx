import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { MockedProvider } from "@apollo/client/testing";
import {
  ACADEMIC_HIERARCHY_OVERVIEW_QUERY,
  COURSE_DETAIL_QUERY,
  COURSE_MATERIALS_QUERY,
  COURSES_QUERY,
  DEPARTMENT_PROFESSORS_QUERY,
  EXAMS_QUERY,
  PROFESSOR_ACADEMIC_OVERVIEW_QUERY,
  STUDENT_ACADEMIC_ANALYSIS_QUERY,
} from "../src/graphql/operations";
import { CoursesPage } from "../src/pages/CoursesPage";
import { CourseDetailPage } from "../src/pages/CourseDetailPage";
import { MarkdownEditor, SafeMarkdown } from "../src/components/SafeMarkdown";
import { userHasPermission } from "../src/utils/permissions";

const mockAuth = {
  user: null as null | {
    id: number;
    username: string;
    email: string;
    role: "super_admin" | "hod" | "professor" | "student" | "custom";
    baseRole?: "super_admin" | "hod" | "professor" | "student" | "custom";
    isSuperAdmin?: boolean;
    permissions?: string[];
    fullName: string;
    departmentId?: number | null;
    departmentName?: string | null;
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

describe("SafeMarkdown & MarkdownEditor", () => {
  it("renders headings, bold, lists, tables, and strips javascript: XSS links", async () => {
    const user = userEvent.setup();
    let value = "";
    const handleChange = (v: string) => {
      value = v;
    };

    const { rerender } = render(
      <MarkdownEditor value={value} onChange={handleChange} />
    );

    const md = [
      "# Assignment Brief",
      "",
      "**Important:** Read carefully.",
      "",
      "- Step one",
      "- [Safe Link](https://campusdesk.edu)",
      "- [XSS Link](javascript:alert(1))",
      "",
      "| Criterion | Marks |",
      "| --- | --- |",
      "| Design | 10 |",
    ].join("\n");

    rerender(<MarkdownEditor value={md} onChange={handleChange} />);
    await user.click(screen.getByRole("tab", { name: "Preview" }));

    expect(screen.getByText("Assignment Brief")).toBeInTheDocument();
    expect(screen.getByText("Important:")).toBeInTheDocument();
    expect(screen.getByText("Design")).toBeInTheDocument();

    const safeAnchor = screen.getByRole("link", { name: "Safe Link" });
    expect(safeAnchor).toHaveAttribute("href", "https://campusdesk.edu");

    // Malicious javascript: link must NOT render as an anchor
    expect(screen.queryByRole("link", { name: "XSS Link" })).toBeNull();
    expect(screen.getByText("XSS Link")).toBeInTheDocument();
  });

  it("renders empty state when Markdown content is blank", () => {
    render(<SafeMarkdown content="   " />);
    expect(screen.getByText(/No formatted instructions provided/i)).toBeInTheDocument();
  });
});

describe("Super Admin 4-Level Academic Hierarchy Explorer & Student Analysis Modal", () => {
  beforeEach(() => {
    mockAuth.user = {
      id: 1,
      username: "super.admin",
      email: "super.admin@campusdesk.edu",
      role: "super_admin",
      baseRole: "super_admin",
      isSuperAdmin: true,
      permissions: [
        "courses.view",
        "courses.create",
        "hierarchy.view",
        "courses.view_analysis",
      ],
      fullName: "System Super Admin",
      isActive: true,
    };
    mockAuth.isSuperAdmin = true;
  });

  it("drills down Level 1 (HODs) -> Level 2 (Professors) -> Level 3/4 (Subjects & Students) -> Eye Modal", async () => {
    const user = userEvent.setup();

    const mocks = [
      {
        request: { query: COURSES_QUERY },
        result: { data: { courses: [] } },
      },
      {
        request: { query: ACADEMIC_HIERARCHY_OVERVIEW_QUERY },
        result: {
          data: {
            academicHierarchyOverview: {
              scope: "super_admin",
              kpis: {
                totalHods: 2,
                totalDepartments: 2,
                totalProfessors: 5,
                totalCourses: 8,
                totalStudents: 42,
              },
              hods: [
                {
                  hodId: 2,
                  hodName: "Dr. Priya Deshmukh",
                  hodEmail: "hod.cse@campusdesk.edu",
                  hodUsername: "hod.cse",
                  photoUrl: "",
                  departmentId: 1,
                  departmentName: "Computer Science",
                  departmentCode: "CSE",
                  professorCount: 3,
                  courseCount: 5,
                  studentCount: 25,
                },
              ],
            },
          },
        },
      },
      {
        request: {
          query: DEPARTMENT_PROFESSORS_QUERY,
          variables: { departmentId: 1 },
        },
        result: {
          data: {
            departmentProfessors: {
              department: { id: 1, code: "CSE", name: "Computer Science" },
              hodName: "Dr. Priya Deshmukh",
              hodEmail: "hod.cse@campusdesk.edu",
              professors: [
                {
                  professorId: 10,
                  fullName: "Prof. Vikram Joshi",
                  email: "vikram@campusdesk.edu",
                  professorCode: "PROF-10",
                  designation: "Associate Professor",
                  photoUrl: "",
                  departmentId: 1,
                  departmentName: "Computer Science",
                  subjectCount: 1,
                  subjectCodes: ["CS301"],
                  enrolledStudentCount: 1,
                  materialCount: 2,
                  assignmentCount: 1,
                  examCount: 1,
                },
              ],
            },
          },
        },
      },
      {
        request: {
          query: PROFESSOR_ACADEMIC_OVERVIEW_QUERY,
          variables: {
            professorId: 10,
            courseId: undefined,
            search: undefined,
            page: 1,
            pageSize: 15,
          },
        },
        result: {
          data: {
            professorAcademicOverview: {
              professor: {
                professorId: 10,
                fullName: "Prof. Vikram Joshi",
                email: "vikram@campusdesk.edu",
                professorCode: "PROF-10",
                designation: "Associate Professor",
                photoUrl: "",
                departmentId: 1,
                departmentName: "Computer Science",
                departmentCode: "CSE",
              },
              uniqueStudentCount: 1,
              subjects: [
                {
                  courseId: 101,
                  code: "CS301",
                  name: "Database Systems",
                  academicYear: "2026-2027",
                  enrolledCount: 1,
                  materialCount: 2,
                  assignmentCount: 1,
                  examCount: 1,
                  assignmentCompletionPercent: 100,
                },
              ],
              students: [
                {
                  studentId: 50,
                  studentName: "Aarav Kulkarni",
                  studentCode: "STU-50",
                  studentEmail: "aarav@campusdesk.edu",
                  photoUrl: "",
                  departmentName: "Computer Science",
                  program: "B.Tech CSE",
                  academicYear: "2026-2027",
                  courseId: 101,
                  courseCode: "CS301",
                  courseName: "Database Systems",
                  notesProgressPercent: 60,
                  completedAssignments: 1,
                  totalAssignments: 1,
                  assignmentCompletionPercent: 100,
                  completedExams: 1,
                  totalExams: 1,
                  examCompletionPercent: 100,
                  overallProgressPercent: 87,
                },
              ],
              totalStudentRows: 1,
              page: 1,
              pageSize: 15,
            },
          },
        },
      },
      {
        request: {
          query: STUDENT_ACADEMIC_ANALYSIS_QUERY,
          variables: {
            studentId: 50,
            professorId: 10,
            courseId: 101,
          },
        },
        result: {
          data: {
            studentAcademicAnalysis: {
              student: {
                studentId: 50,
                fullName: "Aarav Kulkarni",
                studentCode: "STU-50",
                email: "aarav@campusdesk.edu",
                photoUrl: "",
                departmentName: "Computer Science",
                program: "B.Tech CSE",
                academicYear: "2026-2027",
                selectedSubject: "CS301 — Database Systems",
                professorName: "Prof. Vikram Joshi",
              },
              materials: [
                {
                  materialId: 77,
                  courseId: 101,
                  courseCode: "CS301",
                  title: "Normalization Slides",
                  kind: "pdf",
                  uploadDate: "2026-12-20T10:00:00Z",
                  totalPages: 10,
                  pagesRead: 6,
                  lastPageViewed: 6,
                  progressPercent: 60,
                  status: "InProgress",
                },
              ],
              assignments: [
                {
                  activityId: 90,
                  courseId: 101,
                  courseCode: "CS301",
                  title: "SQL Tuning Report",
                  createdAt: "2026-12-21T10:00:00Z",
                  deadline: "2026-12-30",
                  maxMarks: 20,
                  submissionId: 301,
                  status: "Graded",
                  submittedAt: "2026-12-22T12:00:00Z",
                  submissionFileName: "aarav-sql-report.pdf",
                  marksAwarded: 18,
                  feedback: "Strong indexing analysis",
                },
              ],
              exams: [
                {
                  examId: 200,
                  courseId: 101,
                  courseCode: "CS301",
                  courseName: "Database Systems",
                  title: "Midterm Q&A",
                  questionCount: 10,
                  examDate: "2026-12-24T10:00:00Z",
                  submissionStatus: "Submitted",
                  evaluationStatus: "Awaiting Review",
                  resultsPublished: false,
                  marksAwarded: 8,
                  maxScore: 10,
                },
              ],
              summary: {
                totalNotes: 1,
                notesCompletionPercent: 60,
                totalAssignments: 1,
                completedAssignments: 1,
                pendingAssignments: 0,
                totalExams: 1,
                completedExams: 1,
                evaluationsPending: 1,
                publishedExamResults: 0,
              },
            },
          },
        },
      },
    ];

    render(
      <MockedProvider mocks={mocks} addTypename={false}>
        <MemoryRouter initialEntries={["/courses"]}>
          <CoursesPage />
        </MemoryRouter>
      </MockedProvider>
    );

    // Level 1: HOD card appears
    const hodCard = await screen.findByText("Dr. Priya Deshmukh");
    expect(screen.getByText("42")).toBeInTheDocument();
    await user.click(hodCard);

    // Level 2: Department Professors
    const viewSubjectsBtn = await screen.findByRole("button", { name: "View Subjects" });
    expect(screen.getByText("Prof. Vikram Joshi")).toBeInTheDocument();
    await user.click(viewSubjectsBtn);

    // Level 3 & 4: Student table + Eye button
    const eyeBtn = await screen.findByRole("button", {
      name: /View academic analysis for Aarav Kulkarni/i,
    });
    await user.click(eyeBtn);

    // Individual Student Academic Analysis Modal
    await waitFor(() => {
      expect(screen.getByText("Individual Student Academic Analysis")).toBeInTheDocument();
    });
    expect(screen.getByText("Normalization Slides")).toBeInTheDocument();
    expect(screen.getByText("6 / 10")).toBeInTheDocument();
    expect(screen.getByText("SQL Tuning Report")).toBeInTheDocument();
    expect(screen.getByText("Strong indexing analysis")).toBeInTheDocument();
    expect(screen.getByText("Midterm Q&A")).toBeInTheDocument();
  });
});

describe("CourseDetailPage 6-Tab Workspace", () => {
  beforeEach(() => {
    mockAuth.user = {
      id: 10,
      username: "prof.vikram",
      email: "vikram@campusdesk.edu",
      role: "professor",
      baseRole: "professor",
      isSuperAdmin: false,
      permissions: [
        "courses.view",
        "courses.view_materials",
        "courses.manage_materials",
        "courses.manage_activities",
        "courses.grade_submissions",
        "courses.view_analysis",
      ],
      fullName: "Prof. Vikram Joshi",
      departmentId: 1,
      isActive: true,
    };
    mockAuth.isSuperAdmin = false;
  });

  it("renders all 6 workspace tabs for professor and switches between Materials and Assignments", async () => {
    const user = userEvent.setup();
    const mocks = [
      {
        request: { query: COURSE_DETAIL_QUERY, variables: { id: 101 } },
        result: {
          data: {
            course: {
              id: 101,
              code: "CS301",
              name: "Database Systems",
              description: "Relational modeling and query optimization.",
              departmentId: 1,
              departmentName: "Computer Science",
              professorId: 10,
              professorName: "Prof. Vikram Joshi",
              academicYear: "2026-2027",
              duration: "16 Weeks",
              learningMaterial: "",
              status: "Published",
              isRegistered: false,
              registrationStatus: null,
              progressPercent: 0,
              enrolledStudents: [],
              activities: [
                {
                  id: 90,
                  courseId: 101,
                  title: "SQL Tuning Report",
                  instructions: "",
                  contentMarkdown: "## Objectives\nOptimize the **EXPLAIN** plan.",
                  attachmentFileName: "tuning-guide.pdf",
                  attachmentSizeBytes: 24576,
                  questions: [],
                  maxMarks: 20,
                  deadline: "2026-12-30",
                  isPublished: true,
                  createdAt: "2026-12-20T10:00:00Z",
                  mySubmission: null,
                  submissions: [],
                },
              ],
            },
          },
        },
      },
      {
        request: { query: COURSE_MATERIALS_QUERY, variables: { courseId: 101 } },
        result: {
          data: {
            courseMaterials: [
              {
                id: 77,
                courseId: 101,
                title: "Normalization Slides",
                description: "1NF to BCNF",
                kind: "pdf",
                fileName: "normalization.pdf",
                mimeType: "application/pdf",
                fileSizeBytes: 512000,
                totalPages: 12,
                isPublished: true,
                uploadedByName: "Prof. Vikram Joshi",
                createdAt: "2026-12-20T10:00:00Z",
                updatedAt: "2026-12-20T10:00:00Z",
                myProgress: null,
                averageProgressPercent: 45,
                studentsStartedCount: 3,
              },
            ],
          },
        },
      },
      {
        request: { query: EXAMS_QUERY },
        result: { data: { exams: [] } },
      },
    ];

    render(
      <MockedProvider mocks={mocks} addTypename={false}>
        <MemoryRouter initialEntries={["/courses/101"]}>
          <Routes>
            <Route path="/courses/:id" element={<CourseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </MockedProvider>
    );

    expect(await screen.findByText("Database Systems")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Overview/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Study Materials/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Assignments/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Online Q&A/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Students/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Academic Progress/i })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Study Materials/i }));
    expect(await screen.findByText("Normalization Slides")).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /Assignments/i }));
    expect(await screen.findByText("SQL Tuning Report")).toBeInTheDocument();
    expect(screen.getByText(/tuning-guide\.pdf/i)).toBeInTheDocument();
  });
});
