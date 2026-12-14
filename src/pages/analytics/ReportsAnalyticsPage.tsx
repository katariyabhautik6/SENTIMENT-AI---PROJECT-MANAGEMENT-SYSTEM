import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { apiClient } from '@/services/apiClient';
import type { DepartmentSummary, EmployeeUser, TeamSummary } from '@/types/auth';
import type { ProjectApi } from '@/types/projectApi';

interface AnalyticsResponse {
  projectAnalytics: {
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    onHoldProjects: number;
    delayedProjects: number;
    completionPercentage: number;
    statusDistribution: { name: string; count: number }[];
    projectProgress: { id: string; projectCode: string; name: string; status: string; progress: number }[];
  };
  taskAnalytics: {
    totalTasks: number;
    completedTasks: number;
    inProgressTasks: number;
    overdueTasks: number;
    blockedTasks: number;
    awaitingReviewTasks: number;
    statusDistribution: { name: string; count: number }[];
    priorityDistribution: { priority: string; count: number }[];
    completedOverTime: { month: string; completed: number }[];
    overdueByProject: { project: string; overdue: number }[];
  };
  teamAnalytics: {
    team: string;
    assigned: number;
    completed: number;
    pending: number;
    delayed: number;
    productivityPct: number;
  }[];
  employeeWorkReports: {
    employeeId: string;
    employeeName: string;
    projectName: string;
    tasksCompleted: number;
    activeWorkload: number;
    hoursLogged: number;
    latestDwrStatus: string;
  }[];
  timeAnalytics: {
    totalLoggedHours: number;
    weeklyHours: number;
    monthlyHours: number;
    byProject: { label: string; hours: number }[];
    byTask: { label: string; hours: number }[];
    byEmployee: { label: string; hours: number }[];
  };
}

const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#6366F1', '#EF4444', '#94A3B8'];

