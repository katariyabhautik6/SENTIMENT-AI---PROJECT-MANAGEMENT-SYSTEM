import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Edit3, Loader2, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { ModuleTabs, TEAM_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type { RoleSummary } from '@/types/auth';

const PERMISSION_GROUPS: { group: string; items: { code: string; label: string }[] }[] = [
  {
    group: 'Employees & Org',
    items: [
      { code: 'users:read', label: 'View Employee Directory' },
      { code: 'users:manage', label: 'Create / Edit / Deactivate Employees' },
      { code: 'departments:read', label: 'View Departments' },
      { code: 'departments:manage', label: 'Manage Departments' },
      { code: 'teams:read', label: 'View Teams' },
      { code: 'teams:manage', label: 'Manage Teams & Members' },
    ],
  },
  {
    group: 'Projects & Tasks',
    items: [
      { code: 'projects:read_all', label: 'Access All Company Projects' },
      { code: 'projects:read_assigned', label: 'Access Assigned Projects' },
      { code: 'projects:manage', label: 'Create & Manage Projects' },
      { code: 'tasks:read_all', label: 'View All Project Tasks' },
      { code: 'tasks:read_assigned', label: 'View Assigned Tasks' },
      { code: 'tasks:manage', label: 'Assign & Manage Tasks' },
      { code: 'tasks:update_assigned', label: 'Update Permitted Task Info' },
    ],
  },
  {
    group: 'Reports, Governance & Security',
    items: [
      { code: 'reports:read', label: 'View Project Reports' },
      { code: 'reports:review', label: 'Review Daily Work Reports' },
      { code: 'reports:submit', label: 'Submit Daily Work Reports' },
      { code: 'discussions:participate', label: 'Participate in Discussions' },
      { code: 'roles:read', label: 'View Roles' },
      { code: 'roles:manage', label: 'Manage Roles & Permissions' },
      { code: 'settings:manage', label: 'Configure Company Settings' },
      { code: 'audit:read', label: 'View Audit Logs' },
    ],
  },
];

export function RolesPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canManageRoles = hasPermission('roles:manage');

  const [editingRole, setEditingRole] = useState<RoleSummary | null>(null);
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [roleDesc, setRoleDesc] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{ items: RoleSummary[] }>({
    queryKey: ['roles'],
    queryFn: () => apiClient.get<{ items: RoleSummary[] }>('/roles'),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      apiClient.patch(`/roles/${editingRole?.id}`, {
        description: roleDesc,
        permissions: selectedPerms,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      setEditingRole(null);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to update role.');
    },
  });

  const openEdit = (role: RoleSummary) => {
    setEditingRole(role);
    setSelectedPerms(role.permissions);
    setRoleDesc(role.description ?? '');
    setErrorMsg(null);
  };

  const togglePerm = (code: string) => {
    setSelectedPerms((prev) =>
      prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code]
    );
  };

  const roles = data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Roles & Permissions"
        description="Backend-enforced role hierarchy and capability matrix for SENTIMENT AI PMS."
      />

      <ModuleTabs tabs={TEAM_MODULE_TABS} />

      {isLoading ? (
        <div className="saas-card p-10 text-center text-sm text-slate-500">
          Loading roles & permissions...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {roles.map((role) => (
            <div key={role.id} className="saas-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{role.name}</h3>
                      {role.isSystemRole && (
                        <Badge
                          label="System Role"
                          className="bg-slate-100 text-slate-600 border-slate-200"
                        />
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{role.description}</p>
                  </div>
                </div>

                {canManageRoles && (
                  <button
                    type="button"
                    onClick={() => openEdit(role)}
                    className="saas-btn-secondary px-2.5 py-1.5 text-xs shrink-0"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Configure</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                {role.permissions.map((perm) => (
                  <span
                    key={perm}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                  >
                    <Check className="h-3 w-3 text-blue-600" />
                    {perm}
                  </span>
                ))}
              </div>

              <div className="text-[11px] text-slate-400">
                Assigned accounts: <strong className="text-slate-700">{role.userCount ?? 0}</strong>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        isOpen={Boolean(editingRole)}
        onClose={() => setEditingRole(null)}
        title={`Configure ${editingRole?.name ?? ''} Permissions`}
        subtitle="Changes are enforced immediately by backend authorization middleware."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={roleDesc}
              onChange={(e) => setRoleDesc(e.target.value)}
              className="saas-input resize-none"
            />
          </div>

          <div className="space-y-4">
            {PERMISSION_GROUPS.map((group) => (
              <div key={group.group} className="rounded-xl border border-slate-200/80 p-3.5">
                <p className="text-xs font-semibold text-slate-800 mb-2.5">{group.group}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {group.items.map((item) => (
                    <label
                      key={item.code}
                      className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedPerms.includes(item.code)}
                        onChange={() => togglePerm(item.code)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setEditingRole(null)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={updateMutation.isPending}
              onClick={() => updateMutation.mutate()}
              className="saas-btn-primary"
            >
              {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Save Permissions</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
