import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Crown, Edit3, Eye, Loader2, Plus, UserMinus, UserPlus, Users } from 'lucide-react';
import { z } from 'zod';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { ModuleTabs, TEAM_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type { DepartmentSummary, EmployeeUser, TeamSummary } from '@/types/auth';
import { formatDateShort, getInitials } from '@/utils/formatters';

const teamSchema = z.object({
  name: z.string().trim().min(2, 'Team name is required').max(80),
  description: z.string().trim().max(300).optional().default(''),
  departmentId: z.string().min(1, 'Department is required'),
  teamLeadId: z.string().optional().default(''),
  status: z.enum(['ACTIVE', 'INACTIVE']),
});

type TeamFormValues = z.infer<typeof teamSchema>;

export function TeamsPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canManage = hasPermission('teams:manage');

  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingTeam, setEditingTeam] = useState<TeamSummary | null>(null);
  const [detailTeamId, setDetailTeamId] = useState<string | null>(null);
  const [selectedUserToAdd, setSelectedUserToAdd] = useState('');
  const [setPrimaryOnAdd, setSetPrimaryOnAdd] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const params = new URLSearchParams({
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(departmentId ? { departmentId } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
  });

  const { data: teamsData, isLoading } = useQuery<{ items: TeamSummary[] }>({
    queryKey: ['teams', { search, departmentId, statusFilter }],
    queryFn: () => apiClient.get<{ items: TeamSummary[] }>(`/teams?${params.toString()}`),
  });

  const { data: deptData } = useQuery<{ items: DepartmentSummary[] }>({
    queryKey: ['departments'],
    queryFn: () => apiClient.get<{ items: DepartmentSummary[] }>('/departments'),
  });

  const { data: employeesData } = useQuery<{ items: EmployeeUser[] }>({
    queryKey: ['employees', 'team-picker'],
    queryFn: () => apiClient.get<{ items: EmployeeUser[] }>('/users?limit=50&status=ACTIVE'),
    enabled: canManage,
  });

  const teams = teamsData?.items ?? [];
  const departments = deptData?.items ?? [];
  const allEmployees = employeesData?.items ?? [];
  const detailTeam = teams.find((t) => t.id === detailTeamId) ?? null;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TeamFormValues>({
    resolver: zodResolver(teamSchema),
    defaultValues: {
      name: '',
      description: '',
      departmentId: '',
      teamLeadId: '',
      status: 'ACTIVE',
    },
  });

  const openCreate = () => {
    setEditingTeam(null);
    setFormError(null);
    reset({
      name: '',
      description: '',
      departmentId: departments[0]?.id ?? '',
      teamLeadId: '',
      status: 'ACTIVE',
    });
    setFormOpen(true);
  };

  const openEdit = (team: TeamSummary) => {
    setEditingTeam(team);
    setFormError(null);
    reset({
      name: team.name,
      description: team.description ?? '',
      departmentId: team.department?.id ?? '',
      teamLeadId: team.teamLead?.id ?? '',
      status: team.status,
    });
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (values: TeamFormValues) => {
      const payload = {
        name: values.name,
        description: values.description ?? '',
        departmentId: values.departmentId,
        teamLeadId: values.teamLeadId || null,
        status: values.status,
      };
      return editingTeam
        ? apiClient.patch(`/teams/${editingTeam.id}`, payload)
        : apiClient.post('/teams', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      setFormOpen(false);
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'Failed to save team.');
    },
  });

  const addMemberMutation = useMutation({
    mutationFn: ({ teamId, userId }: { teamId: string; userId: string }) =>
      apiClient.post(`/teams/${teamId}/members`, {
        userId,
        setAsPrimaryTeam: setPrimaryOnAdd,
      }),
    onSuccess: () => {
      setSelectedUserToAdd('');
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: ({ teamId, userId }: { teamId: string; userId: string }) =>
      apiClient.delete(`/teams/${teamId}/members/${userId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      queryClient.invalidateQueries({ queryKey: ['employees'] });
    },
  });

  const availableCandidates = detailTeam
    ? allEmployees.filter((u) => !detailTeam.members.some((m) => m.id === u.id))
    : [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Team Management"
        description="Manage company delivery squads, assign Team Leads, and organize team memberships."
        actions={
          canManage && (
            <button type="button" onClick={openCreate} className="saas-btn-primary">
              <Plus className="h-4 w-4" />
              <span>Create Team</span>
            </button>
          )
        }
      />

      <ModuleTabs tabs={TEAM_MODULE_TABS} />

      <div className="saas-card p-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search teams..." />
        <select
          aria-label="Filter by Department"
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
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
          aria-label="Filter by Team Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="saas-input py-1.5 text-xs"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="INACTIVE">INACTIVE</option>
        </select>
      </div>

      {isLoading ? (
        <div className="saas-card p-10 text-center text-sm text-slate-500">Loading teams...</div>
      ) : teams.length === 0 ? (
        <div className="saas-card p-10 text-center text-sm text-slate-500">No teams found.</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {teams.map((team) => (
            <div key={team.id} className="saas-card saas-card-hover p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{team.name}</h3>
                    <p className="text-[11px] text-slate-500">
                      {team.department?.name ?? 'No Department'} • Created{' '}
                      {team.createdAt ? formatDateShort(team.createdAt.slice(0, 10)) : '—'}
                    </p>
                  </div>
                  <Badge
                    label={team.status}
                    className={
                      team.status === 'ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }
                  />
                </div>

                <p className="mt-3 text-xs text-slate-600 line-clamp-2 min-h-[32px]">
                  {team.description || 'No description provided.'}
                </p>

                <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Crown className="h-3.5 w-3.5 text-amber-500" />
                      Team Lead
                    </span>
                    <span className="font-medium text-slate-800">
                      {team.teamLead?.fullName ?? 'Unassigned'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      Members
                    </span>
                    <span className="font-semibold text-slate-800">{team.members.length}</span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-end gap-1.5 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setDetailTeamId(team.id)}
                  className="saas-btn-secondary px-2.5 py-1.5 text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Details & Members</span>
                </button>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openEdit(team)}
                    className="saas-btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Team Modal */}
      <Modal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingTeam ? 'Edit Team' : 'Create Team'}
        subtitle="Assign a department and Team Lead."
      >
        <form
          onSubmit={handleSubmit((vals) => {
            setFormError(null);
            saveMutation.mutate(vals);
          })}
          className="space-y-4"
        >
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Team Name <span className="text-rose-500">*</span>
            </label>
            <input type="text" className="saas-input" {...register('name')} />
            {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea rows={2} className="saas-input resize-none" {...register('description')} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Department <span className="text-rose-500">*</span>
              </label>
              <select className="saas-input" {...register('departmentId')}>
                <option value="">Select department...</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              {errors.departmentId && (
                <p className="mt-1 text-xs text-rose-600">{errors.departmentId.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Team Lead</label>
              <select className="saas-input" {...register('teamLeadId')}>
                <option value="">Unassigned</option>
                {allEmployees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.employeeId})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
            <select className="saas-input" {...register('status')}>
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFormOpen(false)} className="saas-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saveMutation.isPending} className="saas-btn-primary">
              {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{editingTeam ? 'Save Changes' : 'Create Team'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Team Details & Member Management Modal */}
      <Modal
        isOpen={Boolean(detailTeam)}
        onClose={() => setDetailTeamId(null)}
        title={detailTeam?.name ?? 'Team Details'}
        subtitle={`${detailTeam?.department?.name ?? ''} • Lead: ${
          detailTeam?.teamLead?.fullName ?? 'Unassigned'
        }`}
        maxWidthClass="max-w-xl"
      >
        {detailTeam && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600">
              {detailTeam.description || 'No description provided.'}
            </p>

            {canManage && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-slate-700">Add Team Member</p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    value={selectedUserToAdd}
                    onChange={(e) => setSelectedUserToAdd(e.target.value)}
                    className="saas-input py-1.5 text-xs flex-1"
                  >
                    <option value="">Select employee...</option>
                    {availableCandidates.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} ({u.employeeId})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedUserToAdd || addMemberMutation.isPending}
                    onClick={() =>
                      addMemberMutation.mutate({
                        teamId: detailTeam.id,
                        userId: selectedUserToAdd,
                      })
                    }
                    className="saas-btn-primary py-1.5 text-xs shrink-0"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </div>
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={setPrimaryOnAdd}
                    onChange={(e) => setSetPrimaryOnAdd(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span>Set as employee&apos;s primary company team</span>
                </label>
              </div>
            )}

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Team Members ({detailTeam.members.length})
              </h4>
              {detailTeam.members.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
                  No members in this team yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
                  {detailTeam.members.map((member) => {
                    const isLead = detailTeam.teamLead?.id === member.id;
                    return (
                      <div
                        key={member.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[10px] font-semibold text-white">
                            {getInitials(member.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-slate-900">
                              {member.fullName}{' '}
                              <span className="text-slate-400">({member.employeeId})</span>
                            </p>
                            <p className="truncate text-[11px] text-slate-500">
                              {member.designation}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isLead && (
                            <Badge
                              label="Team Lead"
                              className="bg-amber-50 text-amber-700 border-amber-200"
                            />
                          )}
                          {canManage && (
                            <button
                              type="button"
                              title="Remove from team"
                              onClick={() =>
                                removeMemberMutation.mutate({
                                  teamId: detailTeam.id,
                                  userId: member.id,
                                })
                              }
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
