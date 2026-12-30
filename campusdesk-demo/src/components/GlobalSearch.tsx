import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@apollo/client";
import {
  BookOpen,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  FileText,
  GraduationCap,
  HelpCircle,
  Info,
  KeyRound,
  LayoutDashboard,
  Search,
  Settings,
  ShieldCheck,
  User as UserIcon,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useAppNavigation } from "../context/NavigationContext";
import {
  COURSES_QUERY,
  DASHBOARD_SUMMARY_QUERY,
  EXAMS_QUERY,
  FEES_DASHBOARD_QUERY,
  LIBRARY_BOOKS_QUERY,
  USERS_QUERY,
} from "../graphql/operations";
import { isSettingsUtilityRoute } from "../utils/navigation";
import { ErpUserRole, PermissionSubject, isSuperAdminSubject, userHasPermission } from "../utils/permissions";

type IconKey =
  | "dashboard"
  | "courses"
  | "assignment"
  | "exams"
  | "library"
  | "fees"
  | "users"
  | "approvals"
  | "access"
  | "profile"
  | "settings"
  | "password"
  | "help"
  | "about";

interface QuickSearchEntry {
  id: string;
  title: string;
  description: string;
  route: string;
  icon: IconKey;
  keywords: string[];
  requiredPermission?: string;
  superAdminOnly?: boolean;
  legacyRoles?: ErpUserRole[];
  roles?: ErpUserRole[];
}

export interface SearchResultItem {
  id: string;
  section: "quick" | "record";
  title: string;
  description: string;
  route: string;
  icon: IconKey;
  metaLabel?: string;
  statusLabel?: string;
  passReturnTo?: boolean;
}

