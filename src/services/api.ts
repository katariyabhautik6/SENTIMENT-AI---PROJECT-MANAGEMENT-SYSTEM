/**
 * Future Backend API Integration Layer (Phase 2–5)
 * -------------------------------------------------
 * Prepared for Node.js + Express.js + MongoDB (Mongoose) REST APIs.
 * In Phase 1, the dashboard consumes typed local sample data via React state.
 * In upcoming phases, these methods will delegate to `fetch` / Axios with JWT auth headers.
 */

export const API_CONFIG = {
  baseUrl: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api/v1',
  timeoutMs: 10000,
};

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export const apiEndpoints = {
  dashboard: '/dashboard/summary',
  projects: '/projects',
  tasks: '/tasks',
  activities: '/activities',
  notifications: '/notifications',
  auth: {
    login: '/auth/login',
    me: '/auth/me',
  },
} as const;
