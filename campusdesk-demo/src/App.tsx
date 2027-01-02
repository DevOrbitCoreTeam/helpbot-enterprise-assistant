import { NavigationProvider } from "./context/NavigationContext";
import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ApolloProvider } from "@apollo/client";
import { apolloClient } from "./graphql/client";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { Layout } from "./components/Layout";
import { AppShellSkeleton, LoginSkeleton } from "./components/Skeletons";
import { AccessControlPage } from "./pages/AccessControlPage";
import { ManageFileSizesPanel } from "./components/ManageFileSizesPanel";
import { AccessDeniedPage } from "./pages/AccessDeniedPage";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ProfilePage } from "./pages/ProfilePage";
import { ProfileEditPage } from "./pages/ProfileEditPage";
import { UsersPage } from "./pages/UsersPage";
import { UserFormPage } from "./pages/UserFormPage";
import { ProfileApprovalsPage } from "./pages/ProfileApprovalsPage";
import { CoursesPage } from "./pages/CoursesPage";
import { CourseFormPage } from "./pages/CourseFormPage";
import { CourseDetailPage } from "./pages/CourseDetailPage";
import { LibraryPage } from "./pages/LibraryPage";
import { LibraryFormPage } from "./pages/LibraryFormPage";
import { NoticeBoardPage } from "./pages/NoticeBoardPage";
import { NoticeFormPage } from "./pages/NoticeFormPage";
import { FeesPage } from "./pages/FeesPage";
import { FeeFormPage } from "./pages/FeeFormPage";
import { DemoPaymentPage } from "./pages/DemoPaymentPage";
import { ExamsPage } from "./pages/ExamsPage";
import { ExamFormPage } from "./pages/ExamFormPage";
import { ExamAttemptPage } from "./pages/ExamAttemptPage";
import { ExamEvaluatePage } from "./pages/ExamEvaluatePage";
import { SettingsPage } from "./pages/SettingsPage";
import { ChangePasswordPage } from "./pages/ChangePasswordPage";
import { HelpSupportPage } from "./pages/HelpSupportPage";
import { AboutPage } from "./pages/AboutPage";
import { isSuperAdminSubject, userHasPermission } from "./utils/permissions";

const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return <AppShellSkeleton />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

