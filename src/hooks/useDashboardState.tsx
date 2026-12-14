import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import {
  TASK_PRIORITY_COLORS,
  TASK_STATUS_COLORS,
} from '@/data/dashboardData';
import { apiClient } from '@/services/apiClient';
import type {
  ActivityItem,
  CurrentUser,
  DateRangeFilter,
  NotificationItem,
  ProjectProgressPoint,
  StatSummary,
  TaskPriorityDatum,
  TaskStatusDatum,
  TeamWorkloadDatum,
} from '@/types/dashboard';
import type { CreateProjectPayload, Project, ProjectStatus, ProjectType } from '@/types/project';
import type { ProjectApi } from '@/types/projectApi';
import type { NotificationApi } from '@/types/productivity';
import type { Task, TaskPriority, TaskStatus } from '@/types/task';
import { getInitials } from '@/utils/formatters';

interface DashboardSummaryApi {
  stats: {
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    overdueTasks: number;
  };
  taskStatus: { name: TaskStatus; count: number; percentage: number }[];
  taskPriority: { priority: TaskPriority; count: number }[];
  teamWorkload: TeamWorkloadDatum[];
  projectProgress: ProjectProgressPoint[];
  recentActivity: {
    id: string;
    action: string;
    title: string;
    description: string;
    actor: string;
    timestamp: string;
  }[];
  tasks: {
    id: string;
    key: string;
    title: string;
    description: string;
    projectId: string;
    projectName: string;
    assignee: string;
    assigneeRole: string;
    priority: TaskPriority;
    status: string;
    dueDate: string;
    estimatedHours: number;
    tags: string[];
  }[];
}

interface DashboardContextValue {
  user: CurrentUser;
  projects: Project[];
  projectsLoading: boolean;
  tasks: Task[];
  activities: ActivityItem[];
  notifications: NotificationItem[];
  unreadNotificationsCount: number;
  globalSearch: string;
  setGlobalSearch: (value: string) => void;
  dateRange: DateRangeFilter;
  setDateRange: (range: DateRangeFilter) => void;
  isCreateProjectOpen: boolean;
  openCreateProject: () => void;
  closeCreateProject: () => void;
  selectedProject: Project | null;
  setSelectedProject: (project: Project | null) => void;
  selectedTask: Task | null;
  setSelectedTask: (task: Task | null) => void;
  stats: StatSummary[];
  projectProgressData: ProjectProgressPoint[];
  taskStatusData: TaskStatusDatum[];
  taskPriorityData: TaskPriorityDatum[];
  teamWorkloadData: TeamWorkloadDatum[];
  createProject: (payload: CreateProjectPayload) => void;
  updateProjectProgress: (projectId: string, progress: number, status: ProjectStatus) => void;
  updateTaskStatus: (taskId: string, status: TaskStatus) => void;
  updateTaskPriority: (taskId: string, priority: TaskPriority) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

function mapApiProjectToDashboard(p: ProjectApi): Project {
  const mappedType: ProjectType =
    p.projectType === 'AI/ML Project' ? 'AI/ML' : (p.projectType as ProjectType);
  const mappedStatus: ProjectStatus =
    p.status === 'Planning'
      ? 'Planned'
      : p.status === 'Cancelled'
      ? 'On Hold'
      : (p.status as ProjectStatus);

  const mgrName = p.projectManager?.fullName ?? 'Unassigned';
  const mgrInitials = getInitials(mgrName);

  return {
    id: p.id,
    code: p.projectCode,
    name: p.name,
    type: mappedType,
    manager: mgrName,
    managerInitials: mgrInitials,
    managerAvatarBg: 'bg-blue-600',
    team: p.members.map((m) => ({
      id: m.id,
      name: m.fullName,
      initials: getInitials(m.fullName),
      role: m.designation || 'Member',
      avatarBg: 'bg-indigo-600',
    })),
    progress: p.progress,
    status: mappedStatus,
    priority: p.priority,
    startDate: p.startDate.slice(0, 10),
    deadline: p.deadline.slice(0, 10),
    loggedHours: p.taskStats.completed * 8,
    budgetHours: Math.max(40, p.taskStats.total * 8),
    description: p.description,
  };
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, user: authUser } = useAuth();
  const queryClient = useQueryClient();

  const [globalSearch, setGlobalSearch] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('last_6_months');

  const { data: apiProjectsData, isLoading: projectsLoading } = useQuery<{ items: ProjectApi[] }>({
    queryKey: ['projects', 'dashboard'],
    queryFn: () => apiClient.get<{ items: ProjectApi[] }>('/projects?limit=50'),
    enabled: isAuthenticated,
  });

