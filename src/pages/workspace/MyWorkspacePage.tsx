import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckSquare,
  Clock3,
  FolderOpenDot,
  Megaphone,
  MessageSquare,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { PageHeader } from '@/components/common/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { apiClient } from '@/services/apiClient';
import type { ProjectApi } from '@/types/projectApi';
import type { TaskApi, TimeEntryApi } from '@/types/productivity';
import { formatDateShort } from '@/utils/formatters';
import { PRIORITY_STYLES } from '@/utils/statusStyles';

interface AnnouncementMini {
  id: string;
  title: string;
  description: string;
  publishedDate: string | null;
  status: string;
  isRead: boolean;
}

export function MyWorkspacePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: tasksData } = useQuery<{
    items: TaskApi[];
    summary: { total: number; inProgress: number; inReview: number; completed: number; overdue: number };
  }>({
    queryKey: ['workspace', 'my-tasks'],
    queryFn: () =>
      apiClient.get('/tasks?scope=my&limit=6'),
  });

  const { data: projectsData } = useQuery<{ items: ProjectApi[] }>({
    queryKey: ['workspace', 'my-projects'],
    queryFn: () => apiClient.get<{ items: ProjectApi[] }>('/projects?scope=my&limit=4'),
  });

  const { data: timeData } = useQuery<{
    activeTimer: TimeEntryApi | null;
    summary: { todayHours: number; weeklyHours: number };
  }>({
    queryKey: ['workspace', 'time'],
    queryFn: () => apiClient.get('/time-entries'),
  });

  const { data: announcementsData } = useQuery<{ items: AnnouncementMini[] }>({
    queryKey: ['workspace', 'announcements'],
    queryFn: () => apiClient.get<{ items: AnnouncementMini[] }>('/communication/announcements'),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/communication/announcements/${id}/read`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace', 'announcements'] });
      queryClient.invalidateQueries({ queryKey: ['announcements'] });
    },
  });

  const summary = tasksData?.summary ?? {
    total: 0,
    inProgress: 0,
    inReview: 0,
    completed: 0,
    overdue: 0,
  };
  const myTasks = tasksData?.items ?? [];
  const myProjects = projectsData?.items ?? [];
  const announcements = (announcementsData?.items ?? []).filter((a) => a.status === 'Published');
  const unreadAnnouncements = announcements.filter((a) => !a.isRead);

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Welcome back, ${user?.fullName ?? 'Team Member'}`}
        description="Your personal daily focus queue, assigned projects, active timer, and company announcements."
        actions={
          <div className="flex items-center gap-2">
            <Link to="/daily-reports" className="saas-btn-secondary text-xs">
              Submit DWR
            </Link>
            <Link to="/my-tasks" className="saas-btn-primary text-xs">
              Open My Tasks
            </Link>
          </div>
        }
      />

      {/* Quick KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="saas-card p-4">
          <p className="text-[11px] font-medium text-slate-500">Assigned Tasks</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary.total}</p>
          <p className="mt-1 text-[11px] text-slate-500">{summary.inProgress} in progress</p>
        </div>
        <div className="saas-card p-4">
          <p className="text-[11px] font-medium text-slate-500">Overdue Tasks</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{summary.overdue}</p>
          <p className="mt-1 text-[11px] text-slate-500">{summary.inReview} awaiting review</p>
        </div>
        <div className="saas-card p-4">
          <p className="text-[11px] font-medium text-slate-500">Today&apos;s Hours Logged</p>
          <p className="mt-1 text-2xl font-bold text-blue-600">
            {timeData?.summary.todayHours ?? 0}h
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {timeData?.activeTimer ? 'Active timer running' : 'No active timer'}
          </p>
        </div>
        <div className="saas-card p-4">
          <p className="text-[11px] font-medium text-slate-500">My Projects</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{myProjects.length}</p>
          <p className="mt-1 text-[11px] text-slate-500">
            {unreadAnnouncements.length} unread announcements
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Focus Tasks */}
        <div className="saas-card p-5 lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900">Focus Task Queue</h2>
            </div>
            <Link to="/my-tasks" className="text-xs font-medium text-blue-600 hover:underline">
              View All
            </Link>
          </div>
          {myTasks.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No assigned tasks right now.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {myTasks.map((t) => (
                <Link
                  key={t.id}
                  to={`/tasks/${t.id}`}
                  className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50/70 rounded-lg px-2 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-blue-600">{t.taskKey}</span>
                      <span className="truncate text-xs font-medium text-slate-900">{t.title}</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {t.project?.name ?? 'Project'} · Due {t.dueDate ? formatDateShort(t.dueDate) : 'No due date'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge label={t.priority} className={PRIORITY_STYLES[t.priority]} />
                    <Badge
                      label={t.status}
                      className="bg-slate-100 text-slate-700 border-slate-200"
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Announcements + Timer */}
        <div className="space-y-5">
          <div className="saas-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-blue-600" />
                <h2 className="text-sm font-semibold text-slate-900">Announcements</h2>
              </div>
              <Link to="/discussions" className="text-xs font-medium text-blue-600 hover:underline">
                Open Feed
              </Link>
            </div>
            {announcements.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">No announcements published.</p>
            ) : (
              <div className="space-y-2.5">
                {announcements.slice(0, 3).map((a) => (
                  <div
                    key={a.id}
                    className={`rounded-xl border p-3 ${
                      !a.isRead ? 'border-blue-200 bg-blue-50/40' : 'border-slate-200/80 bg-slate-50/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900">{a.title}</p>
                      {!a.isRead && (
                        <button
                          type="button"
                          onClick={() => markReadMutation.mutate(a.id)}
                          className="shrink-0 text-[10px] font-semibold text-blue-600 hover:underline"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-slate-600">{a.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="saas-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock3 className="h-4 w-4 text-blue-600" />
                <h2 className="text-sm font-semibold text-slate-900">Time & Collaboration</h2>
              </div>
            </div>
            <div className="space-y-2">
              <Link
                to="/time-tracking"
                className="flex items-center justify-between rounded-xl border border-slate-200/80 p-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Time Tracking ({timeData?.summary.weeklyHours ?? 0}h this week)</span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              </Link>
              <Link
                to="/discussions"
                className="flex items-center justify-between rounded-xl border border-slate-200/80 p-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5 text-blue-600" />
                  Team Discussions
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              </Link>
              <Link
                to="/my-projects"
                className="flex items-center justify-between rounded-xl border border-slate-200/80 p-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-1.5">
                  <FolderOpenDot className="h-3.5 w-3.5 text-blue-600" />
                  My Projects ({myProjects.length})
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