export const RequirePermission: React.FC<{
  permission: string;
  superAdminOnly?: boolean;
  children: React.ReactNode;
}> = ({ permission, superAdminOnly = false, children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return <AppShellSkeleton />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  const isSuperAdmin = isSuperAdminSubject(user);
  if (superAdminOnly && !isSuperAdmin) {
    return <AccessDeniedPage requiredPermission={permission} />;
  }
  if (!isSuperAdmin && !userHasPermission(user, permission)) {
    return <AccessDeniedPage requiredPermission={permission} />;
  }
  return <>{children}</>;
};

const RequireAssignmentRole: React.FC<{
  roles: readonly string[];
  children: React.ReactNode;
}> = ({ roles, children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return <AppShellSkeleton />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (!roles.includes(user.role)) {
    return <AccessDeniedPage requiredPermission="assignments.view" />;
  }
  return <>{children}</>;
};

const AssignmentDashboard = React.lazy(() =>
  import("./components/AssignmentDashboard").then(({ AssignmentDashboard: Dashboard }) => ({
    default: Dashboard,
  }))
);

const AssignmentWorkspace = React.lazy(() =>
  import("./pages/AssignmentWorkspacePage").then(({ AssignmentWorkspacePage }) => ({
    default: AssignmentWorkspacePage,
  }))
);

const AssignmentRoutePlaceholder: React.FC<{ title: string }> = ({ title }) => {
  if (title === "Assignments") {
    return (
      <React.Suspense fallback={<p role="status">Loading assignment dashboard…</p>}>
        <AssignmentDashboard />
      </React.Suspense>
    );
  }
  if (title !== "AI Reports" && title !== "Escalations") {
    return (
      <React.Suspense fallback={<p role="status">Loading assignment workspace…</p>}>
        <AssignmentWorkspace title={title} />
      </React.Suspense>
    );
  }
  return (
    <div>
      <h1>{title}</h1>
      <p>This assignment page will be implemented in a later checkpoint.</p>
    </div>
  );
};

const ASSIGNMENT_ROUTES = [
  { path: "/assignments", title: "Assignments", roles: ["hod", "professor", "student"] },
  { path: "/assignments/create", title: "Create Assignment", roles: ["professor"] },
  { path: "/assignments/submissions", title: "Submissions", roles: ["hod", "professor"] },
  { path: "/assignments/reports", title: "AI Reports", roles: ["hod"] },
  { path: "/assignments/escalations", title: "Escalations", roles: ["hod"] },
  { path: "/assignments/ai-eval", title: "AI Evaluation", roles: ["professor"] },
  { path: "/assignments/grading", title: "Grading", roles: ["professor"] },
  { path: "/assignments/my-submissions", title: "My Submissions", roles: ["student"] },
  { path: "/assignments/grades", title: "Marks & Feedback", roles: ["student"] },
] as const;

const PublicOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return <LoginSkeleton />;
  }
  if (user) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

export const AppRoutes: React.FC = () => (
  <NavigationProvider>
  <Routes>
    <Route
      path="/login"
      element={
        <PublicOnly>
          <LoginPage />
        </PublicOnly>
      }
    />
    <Route
      element={
        <RequireAuth>
          <Layout />
        </RequireAuth>
      }
    >
      <Route path="/settings" element={<Navigate to="/settings/general" replace />} />
      <Route path="/settings/:section" element={<SettingsPage />} />
      <Route path="/change-password" element={<ChangePasswordPage />} />
      <Route path="/help-support" element={<HelpSupportPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route
        path="/dashboard"
        element={
          <RequirePermission permission="dashboard.view">
            <DashboardPage />
          </RequirePermission>
        }
      />
      <Route
        path="/profile"
        element={
          <RequirePermission permission="profile.view">
            <ProfilePage />
          </RequirePermission>
        }
      />
      <Route
        path="/profile/edit"
        element={
          <RequirePermission permission="profile.edit">
            <ProfileEditPage />
          </RequirePermission>
        }
      />

      <Route
        path="/access-control"
        element={
          <RequirePermission permission="access_control.manage" superAdminOnly>
            <AccessControlPage />
          </RequirePermission>
        }
      />
      <Route
        path="/access-control/file-sizes"
        element={
          <RequirePermission permission="access_control.manage" superAdminOnly>
            <ManageFileSizesPanel />
          </RequirePermission>
        }
      />

      <Route
        path="/users"
        element={
          <RequirePermission permission="users.view">
            <UsersPage />
          </RequirePermission>
        }
      />
      <Route
        path="/users/new"
        element={
          <RequirePermission permission="users.create">
            <UserFormPage />
          </RequirePermission>
        }
      />
      <Route
        path="/users/:id/edit"
        element={
          <RequirePermission permission="users.edit">
            <UserFormPage />
          </RequirePermission>
        }
      />
      <Route
        path="/approvals"
        element={
          <RequirePermission permission="approvals.view">
            <ProfileApprovalsPage />
          </RequirePermission>
        }
      />

      <Route
        path="/courses"
        element={
          <RequirePermission permission="courses.view">
            <CoursesPage />
          </RequirePermission>
        }
      />
      <Route
        path="/courses/new"
        element={
          <RequirePermission permission="courses.create">
            <CourseFormPage />
          </RequirePermission>
        }
      />
      <Route
        path="/courses/:id/edit"
        element={
          <RequirePermission permission="courses.edit">
            <CourseFormPage />
          </RequirePermission>
        }
      />
      <Route
        path="/courses/:id"
        element={
          <RequirePermission permission="courses.view">
            <CourseDetailPage />
          </RequirePermission>
        }
      />

      <Route
        path="/notices"
        element={
          <RequirePermission permission="notices.view">
            <NoticeBoardPage />
          </RequirePermission>
        }
      />
      <Route
        path="/notices/new"
        element={
          <RequirePermission permission="notices.create">
            <NoticeFormPage />
          </RequirePermission>
        }
      />
      <Route
        path="/notices/:id/edit"
        element={
          <RequirePermission permission="notices.edit">
            <NoticeFormPage />
          </RequirePermission>
        }
      />

      <Route
        path="/library"
        element={
          <RequirePermission permission="library.view">
            <LibraryPage />
          </RequirePermission>
        }
      />
      <Route
        path="/library/upload"
        element={
          <RequirePermission permission="library.upload">
            <LibraryFormPage />
          </RequirePermission>
        }
      />
      <Route
        path="/library/:id/edit"
        element={
          <RequirePermission permission="library.edit">
            <LibraryFormPage />
          </RequirePermission>
        }
      />

      <Route
        path="/fees"
        element={
          <RequirePermission permission="fees.view">
            <FeesPage />
          </RequirePermission>
        }
      />
      <Route
        path="/fees/new"
        element={
          <RequirePermission permission="fees.create">
            <FeeFormPage />
          </RequirePermission>
        }
      />
      <Route
        path="/fees/:id/edit"
        element={
          <RequirePermission permission="fees.edit">
            <FeeFormPage />
          </RequirePermission>
        }
      />
      <Route
        path="/fees/:id/pay"
        element={
          <RequirePermission permission="fees.process_payment">
            <DemoPaymentPage />
          </RequirePermission>
        }
      />

      <Route
        path="/exams"
        element={
          <RequirePermission permission="exams.view">
            <ExamsPage />
          </RequirePermission>
        }
      />
      <Route
        path="/exams/new"
        element={
          <RequirePermission permission="exams.create">
            <ExamFormPage />
          </RequirePermission>
        }
      />
      <Route
        path="/exams/:id/edit"
        element={
          <RequirePermission permission="exams.edit">
            <ExamFormPage />
          </RequirePermission>
        }
      />
      <Route
        path="/exams/:id/attempt"
        element={
          <RequirePermission permission="exams.attempt">
            <ExamAttemptPage />
          </RequirePermission>
        }
      />
      <Route
        path="/exams/:id/evaluate"
        element={
          <RequirePermission permission="exams.evaluate">
            <ExamEvaluatePage />
          </RequirePermission>
        }
      />
      {ASSIGNMENT_ROUTES.map((route) => (
        <Route
          key={route.path}
          path={route.path}
          element={
            <RequireAssignmentRole roles={route.roles}>
              <AssignmentRoutePlaceholder title={route.title} />
            </RequireAssignmentRole>
          }
        />
      ))}
    </Route>
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes>
  </NavigationProvider>
);

export const App: React.FC = () => (
  <ApolloProvider client={apolloClient}>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </ApolloProvider>
);

export default App;
