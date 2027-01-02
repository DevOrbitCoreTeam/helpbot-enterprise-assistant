import { useAppNavigation } from "../context/NavigationContext";
import { SafeNavLink } from "./SafeNavLink";
import { isSettingsUtilityRoute } from "../utils/navigation";
import { useToast } from "../context/ToastContext";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Settings } from "lucide-react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@apollo/client";
import { useAuth } from "../context/AuthContext";
import { NOTIFICATIONS_QUERY } from "../graphql/operations";
import {
  NotificationItem,
  loadReadNotificationIds,
  markNotificationRead,
} from "../services/notificationState";
import { isSuperAdminSubject, userHasPermission } from "../utils/permissions";
import { ConfirmDialog } from "./ConfirmDialog";
import { GlobalSearch } from "./GlobalSearch";

interface NavItem {
  path: string;
  moduleId: string;
  pageTitle: string;
  navSubtitle: string;
  requiredPermission: string;
  superAdminOnly?: boolean;
  legacyRoles?: Array<"super_admin" | "hod" | "professor" | "student" | "custom">;
}

const NAV_ITEMS: NavItem[] = [
  {
    path: "/dashboard",
    moduleId: "dashboard",
    pageTitle: "Dashboard",
    navSubtitle: "Overview & Activity",
    requiredPermission: "dashboard.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    path: "/profile",
    moduleId: "profile",
    pageTitle: "My Profile",
    navSubtitle: "Identity & Verification",
    requiredPermission: "profile.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    path: "/users",
    moduleId: "user-management",
    pageTitle: "User Management",
    navSubtitle: "Accounts & User Types",
    requiredPermission: "users.view",
    legacyRoles: ["super_admin", "hod"],
  },
  {
    path: "/access-control",
    moduleId: "access-control",
    pageTitle: "Access Control",
    navSubtitle: "Permission Matrix",
    requiredPermission: "access_control.manage",
    superAdminOnly: true,
    legacyRoles: ["super_admin"],
  },
  {
    path: "/approvals",
    moduleId: "profile-approvals",
    pageTitle: "Profile Approvals",
    navSubtitle: "Review & Lock Control",
    requiredPermission: "approvals.view",
    legacyRoles: ["super_admin", "hod"],
  },
  {
    path: "/courses",
    moduleId: "courses",
    pageTitle: "Courses",
    navSubtitle: "Catalog & Activities",
    requiredPermission: "courses.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    path: "/notices",
    moduleId: "notices",
    pageTitle: "Notice Board",
    navSubtitle: "Announcements & Circulars",
    requiredPermission: "notices.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    path: "/library",
    moduleId: "library",
    pageTitle: "Academic Library",
    navSubtitle: "PDF Books & Guides",
    requiredPermission: "library.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    path: "/fees",
    moduleId: "fees",
    pageTitle: "Fee Information",
    navSubtitle: "Billing & Demo Pay",
    requiredPermission: "fees.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
  {
    path: "/exams",
    moduleId: "exams",
    pageTitle: "Online Exams",
    navSubtitle: "Assessments & Results",
    requiredPermission: "exams.view",
    legacyRoles: ["super_admin", "hod", "professor", "student"],
  },
];

interface AssignmentNavItem {
  path: string;
  label: string;
  roles: readonly string[];
}

const ASSIGNMENT_NAV_ITEMS: AssignmentNavItem[] = [
  { path: "/assignments", label: "Assignment Index", roles: ["hod"] },
  { path: "/assignments/submissions", label: "Student Submissions", roles: ["hod"] },
  { path: "/assignments/reports", label: "AI Reports", roles: ["hod"] },
  { path: "/assignments/escalations", label: "Escalations", roles: ["hod"] },
  { path: "/assignments/create", label: "Create Assignment", roles: ["professor"] },
  { path: "/assignments/submissions", label: "Submissions", roles: ["professor"] },
  { path: "/assignments/ai-eval", label: "AI Evaluation", roles: ["professor"] },
  { path: "/assignments/grading", label: "Grading", roles: ["professor"] },
  { path: "/assignments", label: "Available Assignments", roles: ["student"] },
  { path: "/assignments/my-submissions", label: "My Submissions", roles: ["student"] },
  { path: "/assignments/grades", label: "Marks & Feedback", roles: ["student"] },
];

function resolvePageTitle(pathname: string): string {
  if (pathname === "/assignments") return "Assignments";
  if (pathname === "/assignments/create") return "Create Assignment";
  if (pathname === "/assignments/submissions") return "Assignment Submissions";
  if (pathname === "/assignments/reports") return "AI Reports";
  if (pathname === "/assignments/escalations") return "Assignment Escalations";
  if (pathname === "/assignments/ai-eval") return "AI Evaluation";
  if (pathname === "/assignments/grading") return "Assignment Grading";
  if (pathname === "/assignments/my-submissions") return "My Submissions";
  if (pathname === "/assignments/grades") return "Marks & Feedback";
  if (pathname === "/dashboard") return "Dashboard";
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return "Settings";
  if (pathname === "/change-password") return "Change Password";
  if (pathname === "/help-support") return "Help & Support";
  if (pathname === "/about") return "About CampusDesk";
  if (pathname === "/profile/edit") return "Edit Profile";
  if (pathname === "/profile") return "My Profile";
  if (pathname === "/users/new") return "Create User Account";
  if (/^\/users\/[^/]+\/edit$/.test(pathname)) return "Edit User Account";
  if (pathname === "/users") return "User Management";
  if (pathname === "/access-control") return "Access Control";
  if (pathname === "/approvals") return "Profile Approvals";
  if (pathname === "/courses/new") return "Create Course";
  if (/^\/courses\/[^/]+\/edit$/.test(pathname)) return "Edit Course";
  if (/^\/courses\/[^/]+$/.test(pathname)) return "Course Workspace";
  if (pathname === "/courses") return "Courses";
  if (pathname === "/library/upload") return "Upload Library PDF";
  if (/^\/library\/[^/]+\/edit$/.test(pathname)) return "Edit Library Material";
  if (pathname === "/notices/new") return "Publish Notice";
  if (/^\/notices\/[^/]+\/edit$/.test(pathname)) return "Edit Notice";
  if (pathname === "/notices") return "Notice Board";
  if (pathname === "/library") return "Academic Library";
  if (pathname === "/fees/new") return "Assign Student Fee";
  if (/^\/fees\/[^/]+\/edit$/.test(pathname)) return "Edit Fee Assignment";
  if (/^\/fees\/[^/]+\/pay$/.test(pathname)) return "Simulated Payment Gateway";
  if (pathname === "/fees") return "Fee Information";
  if (pathname === "/exams/new") return "Create Examination";
  if (/^\/exams\/[^/]+\/edit$/.test(pathname)) return "Edit Examination";
  if (/^\/exams\/[^/]+\/attempt$/.test(pathname)) return "Examination Session";
  if (/^\/exams\/[^/]+\/evaluate$/.test(pathname)) return "Evaluate Examination";
  if (pathname === "/exams") return "Online Exams";
  return "CampusDesk ERP";
}

function renderNavIcon(moduleId: string): React.ReactNode {
  if (moduleId === "dashboard") {
    return (
      <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="9" rx="1" />
        <rect x="14" y="3" width="7" height="5" rx="1" />
        <rect x="14" y="12" width="7" height="9" rx="1" />
        <rect x="3" y="16" width="7" height="5" rx="1" />
      </svg>
    );
  }
  if (moduleId === "profile") {
    return (
      <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    );
  }
  if (moduleId === "user-management") {
    return (
      <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    );
  }
  if (moduleId === "access-control") {
    return (
      <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    );
  }
  if (moduleId === "profile-approvals") {
    return (
      <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 11l3 3L22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    );
  }
  if (moduleId === "courses") {
    return (
      <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
        <path d="M6 12v5c3 3 9 3 12 0v-5" />
      </svg>
    );
  }
  if (moduleId === "notices") {
    return (
      <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 11l18-5v12L3 14v-3z" />
        <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
      </svg>
    );
  }
  if (moduleId === "library") {
    return (
      <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
    );
  }
  if (moduleId === "fees") {
    return (
      <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path d="M2 10h20" />
      </svg>
    );
  }
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  );
}

