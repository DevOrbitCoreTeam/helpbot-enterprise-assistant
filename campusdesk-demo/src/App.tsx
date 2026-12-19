import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ApolloProvider } from "@apollo/client";
import { apolloClient } from "./graphql/client";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { Layout } from "./components/Layout";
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
import { FeesPage } from "./pages/FeesPage";
import { FeeFormPage } from "./pages/FeeFormPage";
import { DemoPaymentPage } from "./pages/DemoPaymentPage";
import { ExamsPage } from "./pages/ExamsPage";
import { ExamFormPage } from "./pages/ExamFormPage";
import { ExamAttemptPage } from "./pages/ExamAttemptPage";
import { ExamEvaluatePage } from "./pages/ExamEvaluatePage";

const RequireAuth: React.FC<{
  roles?: Array<"hod" | "professor" | "student">;
  children: React.ReactNode;
}> = ({ roles, children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="loading-state" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <span>Loading CampusDesk...</span>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

const PublicOnly: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="loading-state" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <span>Loading CampusDesk...</span>
      </div>
    );
  }
  if (user) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

const AppRoutes: React.FC = () => (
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
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route
        path="/profile/edit"
        element={
          <RequireAuth roles={["professor", "student"]}>
            <ProfileEditPage />
          </RequireAuth>
        }
      />

      <Route
        path="/users"
        element={
          <RequireAuth roles={["hod"]}>
            <UsersPage />
          </RequireAuth>
        }
      />
      <Route
        path="/users/new"
        element={
          <RequireAuth roles={["hod"]}>
            <UserFormPage />
          </RequireAuth>
        }
      />
      <Route
        path="/users/:id/edit"
        element={
          <RequireAuth roles={["hod"]}>
            <UserFormPage />
          </RequireAuth>
        }
      />
      <Route
        path="/approvals"
        element={
          <RequireAuth roles={["hod"]}>
            <ProfileApprovalsPage />
          </RequireAuth>
        }
      />

      <Route path="/courses" element={<CoursesPage />} />
      <Route
        path="/courses/new"
        element={
          <RequireAuth roles={["hod", "professor"]}>
            <CourseFormPage />
          </RequireAuth>
        }
      />
      <Route
        path="/courses/:id/edit"
        element={
          <RequireAuth roles={["hod", "professor"]}>
            <CourseFormPage />
          </RequireAuth>
        }
      />
      <Route path="/courses/:id" element={<CourseDetailPage />} />

      <Route path="/library" element={<LibraryPage />} />
      <Route
        path="/library/upload"
        element={
          <RequireAuth roles={["hod", "professor"]}>
            <LibraryFormPage />
          </RequireAuth>
        }
      />
      <Route
        path="/library/:id/edit"
        element={
          <RequireAuth roles={["hod", "professor"]}>
            <LibraryFormPage />
          </RequireAuth>
        }
      />

      <Route
        path="/fees"
        element={
          <RequireAuth roles={["hod", "professor", "student"]}>
            <FeesPage />
          </RequireAuth>
        }
      />
      <Route
        path="/fees/new"
        element={
          <RequireAuth roles={["hod", "professor"]}>
            <FeeFormPage />
          </RequireAuth>
        }
      />
      <Route
        path="/fees/:id/edit"
        element={
          <RequireAuth roles={["hod", "professor"]}>
            <FeeFormPage />
          </RequireAuth>
        }
      />
      <Route
        path="/fees/:id/pay"
        element={
          <RequireAuth roles={["student"]}>
            <DemoPaymentPage />
          </RequireAuth>
        }
      />

      <Route path="/exams" element={<ExamsPage />} />
      <Route
        path="/exams/new"
        element={
          <RequireAuth roles={["hod", "professor"]}>
            <ExamFormPage />
          </RequireAuth>
        }
      />
      <Route
        path="/exams/:id/edit"
        element={
          <RequireAuth roles={["hod", "professor"]}>
            <ExamFormPage />
          </RequireAuth>
        }
      />
      <Route
        path="/exams/:id/attempt"
        element={
          <RequireAuth roles={["student"]}>
            <ExamAttemptPage />
          </RequireAuth>
        }
      />
      <Route
        path="/exams/:id/evaluate"
        element={
          <RequireAuth roles={["hod", "professor"]}>
            <ExamEvaluatePage />
          </RequireAuth>
        }
      />
    </Route>
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes>
);

export const App: React.FC = () => (
  <ApolloProvider client={apolloClient}>
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  </ApolloProvider>
);

export default App;
