export const SYSTEM_ROLE_NAMES = [
  'ADMIN',
  'PROJECT MANAGER',
  'TEAM LEAD',
  'EMPLOYEE',
  'INTERN',
] as const;

export type SystemRoleName = (typeof SYSTEM_ROLE_NAMES)[number];

export const ALL_PERMISSIONS = [
  'users:read',
  'users:manage',
  'roles:read',
  'roles:manage',
  'departments:read',
  'departments:manage',
  'teams:read',
  'teams:manage',
  'projects:read_all',
  'projects:read_assigned',
  'projects:manage',
  'tasks:read_all',
  'tasks:read_assigned',
  'tasks:manage',
  'tasks:update_assigned',
  'reports:read',
  'reports:review',
  'reports:submit',
  'discussions:participate',
  'settings:manage',
  'audit:read',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export interface RoleSeedDefinition {
  name: SystemRoleName;
  description: string;
  permissions: Permission[];
}

export const ROLE_DEFINITIONS: RoleSeedDefinition[] = [
  {
    name: 'ADMIN',
    description:
      'Full platform administrator with access to employee accounts, roles, departments, teams, settings, audit logs, and all company projects.',
    permissions: [...ALL_PERMISSIONS],
  },
  {
    name: 'PROJECT MANAGER',
    description:
      'Creates and manages authorized projects, assigns team members, oversees project tasks, and monitors delivery reports.',
    permissions: [
      'users:read',
      'roles:read',
      'departments:read',
      'teams:read',
      'teams:manage',
      'projects:read_assigned',
      'projects:manage',
      'tasks:read_all',
      'tasks:manage',
      'reports:read',
      'reports:review',
      'discussions:participate',
    ],
  },
  {
    name: 'TEAM LEAD',
    description:
      'Accesses assigned teams and authorized projects, assigns and monitors team tasks, reviews daily work reports, and tracks workload.',
    permissions: [
      'users:read',
      'departments:read',
      'teams:read',
      'projects:read_assigned',
      'tasks:read_assigned',
      'tasks:manage',
      'tasks:update_assigned',
      'reports:read',
      'reports:review',
      'reports:submit',
      'discussions:participate',
    ],
  },
  {
    name: 'EMPLOYEE',
    description:
      'Views assigned projects, updates assigned tasks, submits daily work reports, and participates in authorized discussions.',
    permissions: [
      'users:read',
      'departments:read',
      'teams:read',
      'projects:read_assigned',
      'tasks:read_assigned',
      'tasks:update_assigned',
      'reports:submit',
      'discussions:participate',
    ],
  },
  {
    name: 'INTERN',
    description:
      'Restricted access to assigned projects and tasks only, permitted task updates, daily work reports, and authorized discussions.',
    permissions: [
      'projects:read_assigned',
      'tasks:read_assigned',
      'tasks:update_assigned',
      'reports:submit',
      'discussions:participate',
    ],
  },
];
