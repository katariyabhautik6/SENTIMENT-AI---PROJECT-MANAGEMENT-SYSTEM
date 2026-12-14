import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Calendar as CalendarIcon,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Kanban,
  List,
  Plus,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { ModuleTabs, TASKS_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { DndKanbanBoard } from '@/components/tasks/DndKanbanBoard';
import { apiClient, ApiError } from '@/services/apiClient';
import type { ProjectApi, ProjectPriorityApi, TaskBoardStatusApi } from '@/types/projectApi';
import type { TaskApi } from '@/types/productivity';
import { evaluateDeadline, formatDateShort, getInitials } from '@/utils/formatters';
import { PRIORITY_DOT_COLORS, PRIORITY_STYLES } from '@/utils/statusStyles';

const TASK_STATUSES: TaskBoardStatusApi[] = [
  'Backlog',
  'To Do',
  'In Progress',
  'In Review',
  'Blocked',
  'Completed',
];

const TASK_PRIORITIES: ProjectPriorityApi[] = ['Low', 'Medium', 'High', 'Urgent'];

const TASK_BADGE: Record<string, string> = {
  Backlog: 'bg-slate-100 text-slate-700 border-slate-200',
  'To Do': 'bg-slate-100 text-slate-700 border-slate-200',
  'In Progress': 'bg-blue-50 text-blue-700 border-blue-200/80',
  'In Review': 'bg-amber-50 text-amber-700 border-amber-200/80',
  Blocked: 'bg-rose-50 text-rose-700 border-rose-200/80',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  Cancelled: 'bg-slate-100 text-slate-500 border-slate-200',
};

interface TasksListResponse {
  items: TaskApi[];
  summary: {
    total: number;
    inProgress: number;
    inReview: number;
    completed: number;
    overdue: number;
  };
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export function TasksPage({ scope = 'all' }: { scope?: 'all' | 'my' }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<'list' | 'kanban' | 'calendar'>('list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [projectId, setProjectId] = useState('');
  const [dueFilter, setDueFilter] = useState('');
  const [page, setPage] = useState(1);
  const [quickTask, setQuickTask] = useState<TaskApi | null>(null);

  const params = new URLSearchParams({
    scope,
    page: String(page),
    limit: viewMode === 'list' ? '12' : '50',
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(priorityFilter ? { priority: priorityFilter } : {}),
    ...(projectId ? { projectId } : {}),
    ...(dueFilter ? { dueFilter } : {}),
  });

  const { data, isLoading, isError, error } = useQuery<TasksListResponse>({
    queryKey: [
      'tasks',
      scope,
      { search, statusFilter, priorityFilter, projectId, dueFilter, page, viewMode },
    ],
    queryFn: () => apiClient.get<TasksListResponse>(`/tasks?${params.toString()}`),
  });

  const { data: projectsData } = useQuery<{ items: ProjectApi[] }>({
    queryKey: ['projects', 'task-filter'],
    queryFn: () => apiClient.get<{ items: ProjectApi[] }>('/projects?limit=50'),
  });

  const transitionMutation = useMutation({
    mutationFn: async ({
      taskId,
      status,
      reviewReason,
    }: {
      taskId: string;
      status: TaskBoardStatusApi;
      reviewReason?: string;
    }) => {
      return apiClient.patch(`/tasks/${taskId}/status`, { status, reviewReason });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const tasks = data?.items ?? [];
  const summary = data?.summary ?? {
    total: 0,
    inProgress: 0,
    inReview: 0,
    completed: 0,
    overdue: 0,
  };
  const pagination = data?.pagination ?? { total: 0, page: 1, limit: 12, totalPages: 1 };

  const handleTransition = async (
    taskId: string,
    targetStatus: TaskBoardStatusApi,
    reviewReason?: string
  ) => {
    try {
      await transitionMutation.mutateAsync({ taskId, status: targetStatus, reviewReason });
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : 'Unable to update task status.');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={scope === 'my' ? 'My Tasks' : 'All Tasks'}
        description={
          scope === 'my'
            ? 'Your assigned deliverables, active reviews, and personal productivity schedule.'
            : 'Company tasks scoped to projects you are authorized to access.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-[10px] border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 ${
                  viewMode === 'list' ? 'bg-blue-50 text-blue-600' : 'text-slate-500'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 ${
                  viewMode === 'kanban' ? 'bg-blue-50 text-blue-600' : 'text-slate-500'
                }`}
              >
                <Kanban className="h-3.5 w-3.5" />
                Kanban
              </button>
              <button
                type="button"
                onClick={() => setViewMode('calendar')}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 ${
                  viewMode === 'calendar' ? 'bg-blue-50 text-blue-600' : 'text-slate-500'
                }`}
              >
                <CalendarIcon className="h-3.5 w-3.5" />
                Calendar
              </button>
            </div>

            <Link to="/tasks/new" className="saas-btn-primary">
              <Plus className="h-4 w-4" />
              <span>Create Task</span>
            </Link>
          </div>
        }
      />

      <ModuleTabs tabs={TASKS_MODULE_TABS} />

      {/* Personal / Scope KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="saas-card p-4">
          <p className="text-[11px] font-medium text-slate-500">Total Tasks</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{summary.total}</p>
        </div>
        <div className="saas-card p-4">
          <p className="text-[11px] font-medium text-slate-500">In Progress</p>
          <p className="mt-1 text-xl font-bold text-blue-600">{summary.inProgress}</p>
        </div>
        <div className="saas-card p-4">
          <p className="text-[11px] font-medium text-slate-500">In Review</p>
          <p className="mt-1 text-xl font-bold text-amber-600">{summary.inReview}</p>
        </div>
        <div className="saas-card p-4">
          <p className="text-[11px] font-medium text-slate-500">Completed</p>
          <p className="mt-1 text-xl font-bold text-emerald-600">{summary.completed}</p>
        </div>
        <div className="saas-card p-4 col-span-2 sm:col-span-1">
          <p className="text-[11px] font-medium text-slate-500">Overdue</p>
          <p className="mt-1 text-xl font-bold text-rose-600">{summary.overdue}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="saas-card p-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="lg:col-span-2">
          <SearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search task title, key, or tag..."
          />
        </div>

        <select
          aria-label="Filter by Project"
          value={projectId}
          onChange={(e) => {
            setProjectId(e.target.value);
            setPage(1);
          }}
          className="saas-input py-1.5 text-xs"
        >
          <option value="">All Projects</option>
          {(projectsData?.items ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.projectCode} — {p.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="saas-input py-1.5 text-xs"
        >
          <option value="">All Statuses</option>
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Priority"
          value={priorityFilter}
          onChange={(e) => {
            setPriorityFilter(e.target.value);
            setPage(1);
          }}
          className="saas-input py-1.5 text-xs"
        >
          <option value="">All Priorities</option>
          {TASK_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Due Date"
          value={dueFilter}
          onChange={(e) => {
            setDueFilter(e.target.value);
            setPage(1);
          }}
          className="saas-input py-1.5 text-xs"
        >
          <option value="">Any Due Date</option>
          <option value="overdue">Overdue</option>
          <option value="today">Due Today</option>
          <option value="week">Due This Week</option>
        </select>
      </div>

      {/* View Modes */}
      {isLoading ? (
        <div className="saas-card p-12 text-center text-sm text-slate-500">Loading tasks...</div>
      ) : isError ? (
        <div className="saas-card p-10 text-center text-sm text-rose-600">
          {error instanceof Error ? error.message : 'Unable to load tasks.'}
        </div>
      ) : tasks.length === 0 ? (
        <div className="saas-card p-12 text-center space-y-3">
          <CheckSquare className="mx-auto h-9 w-9 text-slate-300" />
          <div>
            <p className="text-sm font-semibold text-slate-900">No Tasks Found</p>
            <p className="mt-1 text-xs text-slate-500">
              Adjust your filters or create a new task in an authorized project.
            </p>
          </div>
          <Link to="/tasks/new" className="saas-btn-primary inline-flex text-xs">
            <Plus className="h-3.5 w-3.5" />
            Create Task
          </Link>
        </div>
      ) : viewMode === 'kanban' ? (
        <DndKanbanBoard
          tasks={tasks}
          onTransition={handleTransition}
          onSelectTask={(t) => setQuickTask(t)}
        />
      ) : viewMode === 'calendar' ? (
        <div className="saas-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Task Schedule Overview</h3>
            <Link to="/calendar" className="text-xs font-medium text-blue-600 hover:underline">
              Open Full Calendar
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {tasks
              .filter((t) => t.dueDate)
              .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
              .map((t) => (
                <div
                  key={t.id}
                  onClick={() => navigate(`/tasks/${t.id}`)}
                  className="flex items-center justify-between py-3 cursor-pointer hover:bg-slate-50 px-2 rounded-lg text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-400 mr-2">{t.taskKey}</span>
                    <span className="font-medium text-slate-900">{t.title}</span>
                    <span className="ml-2 text-slate-500">({t.project?.projectCode})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge label={t.status} className={TASK_BADGE[t.status]} />
                    <span className="font-medium text-slate-700">
                      {t.dueDate ? formatDateShort(t.dueDate.slice(0, 10)) : '—'}
                    </span>
                  </div>
                </div>
              ))}
          </div>
        </div>
      ) : (
        <div className="saas-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Task ID</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Hours</th>
                  <th className="px-4 py-3 text-right">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tasks.map((t) => {
                  const deadlineInfo = t.dueDate
                    ? evaluateDeadline(t.dueDate.slice(0, 10), t.status)
                    : null;
                  return (
                    <tr
                      key={t.id}
                      onClick={() => navigate(`/tasks/${t.id}`)}
                      className="cursor-pointer hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="px-4 py-3 font-semibold text-slate-500 whitespace-nowrap">
                        {t.taskKey}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {t.title}
                        {t.checklist.length > 0 && (
                          <span className="ml-2 text-[10px] text-slate-400">
                            ({t.checklistProgress}% checklist)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {t.project ? `${t.project.projectCode} — ${t.project.name}` : '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-[10px] font-semibold text-white">
                            {getInitials(t.assignee?.fullName ?? 'UN')}
                          </span>
                          <span className="text-slate-700">
                            {t.assignee?.fullName ?? 'Unassigned'}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge
                          label={t.priority}
                          className={PRIORITY_STYLES[t.priority]}
                          dotColor={PRIORITY_DOT_COLORS[t.priority]}
                        />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge label={t.status} className={TASK_BADGE[t.status]} />
                      </td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap tabular-nums">
                        {t.actualHours} / {t.estimatedHours}h
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            deadlineInfo?.isOverdue ? 'text-rose-600' : 'text-slate-600'
                          }`}
                        >
                          {t.dueDate ? formatDateShort(t.dueDate.slice(0, 10)) : '—'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
              <span>
                Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="saas-btn-secondary px-2.5 py-1 text-xs"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="saas-btn-secondary px-2.5 py-1 text-xs"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Task Modal from Kanban */}
      <Modal
        isOpen={Boolean(quickTask)}
        onClose={() => setQuickTask(null)}
        title={quickTask?.title ?? 'Task'}
        subtitle={`${quickTask?.taskKey ?? ''} • ${quickTask?.project?.name ?? ''}`}
      >
        {quickTask && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2">
              <Badge label={quickTask.status} className={TASK_BADGE[quickTask.status]} />
              <Badge label={quickTask.priority} className={PRIORITY_STYLES[quickTask.priority]} />
            </div>
            <p className="text-slate-600 leading-relaxed">
              {quickTask.description || 'No description provided.'}
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setQuickTask(null)}
                className="saas-btn-secondary"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const tid = quickTask.id;
                  setQuickTask(null);
                  navigate(`/tasks/${tid}`);
                }}
                className="saas-btn-primary"
              >
                Open Full Task Workspace
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
