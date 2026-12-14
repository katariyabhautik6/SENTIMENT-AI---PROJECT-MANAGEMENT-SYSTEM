export type ProjectType =
  | 'Website Development'
  | 'Web Application'
  | 'AI/ML'
  | 'Mobile Application'
  | 'QA & Testing'
  | 'Custom Software';

export type ProjectStatus =
  | 'Active'
  | 'In Review'
  | 'Completed'
  | 'On Hold'
  | 'Planned';

export type ProjectPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export interface ProjectMember {
  id: string;
  name: string;
  initials: string;
  role: string;
  avatarBg: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  type: ProjectType;
  manager: string;
  managerInitials: string;
  managerAvatarBg: string;
  team: ProjectMember[];
  progress: number;
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string; // ISO YYYY-MM-DD
  deadline: string;  // ISO YYYY-MM-DD
  loggedHours: number;
  budgetHours: number;
  description: string;
}

export interface CreateProjectPayload {
  name: string;
  type: ProjectType;
  manager: string;
  priority: ProjectPriority;
  status: ProjectStatus;
  startDate: string;
  deadline: string;
  budgetHours: number;
  description: string;
}
