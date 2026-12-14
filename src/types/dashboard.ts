import type { TaskPriority, TaskStatus } from './task';

export type DateRangeFilter =
  | 'this_week'
  | 'this_month'
  | 'this_quarter'
  | 'last_6_months';

export interface StatSummary {
  id: 'total_projects' | 'active_projects' | 'completed_projects' | 'overdue_tasks';
  label: string;
  value: number;
  description: string;
  changeLabel: string;
  trend: 'up' | 'down' | 'neutral';
}

export interface ProjectProgressPoint {
  month: string;
  completed: number;
  active: number;
  target: number;
}

export interface TaskStatusDatum {
  name: TaskStatus;
  count: number;
  percentage: number;
  color: string;
}

export interface TaskPriorityDatum {
  priority: TaskPriority;
  count: number;
  color: string;
}

export interface TeamWorkloadDatum {
  team: string;
  assigned: number;
  completed: number;
}

export type ActivityType =
  | 'project_created'
  | 'task_assigned'
  | 'task_completed'
  | 'project_updated'
  | 'comment_added';

export interface ActivityItem {
  id: string;
  type: ActivityType;
  title: string;
  description: string;
  actor: string;
  actorInitials: string;
  timestamp: string;
  relativeTime: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  category: 'project' | 'task' | 'system';
  link?: string;
}

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string;
  initials: string;
  avatarBg: string;
}
