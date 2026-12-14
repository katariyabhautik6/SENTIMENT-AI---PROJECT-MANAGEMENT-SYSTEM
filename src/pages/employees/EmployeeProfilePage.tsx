import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Building2,
  Calendar,
  CheckSquare,
  Copy,
  Edit3,
  FolderKanban,
  Mail,
  MailPlus,
  Phone,
  Shield,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { EmployeeFormModal } from '@/components/employees/EmployeeFormModal';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type {
  DepartmentSummary,
  EmployeeUser,
  RoleSummary,
  TeamSummary,
} from '@/types/auth';
import type { TaskApi } from '@/types/productivity';
import { formatDateShort, getInitials } from '@/utils/formatters';
import { PRIORITY_STYLES } from '@/utils/statusStyles';

interface ProfileResponse {
  user: EmployeeUser;
  assignedProjects: {
    id: string;
    code: string;
    name: string;
    type: string;
    status: string;
    progress: number;
    startDate: string;
    deadline: string;
  }[];
  recentActivity: {
    id: string;
    action: string;
    entityType: string;
    timestamp: string;
    metadata: Record<string, unknown>;
  }[];
}

export function EmployeeProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { user: currentUser, hasPermission, refreshUser } = useAuth();
  const queryClient = useQueryClient();

  const [isAdminEditOpen, setIsAdminEditOpen] = useState(false);
  const [isSelfEditOpen, setIsSelfEditOpen] = useState(false);
  const [selfName, setSelfName] = useState('');
  const [selfPhone, setSelfPhone] = useState('');
  const [selfPhoto, setSelfPhoto] = useState('');
  const [selfError, setSelfError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const canManageUsers = hasPermission('users:manage');
  const isSelf = currentUser?.id === id;

  const { data, isLoading, isError, error } = useQuery<ProfileResponse>({
    queryKey: ['employee-profile', id],
    queryFn: () => apiClient.get<ProfileResponse>(`/users/${id}`),
    enabled: Boolean(id),
  });

  const { data: tasksData } = useQuery<{ items: TaskApi[] }>({
    queryKey: ['employee-tasks', id],
    queryFn: () => apiClient.get<{ items: TaskApi[] }>(`/tasks?assigneeId=${id}&limit=10`),
    enabled: Boolean(id),
  });

  const inviteMutation = useMutation({
    mutationFn: () => apiClient.post<{ invitationSetupToken: string }>(`/users/${id}/invite`),
    onSuccess: (res) => {
      setInviteError(null);
      setCopiedInvite(false);
      setInviteUrl(
        `${window.location.origin}/reset-password?token=${encodeURIComponent(
          res.invitationSetupToken
        )}`
      );
    },
    onError: (err) => {
      setInviteError(err instanceof ApiError ? err.message : 'Unable to create invitation.');
    },
  });

  const { data: rolesData } = useQuery<{ items: RoleSummary[] }>({
    queryKey: ['roles'],
    queryFn: () => apiClient.get<{ items: RoleSummary[] }>('/roles'),
    enabled: canManageUsers,
  });
  const { data: deptData } = useQuery<{ items: DepartmentSummary[] }>({
    queryKey: ['departments'],
    queryFn: () => apiClient.get<{ items: DepartmentSummary[] }>('/departments'),
    enabled: canManageUsers,
  });
  const { data: teamsData } = useQuery<{ items: TeamSummary[] }>({
    queryKey: ['teams'],
    queryFn: () => apiClient.get<{ items: TeamSummary[] }>('/teams'),
    enabled: canManageUsers,
  });

  const selfUpdateMutation = useMutation({
    mutationFn: () =>
      apiClient.patch(`/users/${id}`, {
        fullName: selfName,
        phone: selfPhone,
        profileImage: selfPhoto,
      }),
    onSuccess: async () => {
      setSelfError(null);
      setIsSelfEditOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['employee-profile', id] });
      await refreshUser();
    },
    onError: (err) => {
      setSelfError(err instanceof ApiError ? err.message : 'Unable to update profile.');
    },
  });

  if (isLoading) {
    return (
      <div className="saas-card p-10 text-center text-sm text-slate-500">
        Loading employee profile...
      </div>
    );
  }

  if (isError || !data?.user) {
    return (
      <div className="saas-card p-8 text-center space-y-3">
        <p className="text-sm font-medium text-rose-600">
          {error instanceof Error ? error.message : 'Employee profile unavailable.'}
        </p>
        <Link to="/employees" className="saas-btn-secondary inline-flex">
          <ArrowLeft className="h-4 w-4" />
          Back to Directory
        </Link>
      </div>
    );
  }

  const emp = data.user;
  const assignedTasks = tasksData?.items ?? [];

  const openEdit = () => {
    if (canManageUsers) {
      setIsAdminEditOpen(true);
    } else if (isSelf) {
      setSelfName(emp.fullName);
      setSelfPhone(emp.phone ?? '');
      setSelfPhoto(emp.profileImage ?? '');
      setSelfError(null);
      setIsSelfEditOpen(true);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          to={hasPermission('users:read') ? '/employees' : '/'}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {hasPermission('users:read') ? 'Back to Employee Directory' : 'Back to Dashboard'}
        </Link>

        <div className="flex items-center gap-2">
          {canManageUsers && emp.email && !emp.accountActivated && (
            <button
              type="button"
              disabled={inviteMutation.isPending}
              onClick={() => inviteMutation.mutate()}
              className="saas-btn-secondary text-xs"
            >
              <MailPlus className="h-3.5 w-3.5" />
              <span>{inviteMutation.isPending ? 'Generating...' : 'Send Onboarding Invite'}</span>
            </button>
          )}
          {(canManageUsers || isSelf) && (
            <button type="button" onClick={openEdit} className="saas-btn-secondary text-xs">
              <Edit3 className="h-3.5 w-3.5" />
              <span>{canManageUsers ? 'Edit Employee' : 'Edit My Info'}</span>
            </button>
          )}
        </div>
      </div>

      {inviteError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {inviteError}
        </div>
      )}

      {/* Profile Header Card */}
      <div className="saas-card p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {emp.profileImage ? (
              <img
                src={emp.profileImage}
                alt={emp.fullName}
                className="h-16 w-16 rounded-2xl object-cover border border-slate-200"
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-xl font-bold text-white shadow-sm">
                {getInitials(emp.fullName)}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight text-slate-900">
                  {emp.fullName}
                </h2>
                <Badge
                  label={emp.status}
                  className={
                    emp.status === 'ACTIVE'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }
                  dotColor={emp.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-400'}
                />
              </div>
              <p className="mt-0.5 text-sm text-slate-600">{emp.designation}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                  {emp.employeeId}
                </span>
                <Badge
                  label={emp.role?.name ?? 'EMPLOYEE'}
                  className="bg-blue-50 text-blue-700 border-blue-200/80"
                />
                {emp.isLeadership && (
                  <Badge
                    label="Company Leadership"
                    className="bg-slate-900 text-white border-slate-900"
                  />
                )}
                {emp.employmentType === 'Intern' && (
                  <Badge
                    label="Intern"
                    className="bg-slate-100 text-slate-700 border-slate-200"
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Basic Information & Assigned Projects */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="saas-card p-5 lg:col-span-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Basic Information</h3>
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="inline-flex items-center gap-2 text-slate-500">
                <Mail className="h-3.5 w-3.5" /> Email
              </span>
              <span className="font-medium text-slate-900">{emp.email || 'Not provided'}</span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="inline-flex items-center gap-2 text-slate-500">
                <Phone className="h-3.5 w-3.5" /> Phone
              </span>
              <span className="font-medium text-slate-900">{emp.phone || 'Not provided'}</span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="inline-flex items-center gap-2 text-slate-500">
                <Building2 className="h-3.5 w-3.5" /> Department
              </span>
              <span className="font-medium text-slate-900">
                {emp.department?.name ?? 'Unassigned'}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="inline-flex items-center gap-2 text-slate-500">
                <Users className="h-3.5 w-3.5" /> Primary Team
              </span>
              <span className="font-medium text-slate-900">
                {emp.primaryTeam?.name ?? 'Unassigned'}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="inline-flex items-center gap-2 text-slate-500">
                <Shield className="h-3.5 w-3.5" /> Role
              </span>
              <span className="font-medium text-slate-900">{emp.role?.name}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-slate-500">
                <Calendar className="h-3.5 w-3.5" /> Joining Date
              </span>
              <span className="font-medium text-slate-900">
                {emp.joiningDate ? formatDateShort(emp.joiningDate.slice(0, 10)) : 'Not specified'}
              </span>
            </div>
          </div>
        </div>

        <div className="saas-card p-5 lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FolderKanban className="h-4 w-4 text-blue-600" />
              Assigned Projects ({data.assignedProjects.length})
            </h3>
          </div>

          {data.assignedProjects.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
              No projects currently assigned to this employee.
            </p>
          ) : (
            <div className="space-y-3">
              {data.assignedProjects.map((proj) => (
                <div
                  key={proj.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        {proj.code}
                      </span>
                      <span className="text-xs font-semibold text-slate-900">{proj.name}</span>
                    </div>
                    <Badge
                      label={proj.status}
                      className="bg-blue-50 text-blue-700 border-blue-200"
                    />
                  </div>
                  <div className="mt-2.5 flex items-center gap-3">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-blue-600"
                        style={{ width: `${proj.progress}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-slate-700">
                      {proj.progress}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Assigned Tasks & Recent Activity */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="saas-card p-5 lg:col-span-7 space-y-3">
          <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <CheckSquare className="h-4 w-4 text-blue-600" />
            Assigned Tasks ({assignedTasks.length})
          </h3>

          {assignedTasks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
              No tasks currently assigned to this employee.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {assignedTasks.map((task) => (
                <Link
                  key={task.id}
                  to={`/tasks/${task.id}`}
                  className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50/70 rounded-lg px-2 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-slate-900">
                      <span className="mr-1.5 text-slate-400">{task.taskKey}</span>
                      {task.title}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {task.project?.name ?? 'Project'} • Due{' '}
                      {task.dueDate ? formatDateShort(task.dueDate) : 'No due date'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge label={task.priority} className={PRIORITY_STYLES[task.priority]} />
                    <Badge
                      label={task.status}
                      className="bg-slate-100 text-slate-700 border-slate-200"
                    />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="saas-card p-5 lg:col-span-5 space-y-3">
          <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Activity className="h-4 w-4 text-blue-600" />
            Recent Activity
          </h3>

          {data.recentActivity.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
              No recorded audit events yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentActivity.map((act) => (
                <div key={act.id} className="py-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{act.action}</span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(act.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">Entity: {act.entityType}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Admin Edit Modal */}
      {canManageUsers && (
        <EmployeeFormModal
          isOpen={isAdminEditOpen}
          onClose={() => {
            setIsAdminEditOpen(false);
            queryClient.invalidateQueries({ queryKey: ['employee-profile', id] });
          }}
          editingEmployee={emp}
          roles={rolesData?.items ?? []}
          departments={deptData?.items ?? []}
          teams={teamsData?.items ?? []}
        />
      )}

      {/* Self-Edit Modal (Permitted personal fields only) */}
      <Modal
        isOpen={isSelfEditOpen}
        onClose={() => setIsSelfEditOpen(false)}
        title="Edit Personal Profile"
        subtitle="Non-admin users can update permitted contact and display fields."
      >
        <div className="space-y-4">
          {selfError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {selfError}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              value={selfName}
              onChange={(e) => setSelfName(e.target.value)}
              className="saas-input"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
            <input
              type="text"
              value={selfPhone}
              onChange={(e) => setSelfPhone(e.target.value)}
              className="saas-input"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Profile Photo URL
            </label>
            <input
              type="url"
              placeholder="https://..."
              value={selfPhoto}
              onChange={(e) => setSelfPhoto(e.target.value)}
              className="saas-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsSelfEditOpen(false)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selfUpdateMutation.isPending}
              onClick={() => selfUpdateMutation.mutate()}
              className="saas-btn-primary"
            >
              Save Changes
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(inviteUrl)}
        onClose={() => setInviteUrl(null)}
        title={`Onboarding Invitation: ${emp.fullName}`}
        subtitle="Share this one-time link so the employee can set their password and activate login."
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={inviteUrl ?? ''}
              className="saas-input bg-slate-50 text-xs font-mono"
            />
            <button
              type="button"
              onClick={async () => {
                if (!inviteUrl) return;
                await navigator.clipboard.writeText(inviteUrl);
                setCopiedInvite(true);
                setTimeout(() => setCopiedInvite(false), 2000);
              }}
              className="saas-btn-secondary shrink-0 text-xs"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{copiedInvite ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setInviteUrl(null)}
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
