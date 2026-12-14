import type { ActivityItem } from '@/types/dashboard';

// Live activity logs are served exclusively from MongoDB via /api/activities and /api/dashboard/summary.
export const INITIAL_ACTIVITIES: ActivityItem[] = [];
