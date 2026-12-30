/**
 * Centralized CampusDesk ERP Permission Catalog.
 *
 * Every entry maps 1-to-1 to a real implemented feature in campusdesk-api and campusdesk-demo.
 * New features must be registered here so they are automatically exposed in the Super Admin
 * Access Control Matrix and enforced via `requirePermission(user, key)`.
 */

export interface PermissionDefinition {
  permissionKey: string;
  module: string;
  moduleLabel: string;
  feature: string;
  description: string;
  displayOrder: number;
  superAdminOnly?: boolean;
}

export interface SystemUserTypeDefinition {
  code: "super_admin" | "hod" | "professor" | "student";
  name: string;
  description: string;
  baseRole: "super_admin" | "hod" | "professor" | "student";
  isSystem: true;
  isSuperAdmin: boolean;
  displayOrder: number;
}

export const SYSTEM_USER_TYPES: readonly SystemUserTypeDefinition[] = [
  {
    code: "super_admin",
    name: "Super Admin",
    description: "Unrestricted platform administrator with full module and access control.",
    baseRole: "super_admin",
    isSystem: true,
    isSuperAdmin: true,
    displayOrder: 1,
  },
  {
    code: "hod",
    name: "HOD",
    description: "Head of Department with administrative oversight across academic operations.",
    baseRole: "hod",
    isSystem: true,
    isSuperAdmin: false,
    displayOrder: 2,
  },
  {
    code: "professor",
    name: "Professor",
    description: "Faculty workspace for teaching courses, grading, library, fees, and exams.",
    baseRole: "professor",
    isSystem: true,
    isSuperAdmin: false,
    displayOrder: 3,
  },
  {
    code: "student",
    name: "Student",
    description: "Learner workspace for profile, course enrollment, library, fees, and exams.",
    baseRole: "student",
    isSystem: true,
    isSuperAdmin: false,
    displayOrder: 4,
  },
] as const;