const QUICK_SEARCH_ENTRIES: QuickSearchEntry[] = [
  {
    id: "quick-dashboard",
    title: "Dashboard",
    description: "Overview, metrics, and recent activity",
    route: "/dashboard",
    icon: "dashboard",
    keywords: ["home", "overview", "summary", "metrics", "analytics"],
    requiredPermission: "dashboard.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    id: "quick-assignments-student",
    title: "Assignments",
    description: "View course assignments, deadlines, and submissions",
    route: "/courses",
    icon: "assignment",
    keywords: ["assignment", "assignments", "homework", "activity", "activities", "submissions", "deadlines"],
    requiredPermission: "courses.view",
    legacyRoles: ["student"],
    roles: ["student"],
  },
  {
    id: "quick-assignments-manage",
    title: "Assignment Management",
    description: "Manage course assignments, deadlines, and student reviews",
    route: "/courses",
    icon: "assignment",
    keywords: ["assignment", "assignments", "assignment management", "activities", "submissions", "grading", "reviews"],
    requiredPermission: "courses.view",
    legacyRoles: ["super_admin", "hod", "professor"],
    roles: ["super_admin", "hod", "professor", "custom"],
  },
  {
    id: "quick-courses",
    title: "Courses",
    description: "Browse courses, syllabus, and course workspaces",
    route: "/courses",
    icon: "courses",
    keywords: ["course", "courses", "course workspace", "catalog", "classes", "subjects"],
    requiredPermission: "courses.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    id: "quick-course-new",
    title: "Create Course",
    description: "Add a new course to the academic catalog",
    route: "/courses/new",
    icon: "courses",
    keywords: ["new course", "add course", "create course"],
    requiredPermission: "courses.create",
    legacyRoles: ["super_admin", "hod", "professor"],
  },
  {
    id: "quick-exams",
    title: "Online Exams",
    description: "Scheduled assessments, attempts, and exam results",
    route: "/exams",
    icon: "exams",
    keywords: ["exam", "exams", "online exams", "assessment", "test", "quiz", "results"],
    requiredPermission: "exams.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    id: "quick-exam-new",
    title: "Create Examination",
    description: "Schedule a new online assessment",
    route: "/exams/new",
    icon: "exams",
    keywords: ["new exam", "create exam", "create examination", "schedule exam"],
    requiredPermission: "exams.create",
    legacyRoles: ["super_admin", "hod", "professor"],
  },
  {
    id: "quick-notices",
    title: "Notice Board",
    description: "College announcements, exam updates, holidays, and circulars",
    route: "/notices",
    icon: "assignment",
    keywords: ["notice", "notices", "notice board", "announcements", "circulars", "holidays", "events"],
    requiredPermission: "notices.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    id: "quick-notices-new",
    title: "Publish Notice",
    description: "Create and publish a new announcement to the Notice Board",
    route: "/notices/new",
    icon: "assignment",
    keywords: ["new notice", "create notice", "publish notice", "add announcement"],
    requiredPermission: "notices.create",
    legacyRoles: ["super_admin", "hod", "professor"],
  },
  {
    id: "quick-library",
    title: "Academic Library",
    description: "PDF books, lecture guides, and study materials",
    route: "/library",
    icon: "library",
    keywords: ["library", "academic library", "books", "pdf", "materials", "guides", "resources"],
    requiredPermission: "library.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    id: "quick-library-upload",
    title: "Upload Library Material",
    description: "Publish a new PDF book or study guide",
    route: "/library/upload",
    icon: "library",
    keywords: ["upload pdf", "upload material", "add book", "library upload"],
    requiredPermission: "library.upload",
    legacyRoles: ["super_admin", "hod", "professor"],
  },
  {
    id: "quick-fees",
    title: "Fee Information",
    description: "Tuition, balances, and payment receipts",
    route: "/fees",
    icon: "fees",
    keywords: ["fee", "fees", "fee information", "billing", "payment", "receipts", "dues", "tuition"],
    requiredPermission: "fees.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    id: "quick-fees-new",
    title: "Assign Student Fee",
    description: "Create and assign a new student fee record",
    route: "/fees/new",
    icon: "fees",
    keywords: ["assign fee", "new fee", "create fee", "billing"],
    requiredPermission: "fees.create",
    legacyRoles: ["super_admin", "hod"],
  },
  {
    id: "quick-users",
    title: "User Management",
    description: "Manage accounts, roles, and departments",
    route: "/users",
    icon: "users",
    keywords: ["user", "users", "user management", "accounts", "students", "professors", "staff"],
    requiredPermission: "users.view",
    legacyRoles: ["super_admin", "hod"],
  },
  {
    id: "quick-users-new",
    title: "Create User Account",
    description: "Register a new student, professor, or admin user",
    route: "/users/new",
    icon: "users",
    keywords: ["new user", "add user", "create user", "register account"],
    requiredPermission: "users.create",
    legacyRoles: ["super_admin", "hod"],
  },
  {
    id: "quick-approvals",
    title: "Profile Approvals",
    description: "Review and approve student profile submissions",
    route: "/approvals",
    icon: "approvals",
    keywords: ["approval", "approvals", "profile approvals", "verification", "review"],
    requiredPermission: "approvals.view",
    legacyRoles: ["super_admin", "hod"],
  },
  {
    id: "quick-access-control",
    title: "Access Control",
    description: "Configure user types and permission matrix",
    route: "/access-control",
    icon: "access",
    keywords: ["access", "access control", "permissions", "roles", "rbac", "security"],
    requiredPermission: "access_control.manage",
    superAdminOnly: true,
    legacyRoles: ["super_admin"],
  },
  {
    id: "quick-profile",
    title: "My Profile",
    description: "Personal identity and verification details",
    route: "/profile",
    icon: "profile",
    keywords: ["profile", "my profile", "account", "identity", "id card"],
    requiredPermission: "profile.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    id: "quick-settings",
    title: "Settings",
    description: "Layout density and workspace preferences",
    route: "/settings/general",
    icon: "settings",
    keywords: ["settings", "preferences", "density", "configuration"],
  },
  {
    id: "quick-password",
    title: "Change Password",
    description: "Update your account password",
    route: "/change-password",
    icon: "password",
    keywords: ["password", "change password", "security", "credentials"],
  },
  {
    id: "quick-help",
    title: "Help & Support",
    description: "Guides, troubleshooting, and support resources",
    route: "/help-support",
    icon: "help",
    keywords: ["help", "support", "faq", "guide"],
  },
  {
    id: "quick-about",
    title: "About CampusDesk",
    description: "Platform version and institutional details",
    route: "/about",
    icon: "about",
    keywords: ["about", "version", "campusdesk", "info"],
  },
];