export function ReportsAnalyticsPage() {
  const { hasPermission } = useAuth();

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [projectId, setProjectId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [taskStatus, setTaskStatus] = useState('');

  const params = new URLSearchParams({
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    ...(projectId ? { projectId } : {}),
    ...(departmentId ? { departmentId } : {}),
    ...(teamId ? { teamId } : {}),
    ...(employeeId ? { employeeId } : {}),
    ...(taskStatus ? { taskStatus } : {}),
  });

  const { data, isLoading } = useQuery<AnalyticsResponse>({
    queryKey: ['analytics', { startDate, endDate, projectId, departmentId, teamId, employeeId, taskStatus }],
    queryFn: () => apiClient.get<AnalyticsResponse>(`/analytics/overview?${params.toString()}`),
  });

  const { data: projectsData } = useQuery<{ items: ProjectApi[] }>({
    queryKey: ['projects', 'analytics'],
    queryFn: () => apiClient.get<{ items: ProjectApi[] }>('/projects?limit=50'),
  });
  const { data: deptsData } = useQuery<{ items: DepartmentSummary[] }>({
    queryKey: ['departments', 'analytics'],
    queryFn: () => apiClient.get<{ items: DepartmentSummary[] }>('/departments'),
    enabled: hasPermission('departments:read'),
  });
  const { data: teamsData } = useQuery<{ items: TeamSummary[] }>({
    queryKey: ['teams', 'analytics'],
    queryFn: () => apiClient.get<{ items: TeamSummary[] }>('/teams'),
    enabled: hasPermission('teams:read'),
  });
  const { data: usersData } = useQuery<{ items: EmployeeUser[] }>({
    queryKey: ['employees', 'analytics'],
    queryFn: () => apiClient.get<{ items: EmployeeUser[] }>('/users?limit=50'),
    enabled: hasPermission('users:read'),
  });

  const exportUrl = (format: 'csv' | 'pdf') => {
    const exp = new URLSearchParams(params);
    exp.set('format', format);
    return `/api/analytics/export?${exp.toString()}`;
  };

  const p = data?.projectAnalytics;
  const t = data?.taskAnalytics;
  const tm = data?.timeAnalytics;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Real-time authorized MongoDB metrics across projects, tasks, teams, work reports, and logged hours."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a href={exportUrl('csv')} className="saas-btn-secondary text-xs">
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              <span>Export CSV</span>
            </a>
            <a href={exportUrl('pdf')} className="saas-btn-primary text-xs">
              <Download className="h-3.5 w-3.5" />
              <span>Export PDF</span>
            </a>
          </div>
        }
      />

      {/* Comprehensive Filter Bar */}
      <div className="saas-card p-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7">
        <input
          type="date"
          aria-label="Start date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="saas-input py-1.5 text-xs"
        />
        <input
          type="date"
          aria-label="End date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          className="saas-input py-1.5 text-xs"
        />
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="saas-input py-1.5 text-xs"
        >
          <option value="">All Projects</option>
          {(projectsData?.items ?? []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.projectCode}
            </option>
          ))}
        </select>
        <select
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
          className="saas-input py-1.5 text-xs"
        >
          <option value="">All Departments</option>
          {(deptsData?.items ?? []).map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          className="saas-input py-1.5 text-xs"
        >
          <option value="">All Teams</option>
          {(teamsData?.items ?? []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          className="saas-input py-1.5 text-xs"
        >
          <option value="">All Employees</option>
          {(usersData?.items ?? []).map((u) => (
            <option key={u.id} value={u.id}>
              {u.fullName}
            </option>
          ))}
        </select>
        <select
          value={taskStatus}
          onChange={(e) => setTaskStatus(e.target.value)}
          className="saas-input py-1.5 text-xs"
        >
          <option value="">All Task Statuses</option>
          <option value="To Do">To Do</option>
          <option value="In Progress">In Progress</option>
          <option value="In Review">In Review</option>
          <option value="Blocked">Blocked</option>
          <option value="Completed">Completed</option>
        </select>
      </div>

      {isLoading || !data ? (
        <div className="saas-card p-12 text-center text-sm text-slate-500">
          Computing authorized analytics...
        </div>
      ) : (
        <>
          {/* A. Project Analytics KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="saas-card p-4">
              <p className="text-[11px] text-slate-500">Total Projects</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{p?.totalProjects}</p>
            </div>
            <div className="saas-card p-4">
              <p className="text-[11px] text-slate-500">Active</p>
              <p className="mt-1 text-xl font-bold text-blue-600">{p?.activeProjects}</p>
            </div>
            <div className="saas-card p-4">
              <p className="text-[11px] text-slate-500">Completed</p>
              <p className="mt-1 text-xl font-bold text-emerald-600">{p?.completedProjects}</p>
            </div>
            <div className="saas-card p-4">
              <p className="text-[11px] text-slate-500">On Hold</p>
              <p className="mt-1 text-xl font-bold text-slate-700">{p?.onHoldProjects}</p>
            </div>
            <div className="saas-card p-4">
              <p className="text-[11px] text-slate-500">Delayed</p>
              <p className="mt-1 text-xl font-bold text-rose-600">{p?.delayedProjects}</p>
            </div>
            <div className="saas-card p-4">
              <p className="text-[11px] text-slate-500">Avg Completion</p>
              <p className="mt-1 text-xl font-bold text-indigo-600">{p?.completionPercentage}%</p>
            </div>
          </div>

          {/* B. Task & Time KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            <div className="saas-card p-3.5">
              <p className="text-[11px] text-slate-500">Total Tasks</p>
              <p className="mt-1 text-lg font-bold text-slate-900">{t?.totalTasks}</p>
            </div>
            <div className="saas-card p-3.5">
              <p className="text-[11px] text-slate-500">Completed</p>
              <p className="mt-1 text-lg font-bold text-emerald-600">{t?.completedTasks}</p>
            </div>
            <div className="saas-card p-3.5">
              <p className="text-[11px] text-slate-500">In Progress</p>
              <p className="mt-1 text-lg font-bold text-blue-600">{t?.inProgressTasks}</p>
            </div>
            <div className="saas-card p-3.5">
              <p className="text-[11px] text-slate-500">Awaiting Review</p>
              <p className="mt-1 text-lg font-bold text-amber-600">{t?.awaitingReviewTasks}</p>
            </div>
            <div className="saas-card p-3.5">
              <p className="text-[11px] text-slate-500">Blocked</p>
              <p className="mt-1 text-lg font-bold text-rose-600">{t?.blockedTasks}</p>
            </div>
            <div className="saas-card p-3.5">
              <p className="text-[11px] text-slate-500">Overdue</p>
              <p className="mt-1 text-lg font-bold text-rose-600">{t?.overdueTasks}</p>
            </div>
            <div className="saas-card p-3.5">
              <p className="text-[11px] text-slate-500">Logged Hours</p>
              <p className="mt-1 text-lg font-bold text-blue-600">{tm?.totalLoggedHours}h</p>
            </div>
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="saas-card p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Project Completion Progress (%)
              </h3>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={p?.projectProgress ?? []}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="projectCode" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip />
                    <Bar dataKey="progress" name="Completion %" fill="#2563EB" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="saas-card p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Project Status Distribution
              </h3>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={(p?.statusDistribution ?? []).filter((x) => x.count > 0)}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={3}
                    >
                      {(p?.statusDistribution ?? []).map((_, idx) => (
                        <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="saas-card p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Tasks Completed Over Time
              </h3>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={t?.completedOverTime ?? []}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="completed"
                      name="Completed Tasks"
                      stroke="#10B981"
                      strokeWidth={2.5}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="saas-card p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Team Workload & Productivity
              </h3>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.teamAnalytics}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="team" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="assigned" name="Assigned" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="completed" name="Completed" fill="#10B981" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Employee Work Reports Table */}
          <div className="saas-card overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-4 flex items-center justify-between">
              <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                <FileText className="h-4 w-4 text-blue-600" />
                Employee Work Reports & Time Summary
              </h3>
              <span className="text-xs text-slate-500">
                Weekly: {tm?.weeklyHours}h • Monthly: {tm?.monthlyHours}h
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Project</th>
                    <th className="px-4 py-3">Tasks Completed</th>
                    <th className="px-4 py-3">Active Workload</th>
                    <th className="px-4 py-3">Hours Logged</th>
                    <th className="px-4 py-3 text-right">DWR Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.employeeWorkReports.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No employee work records match selected filters.
                      </td>
                    </tr>
                  ) : (
                    data.employeeWorkReports.map((row) => (
                      <tr key={row.employeeId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {row.employeeName}{' '}
                          <span className="text-slate-400">({row.employeeId})</span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{row.projectName}</td>
                        <td className="px-4 py-3 font-semibold text-emerald-600">
                          {row.tasksCompleted}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.activeWorkload}</td>
                        <td className="px-4 py-3 font-semibold text-blue-600">
                          {row.hoursLogged}h
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700">
                          {row.latestDwrStatus}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
