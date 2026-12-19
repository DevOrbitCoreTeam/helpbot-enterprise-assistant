import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@apollo/client";
import { useAuth } from "../context/AuthContext";
import { NOTIFICATIONS_QUERY } from "../graphql/operations";
import {
  NotificationItem,
  loadReadNotificationIds,
  markNotificationRead,
} from "../services/notificationState";

interface NavItem {
  path: string;
  moduleId: string;
  pageTitle: string;
  navSubtitle: string;
  roles: Array<"hod" | "professor" | "student">;
}

const NAV_ITEMS: NavItem[] = [
  {
    path: "/dashboard",
    moduleId: "dashboard",
    pageTitle: "Dashboard",
    navSubtitle: "Overview & Activity",
    roles: ["hod", "professor", "student"],
  },
  {
    path: "/profile",
    moduleId: "profile",
    pageTitle: "My Profile",
    navSubtitle: "Identity & Verification",
    roles: ["hod", "professor", "student"],
  },
  {
    path: "/users",
    moduleId: "user-management",
    pageTitle: "User Management",
    navSubtitle: "Students & Faculty",
    roles: ["hod"],
  },
  {
    path: "/approvals",
    moduleId: "profile-approvals",
    pageTitle: "Profile Approvals",
    navSubtitle: "Review & Lock Control",
    roles: ["hod"],
  },
  {
    path: "/courses",
    moduleId: "courses",
    pageTitle: "Courses",
    navSubtitle: "Catalog & Activities",
    roles: ["hod", "professor", "student"],
  },
  {
    path: "/library",
    moduleId: "library",
    pageTitle: "Academic Library",
    navSubtitle: "PDF Books & Guides",
    roles: ["hod", "professor", "student"],
  },
  {
    path: "/fees",
    moduleId: "fees",
    pageTitle: "Fee Information",
    navSubtitle: "Billing & Demo Pay",
    roles: ["hod", "professor", "student"],
  },
  {
    path: "/exams",
    moduleId: "exams",
    pageTitle: "Online Exams",
    navSubtitle: "Assessments & Results",
    roles: ["hod", "professor", "student"],
  },
];

function resolvePageTitle(pathname: string): string {
  if (pathname === "/dashboard") return "Dashboard";
  if (pathname === "/profile/edit") return "Edit Profile";
  if (pathname === "/profile") return "My Profile";
  if (pathname === "/users/new") return "Create User Account";
  if (/^\/users\/[^/]+\/edit$/.test(pathname)) return "Edit User Account";
  if (pathname === "/users") return "User Management";
  if (pathname === "/approvals") return "Profile Approvals";
  if (pathname === "/courses/new") return "Create Course";
  if (/^\/courses\/[^/]+\/edit$/.test(pathname)) return "Edit Course";
  if (/^\/courses\/[^/]+$/.test(pathname)) return "Course Workspace";
  if (pathname === "/courses") return "Courses";
  if (pathname === "/library/upload") return "Upload Library PDF";
  if (/^\/library\/[^/]+\/edit$/.test(pathname)) return "Edit Library Material";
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

export const Layout: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadNotificationIds(user?.id));
  const headerControlsRef = useRef<HTMLDivElement | null>(null);

  const { data: notifData, refetch: refetchNotifications } = useQuery<{
    notifications: NotificationItem[];
  }>(NOTIFICATIONS_QUERY, { skip: !user });

  useEffect(() => {
    setReadIds(loadReadNotificationIds(user?.id));
  }, [user?.id]);

  useEffect(() => {
    setShowNotifications(false);
    setShowProfileMenu(false);
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (!headerControlsRef.current) return;
      if (!headerControlsRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
        setShowProfileMenu(false);
      }
    };
    const handleGlobalKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowNotifications(false);
        setShowProfileMenu(false);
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

  if (!user) return null;

  const roleLabel =
    user.role === "hod" ? "HOD" : user.role === "professor" ? "Professor" : "Student";

  const userInitials = (() => {
    const name = (user.fullName || user.username || "U").trim();
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  })();

  const visibleNavItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const notifications = notifData?.notifications ?? [];
  const unreadNotifications = notifications.filter((n) => !readIds.has(n.id));

  const toggleNotifications = () => {
    const next = !showNotifications;
    setShowNotifications(next);
    setShowProfileMenu(false);
    if (next) {
      refetchNotifications().catch(() => {});
    }
  };

  const toggleProfileMenu = () => {
    setShowProfileMenu((prev) => !prev);
    setShowNotifications(false);
  };

  const goToNotification = (notification: NotificationItem) => {
    setReadIds(markNotificationRead(user.id, readIds, notification.id));
    setShowNotifications(false);
    if (notification.route) {
      navigate(notification.route);
    }
  };

  const handleLogout = async () => {
    setShowProfileMenu(false);
    setShowNotifications(false);
    setMobileNavOpen(false);
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="portal-shell">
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
                <NavLink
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
                </NavLink>
              </li>
            ))}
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

            <div className="header-meta">
              <span className="header-breadcrumb">CampusDesk ERP / {pageTitle}</span>
              <h2>{pageTitle}</h2>
            </div>
          </div>

          <div ref={headerControlsRef} className="header-controls">
            {/* Notifications Menu */}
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

            {/* User Profile & Sign Out Menu */}
            <div className="header-menu-anchor">
              <button
                type="button"
                className="user-menu-btn"
                aria-label="Account menu"
                aria-expanded={showProfileMenu}
                onClick={toggleProfileMenu}
              >
                <span className="user-avatar" aria-hidden="true">
                  {userInitials}
                </span>
                <span className="user-menu-meta">
                  <span className="user-menu-name">{user.fullName || "Account"}</span>
                  <span className="user-menu-role">{roleLabel}</span>
                </span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {showProfileMenu && (
                <div className="header-popover compact" role="menu" aria-label="Account actions">
                  <div className="popover-header">
                    <span>{user.username || "Account"}</span>
                    <span className="erp-badge erp-badge-info">{roleLabel}</span>
                  </div>

                  <div className="popover-list">
                    <Link
                      className="popover-action-btn"
                      to="/profile"
                      role="menuitem"
                      onClick={() => setShowProfileMenu(false)}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                        <circle cx="12" cy="7" r="4" />
                      </svg>
                      <span>My Profile</span>
                    </Link>

                    <button
                      type="button"
                      className="popover-action-btn danger"
                      role="menuitem"
                      onClick={handleLogout}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                        <polyline points="16 17 21 12 16 7" />
                        <line x1="21" y1="12" x2="9" y2="12" />
                      </svg>
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="portal-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