function hasAccess(
  user: PermissionSubject & { role?: string },
  requiredPermission?: string,
  legacyRoles?: ErpUserRole[],
  superAdminOnly?: boolean
): boolean {
  const isSuperAdmin = isSuperAdminSubject(user);
  if (superAdminOnly && !isSuperAdmin) return false;
  if (isSuperAdmin) return true;
  if (!requiredPermission) return true;
  if (Array.isArray(user.permissions)) {
    return userHasPermission(user, requiredPermission);
  }
  return legacyRoles ? legacyRoles.includes(user.role as ErpUserRole) : false;
}

function formatShortDate(value?: string | null): string | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function renderIcon(icon: IconKey): React.ReactNode {
  const props = { size: 15, strokeWidth: 1.9, "aria-hidden": true as const };
  switch (icon) {
    case "dashboard":
      return <LayoutDashboard {...props} />;
    case "courses":
      return <GraduationCap {...props} />;
    case "assignment":
      return <FileText {...props} />;
    case "exams":
      return <ClipboardCheck {...props} />;
    case "library":
      return <BookOpen {...props} />;
    case "fees":
      return <CreditCard {...props} />;
    case "users":
      return <Users {...props} />;
    case "approvals":
      return <ClipboardCheck {...props} />;
    case "access":
      return <ShieldCheck {...props} />;
    case "profile":
      return <UserIcon {...props} />;
    case "settings":
      return <Settings {...props} />;
    case "password":
      return <KeyRound {...props} />;
    case "help":
      return <HelpCircle {...props} />;
    case "about":
      return <Info {...props} />;
  }
}

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const matchIndex = lowerText.indexOf(lowerQuery);
  if (matchIndex === -1) return text;
  return (
    <>
      {text.slice(0, matchIndex)}
      <mark className="global-search-highlight">
        {text.slice(matchIndex, matchIndex + trimmed.length)}
      </mark>
      {text.slice(matchIndex + trimmed.length)}
    </>
  );
}

