import {
  Activity,
  BarChart3,
  Bell,
  FileText,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
  section: 'workspace' | 'administration';
  phaseLabel?: string;
  description?: string;
  requiredPermissions?: string[];
}

export const WORKSPACE_NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/',
    icon: LayoutDashboard,
    section: 'workspace',
    description: 'Overview of SENTIMENT AI projects, tasks, and delivery status.',
  },
  {
    id: 'projects',
    label: 'Projects',
    path: '/projects',
    icon: FolderKanban,
    section: 'workspace',
    description: 'All Projects, My Projects, Templates, and Files.',
  },
  {
    id: 'all-tasks',
    label: 'Tasks',
    path: '/tasks',
    icon: ListChecks,
    section: 'workspace',
    description: 'All Tasks, My Tasks, Kanban Board, Calendar, and Time Tracking.',
  },
  {
    id: 'employees',
    label: 'Employees & Teams',
    path: '/employees',
    icon: Users,
    section: 'workspace',
    requiredPermissions: ['users:read', 'users:manage', 'teams:read', 'teams:manage'],
    description: 'Leadership, Employees, Teams, Departments, and Roles.',
  },
  {
    id: 'daily-work-reports',
    label: 'Daily Reports',
    path: '/daily-reports',
    icon: FileText,
    section: 'workspace',
    description: 'Daily work logs, blockers, and team lead reviews.',
  },
  {
    id: 'discussions',
    label: 'Discussions',
    path: '/discussions',
    icon: MessageSquare,
    section: 'workspace',
    description: 'Company announcements and project discussions.',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    path: '/notifications',
    icon: Bell,
    section: 'workspace',
    description: 'Alerts and live workspace activity center.',
  },
  {
    id: 'reports-analytics',
    label: 'Reports',
    path: '/reports',
    icon: BarChart3,
    section: 'workspace',
    description: 'Analytics charts, velocity metrics, and CSV/PDF exports.',
  },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    section: 'administration',
    description: 'Personal preferences and Admin workspace configuration.',
  },
  {
    id: 'audit-logs',
    label: 'Audit Logs',
    path: '/admin/audit-logs',
    icon: Activity,
    section: 'administration',
    requiredPermissions: ['audit:read'],
    description: 'System security and administrative audit logs.',
  },
];

export const ALL_NAV_ITEMS: NavItem[] = [...WORKSPACE_NAV_ITEMS, ...ADMIN_NAV_ITEMS];
