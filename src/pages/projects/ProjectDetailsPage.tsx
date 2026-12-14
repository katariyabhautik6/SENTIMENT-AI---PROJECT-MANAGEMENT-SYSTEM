import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Archive,
  ArrowLeft,
  Calendar,
  Edit3,
  FileText,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Dropdown } from '@/components/common/Dropdown';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type { EmployeeUser } from '@/types/auth';
import type {
  ProjectActivityApi,
  ProjectApi,
  ProjectDiscussionApi,
  ProjectFileApi,
  ProjectMemberApi,
  ProjectMemberRoleApi,
  ProjectPriorityApi,
  ProjectStatusApi,
  ProjectTaskApi,
  ProjectTimelineItemApi,
  TaskBoardStatusApi,
} from '@/types/projectApi';
import { formatDateShort, getInitials } from '@/utils/formatters';
import { PRIORITY_DOT_COLORS, PRIORITY_STYLES } from '@/utils/statusStyles';

type TabKey =
  | 'overview'
  | 'tasks'
  | 'board'
  | 'timeline'
  | 'team'
  | 'files'
  | 'discussions'
  | 'activity';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'board', label: 'Board' },
  { key: 'timeline', label: 'Timeline' },
  { key: 'team', label: 'Team' },
  { key: 'files', label: 'Files' },
  { key: 'discussions', label: 'Discussions' },
  { key: 'activity', label: 'Activity' },
];

const BOARD_COLUMNS: TaskBoardStatusApi[] = [
  'Backlog',
  'To Do',
  'In Progress',
  'In Review',
  'Blocked',
  'Completed',
];

const PROJECT_STATUS_LIST: ProjectStatusApi[] = [
  'Planning',
  'Active',
  'On Hold',
  'In Review',
  'Completed',
  'Cancelled',
];

const MEMBER_ROLES: ProjectMemberRoleApi[] = [
  'Project Manager',
  'Team Lead',
  'Developer',
  'Designer',
  'QA Tester',
  'AI/ML Engineer',
  'Observer',
];

const STATUS_BADGE: Record<ProjectStatusApi, string> = {
  Planning: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
  Active: 'bg-blue-50 text-blue-700 border-blue-200/80',
  'On Hold': 'bg-slate-100 text-slate-600 border-slate-200',
  'In Review': 'bg-amber-50 text-amber-700 border-amber-200/80',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  Cancelled: 'bg-rose-50 text-rose-700 border-rose-200/80',
};

interface ProjectDetailsResponse {
  project: ProjectApi;
  permissions: {
    canManage: boolean;
    canUpdateTasks: boolean;
  };
}