export const GlobalSearch: React.FC = () => {
  const { user } = useAuth();
  const { navigateSafely, currentFullPath } = useAppNavigation();
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [activated, setActivated] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const canViewDashboard = user ? hasAccess(user, "dashboard.view", ["super_admin", "hod", "professor", "student"]) : false;
  const canViewCourses = user ? hasAccess(user, "courses.view", ["super_admin", "hod", "professor", "student"]) : false;
  const canViewExams = user ? hasAccess(user, "exams.view", ["super_admin", "hod", "professor", "student"]) : false;
  const canViewLibrary = user ? hasAccess(user, "library.view", ["super_admin", "hod", "professor", "student"]) : false;
  const canViewFees = user ? hasAccess(user, "fees.view", ["super_admin", "hod", "professor", "student"]) : false;
  const canViewUsers = user ? hasAccess(user, "users.view", ["super_admin", "hod"]) : false;
  const canEditUsers = user ? hasAccess(user, "users.edit", ["super_admin", "hod"]) : false;

  const { data: dashboardData, loading: loadingDashboard } = useQuery(DASHBOARD_SUMMARY_QUERY, {
    skip: !user || !activated || !canViewDashboard,
    fetchPolicy: "cache-first",
  });
  const { data: coursesData, loading: loadingCourses } = useQuery(COURSES_QUERY, {
    skip: !user || !activated || !canViewCourses,
    fetchPolicy: "cache-first",
  });
  const { data: examsData, loading: loadingExams } = useQuery(EXAMS_QUERY, {
    skip: !user || !activated || !canViewExams,
    fetchPolicy: "cache-first",
  });
  const { data: libraryData, loading: loadingLibrary } = useQuery(LIBRARY_BOOKS_QUERY, {
    skip: !user || !activated || !canViewLibrary,
    fetchPolicy: "cache-first",
  });
  const { data: feesData, loading: loadingFees } = useQuery(FEES_DASHBOARD_QUERY, {
    skip: !user || !activated || !canViewFees,
    fetchPolicy: "cache-first",
  });
  const { data: usersData, loading: loadingUsers } = useQuery(USERS_QUERY, {
    skip: !user || !activated || !canViewUsers,
    fetchPolicy: "cache-first",
  });

  const isLoadingRecords =
    loadingDashboard || loadingCourses || loadingExams || loadingLibrary || loadingFees || loadingUsers;

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const normalizedQuery = query.trim().toLowerCase();

  const quickResults = useMemo<SearchResultItem[]>(() => {
    if (!user || !normalizedQuery) return [];
    const userRole = user.role as ErpUserRole;
    return QUICK_SEARCH_ENTRIES.filter((entry) => {
      if (entry.roles && !entry.roles.includes(userRole)) return false;
      if (!hasAccess(user, entry.requiredPermission, entry.legacyRoles, entry.superAdminOnly)) {
        return false;
      }
      const haystack = `${entry.title} ${entry.description} ${entry.keywords.join(" ")}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    })
      .slice(0, 6)
      .map((entry) => ({
        id: entry.id,
        section: "quick",
        title: entry.title,
        description: entry.description,
        route: entry.route,
        icon: entry.icon,
        passReturnTo: isSettingsUtilityRoute(entry.route),
      }));
  }, [user, normalizedQuery]);

  const recordResults = useMemo<SearchResultItem[]>(() => {
    if (!user || !normalizedQuery) return [];
    const matches: SearchResultItem[] = [];
    const seenKeys = new Set<string>();

    const pushUnique = (item: SearchResultItem, searchableText: string) => {
      if (!searchableText.toLowerCase().includes(normalizedQuery)) return;
      const dedupeKey = `${item.title.toLowerCase()}|${item.route}`;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);
      matches.push(item);
    };

    const summary = dashboardData?.dashboardSummary;

    // 1. Assignments, schedule items, and role dashboard feed records
    const upcomingItems = summary?.studentDashboard?.upcomingItems ?? [];
    for (const item of upcomingItems) {
      const icon: IconKey =
        item.module === "exams" ? "exams" : item.module === "fees" ? "fees" : "assignment";
      const dueDate = item.dueLabel || formatShortDate(item.dueAt);
      pushUnique(
        {
          id: `upcoming-${item.id}`,
          section: "record",
          title: item.title,
          description: item.subtitle || "Course activity",
          route: item.route || "/courses",
          icon,
          metaLabel: dueDate ? `Due ${dueDate}` : undefined,
          statusLabel: item.statusLabel || undefined,
        },
        `${item.title} ${item.subtitle || ""} ${item.type || ""} ${item.module || ""} assignment activity`
      );
    }

    const feedItems = [
      ...(summary?.hodDashboard?.recentActivities ?? []),
      ...(summary?.professorDashboard?.upcomingClasses ?? []),
      ...(summary?.professorDashboard?.recentUpdates ?? []),
    ];
    for (const item of feedItems) {
      const icon: IconKey =
        item.category === "exams"
          ? "exams"
          : item.category === "fees"
          ? "fees"
          : item.category === "approvals"
          ? "approvals"
          : "assignment";
      pushUnique(
        {
          id: `feed-${item.id}`,
          section: "record",
          title: item.title,
          description: item.subtitle || "Academic update",
          route: item.route || "/courses",
          icon,
          metaLabel: item.timestampLabel || undefined,
          statusLabel: item.statusLabel || undefined,
        },
        `${item.title} ${item.subtitle || ""} ${item.type || ""} ${item.category || ""} assignment activity`
      );
    }

    // 2. Courses
    for (const course of coursesData?.courses ?? []) {
      const title = `${course.code} — ${course.name}`;
      const details = [course.professorName, course.departmentName].filter(Boolean).join(" • ");
      pushUnique(
        {
          id: `course-${course.id}`,
          section: "record",
          title,
          description: details || "Course Workspace",
          route: `/courses/${course.id}`,
          icon: "courses",
          metaLabel:
            typeof course.activityCount === "number" && course.activityCount > 0
              ? `${course.activityCount} assignment${course.activityCount === 1 ? "" : "s"}`
              : undefined,
          statusLabel: course.status || undefined,
        },
        `${course.code} ${course.name} ${course.professorName || ""} ${course.departmentName || ""} ${course.description || ""} course workspace`
      );
    }

    // 3. Online Exams
    for (const exam of examsData?.exams ?? []) {
      const isStudent = user.role === "student";
      const route = isStudent
        ? exam.isPublished
          ? `/exams/${exam.id}/attempt`
          : "/exams"
        : `/exams/${exam.id}/evaluate`;
      const dateStr = formatShortDate(exam.endAt || exam.startAt);
      const status = isStudent
        ? exam.attemptStatus || (exam.isPublished ? "Open" : "Upcoming")
        : exam.isPublished
        ? "Published"
        : "Draft";
      pushUnique(
        {
          id: `exam-${exam.id}`,
          section: "record",
          title: exam.title,
          description: [exam.courseCode, exam.courseName].filter(Boolean).join(" • ") || "Online Exam",
          route,
          icon: "exams",
          metaLabel: dateStr ? `Due ${dateStr}` : undefined,
          statusLabel: status,
        },
        `${exam.title} ${exam.courseCode || ""} ${exam.courseName || ""} ${exam.professorName || ""} exam assessment`
      );
    }

    // 4. Academic Library Materials
    for (const book of libraryData?.libraryBooks ?? []) {
      pushUnique(
        {
          id: `library-${book.id}`,
          section: "record",
          title: book.title,
          description: [book.subject, book.departmentName].filter(Boolean).join(" • ") || "Academic Library",
          route: "/library",
          icon: "library",
          metaLabel: book.uploadedByName ? `By ${book.uploadedByName}` : undefined,
        },
        `${book.title} ${book.subject || ""} ${book.departmentName || ""} ${book.uploadedByName || ""} library pdf book`
      );
    }

    // 5. Fee Records
    for (const fee of feesData?.feesDashboard?.fees ?? []) {
      const dueStr = formatShortDate(fee.dueDate);
      pushUnique(
        {
          id: `fee-${fee.id}`,
          section: "record",
          title: fee.title,
          description: fee.studentName ? `${fee.studentName} • Fee Record` : "Fee Record",
          route: "/fees",
          icon: "fees",
          metaLabel: dueStr ? `Due ${dueStr}` : undefined,
          statusLabel: fee.status || undefined,
        },
        `${fee.title} ${fee.studentName || ""} ${fee.studentCode || ""} ${fee.status || ""} fee billing payment`
      );
    }

    // 6. Users (HOD / Super Admin only)
    for (const account of usersData?.users ?? []) {
      pushUnique(
        {
          id: `user-${account.id}`,
          section: "record",
          title: account.fullName || account.username,
          description: [account.userTypeName || account.role, account.departmentName].filter(Boolean).join(" • "),
          route: canEditUsers ? `/users/${account.id}/edit` : "/users",
          icon: "users",
          metaLabel: account.memberCode || account.username,
          statusLabel: account.isActive ? "Active" : "Inactive",
        },
        `${account.fullName || ""} ${account.username || ""} ${account.email || ""} ${account.departmentName || ""} ${account.userTypeName || ""} ${account.memberCode || ""} user`
      );
    }

    return matches.slice(0, 8);
  }, [user, normalizedQuery, dashboardData, coursesData, examsData, libraryData, feesData, usersData, canEditUsers]);

  const flatResults = useMemo(
    () => [...quickResults, ...recordResults],
    [quickResults, recordResults]
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [normalizedQuery]);

  if (!user) return null;

  const showDropdown = isOpen && normalizedQuery.length > 0;

  const handleSelect = (item: SearchResultItem) => {
    setIsOpen(false);
    setQuery("");
    if (item.passReturnTo) {
      navigateSafely(item.route, { state: { returnTo: currentFullPath } });
    } else {
      navigateSafely(item.route);
    }
  };

  const handleClear = () => {
    setQuery("");
    setIsOpen(false);
    setActiveIndex(0);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setIsOpen(false);
      return;
    }
    if (!showDropdown || flatResults.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatResults.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatResults.length) % flatResults.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = flatResults[activeIndex];
      if (target) handleSelect(target);
    }
  };

  return (
    <div ref={containerRef} className="global-search" role="search" aria-label="Global dashboard search">
      <div className={`global-search-input-wrap ${isOpen ? "focused" : ""}`}>
        <Search size={15} strokeWidth={2} className="global-search-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          className="global-search-input"
          placeholder="Search across features..."
          aria-label="Search across features"
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          aria-controls="global-search-results"
          value={query}
          onFocus={() => {
            setActivated(true);
            setIsOpen(true);
          }}
          onChange={(e) => {
            setActivated(true);
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
        {query.length > 0 && (
          <button
            type="button"
            className="global-search-clear"
            aria-label="Clear search"
            onClick={handleClear}
          >
            <X size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          id="global-search-results"
          className="global-search-dropdown"
          role="listbox"
          aria-label="Search results"
        >
          {quickResults.length > 0 && (
            <div className="global-search-section">
              <div className="global-search-section-title">Quick Navigation</div>
              <ul className="global-search-list">
                {quickResults.map((item, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        className={`global-search-item ${isActive ? "active" : ""}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelect(item)}
                      >
                        <span className="global-search-item-icon">{renderIcon(item.icon)}</span>
                        <span className="global-search-item-body">
                          <span className="global-search-item-title">
                            {renderHighlightedText(item.title, query)}
                          </span>
                          <span className="global-search-item-desc">{item.description}</span>
                        </span>
                        <ChevronRight size={15} className="global-search-item-arrow" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {recordResults.length > 0 && (
            <div className="global-search-section">
              <div className="global-search-section-title">Related Results</div>
              <ul className="global-search-list">
                {recordResults.map((item, offset) => {
                  const idx = quickResults.length + offset;
                  const isActive = idx === activeIndex;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        className={`global-search-item ${isActive ? "active" : ""}`}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelect(item)}
                      >
                        <span className="global-search-item-icon">{renderIcon(item.icon)}</span>
                        <span className="global-search-item-body">
                          <span className="global-search-item-title">
                            {renderHighlightedText(item.title, query)}
                          </span>
                          <span className="global-search-item-desc">{item.description}</span>
                          {(item.metaLabel || item.statusLabel) && (
                            <span className="global-search-item-meta">
                              {item.metaLabel && (
                                <span className="global-search-meta-date">
                                  <Calendar size={11} aria-hidden="true" />
                                  {item.metaLabel}
                                </span>
                              )}
                              {item.statusLabel && (
                                <span className="global-search-status">{item.statusLabel}</span>
                              )}
                            </span>
                          )}
                        </span>
                        <ChevronRight size={15} className="global-search-item-arrow" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {flatResults.length === 0 && (
            <div className="global-search-empty">
              {isLoadingRecords
                ? "Searching CampusDesk records..."
                : `No matching modules or records found for "${query.trim()}".`}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
