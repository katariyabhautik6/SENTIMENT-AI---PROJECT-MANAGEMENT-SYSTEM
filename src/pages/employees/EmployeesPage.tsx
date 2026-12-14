import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Award,
  Building2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Eye,
  LayoutGrid,
  List,
  Mail,
  MailPlus,
  Phone,
  Plus,
  Shield,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { ModuleTabs, TEAM_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { EmployeeFormModal } from '@/components/employees/EmployeeFormModal';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type {
  DepartmentSummary,
  EmployeeUser,
  RoleSummary,
  TeamSummary,
} from '@/types/auth';
import { formatDateShort, getInitials } from '@/utils/formatters';

interface DepartmentCountItem {
  departmentId: string | null;
  departmentName: string;
  count: number;
}

interface UsersListResponse {
  items: EmployeeUser[];
  summary: {
    totalEmployees: number;
    activeEmployees: number;
    leadershipCount: number;
    departmentCounts: DepartmentCountItem[];
    designations: string[];
  };
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export function EmployeesPage() {
  const { user: currentUser, hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [designation, setDesignation] = useState('');
  const [roleId, setRoleId] = useState('');
  const [status, setStatus] = useState('');
  const [leadershipOnly, setLeadershipOnly] = useState(false);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [page, setPage] = useState(1);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeUser | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [inviteDialog, setInviteDialog] = useState<{ name: string; link: string } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const canManageUsers = hasPermission('users:manage');

  const queryParams = new URLSearchParams({
    page: String(page),
    limit: '12',
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(departmentId ? { departmentId } : {}),
    ...(designation ? { designation } : {}),
    ...(roleId ? { roleId } : {}),
    ...(status ? { status } : {}),
    ...(leadershipOnly ? { isLeadership: 'true' } : {}),
  });

  const { data, isLoading, isError, error } = useQuery<UsersListResponse>({
    queryKey: [
      'employees',
      { search, departmentId, designation, roleId, status, leadershipOnly, page },
    ],
    queryFn: () => apiClient.get<UsersListResponse>(`/users?${queryParams.toString()}`),
  });

  const { data: leadershipData } = useQuery<UsersListResponse>({
    queryKey: ['employees', 'leadership-highlight'],
    queryFn: () => apiClient.get<UsersListResponse>('/users?isLeadership=true&limit=10'),
  });

  const { data: rolesData } = useQuery<{ items: RoleSummary[] }>({
    queryKey: ['roles'],
    queryFn: () => apiClient.get<{ items: RoleSummary[] }>('/roles'),
  });

  const { data: deptData } = useQuery<{ items: DepartmentSummary[] }>({
    queryKey: ['departments'],
    queryFn: () => apiClient.get<{ items: DepartmentSummary[] }>('/departments'),
  });

  const { data: teamsData } = useQuery<{ items: TeamSummary[] }>({
    queryKey: ['teams'],
    queryFn: () => apiClient.get<{ items: TeamSummary[] }>('/teams'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: 'ACTIVE' | 'INACTIVE' }) =>
      apiClient.patch(`/users/${id}/status`, { status: nextStatus }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: (err) => {
      setActionError(err instanceof ApiError ? err.message : 'Unable to update employee status.');
    },
  });

  const inviteMutation = useMutation({
    mutationFn: (emp: EmployeeUser) =>
      apiClient
        .post<{ invitationSetupToken: string }>(`/users/${emp.id}/invite`)
        .then((res) => ({ emp, token: res.invitationSetupToken })),
    onSuccess: ({ emp, token }) => {
      setActionError(null);
      setCopiedInvite(false);
      setInviteDialog({
        name: emp.fullName,
        link: `${window.location.origin}/reset-password?token=${encodeURIComponent(token)}`,
      });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError ? err.message : 'Unable to generate invitation link.'
      );
    },
  });

  const employees = data?.items ?? [];
  const summary = data?.summary ?? {
    totalEmployees: 0,
    activeEmployees: 0,
    leadershipCount: 0,
    departmentCounts: [],
    designations: [],
  };
  const pagination = data?.pagination ?? { total: 0, page: 1, limit: 12, totalPages: 1 };
  const leadershipProfiles = leadershipData?.items ?? [];
  const roles = rolesData?.items ?? [];
  const departments = deptData?.items ?? [];
  const teams = teamsData?.items ?? [];

  const copyInvite = async () => {
    if (!inviteDialog?.link) return;
    await navigator.clipboard.writeText(inviteDialog.link);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Employee Directory"
        description="Sentiment AI company leadership, departments, employee profiles, and role access."
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-[10px] border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === 'table'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>Table</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === 'cards'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Cards</span>
              </button>
            </div>

            {canManageUsers && (
              <button
                type="button"
                onClick={() => {
                  setEditingEmployee(null);
                  setIsModalOpen(true);
                }}
                className="saas-btn-primary"
              >
                <Plus className="h-4 w-4" />
                <span>Add Employee</span>
              </button>
            )}
          </div>
        }
      />

      <ModuleTabs tabs={TEAM_MODULE_TABS} />

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {actionError}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="saas-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Total Employees</p>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {summary.totalEmployees}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Stored in MongoDB company directory
          </p>
        </div>

        <div className="saas-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Active Employees</p>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <UserCheck className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {summary.activeEmployees}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {summary.totalEmployees - summary.activeEmployees} inactive accounts
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setLeadershipOnly((v) => !v);
            setPage(1);
          }}
          className={`saas-card p-4 text-left transition-all ${
            leadershipOnly ? 'ring-2 ring-blue-600/30 border-blue-400' : 'hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Leadership</p>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Award className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {summary.leadershipCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {leadershipOnly ? 'Showing leadership only' : 'Click to filter leadership'}
          </p>
        </button>

        <div className="saas-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Department Headcount</p>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Building2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {summary.departmentCounts.length === 0 ? (
              <span className="text-xs text-slate-400">No departments</span>
            ) : (
              summary.departmentCounts.map((dc) => (
                <button
                  key={dc.departmentName}
                  type="button"
                  onClick={() => {
                    if (dc.departmentId) {
                      setDepartmentId((cur) => (cur === dc.departmentId ? '' : dc.departmentId!));
                      setPage(1);
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    dc.departmentId && departmentId === dc.departmentId
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{dc.departmentName}</span>
                  <span className="font-bold">{dc.count}</span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Company Leadership Section */}
      {leadershipProfiles.length > 0 && !search && !departmentId && !designation && !roleId && (
        <div className="saas-card p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-slate-800" />
              <h2 className="text-sm font-semibold text-slate-900">Company Leadership</h2>
            </div>
            <span className="text-xs text-slate-500">
              Executive Governance · {leadershipProfiles.length} Directors
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {leadershipProfiles.map((leader) => (
              <div
                key={leader.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {leader.profileImage ? (
                    <img
                      src={leader.profileImage}
                      alt={leader.fullName}
                      className="h-11 w-11 rounded-full object-cover border border-slate-200"
                    />
                  ) : (
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                      {getInitials(leader.fullName)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/employees/${leader.id}`}
                        className="text-sm font-semibold text-slate-900 hover:text-blue-600 truncate"
                      >
                        {leader.fullName}
                      </Link>
                      <Badge
                        label="Leadership"
                        className="bg-slate-900 text-white border-slate-900 text-[10px]"
                      />
                    </div>
                    <p className="text-xs text-slate-600 truncate">{leader.designation}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {leader.employeeId} · {leader.department?.name ?? 'Management'} ·{' '}
                      {leader.role?.name ?? 'ADMIN'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <Link
                    to={`/employees/${leader.id}`}
                    title="View Profile"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-blue-600"
                  >
                    <Eye className="h-4 w-4" />
                  </Link>
                  {canManageUsers && (
                    <button
                      type="button"
                      title="Edit Profile"
                      onClick={() => {
                        setEditingEmployee(leader);
                        setIsModalOpen(true);
                      }}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="saas-card p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <SearchInput
              value={search}
              onChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              placeholder="Search by employee name or ID..."
            />
          </div>

          <select
            aria-label="Filter by Department"
            value={departmentId}
            onChange={(e) => {
              setDepartmentId(e.target.value);
              setPage(1);
            }}
            className="saas-input py-1.5 text-xs"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Designation"
            value={designation}
            onChange={(e) => {
              setDesignation(e.target.value);
              setPage(1);
            }}
            className="saas-input py-1.5 text-xs"
          >
            <option value="">All Designations</option>
            {summary.designations.map((des) => (
              <option key={des} value={des}>
                {des}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Company Role"
            value={roleId}
            onChange={(e) => {
              setRoleId(e.target.value);
              setPage(1);
            }}
            className="saas-input py-1.5 text-xs"
          >
            <option value="">All Company Roles</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Employment Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="saas-input py-1.5 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="INACTIVE">INACTIVE</option>
          </select>
        </div>
      </div>

      {/* Cards View OR Table View */}
      {viewMode === 'cards' ? (
        <div className="space-y-4">
          {isLoading ? (
            <div className="saas-card p-10 text-center text-xs text-slate-500">
              Loading employee profiles...
            </div>
          ) : isError ? (
            <div className="saas-card p-10 text-center text-xs text-rose-600">
              {error instanceof Error ? error.message : 'Unable to load employees.'}
            </div>
          ) : employees.length === 0 ? (
            <div className="saas-card p-10 text-center text-xs text-slate-500">
              No employees match the selected filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {employees.map((emp) => {
                const isSelf = emp.id === currentUser?.id;
                return (
                  <div
                    key={emp.id}
                    className="saas-card saas-card-hover p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {emp.profileImage ? (
                            <img
                              src={emp.profileImage}
                              alt={emp.fullName}
                              className="h-11 w-11 rounded-full object-cover border border-slate-200"
                            />
                          ) : (
                            <div
                              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                                emp.isLeadership ? 'bg-slate-900' : 'bg-blue-600'
                              }`}
                            >
                              {getInitials(emp.fullName)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                to={`/employees/${emp.id}`}
                                className="truncate text-sm font-semibold text-slate-900 hover:text-blue-600"
                              >
                                {emp.fullName}
                              </Link>
                              {emp.isLeadership && (
                                <Badge
                                  label="Leadership"
                                  className="bg-slate-900 text-white border-slate-900 text-[10px]"
                                />
                              )}
                              {emp.employmentType === 'Intern' && (
                                <Badge
                                  label="Intern"
                                  className="bg-slate-100 text-slate-700 border-slate-200 text-[10px]"
                                />
                              )}
                            </div>
                            <p className="text-xs text-slate-600 truncate">{emp.designation}</p>
                          </div>
                        </div>

                        <Badge
                          label={emp.status}
                          className={
                            emp.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 text-[10px]'
                              : 'bg-slate-100 text-slate-600 border-slate-200 text-[10px]'
                          }
                        />
                      </div>

                      <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Employee ID</span>
                          <span className="font-semibold text-slate-800">{emp.employeeId}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Department</span>
                          <span className="font-medium text-slate-800">
                            {emp.department?.name ?? 'Unassigned'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Company Role</span>
                          <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                            <Shield className="h-3 w-3 text-blue-600" />
                            {emp.role?.name ?? 'EMPLOYEE'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Mail className="h-3 w-3" /> Email
                          </span>
                          <span className="truncate max-w-[180px]">
                            {emp.email || '—'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Phone className="h-3 w-3" /> Phone
                          </span>
                          <span>{emp.phone || '—'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                      <Link
                        to={`/employees/${emp.id}`}
                        className="text-xs font-medium text-blue-600 hover:underline"
                      >
                        View Profile
                      </Link>
                      {canManageUsers && (
                        <div className="flex items-center gap-1">
                          {emp.email && !emp.accountActivated && (
                            <button
                              type="button"
                              title="Send Onboarding Invite"
                              onClick={() => inviteMutation.mutate(emp)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-600"
                            >
                              <MailPlus className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            title="Edit Employee"
                            onClick={() => {
                              setEditingEmployee(emp);
                              setIsModalOpen(true);
                            }}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isSelf && emp.status === 'ACTIVE'}
                            title={
                              emp.status === 'ACTIVE'
                                ? 'Deactivate Employee'
                                : 'Activate Employee'
                            }
                            onClick={() =>
                              statusMutation.mutate({
                                id: emp.id,
                                nextStatus: emp.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
                              })
                            }
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                          >
                            {emp.status === 'ACTIVE' ? (
                              <UserX className="h-4 w-4" />
                            ) : (
                              <UserCheck className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Table View */
        <div className="saas-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1140px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Employee ID</th>
                  <th className="px-4 py-3">Full Name</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Company Role</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Joining Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 text-xs">
                {isLoading ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                      Loading employee directory...
                    </td>
                  </tr>
                ) : isError ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-rose-600">
                      {error instanceof Error ? error.message : 'Unable to load employees.'}
                    </td>
                  </tr>
                ) : employees.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                      No employees match the selected filters.
                    </td>
                  </tr>
                ) : (
                  employees.map((emp) => {
                    const isSelf = emp.id === currentUser?.id;
                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3 font-semibold text-slate-700 whitespace-nowrap">
                          {emp.employeeId}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Link
                            to={`/employees/${emp.id}`}
                            className="flex items-center gap-2.5 group"
                          >
                            {emp.profileImage ? (
                              <img
                                src={emp.profileImage}
                                alt={emp.fullName}
                                className="h-7 w-7 rounded-full object-cover border border-slate-200"
                              />
                            ) : (
                              <span
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white ${
                                  emp.isLeadership ? 'bg-slate-900' : 'bg-blue-600'
                                }`}
                              >
                                {getInitials(emp.fullName)}
                              </span>
                            )}
                            <span className="font-medium text-slate-900 group-hover:text-blue-600">
                              {emp.fullName}
                            </span>
                            {emp.isLeadership && (
                              <Badge
                                label="Leadership"
                                className="bg-slate-900 text-white border-slate-900 text-[10px]"
                              />
                            )}
                            {emp.employmentType === 'Intern' && (
                              <Badge
                                label="Intern"
                                className="bg-slate-100 text-slate-600 border-slate-200 text-[10px]"
                              />
                            )}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                          {emp.designation}
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                          {emp.department?.name ?? 'Unassigned'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge
                            label={emp.role?.name ?? 'EMPLOYEE'}
                            className={
                              emp.role?.name === 'ADMIN'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-blue-50 text-blue-700 border-blue-200/80'
                            }
                          />
                        </td>
                        <td className="px-4 py-3 text-slate-600">{emp.email || '—'}</td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                          {emp.phone || '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge
                            label={emp.status}
                            className={
                              emp.status === 'ACTIVE'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }
                            dotColor={emp.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-400'}
                          />
                        </td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                          {emp.joiningDate ? formatDateShort(emp.joiningDate.slice(0, 10)) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Link
                              to={`/employees/${emp.id}`}
                              title="View Profile"
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 transition-colors"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>

                            {canManageUsers && (
                              <>
                                {emp.email && !emp.accountActivated && (
                                  <button
                                    type="button"
                                    title="Send Onboarding Invite"
                                    onClick={() => inviteMutation.mutate(emp)}
                                    className="rounded-lg p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                                  >
                                    <MailPlus className="h-4 w-4" />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  title="Edit Employee"
                                  onClick={() => {
                                    setEditingEmployee(emp);
                                    setIsModalOpen(true);
                                  }}
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                                >
                                  <Edit3 className="h-4 w-4" />
                                </button>

                                <button
                                  type="button"
                                  disabled={isSelf && emp.status === 'ACTIVE'}
                                  title={
                                    emp.status === 'ACTIVE'
                                      ? 'Deactivate Employee'
                                      : 'Activate Employee'
                                  }
                                  onClick={() =>
                                    statusMutation.mutate({
                                      id: emp.id,
                                      nextStatus: emp.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
                                    })
                                  }
                                  className={`rounded-lg p-1.5 transition-colors disabled:opacity-40 ${
                                    emp.status === 'ACTIVE'
                                      ? 'text-slate-500 hover:bg-rose-50 hover:text-rose-600'
                                      : 'text-slate-500 hover:bg-emerald-50 hover:text-emerald-600'
                                  }`}
                                >
                                  {emp.status === 'ACTIVE' ? (
                                    <UserX className="h-4 w-4" />
                                  ) : (
                                    <UserCheck className="h-4 w-4" />
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      <div className="saas-card flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-500">
        <span>
          Showing page <strong className="text-slate-800">{pagination.page}</strong> of{' '}
          <strong className="text-slate-800">{pagination.totalPages}</strong> ({pagination.total}{' '}
          matching employees)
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

      <EmployeeFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        editingEmployee={editingEmployee}
        roles={roles}
        departments={departments}
        teams={teams}
      />

      <Modal
        isOpen={Boolean(inviteDialog)}
        onClose={() => setInviteDialog(null)}
        title={`Onboarding Invite: ${inviteDialog?.name ?? ''}`}
        subtitle="Share this secure one-time link (valid 24 hours) so the employee can activate their account."
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={inviteDialog?.link ?? ''}
              className="saas-input bg-slate-50 text-xs font-mono"
            />
            <button type="button" onClick={copyInvite} className="saas-btn-secondary shrink-0 text-xs">
              <Copy className="h-3.5 w-3.5" />
              <span>{copiedInvite ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setInviteDialog(null)}
              className="saas-btn-primary text-xs"
            >
              Done
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
