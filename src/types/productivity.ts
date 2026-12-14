import type { ProjectPriorityApi, TaskBoardStatusApi, UserMini } from './projectApi';

export type TaskTypeApi =
  | 'Feature'
  | 'Bug'
  | 'Improvement'
  | 'Research'
  | 'QA'
  | 'Documentation';

export interface ChecklistItemApi {
  id?: string;
  title: string;
  completed: boolean;
  completedAt?: string | null;
}

export interface TaskApi {
  id: string;
  taskId: string;
  taskKey: string;
  taskType: TaskTypeApi;
  title: string;
  description: string;
  project: { id: string; name: string; projectCode: string } | null;
  assignee: UserMini | null;
  collaborators: UserMini[];
  reviewer: UserMini | null;
  reviewFeedback: string;
  priority: ProjectPriorityApi;
  status: TaskBoardStatusApi;
  startDate: string | null;
  dueDate: string | null;
  estimatedHours: number;
  actualHours: number;
  checklist: ChecklistItemApi[];
  checklistProgress: number;
  subtaskCount: number;
  tags: string[];
  isMilestone: boolean;
  createdBy: UserMini | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubtaskApi {
  id: string;
  title: string;
  description: string;
  status: 'To Do' | 'In Progress' | 'Completed';
  assignee: UserMini | null;
  createdAt?: string;
}

export interface TaskCommentApi {
  id: string;
  content: string;
  author: UserMini | null;
  mentions: UserMini[];
  createdAt: string;
  updatedAt?: string;
}

export interface AttachmentApi {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedBy: UserMini | null;
  createdAt: string;
}

export interface TaskActivityApi {
  id: string;
  action: string;
  oldValue: string | null;
  newValue: string | null;
  metadata: Record<string, unknown>;
  actor: UserMini | null;
  createdAt: string;
}

export type DailyReportStatusApi =
  | 'Draft'
  | 'Submitted'
  | 'Under Review'
  | 'Approved'
  | 'Changes Requested';

export interface DailyReportApi {
  id: string;
  employee: UserMini | null;
  reportDate: string;
  project: { id: string; name: string; projectCode: string } | null;
  task: { id: string; taskKey: string; title: string } | null;
  workCompleted: string;
  hoursWorked: number;
  blockers: string;
  nextDayPlan: string;
  attachments: string[];
  status: DailyReportStatusApi;
  reviewer: UserMini | null;
  reviewReason: string;
  reviewedAt: string | null;
  createdAt: string;
}

export interface TimeEntryApi {
  id: string;
  employee: UserMini | null;
  project: { id: string; name: string; projectCode: string } | null;
  task: { id: string; taskKey: string; title: string } | null;
  startTime: string;
  lastResumedAt: string | null;
  endTime: string | null;
  durationSeconds: number;
  accumulatedSeconds: number;
  description: string;
  entryType: 'timer' | 'manual';
  status: 'RUNNING' | 'PAUSED' | 'COMPLETED';
}

export interface CalendarEventApi {
  id: string;
  eventType: 'task_due' | 'task_start' | 'project_deadline' | 'milestone';
  title: string;
  date: string;
  status: string;
  priority: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  taskId?: string;
  taskKey?: string;
  assignee?: UserMini | null;
  link: string;
}

export interface NotificationApi {
  id: string;
  type: string;
  category?: string;
  title: string;
  message: string;
  entityType: 'TASK' | 'PROJECT' | 'DWR' | 'TEAM' | 'COMMUNICATION' | 'SYSTEM';
  entityId: string | null;
  link: string;
  read: boolean;
  createdAt: string;
}