export const PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  // 1. Dashboard
  {
    permissionKey: "dashboard.view",
    module: "dashboard",
    moduleLabel: "Dashboard",
    feature: "View Dashboard & KPIs",
    description: "Access the main workspace dashboard, statistics, and summary widgets.",
    displayOrder: 10,
  },
  {
    permissionKey: "dashboard.notifications",
    module: "dashboard",
    moduleLabel: "Dashboard",
    feature: "View Notifications",
    description: "Read workspace notification alerts and status reminders.",
    displayOrder: 20,
  },

  // 2. User Management
  {
    permissionKey: "users.view",
    module: "users",
    moduleLabel: "User Management",
    feature: "View Users",
    description: "Browse and search the user accounts directory.",
    displayOrder: 30,
  },
  {
    permissionKey: "users.create",
    module: "users",
    moduleLabel: "User Management",
    feature: "Create Users",
    description: "Register new user accounts and assign user types and departments.",
    displayOrder: 40,
  },
  {
    permissionKey: "users.edit",
    module: "users",
    moduleLabel: "User Management",
    feature: "Edit Users",
    description: "Update user account details, department, and assigned user type.",
    displayOrder: 50,
  },
  {
    permissionKey: "users.activate",
    module: "users",
    moduleLabel: "User Management",
    feature: "Activate / Deactivate Accounts",
    description: "Enable or deactivate user accounts and revoke active sessions.",
    displayOrder: 60,
  },
  {
    permissionKey: "users.reset_password",
    module: "users",
    moduleLabel: "User Management",
    feature: "Reset Passwords",
    description: "Reset user passwords and invalidate existing login sessions.",
    displayOrder: 70,
  },
  {
    permissionKey: "users.delete",
    module: "users",
    moduleLabel: "User Management",
    feature: "Delete Users",
    description: "Permanently delete user accounts without retained audit records.",
    displayOrder: 80,
  },
  {
    permissionKey: "users.manage_types",
    module: "users",
    moduleLabel: "User Management",
    feature: "Create Custom User Types",
    description: "Create new custom user types available for user registration and access control.",
    displayOrder: 90,
    superAdminOnly: true,
  },
  {
    permissionKey: "departments.view_all",
    module: "users",
    moduleLabel: "User Management",
    feature: "Access All Departments",
    description: "View, filter, and manage records across all departments instead of only the assigned department.",
    displayOrder: 95,
  },

  // 3. Profile
  {
    permissionKey: "profile.view",
    module: "profile",
    moduleLabel: "My Profile",
    feature: "View Profile",
    description: "View personal profile information and identity details.",
    displayOrder: 100,
  },
  {
    permissionKey: "profile.edit",
    module: "profile",
    moduleLabel: "My Profile",
    feature: "Edit Profile & Photo",
    description: "Update editable profile fields and upload or remove a profile photo.",
    displayOrder: 110,
  },
  {
    permissionKey: "profile.submit",
    module: "profile",
    moduleLabel: "My Profile",
    feature: "Submit Profile for Review",
    description: "Submit a Draft or Rejected profile to the administrative office for approval.",
    displayOrder: 120,
  },
  {
    permissionKey: "profile.history",
    module: "profile",
    moduleLabel: "My Profile",
    feature: "View Profile History",
    description: "Inspect the chronological approval and revision log for your profile.",
    displayOrder: 130,
  },

  // 4. Profile Approvals
  {
    permissionKey: "approvals.view",
    module: "approvals",
    moduleLabel: "Profile Approvals",
    feature: "View Pending Approvals",
    description: "Access the profile verification queue across student and professor records.",
    displayOrder: 140,
  },
  {
    permissionKey: "approvals.approve",
    module: "approvals",
    moduleLabel: "Profile Approvals",
    feature: "Approve Profiles",
    description: "Verify and lock submitted student and professor profiles.",
    displayOrder: 150,
  },
  {
    permissionKey: "approvals.reject",
    module: "approvals",
    moduleLabel: "Profile Approvals",
    feature: "Reject Profiles",
    description: "Return submitted profiles for revision with a mandatory rejection reason.",
    displayOrder: 160,
  },
  {
    permissionKey: "approvals.reopen",
    module: "approvals",
    moduleLabel: "Profile Approvals",
    feature: "Reopen Profiles",
    description: "Unlock approved or rejected profiles back into Draft state for editing.",
    displayOrder: 170,
  },

  // 5. Courses
  {
    permissionKey: "courses.view",
    module: "courses",
    moduleLabel: "Courses",
    feature: "View Courses",
    description: "Browse courses and open the course workspace and learning materials.",
    displayOrder: 180,
  },
  {
    permissionKey: "courses.create",
    module: "courses",
    moduleLabel: "Courses",
    feature: "Create Courses",
    description: "Author new courses in the academic catalog.",
    displayOrder: 190,
  },
  {
    permissionKey: "courses.edit",
    module: "courses",
    moduleLabel: "Courses",
    feature: "Edit & Publish / Archive Courses",
    description: "Modify course details, learning material, and Draft/Published/Archived status.",
    displayOrder: 200,
  },
  {
    permissionKey: "courses.delete",
    module: "courses",
    moduleLabel: "Courses",
    feature: "Delete Courses",
    description: "Remove courses that do not have retained examination attempt records.",
    displayOrder: 210,
  },
  {
    permissionKey: "courses.register",
    module: "courses",
    moduleLabel: "Courses",
    feature: "Register for Courses",
    description: "Self-enroll in published courses.",
    displayOrder: 220,
  },
  {
    permissionKey: "courses.view_enrolled",
    module: "courses",
    moduleLabel: "Courses",
    feature: "View Enrolled Students",
    description: "Inspect the enrolled student roster and progress metrics inside a course.",
    displayOrder: 230,
  },
  {
    permissionKey: "courses.manage_activities",
    module: "courses",
    moduleLabel: "Courses",
    feature: "Manage Course Activities",
    description: "Create and publish coursework activities and assignments inside a course.",
    displayOrder: 240,
  },
  {
    permissionKey: "courses.submit_activities",
    module: "courses",
    moduleLabel: "Courses",
    feature: "Submit Activities",
    description: "Submit and resubmit answers for published course activities.",
    displayOrder: 250,
  },
  {
    permissionKey: "courses.grade_submissions",
    module: "courses",
    moduleLabel: "Courses",
    feature: "Grade Submissions",
    description: "Award marks and provide written feedback on student activity submissions.",
    displayOrder: 260,
  },
  {
    permissionKey: "hierarchy.view",
    module: "courses",
    moduleLabel: "Courses",
    feature: "View Academic Hierarchy",
    description: "Navigate the Super Admin / HOD department, professor, subject, and student academic hierarchy.",
    displayOrder: 261,
  },
  {
    permissionKey: "courses.view_materials",
    module: "courses",
    moduleLabel: "Courses",
    feature: "View Course Materials",
    description: "View and read published study notes, PDFs, and visual learning materials inside a course.",
    displayOrder: 262,
  },
  {
    permissionKey: "courses.manage_materials",
    module: "courses",
    moduleLabel: "Courses",
    feature: "Upload & Manage Course Materials",
    description: "Upload, edit, publish, unpublish, and delete course PDF notes and study images.",
    displayOrder: 263,
  },
  {
    permissionKey: "courses.track_progress",
    module: "courses",
    moduleLabel: "Courses",
    feature: "Track Material Reading Progress",
    description: "Record and monitor per-page PDF reading progress and completion metrics.",
    displayOrder: 264,
  },
  {
    permissionKey: "courses.review_submissions",
    module: "courses",
    moduleLabel: "Courses",
    feature: "Review Assignment Submissions",
    description: "Inspect student assignment PDF submissions and written responses for assigned subjects.",
    displayOrder: 265,
  },
  {
    permissionKey: "courses.view_analysis",
    module: "courses",
    moduleLabel: "Courses",
    feature: "View Student Academic Analysis",
    description: "Inspect detailed per-student notes reading, assignment, and online examination analytics.",
    displayOrder: 266,
  },

  // 6. Academic Library
  {
    permissionKey: "library.view",
    module: "library",
    moduleLabel: "Academic Library",
    feature: "View & Access Library Materials",
    description: "Browse the catalog and open or download PDF books and study guides.",
    displayOrder: 270,
  },
  {
    permissionKey: "library.upload",
    module: "library",
    moduleLabel: "Academic Library",
    feature: "Upload Books",
    description: "Upload validated PDF documents to the Academic Library.",
    displayOrder: 280,
  },
  {
    permissionKey: "library.edit",
    module: "library",
    moduleLabel: "Academic Library",
    feature: "Edit Book Information",
    description: "Update title, subject, and description metadata for library materials.",
    displayOrder: 290,
  },
  {
    permissionKey: "library.delete",
    module: "library",
    moduleLabel: "Academic Library",
    feature: "Delete Books",
    description: "Delete uploaded PDF documents from the Academic Library.",
    displayOrder: 300,
  },
  // Notice Board
  {
    permissionKey: "notices.view",
    module: "notices",
    moduleLabel: "Notice Board",
    feature: "View Notice Board",
    description: "Read published institutional, departmental, and course notices.",
    displayOrder: 301,
  },
  {
    permissionKey: "notices.create",
    module: "notices",
    moduleLabel: "Notice Board",
    feature: "Publish Notices",
    description: "Create and publish notices with optional document attachments.",
    displayOrder: 302,
  },
  {
    permissionKey: "notices.edit",
    module: "notices",
    moduleLabel: "Notice Board",
    feature: "Edit Notices",
    description: "Update existing notices, pin status, expiry dates, and attachments.",
    displayOrder: 303,
  },
  {
    permissionKey: "notices.delete",
    module: "notices",
    moduleLabel: "Notice Board",
    feature: "Delete Notices",
    description: "Remove notices and their uploaded attachments.",
    displayOrder: 304,
  },

  // 7. Fees
  {
    permissionKey: "fees.view",
    module: "fees",
    moduleLabel: "Fee Information",
    feature: "View Fees & Payment Records",
    description: "View assigned fee balances, summaries, and simulated payment receipts.",
    displayOrder: 310,
  },
  {
    permissionKey: "fees.create",
    module: "fees",
    moduleLabel: "Fee Information",
    feature: "Create Fee Assignments",
    description: "Assign new fee obligations to student accounts.",
    displayOrder: 320,
  },
  {
    permissionKey: "fees.edit",
    module: "fees",
    moduleLabel: "Fee Information",
    feature: "Edit Fee Assignments",
    description: "Update fee titles, descriptions, amounts, and due dates.",
    displayOrder: 330,
  },
  {
    permissionKey: "fees.process_payment",
    module: "fees",
    moduleLabel: "Fee Information",
    feature: "Process Payments",
    description: "Submit simulated fee payments and generate payment receipts.",
    displayOrder: 340,
  },

  // 8. Examinations
  {
    permissionKey: "exams.view",
    module: "exams",
    moduleLabel: "Online Exams",
    feature: "View Examinations",
    description: "View scheduled examinations, instructions, and published results.",
    displayOrder: 350,
  },
  {
    permissionKey: "exams.create",
    module: "exams",
    moduleLabel: "Online Exams",
    feature: "Create Examinations",
    description: "Author new examinations, questions, and student assignments.",
    displayOrder: 360,
  },
  {
    permissionKey: "exams.edit",
    module: "exams",
    moduleLabel: "Online Exams",
    feature: "Edit & Publish Examinations",
    description: "Update exam windows, questions (before attempts), and publish status.",
    displayOrder: 370,
  },
  {
    permissionKey: "exams.delete",
    module: "exams",
    moduleLabel: "Online Exams",
    feature: "Delete Examinations",
    description: "Delete examinations that do not have retained student attempts.",
    displayOrder: 380,
  },
  {
    permissionKey: "exams.attempt",
    module: "exams",
    moduleLabel: "Online Exams",
    feature: "Attempt Examinations",
    description: "Start, save progress, and submit assigned online examinations.",
    displayOrder: 390,
  },
  {
    permissionKey: "exams.evaluate",
    module: "exams",
    moduleLabel: "Online Exams",
    feature: "Evaluate Examinations",
    description: "Grade short-answer exam responses and record feedback.",
    displayOrder: 400,
  },
  {
    permissionKey: "exams.publish_results",
    module: "exams",
    moduleLabel: "Online Exams",
    feature: "Publish Results",
    description: "Release evaluated examination scores and feedback to students.",
    displayOrder: 410,
  },

  // 9. Access Control
  {
    permissionKey: "access_control.manage",
    module: "access_control",
    moduleLabel: "Access Control",
    feature: "Manage Permission Matrix",
    description: "Configure module and feature permissions for all user types (Super Admin only).",
    displayOrder: 420,
    superAdminOnly: true,
  },
] as const;

