import type { DateRangeFilter } from '@/types/dashboard';

export const DATE_RANGE_OPTIONS: { value: DateRangeFilter; label: string }[] = [
  { value: 'last_6_months', label: 'Last 6 Months' },
  { value: 'this_quarter', label: 'This Quarter' },
  { value: 'this_month', label: 'This Month' },
  { value: 'this_week', label: 'This Week' },
];

export const TASK_STATUS_COLORS = {
  'To Do': '#94A3B8',
  'In Progress': '#3B82F6',
  'In Review': '#F59E0B',
  Completed: '#10B981',
  Blocked: '#F43F5E',
} as const;

export const TASK_PRIORITY_COLORS = {
  Low: '#94A3B8',
  Medium: '#38BDF8',
  High: '#F59E0B',
  Urgent: '#EF4444',
} as const;