  const { data: summaryData } = useQuery<DashboardSummaryApi>({
    queryKey: ['dashboard', 'summary', dateRange],
    queryFn: () => apiClient.get<DashboardSummaryApi>(`/dashboard/summary?range=${dateRange}`),
    enabled: isAuthenticated,
  });

  const { data: notificationsData } = useQuery<{
    items: NotificationApi[];
    unreadCount: number;
  }>({
    queryKey: ['notifications'],
    queryFn: () =>
      apiClient.get<{ items: NotificationApi[]; unreadCount: number }>('/notifications'),
    enabled: isAuthenticated,
  });

  const projects: Project[] = useMemo(
    () => (apiProjectsData?.items ?? []).map(mapApiProjectToDashboard),
    [apiProjectsData]
  );

  const tasks: Task[] = useMemo(() => {
    return (summaryData?.tasks ?? []).map((t) => {
      const normalizedStatus: TaskStatus =
        t.status === 'Backlog' || t.status === 'Cancelled'
          ? 'To Do'
          : (t.status as TaskStatus);
      return {
        id: t.id,
        key: t.key,
        title: t.title,
        description: t.description,
        projectId: t.projectId,
        projectName: t.projectName,
        assignee: t.assignee,
        assigneeRole: t.assigneeRole,
        assigneeInitials: getInitials(t.assignee),
        assigneeAvatarBg: 'bg-blue-600',
        priority: t.priority,
        status: normalizedStatus,
        dueDate: t.dueDate || '2026-12-30',
        estimatedHours: t.estimatedHours,
        tags: t.tags,
      };
    });
  }, [summaryData]);

  const activities: ActivityItem[] = useMemo(() => {
    return (summaryData?.recentActivity ?? []).map((a) => ({
      id: a.id,
      type: a.action.includes('COMPLETED') || a.action.includes('APPROVED')
        ? 'task_completed'
        : a.action.includes('CREATED')
        ? 'project_created'
        : a.action.includes('ASSIGNED')
        ? 'task_assigned'
        : a.action.includes('COMMENT')
        ? 'comment_added'
        : 'project_updated',
      title: a.title,
      description: a.description,
      actor: a.actor,
      actorInitials: getInitials(a.actor),
      timestamp: a.timestamp,
      relativeTime: new Date(a.timestamp).toLocaleDateString(),
    }));
  }, [summaryData]);

  const notifications: NotificationItem[] = useMemo(() => {
    return (notificationsData?.items ?? []).map((n) => ({
      id: n.id,
      title: n.title,
      message: n.message,
      time: new Date(n.createdAt).toLocaleDateString(),
      read: n.read,
      category: n.entityType === 'TASK' ? 'task' : n.entityType === 'PROJECT' ? 'project' : 'system',
      link: n.link,
    }));
  }, [notificationsData]);

  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  const openCreateProject = useCallback(() => setIsCreateProjectOpen(true), []);
  const closeCreateProject = useCallback(() => setIsCreateProjectOpen(false), []);