export function ProjectDetailsPage({ defaultTab }: { defaultTab?: TabKey }) {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const initialTab = (searchParams.get('tab') as TabKey) || defaultTab || 'overview';
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Task filters & modal
  const [taskSearch, setTaskSearch] = useState('');
  const [taskStatusFilter, setTaskStatusFilter] = useState('');
  const [taskPriorityFilter, setTaskPriorityFilter] = useState('');
  const [taskSort, setTaskSort] = useState<'dueDate' | 'newest'>('newest');
  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [newTaskStatus, setNewTaskStatus] = useState<TaskBoardStatusApi>('To Do');
  const [newTaskPriority, setNewTaskPriority] = useState<ProjectPriorityApi>('Medium');
  const [newTaskAssignee, setNewTaskAssignee] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');
  const [newTaskMilestone, setNewTaskMilestone] = useState(false);

  // Member modal
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [memberUserId, setMemberUserId] = useState('');
  const [memberRole, setMemberRole] = useState<ProjectMemberRoleApi>('Developer');
  const [memberError, setMemberError] = useState<string | null>(null);

  // File modal
  const [addFileOpen, setAddFileOpen] = useState(false);
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState('PDF Specification');
  const [fileAccess, setFileAccess] = useState<'All Members' | 'Managers Only' | 'Restricted'>('All Members');
  const [fileNotes, setFileNotes] = useState('');

  // Discussion input
  const [discussionMsg, setDiscussionMsg] = useState('');

  // Archive confirm modal
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);

  const switchTab = (tab: TabKey) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const { data: projectData, isLoading, isError, error } = useQuery<ProjectDetailsResponse>({
    queryKey: ['project', id],
    queryFn: () => apiClient.get<ProjectDetailsResponse>(`/projects/${id}`),
    enabled: Boolean(id),
  });

  const { data: tasksData } = useQuery<{ items: ProjectTaskApi[] }>({
    queryKey: ['project-tasks', id],
    queryFn: () => apiClient.get<{ items: ProjectTaskApi[] }>(`/projects/${id}/tasks`),
    enabled: Boolean(id && projectData),
  });

  const { data: membersData } = useQuery<{ items: ProjectMemberApi[] }>({
    queryKey: ['project-members', id],
    queryFn: () => apiClient.get<{ items: ProjectMemberApi[] }>(`/projects/${id}/members`),
    enabled: Boolean(id && projectData),
  });

  const { data: activitiesData } = useQuery<{ items: ProjectActivityApi[] }>({
    queryKey: ['project-activities', id],
    queryFn: () => apiClient.get<{ items: ProjectActivityApi[] }>(`/projects/${id}/activities`),
    enabled: Boolean(id && projectData),
  });

  const { data: timelineData } = useQuery<{ items: ProjectTimelineItemApi[] }>({
    queryKey: ['project-timeline', id],
    queryFn: () => apiClient.get<{ items: ProjectTimelineItemApi[] }>(`/projects/${id}/timeline`),
    enabled: Boolean(id && projectData && activeTab === 'timeline'),
  });

  const { data: filesData } = useQuery<{ items: ProjectFileApi[] }>({
    queryKey: ['project-files', id],
    queryFn: () => apiClient.get<{ items: ProjectFileApi[] }>(`/projects/${id}/files`),
    enabled: Boolean(id && projectData && activeTab === 'files'),
  });

  const { data: discussionsData } = useQuery<{ items: ProjectDiscussionApi[] }>({
    queryKey: ['project-discussions', id],
    queryFn: () => apiClient.get<{ items: ProjectDiscussionApi[] }>(`/projects/${id}/discussions`),
    enabled: Boolean(id && projectData && activeTab === 'discussions'),
  });

  const { data: directoryUsers } = useQuery<{ items: EmployeeUser[] }>({
    queryKey: ['employees', 'project-member-picker'],
    queryFn: () => apiClient.get<{ items: EmployeeUser[] }>('/users?limit=50&status=ACTIVE'),
    enabled: Boolean(projectData?.permissions.canManage && hasPermission('users:read')),
  });

  const invalidateProjectAll = () => {
    queryClient.invalidateQueries({ queryKey: ['project', id] });
    queryClient.invalidateQueries({ queryKey: ['projects'] });
    queryClient.invalidateQueries({ queryKey: ['project-tasks', id] });
    queryClient.invalidateQueries({ queryKey: ['project-members', id] });
    queryClient.invalidateQueries({ queryKey: ['project-activities', id] });
    queryClient.invalidateQueries({ queryKey: ['project-timeline', id] });
  };

  const statusMutation = useMutation({
    mutationFn: (nextStatus: ProjectStatusApi) =>
      apiClient.patch(`/projects/${id}/status`, { status: nextStatus }),
    onSuccess: () => {
      invalidateProjectAll();
      setBannerMsg('Project status updated.');
    },
  });

  const archiveMutation = useMutation({
    mutationFn: () => apiClient.delete<{ archived?: boolean; deleted?: boolean }>(`/projects/${id}`),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      if (res.deleted) {
        navigate('/projects');
      } else {
        setArchiveConfirmOpen(false);
        invalidateProjectAll();
        setBannerMsg('Project safely archived due to existing tasks/activity history.');
      }
    },
  });

  const createTaskMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/projects/${id}/tasks`, {
        title: newTaskTitle,
        description: newTaskDesc,
        status: newTaskStatus,
        priority: newTaskPriority,
        assigneeId: newTaskAssignee || null,
        dueDate: newTaskDue || null,
        isMilestone: newTaskMilestone,
      }),
    onSuccess: () => {
      setCreateTaskOpen(false);
      setNewTaskTitle('');
      setNewTaskDesc('');
      setNewTaskDue('');
      setNewTaskMilestone(false);
      invalidateProjectAll();
      setBannerMsg('Task created and project progress recalculated.');
    },
  });

  const moveTaskMutation = useMutation({
    mutationFn: ({ taskId, status }: { taskId: string; status: TaskBoardStatusApi }) =>
      apiClient.patch(`/projects/${id}/tasks/${taskId}/status`, { status }),
    onSuccess: () => {
      invalidateProjectAll();
    },
  });

  const addMemberMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/projects/${id}/members`, {
        userId: memberUserId,
        projectRole: memberRole,
      }),
    onSuccess: () => {
      setMemberError(null);
      setAddMemberOpen(false);
      setMemberUserId('');
      invalidateProjectAll();
    },
    onError: (err) => {
      setMemberError(err instanceof ApiError ? err.message : 'Unable to add member.');
    },
  });

  const updateMemberRoleMutation = useMutation({
    mutationFn: ({ userId, nextRole }: { userId: string; nextRole: ProjectMemberRoleApi }) =>
      apiClient.patch(`/projects/${id}/members/${userId}`, { projectRole: nextRole }),
    onSuccess: () => {
      invalidateProjectAll();
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) => apiClient.delete(`/projects/${id}/members/${userId}`),
    onSuccess: () => {
      invalidateProjectAll();
    },
  });

  const addFileMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/projects/${id}/files`, {
        fileName,
        fileType,
        accessLevel: fileAccess,
        notes: fileNotes,
      }),
    onSuccess: () => {
      setAddFileOpen(false);
      setFileName('');
      setFileNotes('');
      queryClient.invalidateQueries({ queryKey: ['project-files', id] });
      queryClient.invalidateQueries({ queryKey: ['project-activities', id] });
    },
  });

  const postDiscussionMutation = useMutation({
    mutationFn: () => apiClient.post(`/projects/${id}/discussions`, { message: discussionMsg }),
    onSuccess: () => {
      setDiscussionMsg('');
      queryClient.invalidateQueries({ queryKey: ['project-discussions', id] });
      queryClient.invalidateQueries({ queryKey: ['project-activities', id] });
    },
  });

  if (isLoading) {
    return (
      <div className="saas-card p-12 text-center text-sm text-slate-500">
        Loading project workspace...
      </div>
    );
  }

  if (isError || !projectData?.project) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <div className="saas-card max-w-md p-8 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-base font-semibold text-slate-900">Project Unavailable</h2>
          <p className="text-xs text-slate-500">
            {error instanceof Error
              ? error.message
              : 'You do not have permission to access this project.'}
          </p>
          <Link to="/projects" className="saas-btn-primary inline-flex text-xs">
            Back to All Projects
          </Link>
        </div>
      </div>
    );
  }

  const { project, permissions } = projectData;
  const tasks = tasksData?.items ?? [];
  const members = membersData?.items ?? [];
  const activities = activitiesData?.items ?? [];

  const filteredTasks = tasks
    .filter((t) => {
      const q = taskSearch.trim().toLowerCase();
      const matchQ = !q || t.title.toLowerCase().includes(q) || t.taskKey.toLowerCase().includes(q);
      const matchStatus = !taskStatusFilter || t.status === taskStatusFilter;
      const matchPrio = !taskPriorityFilter || t.priority === taskPriorityFilter;
      return matchQ && matchStatus && matchPrio;
    })
    .sort((a, b) => {
      if (taskSort === 'dueDate') {
        return (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999');
      }
      return b.createdAt.localeCompare(a.createdAt);
    });

  const availableMembersToAdd = (directoryUsers?.items ?? []).filter(
    (u) => !members.some((m) => m.userId === u.id)
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <Link
          to="/projects"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to All Projects
        </Link>
      </div>

      {bannerMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 flex items-center justify-between">
          <span>{bannerMsg}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Project Workspace Header */}
      <div className="saas-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                {project.projectCode}
              </span>
              <Badge label={project.status} className={STATUS_BADGE[project.status]} />
              <Badge
                label={`${project.priority} Priority`}
                className={PRIORITY_STYLES[project.priority]}
                dotColor={PRIORITY_DOT_COLORS[project.priority]}
              />
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {project.visibility}
              </span>
            </div>

            <h2 className="text-xl font-bold tracking-tight text-slate-900">{project.name}</h2>
            <p className="text-xs text-slate-500">
              {project.projectType}
              {project.clientName ? ` • ${project.clientName}` : ''} • Manager:{' '}
              <strong className="text-slate-700">
                {project.projectManager?.fullName ?? 'Unassigned'}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permissions.canManage && (
              <>
                <Link to={`/projects/${project.id}/edit`} className="saas-btn-secondary text-xs">
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit Project</span>
                </Link>

                <Dropdown
                  align="right"
                  menuClassName="w-56"
                  trigger={({ toggle }) => (
                    <button
                      type="button"
                      onClick={toggle}
                      aria-label="More actions"
                      className="saas-btn-secondary px-2.5 py-2"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  )}
                >
                  {(close) => (
                    <div className="p-1.5 text-xs">
                      <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Quick Status
                      </p>
                      {PROJECT_STATUS_LIST.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            close();
                            statusMutation.mutate(st);
                          }}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 hover:bg-slate-50 ${
                            project.status === st ? 'font-semibold text-blue-600' : 'text-slate-700'
                          }`}
                        >
                          <span>{st}</span>
                        </button>
                      ))}
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          setArchiveConfirmOpen(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-rose-600 hover:bg-rose-50"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        <span>Archive / Cancel Project</span>
                      </button>
                    </div>
                  )}
                </Dropdown>
              </>
            )}
          </div>
        </div>

        {/* Real Calculated Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">
              Calculated Project Progress ({project.taskStats.completed} of {project.taskStats.total}{' '}
              active tasks completed)
            </span>
            <span className="font-bold text-blue-600 tabular-nums">{project.progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                project.progress === 100 ? 'bg-emerald-500' : 'bg-blue-600'
              }`}
              style={{ width: `${project.progress}%` }}
            />
          </div>
        </div>

        {/* Workspace Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 pt-3 -mb-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => switchTab(t.key)}
              className={`rounded-[10px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === t.key
                  ? 'bg-blue-50 text-blue-600'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB A: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8 space-y-5">
            <div className="saas-card p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Project Description</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {project.description || 'No description provided.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="saas-card p-4">
                <p className="text-[11px] text-slate-500">Total Tasks</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{tasks.length}</p>
              </div>
              <div className="saas-card p-4">
                <p className="text-[11px] text-slate-500">Completed</p>
                <p className="mt-1 text-xl font-bold text-emerald-600">
                  {tasks.filter((t) => t.status === 'Completed').length}
                </p>
              </div>
              <div className="saas-card p-4">
                <p className="text-[11px] text-slate-500">Blocked</p>
                <p className="mt-1 text-xl font-bold text-rose-600">
                  {tasks.filter((t) => t.status === 'Blocked').length}
                </p>
              </div>
              <div className="saas-card p-4">
                <p className="text-[11px] text-slate-500">Members</p>
                <p className="mt-1 text-xl font-bold text-blue-600">{members.length}</p>
              </div>
            </div>

            <div className="saas-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Upcoming Task Deadlines</h3>
                <button
                  type="button"
                  onClick={() => switchTab('tasks')}
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  View all tasks
                </button>
              </div>
              {tasks.filter((t) => t.status !== 'Completed' && t.dueDate).length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No open task deadlines scheduled.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {tasks
                    .filter((t) => t.status !== 'Completed' && t.dueDate)
                    .slice(0, 4)
                    .map((t) => (
                      <div key={t.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <span className="font-semibold text-slate-400 mr-1.5">{t.taskKey}</span>
                          <span className="font-medium text-slate-800">{t.title}</span>
                        </div>
                        <span className="text-slate-500">
                          {t.dueDate ? formatDateShort(t.dueDate.slice(0, 10)) : '—'}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-5">
            <div className="saas-card p-5 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900">Key Configuration</h3>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Start Date</span>
                <span className="font-medium text-slate-900">
                  {formatDateShort(project.startDate.slice(0, 10))}
                </span>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Deadline</span>
                <span className="font-medium text-slate-900">
                  {formatDateShort(project.deadline.slice(0, 10))}
                </span>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Project Manager</span>
                <span className="font-medium text-slate-900">
                  {project.projectManager?.fullName ?? 'Unassigned'}
                </span>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Team Lead</span>
                <span className="font-medium text-slate-900">
                  {project.teamLead?.fullName ?? 'Unassigned'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Assigned Team</span>
                <span className="font-medium text-slate-900">
                  {project.team?.name ?? 'None'}
                </span>
              </div>
            </div>

            <div className="saas-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Recent Activity</h3>
                <button
                  type="button"
                  onClick={() => switchTab('activity')}
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  View all
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {activities.slice(0, 4).map((act) => (
                  <div key={act.id} className="py-2 text-xs">
                    <p className="font-semibold text-slate-800">{act.action}</p>
                    <p className="text-[11px] text-slate-500">
                      {act.actor?.fullName ?? 'System'} •{' '}
                      {new Date(act.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB B: TASKS */}
      {activeTab === 'tasks' && (
        <div className="saas-card overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                value={taskSearch}
                onChange={setTaskSearch}
                placeholder="Search project tasks..."
                className="w-full sm:w-52"
              />
              <select
                value={taskStatusFilter}
                onChange={(e) => setTaskStatusFilter(e.target.value)}
                className="saas-input py-1.5 text-xs w-36"
              >
                <option value="">All Stages</option>
                {BOARD_COLUMNS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={taskPriorityFilter}
                onChange={(e) => setTaskPriorityFilter(e.target.value)}
                className="saas-input py-1.5 text-xs w-36"
              >
                <option value="">All Priorities</option>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
              <select
                value={taskSort}
                onChange={(e) => setTaskSort(e.target.value as 'dueDate' | 'newest')}
                className="saas-input py-1.5 text-xs w-36"
              >
                <option value="newest">Sort: Newest</option>
                <option value="dueDate">Sort: Due Date</option>
              </select>
            </div>

            {permissions.canUpdateTasks && (
              <button
                type="button"
                onClick={() => setCreateTaskOpen(true)}
                className="saas-btn-primary text-xs shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Task</span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Key</th>
                  <th className="px-4 py-3">Task Title</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3 text-right">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No tasks found in this project.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-semibold text-slate-500">{t.taskKey}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {t.title}
                        {t.isMilestone && (
                          <span className="ml-2 rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                            Milestone
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {t.assignee?.fullName ?? 'Unassigned'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          label={t.priority}
                          className={PRIORITY_STYLES[t.priority]}
                          dotColor={PRIORITY_DOT_COLORS[t.priority]}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <select
                          disabled={!permissions.canUpdateTasks}
                          value={t.status}
                          onChange={(e) =>
                            moveTaskMutation.mutate({
                              taskId: t.id,
                              status: e.target.value as TaskBoardStatusApi,
                            })
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                        >
                          {BOARD_COLUMNS.map((col) => (
                            <option key={col} value={col}>
                              {col}
                            </option>
                          ))}
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500">
                        {t.dueDate ? formatDateShort(t.dueDate.slice(0, 10)) : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB C: BOARD (6-Column Kanban) */}
      {activeTab === 'board' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Drag cards or use stage selectors to move tasks. Moving tasks recalculates project
              progress automatically.
            </p>
            {permissions.canUpdateTasks && (
              <button
                type="button"
                onClick={() => setCreateTaskOpen(true)}
                className="saas-btn-primary text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Task</span>
              </button>
            )}
          </div>

          <div className="flex gap-3.5 overflow-x-auto pb-3">
            {BOARD_COLUMNS.map((column) => {
              const columnTasks = tasks.filter((t) => t.status === column);
              return (
                <div
                  key={column}
                  onDragOver={(e) => {
                    if (permissions.canUpdateTasks) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const droppedTaskId = e.dataTransfer.getData('text/plain');
                    if (droppedTaskId && permissions.canUpdateTasks) {
                      moveTaskMutation.mutate({ taskId: droppedTaskId, status: column });
                    }
                  }}
                  className="w-72 shrink-0 rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 flex flex-col max-h-[600px]"
                >
                  <div className="mb-3 flex items-center justify-between px-1">
                    <span className="text-xs font-semibold text-slate-800">{column}</span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200">
                      {columnTasks.length}
                    </span>
                  </div>

                  <div className="space-y-2.5 overflow-y-auto flex-1">
                    {columnTasks.map((task) => (
                      <div
                        key={task.id}
                        draggable={permissions.canUpdateTasks}
                        onDragStart={(e) => e.dataTransfer.setData('text/plain', task.id)}
                        className="rounded-xl border border-slate-200 bg-white p-3 shadow-card space-y-2 cursor-grab active:cursor-grabbing"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-400">{task.taskKey}</span>
                          <Badge
                            label={task.priority}
                            className={PRIORITY_STYLES[task.priority]}
                          />
                        </div>
                        <p className="text-xs font-semibold text-slate-900 leading-snug">
                          {task.title}
                        </p>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] text-slate-500 truncate max-w-[120px]">
                            {task.assignee?.fullName ?? 'Unassigned'}
                          </span>
                          {permissions.canUpdateTasks && (
                            <select
                              aria-label={`Move ${task.taskKey}`}
                              value={task.status}
                              onChange={(e) =>
                                moveTaskMutation.mutate({
                                  taskId: task.id,
                                  status: e.target.value as TaskBoardStatusApi,
                                })
                              }
                              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-700"
                            >
                              {BOARD_COLUMNS.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB D: TIMELINE */}
      {activeTab === 'timeline' && (
        <div className="saas-card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Project Milestones & Deadlines</h3>
          <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
            {(timelineData?.items ?? []).map((item) => (
              <div key={item.id} className="relative flex items-start justify-between gap-4">
                <span
                  className={`absolute -left-[19px] top-1.5 h-3 w-3 rounded-full ring-4 ring-white ${
                    item.kind === 'start'
                      ? 'bg-emerald-500'
                      : item.kind === 'deadline'
                      ? 'bg-rose-500'
                      : item.kind === 'milestone'
                      ? 'bg-violet-600'
                      : 'bg-blue-600'
                  }`}
                />
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900">
                      {item.taskKey ? `${item.taskKey} • ` : ''}
                      {item.title}
                    </p>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                      <Calendar className="h-3 w-3" />
                      {formatDateShort(String(item.date).slice(0, 10))}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Type: {item.kind.toUpperCase()} • Status: {item.status}
                    {item.assignee ? ` • ${item.assignee.fullName}` : ''}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB E: TEAM (Project Members) */}
      {activeTab === 'team' && (
        <div className="saas-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Project Members ({members.length})</h3>
              <p className="text-xs text-slate-500">
                Project-specific responsibilities are stored separately from company-wide employee roles.
              </p>
            </div>
            {permissions.canManage && (
              <button
                type="button"
                onClick={() => {
                  setMemberError(null);
                  setAddMemberOpen(true);
                }}
                className="saas-btn-primary text-xs"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Add Member</span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">Member</th>
                  <th className="px-4 py-3">Employee ID</th>
                  <th className="px-4 py-3">Company Role</th>
                  <th className="px-4 py-3">Project Responsibility</th>
                  <th className="px-4 py-3">Joined</th>
                  {permissions.canManage && <th className="px-5 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        {m.profileImage ? (
                          <img
                            src={m.profileImage}
                            alt={m.fullName}
                            className="h-7 w-7 rounded-full object-cover"
                          />
                        ) : (
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-[10px] font-semibold text-white">
                            {getInitials(m.fullName)}
                          </span>
                        )}
                        <div>
                          <p className="font-medium text-slate-900">{m.fullName}</p>
                          <p className="text-[11px] text-slate-500">{m.designation}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-700">{m.employeeId}</td>
                    <td className="px-4 py-3">
                      <Badge
                        label={m.companyRole}
                        className="bg-slate-100 text-slate-700 border-slate-200"
                      />
                    </td>
                    <td className="px-4 py-3">
                      {permissions.canManage ? (
                        <select
                          value={m.projectRole}
                          onChange={(e) =>
                            updateMemberRoleMutation.mutate({
                              userId: m.userId,
                              nextRole: e.target.value as ProjectMemberRoleApi,
                            })
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                        >
                          {MEMBER_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge
                          label={m.projectRole}
                          className="bg-blue-50 text-blue-700 border-blue-200"
                        />
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatDateShort(m.joinedAt.slice(0, 10))}
                    </td>
                    {permissions.canManage && (
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          disabled={project.projectManager?.id === m.userId}
                          title="Remove from project"
                          onClick={() => removeMemberMutation.mutate(m.userId)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB F: FILES */}
      {activeTab === 'files' && (
        <div className="saas-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Project Files & Specs</h3>
              <p className="text-xs text-slate-500">
                Attachment metadata and access control scaffold (binary storage in Phase 4/5).
              </p>
            </div>
            {permissions.canUpdateTasks && (
              <button
                type="button"
                onClick={() => setAddFileOpen(true)}
                className="saas-btn-primary text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Register File</span>
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100">
            {(filesData?.items ?? []).length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                <FileText className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                No project files attached yet.
              </div>
            ) : (
              (filesData?.items ?? []).map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-4 px-5 py-3.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{f.fileName}</p>
                    <p className="text-[11px] text-slate-500">
                      {f.fileType} • Uploaded by {f.uploadedBy?.fullName ?? 'Member'} on{' '}
                      {formatDateShort(f.createdAt.slice(0, 10))}
                    </p>
                  </div>
                  <Badge
                    label={f.accessLevel}
                    className="bg-slate-100 text-slate-700 border-slate-200"
                  />
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB G: DISCUSSIONS */}
      {activeTab === 'discussions' && (
        <div className="saas-card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Project Discussions</h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={discussionMsg}
              onChange={(e) => setDiscussionMsg(e.target.value)}
              placeholder="Post an architecture note, blocker, or update..."
              className="saas-input flex-1"
            />
            <button
              type="button"
              disabled={!discussionMsg.trim() || postDiscussionMutation.isPending}
              onClick={() => postDiscussionMutation.mutate()}
              className="saas-btn-primary shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Post</span>
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {(discussionsData?.items ?? []).length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                <MessageSquare className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                Start the conversation for {project.projectCode}.
              </div>
            ) : (
              (discussionsData?.items ?? []).map((d) => (
                <div key={d.id} className="py-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {d.author?.fullName ?? 'Member'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(d.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">{d.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB H: ACTIVITY */}
      {activeTab === 'activity' && (
        <div className="saas-card p-5 space-y-4">
          <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Activity className="h-4 w-4 text-blue-600" />
            Chronological Project Activity
          </h3>
          <div className="divide-y divide-slate-100">
            {activities.map((a) => (
              <div key={a.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">{a.action}</p>
                  <p className="text-[11px] text-slate-500">
                    {a.actor?.fullName ?? 'System'} • {a.entityType} •{' '}
                    {JSON.stringify(a.metadata)}
                  </p>
                </div>
                <span className="shrink-0 text-[11px] text-slate-400">
                  {new Date(a.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create Task Modal */}
      <Modal
        isOpen={createTaskOpen}
        onClose={() => setCreateTaskOpen(false)}
        title="Create Project Task"
        subtitle={`Task will be scoped to ${project.projectCode} and recalculate progress automatically.`}
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Task Title *</label>
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              className="saas-input"
              placeholder="e.g., Implement API rate limiting middleware"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={newTaskDesc}
              onChange={(e) => setNewTaskDesc(e.target.value)}
              className="saas-input resize-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Stage</label>
              <select
                value={newTaskStatus}
                onChange={(e) => setNewTaskStatus(e.target.value as TaskBoardStatusApi)}
                className="saas-input"
              >
                {BOARD_COLUMNS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={newTaskPriority}
                onChange={(e) => setNewTaskPriority(e.target.value as ProjectPriorityApi)}
                className="saas-input"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Assignee</label>
              <select
                value={newTaskAssignee}
                onChange={(e) => setNewTaskAssignee(e.target.value)}
                className="saas-input"
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Due Date</label>
              <input
                type="date"
                value={newTaskDue}
                onChange={(e) => setNewTaskDue(e.target.value)}
                className="saas-input"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={newTaskMilestone}
              onChange={(e) => setNewTaskMilestone(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Mark as Milestone on Project Timeline</span>
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCreateTaskOpen(false)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!newTaskTitle.trim() || createTaskMutation.isPending}
              onClick={() => createTaskMutation.mutate()}
              className="saas-btn-primary"
            >
              Create Task
            </button>
          </div>
        </div>
      </Modal>

      {/* Add Member Modal */}
      <Modal
        isOpen={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        title="Add Project Member"
        subtitle="Assign an employee and set their project-specific responsibility."
      >
        <div className="space-y-4 text-xs">
          {memberError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {memberError}
            </div>
          )}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Employee</label>
            <select
              value={memberUserId}
              onChange={(e) => setMemberUserId(e.target.value)}
              className="saas-input"
            >
              <option value="">Select employee...</option>
              {availableMembersToAdd.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.employeeId})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Project Role</label>
            <select
              value={memberRole}
              onChange={(e) => setMemberRole(e.target.value as ProjectMemberRoleApi)}
              className="saas-input"
            >
              {MEMBER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddMemberOpen(false)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!memberUserId || addMemberMutation.isPending}
              onClick={() => addMemberMutation.mutate()}
              className="saas-btn-primary"
            >
              {addMemberMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Add to Project</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* Register File Metadata Modal */}
      <Modal
        isOpen={addFileOpen}
        onClose={() => setAddFileOpen(false)}
        title="Register Project File"
        subtitle="Record document metadata and member access permissions."
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">File Name *</label>
            <input
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="e.g., Architecture_Spec_v2.pdf"
              className="saas-input"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Document Type</label>
              <input
                type="text"
                value={fileType}
                onChange={(e) => setFileType(e.target.value)}
                className="saas-input"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Access Permission</label>
              <select
                value={fileAccess}
                onChange={(e) =>
                  setFileAccess(e.target.value as 'All Members' | 'Managers Only' | 'Restricted')
                }
                className="saas-input"
              >
                <option value="All Members">All Members</option>
                <option value="Managers Only">Managers Only</option>
                <option value="Restricted">Restricted</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={fileNotes}
              onChange={(e) => setFileNotes(e.target.value)}
              className="saas-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddFileOpen(false)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!fileName.trim() || addFileMutation.isPending}
              onClick={() => addFileMutation.mutate()}
              className="saas-btn-primary"
            >
              Save File Record
            </button>
          </div>
        </div>
      </Modal>

      {/* Archive / Cancel Confirmation Modal */}
      <Modal
        isOpen={archiveConfirmOpen}
        onClose={() => setArchiveConfirmOpen(false)}
        title="Archive or Cancel Project"
        subtitle="Projects with tasks, files, or activity history are safely archived rather than permanently deleted."
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600 leading-relaxed">
            Confirming will archive <strong>{project.name}</strong> ({project.projectCode}).
            Historical tasks and audit logs remain preserved.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setArchiveConfirmOpen(false)}
              className="saas-btn-secondary"
            >
              Keep Active
            </button>
            <button
              type="button"
              disabled={archiveMutation.isPending}
              onClick={() => archiveMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700"
            >
              Confirm Archive
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