export type PermissionKey = (typeof PERMISSION_CATALOG)[number]["permissionKey"];

export const ALL_PERMISSION_KEYS: readonly string[] = PERMISSION_CATALOG.map(
  (p) => p.permissionKey
);

export const SUPER_ADMIN_ONLY_KEYS = new Set<string>(
  PERMISSION_CATALOG.filter((p) => p.superAdminOnly).map((p) => p.permissionKey)
);

/**
 * Migrated default permissions preserving existing HOD, Professor, and Student behaviour.
 * Custom user types always start with all permissions OFF (deny-by-default).
 */
export const DEFAULT_SYSTEM_PERMISSIONS: Record<
  "super_admin" | "hod" | "professor" | "student",
  readonly string[]
> = {
  super_admin: ALL_PERMISSION_KEYS,
  hod: [
    "dashboard.view",
    "dashboard.notifications",
    "users.view",
    "users.create",
    "users.edit",
    "users.activate",
    "users.reset_password",
    "users.delete",
    "profile.view",
    "approvals.view",
    "approvals.approve",
    "approvals.reject",
    "approvals.reopen",
    "courses.view",
    "courses.create",
    "courses.edit",
    "courses.delete",
    "courses.view_enrolled",
    "courses.manage_activities",
    "courses.grade_submissions",
    "hierarchy.view",
    "courses.view_materials",
    "courses.manage_materials",
    "courses.track_progress",
    "courses.review_submissions",
    "courses.view_analysis",
    "library.view",
    "library.upload",
    "library.edit",
    "library.delete",
    "notices.view",
    "notices.create",
    "notices.edit",
    "notices.delete",
    "fees.view",
    "fees.create",
    "fees.edit",
    "exams.view",
    "exams.create",
    "exams.edit",
    "exams.delete",
    "exams.evaluate",
    "exams.publish_results",
  ],
  professor: [
    "dashboard.view",
    "dashboard.notifications",
    "profile.view",
    "profile.edit",
    "profile.submit",
    "profile.history",
    "courses.view",
    "courses.create",
    "courses.edit",
    "courses.delete",
    "courses.view_enrolled",
    "courses.manage_activities",
    "courses.grade_submissions",
    "courses.view_materials",
    "courses.manage_materials",
    "courses.track_progress",
    "courses.review_submissions",
    "courses.view_analysis",
    "library.view",
    "library.upload",
    "library.edit",
    "library.delete",
    "notices.view",
    "notices.create",
    "notices.edit",
    "notices.delete",
    "fees.view",
    "fees.create",
    "fees.edit",
    "exams.view",
    "exams.create",
    "exams.edit",
    "exams.delete",
    "exams.evaluate",
    "exams.publish_results",
  ],
  student: [
    "dashboard.view",
    "dashboard.notifications",
    "profile.view",
    "profile.edit",
    "profile.submit",
    "profile.history",
    "courses.view",
    "courses.register",
    "courses.submit_activities",
    "courses.view_materials",
    "courses.track_progress",
    "library.view",
    "notices.view",
    "fees.view",
    "fees.process_payment",
    "exams.view",
    "exams.attempt",
  ],
};