import {
  DEFAULT_SETTINGS_PREFERENCES,
  loadSettingsPreferences,
  saveSettingsPreferences,
  type SettingsPreferences,
} from "../services/settingsPreferences";

export const Layout: React.FC = () => {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    showBackButton,
    goBack,
    navigateSafely,
    currentFullPath,
    pendingBackConfirm,
    confirmDiscardAndGoBack,
    cancelDiscardAndStay,
  } = useAppNavigation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadNotificationIds(user?.id));
  const [settingsPreferences, setSettingsPreferences] = useState<SettingsPreferences>(() =>
    user ? loadSettingsPreferences(user.id, user.role) : DEFAULT_SETTINGS_PREFERENCES
  );
  const headerControlsRef = useRef<HTMLDivElement | null>(null);

  const canViewNotifications = user
    ? Array.isArray(user.permissions)
      ? userHasPermission(user, "dashboard.notifications")
      : true
    : false;

  const { data: notifData, refetch: refetchNotifications } = useQuery<{
    notifications: NotificationItem[];
  }>(NOTIFICATIONS_QUERY, { skip: !user || !canViewNotifications });

  useEffect(() => {
    setReadIds(loadReadNotificationIds(user?.id));
  }, [user?.id]);

  useEffect(() => {
    if (user) {
      setSettingsPreferences(loadSettingsPreferences(user.id, user.role));
    }
  }, [user?.id, user?.role]);

  useEffect(() => {
    setShowNotifications(false);
    setShowSettingsMenu(false);
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (!headerControlsRef.current) return;
      if (!headerControlsRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
        setShowSettingsMenu(false);
      }
    };
    const handleGlobalKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowNotifications(false);
        setShowSettingsMenu(false);
        setMobileNavOpen(false);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    document.addEventListener("keydown", handleGlobalKeydown);
    return () => {
      document.removeEventListener("click", handleOutsideClick);
      document.removeEventListener("keydown", handleGlobalKeydown);
    };
  }, []);

  const pageTitle = useMemo(() => resolvePageTitle(location.pathname), [location.pathname]);

  const handlePreferencesChange = (preferences: SettingsPreferences) => {
    if (!user) return;
    saveSettingsPreferences(user.id, user.role, preferences);
    setSettingsPreferences(preferences);
  };

  if (!user) return null;

  const isSuperAdmin = isSuperAdminSubject(user);
  const roleLabel =
    user.userTypeName ||
    (user.role === "super_admin"
      ? "Super Admin"
      : user.role === "hod"
      ? "HOD"
      : user.role === "professor"
      ? "Professor"
      : user.role === "student"
      ? "Student"
      : "Custom");

  const profileInitials = (user.fullName || "Authenticated User")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  const profileSubtitle = `${roleLabel} Portal • ${user.departmentName || "CampusDesk Institution"}`;

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.superAdminOnly && !isSuperAdmin) return false;
    if (isSuperAdmin) return true;
    if (Array.isArray(user.permissions)) {
      return userHasPermission(user, item.requiredPermission);
    }
    return item.legacyRoles ? item.legacyRoles.includes(user.role) : false;
  });

  const notifications = notifData?.notifications ?? [];
  const unreadNotifications = notifications.filter((n) => !readIds.has(n.id));

  const toggleNotifications = () => {
    setShowSettingsMenu(false);
    const next = !showNotifications;
    setShowNotifications(next);
    if (next && canViewNotifications) {
      refetchNotifications().catch(() => {});
    }
  };

  const goToNotification = (notification: NotificationItem) => {
    setReadIds(markNotificationRead(user.id, readIds, notification.id));
    setShowNotifications(false);
    if (notification.route) {
      navigateSafely(notification.route);
    }
  };

  const handleLogout = () => {
    setShowSettingsMenu(false);
    setShowNotifications(false);
    setMobileNavOpen(false);
    setShowLogoutConfirm(true);
  };

  const confirmLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      setShowLogoutConfirm(false);
      toast.success("You have been logged out successfully.");
      navigate("/login", { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className={`portal-shell ${settingsPreferences.layoutDensity === "compact" ? "layout-compact" : ""}`}>
      {mobileNavOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside
        className={`portal-sidebar ${mobileNavOpen ? "mobile-open" : ""}`}
        aria-label="CampusDesk Academic ERP navigation"
      >
        <div className="brand-block">
          <span className="brand-mark" aria-hidden="true">
            CD
          </span>
          <div className="brand-text">
            <h1>CampusDesk</h1>
            <p>Academic Management ERP</p>
          </div>
          <button
            type="button"
            className="sidebar-close-btn"
            aria-label="Close navigation menu"
            onClick={() => setMobileNavOpen(false)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <nav aria-label="Portal modules">
          <div className="nav-section-label">Workspace Modules</div>
          <ul className="nav-list">
            {visibleNavItems.map((item) => (
              <li key={item.path}>
                <SafeNavLink
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "router-link-active" : ""}`
                  }
                  to={item.path}
                  onClick={() => setMobileNavOpen(false)}
                >
                  {renderNavIcon(item.moduleId)}
                  <span className="nav-link-text">
                    <span className="nav-link-title">{item.pageTitle}</span>
                    <small>{item.navSubtitle}</small>
                  </span>
                </SafeNavLink>
              </li>
            ))}
            {ASSIGNMENT_NAV_ITEMS.some((item) => item.roles.includes(user.role)) && (
              <li>
                <details
                  className="assignment-nav-group"
                  open={location.pathname.startsWith("/assignments")}
                >
                  <summary className="nav-link">
                    {renderNavIcon("assignments")}
                    <span className="nav-link-text">
                      <span className="nav-link-title">
                        {user.role === "student" ? "Assignments" : "Assignment Management"}
                      </span>
                      <small>Manage coursework</small>
                    </span>
                  </summary>
                  <ul className="assignment-nav-sublist">
                    {ASSIGNMENT_NAV_ITEMS.filter((item) => item.roles.includes(user.role)).map((item) => (
                      <li key={`${user.role}-${item.path}`}>
                        <SafeNavLink
                          className={({ isActive }) =>
                            `assignment-nav-link ${isActive ? "active" : ""}`
                          }
                          to={item.path}
                          onClick={() => setMobileNavOpen(false)}
                        >
                          {item.label}
                        </SafeNavLink>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            )}
          </ul>
        </nav>

        <div className="sidebar-footer">
          <span className="sidebar-footer-role">{roleLabel} Portal</span>
          <strong>{user.fullName || "Authenticated User"}</strong>
          <span>{user.departmentName || "CampusDesk Institution"}</span>
        </div>
      </aside>

      <div className="portal-main">
        <header className="portal-header">
          <div className="header-left">
            <button
              type="button"
              className="mobile-menu-btn"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>

            {showBackButton && (
              <button
                type="button"
                className="header-back-btn"
                onClick={goBack}
                aria-label="Go back"
                title="Go back"
              >
                <ArrowLeft size={16} strokeWidth={2} aria-hidden="true" />
                <span className="header-back-label">Back</span>
              </button>
            )}

            <div className="header-meta">
              <span className="header-breadcrumb">CampusDesk ERP / {pageTitle}</span>
              <h2>{pageTitle}</h2>
            </div>
          </div>

          <GlobalSearch />

          <div ref={headerControlsRef} className="header-controls">
            {/* Notifications Menu */}
            {canViewNotifications && (
              <div className="header-menu-anchor">
                <button
                  type="button"
                  className="header-icon-btn"
                  aria-label="Toggle notifications"
                  aria-expanded={showNotifications}
                  onClick={toggleNotifications}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                  {unreadNotifications.length > 0 && (
                    <span className="notif-count">{unreadNotifications.length}</span>
                  )}
                </button>

                {showNotifications && (
                  <div className="header-popover" role="region" aria-label="Notifications">
                    <div className="popover-header">
                      <span>Notifications</span>
                      <span className="erp-badge erp-badge-neutral">
                        {unreadNotifications.length}
                      </span>
                    </div>

                    {unreadNotifications.length === 0 ? (
                      <div className="popover-empty">
                        You&apos;re all caught up. No pending alerts.
                      </div>
                    ) : (
                      <ul className="popover-list">
                        {unreadNotifications.map((n) => (
                          <li key={n.id}>
                            <button
                              type="button"
                              className="notif-item-btn"
                              onClick={() => goToNotification(n)}
                            >
                              <span className="notif-item-top">
                                <span className={`notif-dot ${n.severity}`} />
                                <span>{n.title}</span>
                              </span>
                              {n.detail && <span className="notif-item-detail">{n.detail}</span>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="header-menu-anchor">
              <button
                type="button"
                className={`header-icon-btn settings-gear-btn ${showSettingsMenu ? "active" : ""}`}
                aria-label="Open settings menu"
                aria-expanded={showSettingsMenu}
                onClick={() => {
                  setShowNotifications(false);
                  setShowSettingsMenu((open) => !open);
                }}
              >
                <Settings size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>

              {showSettingsMenu && (
                <div className="header-popover settings-menu" role="menu" aria-label="User settings">
                  <div className="settings-profile-header">
                    <span className="settings-profile-avatar">{profileInitials}</span>
                    <div className="settings-profile-meta">
                      <strong>{user.fullName || "Authenticated User"}</strong>
                      <span>{profileSubtitle}</span>
                    </div>
                  </div>
                  <div className="settings-menu-divider" />
                  <SafeNavLink
                    className="settings-menu-item"
                    to="/settings/general"
                    state={isSettingsUtilityRoute(location.pathname) ? undefined : { returnTo: currentFullPath }}
                    role="menuitem"
                    onClick={() => setShowSettingsMenu(false)}
                  >
                    <Settings size={16} strokeWidth={1.8} aria-hidden="true" />
                    <span>Settings</span>
                  </SafeNavLink>
                  <SafeNavLink
                    className="settings-menu-item"
                    to="/change-password"
                    state={isSettingsUtilityRoute(location.pathname) ? undefined : { returnTo: currentFullPath }}
                    role="menuitem"
                    onClick={() => setShowSettingsMenu(false)}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
                    <span>Change Password</span>
                  </SafeNavLink>
                  <SafeNavLink
                    className="settings-menu-item"
                    to="/help-support"
                    state={isSettingsUtilityRoute(location.pathname) ? undefined : { returnTo: currentFullPath }}
                    role="menuitem"
                    onClick={() => setShowSettingsMenu(false)}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><path d="M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z" /><path d="M17 20c-1 1-2 2-5 2" /></svg>
                    <span>Help &amp; Support</span>
                  </SafeNavLink>
                  <SafeNavLink
                    className="settings-menu-item"
                    to="/about"
                    state={isSettingsUtilityRoute(location.pathname) ? undefined : { returnTo: currentFullPath }}
                    role="menuitem"
                    onClick={() => setShowSettingsMenu(false)}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><line x1="12" y1="11" x2="12" y2="16" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
                    <span>About CampusDesk</span>
                  </SafeNavLink>
                  <div className="settings-menu-divider" />
                  <button type="button" className="settings-menu-item settings-menu-signout" role="menuitem" onClick={handleLogout}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="portal-content">
          <Outlet context={{ preferences: settingsPreferences, onPreferencesChange: handlePreferencesChange }} />
        </main>
      </div>

      <ConfirmDialog
        open={showLogoutConfirm}
        title="Confirm Logout"
        description="Are you sure you want to log out?"
        confirmLabel="Yes, Logout"
        cancelLabel="Cancel"
        loadingText="Logging out..."
        danger
        busy={loggingOut}
        onConfirm={confirmLogout}
        onCancel={() => {
          if (!loggingOut) setShowLogoutConfirm(false);
        }}
      />

      <ConfirmDialog
        open={pendingBackConfirm}
        title="Discard unsaved changes?"
        description="You have unsaved changes on this page. Leaving now will discard them."
        confirmLabel="Discard & Go Back"
        cancelLabel="Stay"
        danger
        onConfirm={confirmDiscardAndGoBack}
        onCancel={cancelDiscardAndStay}
      />
    </div>
  );
};