  const createProject = useCallback(
    async (payload: CreateProjectPayload) => {
      if (!authUser) return;
      const code = `SAI-${Math.floor(200 + Math.random() * 799)}`;
      await apiClient.post('/projects', {
        name: payload.name.trim(),
        projectCode: code,
        description: payload.description.trim(),
        projectType: payload.type === 'AI/ML' ? 'AI/ML Project' : payload.type,
        priority: payload.priority,
        status: payload.status === 'Planned' ? 'Planning' : payload.status,
        projectManagerId: authUser.id,
        startDate: payload.startDate,
        deadline: payload.deadline,
        visibility: 'Team',
      });
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    [authUser, queryClient]
  );

  const updateProjectProgress = useCallback(
    async (projectId: string, _progress: number, status: ProjectStatus) => {
      const apiStatus = status === 'Planned' ? 'Planning' : status;
      await apiClient.patch(`/projects/${projectId}/status`, { status: apiStatus });
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    [queryClient]
  );

  const updateTaskStatus = useCallback(
    async (taskId: string, status: TaskStatus) => {
      await apiClient.patch(`/tasks/${taskId}/status`, { status });
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
    [queryClient]
  );

  const updateTaskPriority = useCallback(
    async (taskId: string, priority: TaskPriority) => {
      await apiClient.patch(`/tasks/${taskId}`, { priority });
      await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    [queryClient]
  );

  const markReadMut = useMutation({
    mutationFn: (id: string) => apiClient.patch(`/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllReadMut = useMutation({
    mutationFn: () => apiClient.post('/notifications/read-all'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markNotificationRead = useCallback(
    (id: string) => markReadMut.mutate(id),
    [markReadMut]
  );

  const markAllNotificationsRead = useCallback(
    () => markAllReadMut.mutate(),
    [markAllReadMut]
  );

  const unreadNotificationsCount = notificationsData?.unreadCount ?? 0;

  const stats: StatSummary[] = useMemo(() => {
    const s = summaryData?.stats ?? {
      totalProjects: projects.length,
      activeProjects: projects.filter((p) => p.status === 'Active' || p.status === 'In Review')
        .length,
      completedProjects: projects.filter((p) => p.status === 'Completed').length,
      overdueTasks: 0,
    };

    return [
      {
        id: 'total_projects',
        label: 'Total Projects',
        value: s.totalProjects,
        description: 'Authorized MongoDB initiatives',
        changeLabel: `${s.totalProjects} visible`,
        trend: 'up',
      },
      {
        id: 'active_projects',
        label: 'Active Projects',
        value: s.activeProjects,
        description: 'In active sprint & review',
        changeLabel: 'Live DB count',
        trend: 'up',
      },
      {
        id: 'completed_projects',
        label: 'Completed Projects',
        value: s.completedProjects,
        description: 'Delivered milestones',
        changeLabel: s.totalProjects
          ? `${Math.round((s.completedProjects / s.totalProjects) * 100)}% completion`
          : '0% completion',
        trend: 'up',
      },
      {
        id: 'overdue_tasks',
        label: 'Overdue Tasks',
        value: s.overdueTasks,
        description: 'Requires immediate triage',
        changeLabel: s.overdueTasks > 0 ? `${s.overdueTasks} past due date` : 'All on schedule',
        trend: s.overdueTasks > 0 ? 'down' : 'up',
      },
    ];
  }, [summaryData, projects]);

  const taskStatusData: TaskStatusDatum[] = useMemo(() => {
    const raw = summaryData?.taskStatus ?? [];
    if (raw.length === 0) {
      const defaults: TaskStatus[] = ['To Do', 'In Progress', 'In Review', 'Completed', 'Blocked'];
      return defaults.map((name) => ({
        name,
        count: 0,
        percentage: 0,
        color: TASK_STATUS_COLORS[name],
      }));
    }
    return raw.map((item) => ({
      ...item,
      color: TASK_STATUS_COLORS[item.name] ?? '#94A3B8',
    }));
  }, [summaryData]);

  const taskPriorityData: TaskPriorityDatum[] = useMemo(() => {
    const raw = summaryData?.taskPriority ?? [];
    if (raw.length === 0) {
      const defaults: TaskPriority[] = ['Low', 'Medium', 'High', 'Urgent'];
      return defaults.map((priority) => ({
        priority,
        count: 0,
        color: TASK_PRIORITY_COLORS[priority],
      }));
    }
    return raw.map((item) => ({
      ...item,
      color: TASK_PRIORITY_COLORS[item.priority] ?? '#94A3B8',
    }));
  }, [summaryData]);

  const projectProgressData = useMemo(() => {
    return summaryData?.projectProgress ?? [];
  }, [summaryData]);

  const teamWorkloadData = useMemo(() => {
    return summaryData?.teamWorkload ?? [];
  }, [summaryData]);

  const currentDashboardUser: CurrentUser = useMemo(
    () => ({
      id: authUser?.id ?? '',
      name: authUser?.fullName ?? 'Dhrumil Patel',
      email: authUser?.email ?? '',
      role: authUser?.designation ?? authUser?.role?.name ?? 'ADMIN',
      department: authUser?.department?.name ?? 'Management',
      initials: getInitials(authUser?.fullName ?? 'Dhrumil Patel'),
      avatarBg: 'bg-slate-900',
    }),
    [authUser]
  );

  const value: DashboardContextValue = {
    user: currentDashboardUser,
    projects,
    projectsLoading,
    tasks,
    activities,
    notifications,
    unreadNotificationsCount,
    globalSearch,
    setGlobalSearch,
    dateRange,
    setDateRange,
    isCreateProjectOpen,
    openCreateProject,
    closeCreateProject,
    selectedProject,
    setSelectedProject,
    selectedTask,
    setSelectedTask,
    stats,
    projectProgressData,
    taskStatusData,
    taskPriorityData,
    teamWorkloadData,
    createProject,
    updateProjectProgress,
    updateTaskStatus,
    updateTaskPriority,
    markNotificationRead,
    markAllNotificationsRead,
  };

  return <DashboardContext.Provider value={value}>{children}</DashboardContext.Provider>;
}

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) {
    throw new Error('useDashboard must be used within DashboardProvider');
  }
  return ctx;
}
