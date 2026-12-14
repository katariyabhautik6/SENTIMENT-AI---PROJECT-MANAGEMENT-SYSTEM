import type { ReactNode } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useAuth } from '@/context/AuthContext';
import { ALL_NAV_ITEMS } from '@/data/navigationData';
import { ActivityCenterPage } from '@/pages/activity/ActivityCenterPage';
import { AuditLogsPage } from '@/pages/admin/AuditLogsPage';
import { RolesPage } from '@/pages/admin/RolesPage';
import { ReportsAnalyticsPage } from '@/pages/analytics/ReportsAnalyticsPage';
// Temporarily commented out while Login screen is disabled for direct Dashboard preview:
// import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
// import { LoginPage } from '@/pages/auth/LoginPage';
// import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { CalendarPage } from '@/pages/calendar/CalendarPage';
import { ComingSoon } from '@/pages/ComingSoon';
import { Dashboard } from '@/pages/Dashboard';
import { DepartmentsPage } from '@/pages/departments/DepartmentsPage';
import { DiscussionsPage } from '@/pages/discussions/DiscussionsPage';
import { EmployeeProfilePage } from '@/pages/employees/EmployeeProfilePage';
import { EmployeesPage } from '@/pages/employees/EmployeesPage';
import { FilesPage } from '@/pages/files/FilesPage';
import { NotificationsPage } from '@/pages/notifications/NotificationsPage';
import { KanbanBoardPage } from '@/pages/projects/KanbanBoardPage';
import { ProjectDetailsPage } from '@/pages/projects/ProjectDetailsPage';
import { ProjectFormPage } from '@/pages/projects/ProjectFormPage';
import { ProjectsPage } from '@/pages/projects/ProjectsPage';
import { ProjectTemplatesPage } from '@/pages/projects/ProjectTemplatesPage';
import { DailyWorkReportsPage } from '@/pages/reports/DailyWorkReportsPage';
import { SettingsPage } from '@/pages/settings/SettingsPage';
import { TaskDetailsPage } from '@/pages/tasks/TaskDetailsPage';
import { TaskFormPage } from '@/pages/tasks/TaskFormPage';
import { TasksPage } from '@/pages/tasks/TasksPage';
import { TeamsPage } from '@/pages/teams/TeamsPage';
import { TimeTrackingPage } from '@/pages/time/TimeTrackingPage';
import { MyWorkspacePage } from '@/pages/workspace/MyWorkspacePage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          <span>Loading workspace...</span>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

function RequirePermission({
  permissions,
  children,
}: {
  permissions: string[];
  children: ReactNode;
}) {
  const { hasPermission } = useAuth();

  if (!hasPermission(...permissions)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="saas-card max-w-md p-8 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">Access Restricted</h2>
          <p className="text-xs text-slate-500">
            Your current role does not have permission to access this module.
          </p>
          <div className="pt-2">
            <Link to="/" className="saas-btn-primary text-xs">
              Return to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

const IMPLEMENTED_PATHS = new Set([
  '/',
  '/workspace',
  '/projects',
  '/my-projects',
  '/project-templates',
  '/tasks',
  '/my-tasks',
  '/kanban',
  '/calendar',
  '/time-tracking',
  '/daily-reports',
  '/discussions',
  '/files',
  '/notifications',
  '/activity',
  '/reports',
  '/settings',
  '/employees',
  '/teams',
  '/admin/departments',
  '/admin/roles',
  '/admin/settings',
  '/admin/audit-logs',
]);

export function AppRoutes() {
  const placeholderRoutes = ALL_NAV_ITEMS.filter((item) => !IMPLEMENTED_PATHS.has(item.path));

  return (
    <Routes>
      {/* Temporarily commented out Public Authentication Routes
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
      */}

      <Route
        element={
          <RequireAuth>
            <MainLayout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<Dashboard />} />

        {/* Phase 3 Project Management Routes */}
        <Route path="/projects" element={<ProjectsPage scope="all" />} />
        <Route path="/my-projects" element={<ProjectsPage scope="my" />} />
        <Route
          path="/projects/new"
          element={
            <RequirePermission permissions={['projects:manage']}>
              <ProjectFormPage />
            </RequirePermission>
          }
        />
        <Route path="/projects/:id" element={<ProjectDetailsPage />} />
        <Route
          path="/projects/:id/edit"
          element={
            <RequirePermission permissions={['projects:manage']}>
              <ProjectFormPage />
            </RequirePermission>
          }
        />
        <Route path="/projects/:id/members" element={<ProjectDetailsPage defaultTab="team" />} />
        <Route path="/projects/:id/activity" element={<ProjectDetailsPage defaultTab="activity" />} />
        <Route path="/project-templates" element={<ProjectTemplatesPage />} />
        <Route path="/kanban" element={<KanbanBoardPage />} />

        {/* Phase 4 Task Management & Productivity Routes */}
        <Route path="/tasks" element={<TasksPage scope="all" />} />
        <Route path="/my-tasks" element={<TasksPage scope="my" />} />
        <Route path="/tasks/new" element={<TaskFormPage />} />
        <Route path="/tasks/:id" element={<TaskDetailsPage />} />
        <Route path="/tasks/:id/edit" element={<TaskFormPage />} />
        <Route path="/tasks/:id/activity" element={<TaskDetailsPage />} />
        <Route path="/daily-reports" element={<DailyWorkReportsPage />} />
        <Route path="/time-tracking" element={<TimeTrackingPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />

        {/* Phase 5 Communication, Files, Analytics, Activity & Settings Routes */}
        <Route path="/workspace" element={<MyWorkspacePage />} />
        <Route path="/discussions" element={<DiscussionsPage />} />
        <Route path="/files" element={<FilesPage />} />
        <Route path="/activity" element={<ActivityCenterPage />} />
        <Route path="/reports" element={<ReportsAnalyticsPage />} />
        <Route path="/settings" element={<SettingsPage defaultTab="user" />} />
        <Route
          path="/admin/settings"
          element={
            <RequirePermission permissions={['settings:manage']}>
              <SettingsPage defaultTab="admin" />
            </RequirePermission>
          }
        />

        {/* Phase 2 Employee & Organization Routes */}
        <Route
          path="/employees"
          element={
            <RequirePermission permissions={['users:read', 'users:manage']}>
              <EmployeesPage />
            </RequirePermission>
          }
        />
        <Route path="/employees/:id" element={<EmployeeProfilePage />} />

        <Route
          path="/teams"
          element={
            <RequirePermission permissions={['teams:read', 'teams:manage']}>
              <TeamsPage />
            </RequirePermission>
          }
        />

        <Route
          path="/admin/departments"
          element={
            <RequirePermission permissions={['departments:read', 'departments:manage']}>
              <DepartmentsPage />
            </RequirePermission>
          }
        />

        <Route
          path="/admin/roles"
          element={
            <RequirePermission permissions={['roles:read', 'roles:manage']}>
              <RolesPage />
            </RequirePermission>
          }
        />

        <Route
          path="/admin/audit-logs"
          element={
            <RequirePermission permissions={['audit:read']}>
              <AuditLogsPage />
            </RequirePermission>
          }
        />

        {placeholderRoutes.map((item) => (
          <Route key={item.id} path={item.path} element={<ComingSoon navItem={item} />} />
        ))}

        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
