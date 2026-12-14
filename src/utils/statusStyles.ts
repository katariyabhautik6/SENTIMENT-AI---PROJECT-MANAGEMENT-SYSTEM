import type { ProjectStatus, ProjectType } from '@/types/project';
import type { TaskPriority, TaskStatus } from '@/types/task';

export const PROJECT_STATUS_STYLES: Record<ProjectStatus, string> = {
  Active: 'bg-blue-50 text-blue-700 border-blue-200/80',
  'In Review': 'bg-amber-50 text-amber-700 border-amber-200/80',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  'On Hold': 'bg-slate-100 text-slate-600 border-slate-200',
  Planned: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
};

export const PROJECT_TYPE_STYLES: Record<ProjectType, string> = {
  'AI/ML': 'bg-violet-50 text-violet-700 border-violet-200/70',
  'Web Application': 'bg-sky-50 text-sky-700 border-sky-200/70',
  'Website Development': 'bg-teal-50 text-teal-700 border-teal-200/70',
  'Mobile Application': 'bg-indigo-50 text-indigo-700 border-indigo-200/70',
  'QA & Testing': 'bg-amber-50 text-amber-700 border-amber-200/70',
  'Custom Software': 'bg-slate-100 text-slate-700 border-slate-200',
};

export const TASK_STATUS_STYLES: Record<TaskStatus, string> = {
  'To Do': 'bg-slate-100 text-slate-700 border-slate-200',
  'In Progress': 'bg-blue-50 text-blue-700 border-blue-200/80',
  'In Review': 'bg-amber-50 text-amber-700 border-amber-200/80',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  Blocked: 'bg-rose-50 text-rose-700 border-rose-200/80',
};

export const PRIORITY_STYLES: Record<TaskPriority, string> = {
  Low: 'bg-slate-100 text-slate-600 border-slate-200',
  Medium: 'bg-sky-50 text-sky-700 border-sky-200/80',
  High: 'bg-amber-50 text-amber-700 border-amber-200/80',
  Urgent: 'bg-rose-50 text-rose-700 border-rose-200/80',
};

export const PRIORITY_DOT_COLORS: Record<TaskPriority, string> = {
  Low: 'bg-slate-400',
  Medium: 'bg-sky-500',
  High: 'bg-amber-500',
  Urgent: 'bg-rose-500',
};
