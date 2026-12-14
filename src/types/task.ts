export type TaskStatus =
  | 'To Do'
  | 'In Progress'
  | 'In Review'
  | 'Completed'
  | 'Blocked';

export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export interface Task {
  id: string;
  key: string;
  title: string;
  description: string;
  projectId: string;
  projectName: string;
  assignee: string;
  assigneeRole: string;
  assigneeInitials: string;
  assigneeAvatarBg: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string; // ISO YYYY-MM-DD
  estimatedHours: number;
  tags: string[];
}
