import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQuery } from "@apollo/client";
import {
  Bell,
  BookOpen,
  CheckSquare,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { NOTIFICATIONS_QUERY } from "../graphql/operations";
import {
  NotificationItem,
  countUnreadNotifications,
  loadReadNotificationIds,
  markAllNotificationsRead,
  markNotificationRead,
} from "../services/notificationState";

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  roles: Array<"hod" | "professor" | "student">;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: "/dashboard",
    label: "Dashboard",
    icon: <LayoutDashboard size={17} />,
    roles: ["hod", "professor", "student"],
  },
  {
    to: "/profile",
    label: "My Profile",
    icon: <UserCircle size={17} />,
    roles: ["hod", "professor", "student"],
  },
  {
    to: "/users",
    label: "User Management",
    icon: <Users size={17} />,
    roles: ["hod"],
  },
  {
    to: "/approvals",
    label: "Profile Approvals",
    icon: <CheckSquare size={17} />,
    roles: ["hod"],
  },
  {
    to: "/courses",
    label: "Courses",
    icon: <GraduationCap size={17} />,
    roles: ["hod", "professor", "student"],
  },
  {
    to: "/library",
    label: "Digital Library",
    icon: <BookOpen size={17} />,
    roles: ["hod", "professor", "student"],
  },
  {
    to: "/fees",
    label: "Fees & Payments",
    icon: <CreditCard size={17} />,
    roles: ["hod", "student"],
  },
  {
    to: "/exams",
    label: "Examinations",
    icon: <ClipboardCheck size={17} />,
    roles: ["hod", "professor", "student"],
  },
];

export const Layout: React.FC = () => {
  const { user, logout, helpbotStatus, helpbotMessage } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(() =>
    loadReadNotificationIds(user?.id)
  );

  const { data: notifData } = useQuery<{ notifications: NotificationItem[] }>(
    NOTIFICATIONS_QUERY,
    { skip: !user }
  );

  useEffect(() => {
    setReadIds(loadReadNotificationIds(user?.id));
  }, [user?.id]);

  if (!user) return null;

  const notifications = notifData?.notifications ?? [];
  const unreadCount = countUnreadNotifications(notifications, readIds);
  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  const roleBadge =
    user.role === "hod"
      ? "HOD / Admin"
      : user.role === "professor"
        ? "Faculty"
        : "Student";

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="cd-shell">
      <aside className={`cd-sidebar ${sidebarOpen ? "is-open" : ""}`}>
        <div className="cd-sidebar-brand">
          <div className="cd-brand-mark" aria-hidden="true">
            CD
          </div>
          <div>
            <div className="cd-brand-title">CampusDesk</div>
            <div className="cd-brand-sub">Academic ERP</div>
          </div>
          <button
            type="button"
            className="cd-mobile-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="cd-nav" aria-label="Primary navigation">
          {visibleNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `cd-nav-link ${isActive ? "is-active" : ""}`
              }
              onClick={() => setSidebarOpen(false)}
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="cd-sidebar-footer">
          <div className="cd-user-card">
            <div className="cd-user-name">{user.fullName}</div>
            <div className="cd-user-meta">
              {roleBadge} · {user.departmentCode || "ERP"}
            </div>
          </div>
          <button
            type="button"
            className="cd-logout-btn"
            onClick={handleLogout}
          >
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="cd-main-area">
        <header className="cd-topbar">
          <div className="cd-topbar-left">
            <button
              type="button"
              className="cd-mobile-menu-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              <Menu size={18} />
            </button>
            <span className="cd-topbar-role">{roleBadge} Portal</span>
          </div>

          <div className="cd-topbar-right">
            <div style={{ position: "relative" }}>
              <button
                type="button"
                className="cd-icon-btn"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                aria-expanded={notifOpen}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span className="cd-notif-badge">{unreadCount}</span>
                )}
              </button>

              {notifOpen && (
                <div className="cd-notif-popover" role="region" aria-label="Notifications">
                  <div className="cd-notif-header">
                    <strong>Notifications ({unreadCount} unread)</strong>
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        className="cd-link-btn"
                        onClick={() =>
                          setReadIds(markAllNotificationsRead(user.id, notifications))
                        }
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <p style={{ padding: "0.75rem", margin: 0, fontSize: "0.85rem" }}>
                      You are all caught up.
                    </p>
                  ) : (
                    <ul className="cd-notif-list">
                      {notifications.map((n) => {
                        const isRead = readIds.has(n.id);
                        return (
                          <li
                            key={n.id}
                            className={`cd-notif-item ${isRead ? "is-read" : ""}`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setReadIds(markNotificationRead(user.id, readIds, n.id));
                                setNotifOpen(false);
                                navigate(n.route);
                              }}
                            >
                              <div className="cd-notif-title">{n.title}</div>
                              <div className="cd-notif-detail">{n.detail}</div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {helpbotStatus === "offline" && helpbotMessage && (
          <div className="cd-helpbot-offline-banner" role="status">
            <span>{helpbotMessage}</span>
          </div>
        )}

        <main className="cd-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
