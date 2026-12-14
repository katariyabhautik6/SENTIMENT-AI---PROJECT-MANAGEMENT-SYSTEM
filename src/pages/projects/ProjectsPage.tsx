import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpDown,
  Calendar,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  LayoutGrid,
  List,
  Lock,
  Plus,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { ModuleTabs, PROJECTS_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { useAuth } from '@/context/AuthContext';
import { apiClient } from '@/services/apiClient';
import type { EmployeeUser } from '@/types/auth';
import type {
  ProjectApi,
  ProjectPriorityApi,
  ProjectStatusApi,
  ProjectTypeApi,
} from '@/types/projectApi';
import { formatDateShort, getInitials } from '@/utils/formatters';
import { PRIORITY_DOT_COLORS, PRIORITY_STYLES } from '@/utils/statusStyles';

const PROJECT_TYPES: ProjectTypeApi[] = [
  'Website Development',
  'Web Application',
  'AI/ML Project',
  'Mobile Application',
  'QA & Testing',
  'Custom Software',
];

const PROJECT_STATUSES: ProjectStatusApi[] = [
  'Planning',
  'Active',
  'On Hold',
  'In Review',
  'Completed',
  'Cancelled',
];

const PROJECT_PRIORITIES: ProjectPriorityApi[] = ['Low', 'Medium', 'High', 'Urgent'];

const STATUS_BADGE_MAP: Record<ProjectStatusApi, string> = {
  Planning: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
  Active: 'bg-blue-50 text-blue-700 border-blue-200/80',
  'On Hold': 'bg-slate-100 text-slate-600 border-slate-200',
  'In Review': 'bg-amber-50 text-amber-700 border-amber-200/80',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  Cancelled: 'bg-rose-50 text-rose-700 border-rose-200/80',
};

interface ProjectsResponse {
  items: ProjectApi[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

interface ProjectsPageProps {
  scope?: 'all' | 'my';
}

export function ProjectsPage({ scope = 'all' }: ProjectsPageProps) {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const canCreate = hasPermission('projects:manage');

  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [search, setSearch] = useState('');
  const [projectType, setProjectType] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [managerId, setManagerId] = useState('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'deadline'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);

  const queryParams = new URLSearchParams({
    scope,
    page: String(page),
    limit: '9',
    sortBy,
    sortOrder,
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(projectType ? { projectType } : {}),
    ...(status ? { status } : {}),
    ...(priority ? { priority } : {}),
    ...(managerId ? { managerId } : {}),
  });

  const { data, isLoading, isError, error } = useQuery<ProjectsResponse>({
    queryKey: [
      'projects',
      scope,
      { search, projectType, status, priority, managerId, sortBy, sortOrder, page },
    ],
    queryFn: () => apiClient.get<ProjectsResponse>(`/projects?${queryParams.toString()}`),
  });

  const { data: managersData } = useQuery<{ items: EmployeeUser[] }>({
    queryKey: ['employees', 'pm-filter'],
    queryFn: () => apiClient.get<{ items: EmployeeUser[] }>('/users?limit=50'),
    enabled: hasPermission('users:read'),
  });

  const projects = data?.items ?? [];
  const pagination = data?.pagination ?? { total: 0, page: 1, limit: 9, totalPages: 1 };

  return (
    <div className="space-y-5">
      <PageHeader
        title={scope === 'my' ? 'My Projects' : 'All Projects'}
        description={
          scope === 'my'
            ? 'Projects where you serve as Manager, Team Lead, or assigned team member.'
            : 'Company project portfolio filtered by your role and project visibility permissions.'
        }
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-[10px] border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Grid
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label="Table view"
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  viewMode === 'table'
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Table
              </button>
            </div>

            {canCreate && (
              <Link to="/projects/new" className="saas-btn-primary">
                <Plus className="h-4 w-4" />
                <span>Create Project</span>
              </Link>
            )}
          </div>
        }
      />

      <ModuleTabs tabs={PROJECTS_MODULE_TABS} />

      {/* Search, Filters & Sorting */}
      <div className="saas-card p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search name, project code, or client..."
            />
          </div>

          <select
            aria-label="Filter by Project Type"
            value={projectType}
            onChange={(e) => {
              setProjectType(e.target.value);
              setPage(1);
            }}
            className="saas-input py-1.5 text-xs"
          >
            <option value="">All Types</option>
            {PROJECT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="saas-input py-1.5 text-xs"
          >
            <option value="">All Statuses</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Priority"
            value={priority}
            onChange={(e) => {
              setPriority(e.target.value);
              setPage(1);
            }}
            className="saas-input py-1.5 text-xs"
          >
            <option value="">All Priorities</option>
            {PROJECT_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Project Manager"
            value={managerId}
            onChange={(e) => {
              setManagerId(e.target.value);
              setPage(1);
            }}
            className="saas-input py-1.5 text-xs"
          >
            <option value="">All Managers</option>
            {(managersData?.items ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
          <span>
            <strong className="text-slate-800">{pagination.total}</strong> authorized project(s)
          </span>
          <div className="flex items-center gap-2">
            <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
            <span>Sort by:</span>
            <select
              aria-label="Sort field"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'createdAt' | 'deadline')}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
            >
              <option value="createdAt">Created Date</option>
              <option value="deadline">Deadline</option>
            </select>
            <select
              aria-label="Sort order"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'asc' | 'desc')}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
            >
              <option value="desc">Newest / Latest</option>
              <option value="asc">Oldest / Earliest</option>
            </select>
          </div>
        </div>
      </div>

      {/* Loading / Error / Empty / Grid or Table */}
      {isLoading ? (
        <div className="saas-card p-12 text-center text-sm text-slate-500">
          Loading projects...
        </div>
      ) : isError ? (
        <div className="saas-card p-10 text-center text-sm text-rose-600">
          {error instanceof Error ? error.message : 'Unable to load projects.'}
        </div>
      ) : projects.length === 0 ? (
        <div className="saas-card p-12 text-center space-y-3">
          <FolderKanban className="mx-auto h-9 w-9 text-slate-300" />
          <div>
            <p className="text-sm font-semibold text-slate-900">No Projects Found</p>
            <p className="mt-1 text-xs text-slate-500">
              Adjust your search/filters or create a new project to get started.
            </p>
          </div>
          {canCreate && (
            <Link to="/projects/new" className="saas-btn-primary inline-flex text-xs">
              <Plus className="h-3.5 w-3.5" />
              Create Project
            </Link>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((proj) => (
            <div
              key={proj.id}
              onClick={() => navigate(`/projects/${proj.id}`)}
              className="saas-card saas-card-hover cursor-pointer p-5 flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {proj.projectCode}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      <Lock className="h-2.5 w-2.5" />
                      {proj.visibility}
                    </span>
                  </div>
                  <Badge
                    label={proj.status}
                    className={STATUS_BADGE_MAP[proj.status]}
                  />
                </div>

                <h3 className="mt-3 text-sm font-semibold text-slate-900 group-hover:text-blue-600 transition-colors line-clamp-1">
                  {proj.name}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">{proj.projectType}</p>

                <div className="mt-3 flex items-center gap-2">
                  <Badge
                    label={proj.priority}
                    className={PRIORITY_STYLES[proj.priority]}
                    dotColor={PRIORITY_DOT_COLORS[proj.priority]}
                  />
                  <span className="text-[11px] text-slate-500">
                    {proj.taskStats.completed}/{proj.taskStats.total} tasks done
                  </span>
                </div>

                <div className="mt-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500">Progress</span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {proj.progress}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        proj.progress === 100 ? 'bg-emerald-500' : 'bg-blue-600'
                      }`}
                      style={{ width: `${proj.progress}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[10px] font-semibold text-white">
                    {getInitials(proj.projectManager?.fullName ?? 'PM')}
                  </span>
                  <span className="truncate text-slate-700 font-medium">
                    {proj.projectManager?.fullName ?? 'Unassigned'}
                  </span>
                </div>

                <div className="flex items-center -space-x-1.5 shrink-0">
                  {proj.members.slice(0, 3).map((m) => (
                    <span
                      key={m.id}
                      title={m.fullName}
                      className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-slate-700 text-[9px] font-semibold text-white"
                    >
                      {getInitials(m.fullName)}
                    </span>
                  ))}
                  {proj.memberCount > 3 && (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-slate-200 text-[9px] font-semibold text-slate-700">
                      +{proj.memberCount - 3}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  {formatDateShort(proj.startDate.slice(0, 10))}
                </span>
                <span>Due {formatDateShort(proj.deadline.slice(0, 10))}</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="saas-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Project Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Manager</th>
                  <th className="px-4 py-3">Members</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">Start</th>
                  <th className="px-4 py-3 text-right">Deadline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {projects.map((proj) => (
                  <tr
                    key={proj.id}
                    onClick={() => navigate(`/projects/${proj.id}`)}
                    className="cursor-pointer hover:bg-slate-50/90 transition-colors"
                  >
                    <td className="px-4 py-3 font-semibold text-slate-700 whitespace-nowrap">
                      {proj.projectCode}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{proj.name}</td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {proj.projectType}
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                      {proj.projectManager?.fullName ?? 'Unassigned'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{proj.memberCount}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge
                        label={proj.priority}
                        className={PRIORITY_STYLES[proj.priority]}
                        dotColor={PRIORITY_DOT_COLORS[proj.priority]}
                      />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge label={proj.status} className={STATUS_BADGE_MAP[proj.status]} />
                    </td>
                    <td className="px-4 py-3 min-w-[110px]">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full bg-blue-600 rounded-full"
                            style={{ width: `${proj.progress}%` }}
                          />
                        </div>
                        <span className="font-semibold text-slate-700 tabular-nums">
                          {proj.progress}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {formatDateShort(proj.startDate.slice(0, 10))}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-700 whitespace-nowrap">
                      {formatDateShort(proj.deadline.slice(0, 10))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="saas-btn-secondary px-2.5 py-1.5 text-xs"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="saas-btn-secondary px-2.5 py-1.5 text-xs"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
