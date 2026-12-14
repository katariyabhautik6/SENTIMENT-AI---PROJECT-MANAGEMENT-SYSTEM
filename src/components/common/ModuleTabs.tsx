import { NavLink } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';

export interface ModuleTabItem {
  label: string;
  to: string;
  end?: boolean;
  requiredPermissions?: string[];
}

export const PROJECTS_MODULE_TABS: ModuleTabItem[] = [
  { label: 'All Projects', to: '/projects', end: true },
  { label: 'My Projects', to: '/my-projects' },
  { label: 'Templates', to: '/project-templates' },
  { label: 'Files', to: '/files' },
];

export const TASKS_MODULE_TABS: ModuleTabItem[] = [
  { label: 'All Tasks', to: '/tasks', end: true },
  { label: 'My Tasks', to: '/my-tasks' },
  { label: 'Kanban Board', to: '/kanban' },
  { label: 'Calendar', to: '/calendar' },
  { label: 'Time Tracking', to: '/time-tracking' },
];

export const TEAM_MODULE_TABS: ModuleTabItem[] = [
  { label: 'Employees', to: '/employees', requiredPermissions: ['users:read', 'users:manage'] },
  { label: 'Teams', to: '/teams', requiredPermissions: ['teams:read', 'teams:manage'] },
  {
    label: 'Departments',
    to: '/admin/departments',
    requiredPermissions: ['departments:read', 'departments:manage'],
  },
  {
    label: 'Roles & Permissions',
    to: '/admin/roles',
    requiredPermissions: ['roles:read', 'roles:manage'],
  },
];

export const NOTIFICATIONS_MODULE_TABS: ModuleTabItem[] = [
  { label: 'Notifications', to: '/notifications', end: true },
  { label: 'Activity Center', to: '/activity' },
];

export function ModuleTabs({ tabs }: { tabs: ModuleTabItem[] }) {
  const { hasPermission } = useAuth();
  const visibleTabs = tabs.filter(
    (t) => !t.requiredPermissions || hasPermission(...t.requiredPermissions)
  );

  if (visibleTabs.length <= 1) return null;

  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200/80">
      {visibleTabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) =>
            `shrink-0 rounded-[10px] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50 hover:text-slate-900'
            }`
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </div>
  );
}
