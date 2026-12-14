import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Edit3, Eye, Loader2, Plus, Power, Users } from 'lucide-react';
import { z } from 'zod';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { ModuleTabs, TEAM_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type { DepartmentSummary, EmployeeUser } from '@/types/auth';
import { formatDateShort } from '@/utils/formatters';

const deptSchema = z.object({
  name: z.string().trim().min(2, 'Department name is required').max(80),
  description: z.string().trim().max(300).optional().default(''),
  departmentHeadId: z.string().optional().default(''),
  status: z.enum(['ACTIVE', 'INACTIVE']),
});

type DeptFormValues = z.infer<typeof deptSchema>;

export function DepartmentsPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canManage = hasPermission('departments:manage');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<DepartmentSummary | null>(null);
  const [viewingDept, setViewingDept] = useState<DepartmentSummary | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const params = new URLSearchParams({
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
  });

  const { data, isLoading } = useQuery<{ items: DepartmentSummary[] }>({
    queryKey: ['departments', { search, statusFilter }],
    queryFn: () => apiClient.get<{ items: DepartmentSummary[] }>(`/departments?${params.toString()}`),
  });

  const { data: usersData } = useQuery<{ items: EmployeeUser[] }>({
    queryKey: ['employees', 'head-options'],
    queryFn: () => apiClient.get<{ items: EmployeeUser[] }>('/users?limit=50&status=ACTIVE'),
    enabled: canManage,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<DeptFormValues>({
    resolver: zodResolver(deptSchema),
    defaultValues: { name: '', description: '', departmentHeadId: '', status: 'ACTIVE' },
  });

  const openCreate = () => {
    setEditingDept(null);
    setFormError(null);
    reset({ name: '', description: '', departmentHeadId: '', status: 'ACTIVE' });
    setModalOpen(true);
  };

  const openEdit = (dept: DepartmentSummary) => {
    setEditingDept(dept);
    setFormError(null);
    reset({
      name: dept.name,
      description: dept.description ?? '',
      departmentHeadId: dept.departmentHead?.id ?? '',
      status: dept.status,
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (values: DeptFormValues) => {
      const payload = {
        name: values.name,
        description: values.description ?? '',
        departmentHeadId: values.departmentHeadId || null,
        ...(editingDept ? {} : { status: values.status }),
      };
      return editingDept
        ? apiClient.patch(`/departments/${editingDept.id}`, payload)
        : apiClient.post('/departments', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      setModalOpen(false);
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save department.');
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: 'ACTIVE' | 'INACTIVE' }) =>
      apiClient.patch<{ activeEmployees?: number }>(`/departments/${id}/status`, {
        status: nextStatus,
      }),
    onSuccess: (res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      if (vars.nextStatus === 'INACTIVE' && (res.activeEmployees ?? 0) > 0) {
        setStatusNotice(
          `Department safely deactivated. ${res.activeEmployees} active employee(s) remain preserved without data loss.`
        );
      } else {
        setStatusNotice(null);
      }
    },
  });

  const departments = data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Departments"
        description="Organize company functional units, department heads, and safe lifecycle states."
        actions={
          canManage && (
            <button type="button" onClick={openCreate} className="saas-btn-primary">
              <Plus className="h-4 w-4" />
              <span>Create Department</span>
            </button>
          )
        }
      />

      <ModuleTabs tabs={TEAM_MODULE_TABS} />

      {statusNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          {statusNotice}
        </div>
      )}

      <div className="saas-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search departments..."
          className="w-full sm:w-72"
        />
        <select
          aria-label="Filter departments by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="saas-input w-full sm:w-44 py-1.5 text-xs"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="INACTIVE">INACTIVE</option>
        </select>
      </div>

      {isLoading ? (
        <div className="saas-card p-10 text-center text-sm text-slate-500">
          Loading departments...
        </div>
      ) : departments.length === 0 ? (
        <div className="saas-card p-10 text-center text-sm text-slate-500">
          No departments found.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {departments.map((dept) => (
            <div key={dept.id} className="saas-card saas-card-hover p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{dept.name}</h3>
                      <p className="text-[11px] text-slate-400">
                        Created {dept.createdAt ? formatDateShort(dept.createdAt.slice(0, 10)) : '—'}
                      </p>
                    </div>
                  </div>
                  <Badge
                    label={dept.status}
                    className={
                      dept.status === 'ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }
                  />
                </div>

                <p className="mt-3 text-xs text-slate-600 line-clamp-2 min-h-[32px]">
                  {dept.description || 'No description provided.'}
                </p>

                <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Department Head</span>
                    <span className="font-medium text-slate-800">
                      {dept.departmentHead?.fullName ?? 'Unassigned'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Employees</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {dept.employeeCount ?? 0}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-end gap-1.5 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setViewingDept(dept)}
                  className="saas-btn-secondary px-2.5 py-1.5 text-xs"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>View</span>
                </button>
                {canManage && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEdit(dept)}
                      className="saas-btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        toggleStatusMutation.mutate({
                          id: dept.id,
                          nextStatus: dept.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-[10px] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        dept.status === 'ACTIVE'
                          ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      <span>{dept.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingDept ? 'Edit Department' : 'Create Department'}
        subtitle="Departments in use cannot be deleted; use deactivation instead."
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
              Department Name <span className="text-rose-500">*</span>
            </label>
            <input type="text" className="saas-input" {...register('name')} />
            {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea rows={3} className="saas-input resize-none" {...register('description')} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Department Head
            </label>
            <select className="saas-input" {...register('departmentHeadId')}>
              <option value="">Unassigned</option>
              {(usersData?.items ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.employeeId})
                </option>
              ))}
            </select>
          </div>
          {!editingDept && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select className="saas-input" {...register('status')}>
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={saveMutation.isPending} className="saas-btn-primary">
              {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{editingDept ? 'Save Changes' : 'Create Department'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* View Department Modal */}
      <Modal
        isOpen={Boolean(viewingDept)}
        onClose={() => setViewingDept(null)}
        title={viewingDept?.name ?? 'Department'}
        subtitle="Department overview"
      >
        {viewingDept && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Status</span>
              <Badge
                label={viewingDept.status}
                className={
                  viewingDept.status === 'ACTIVE'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }
              />
            </div>
            <div>
              <p className="text-slate-500 mb-1">Description</p>
              <p className="text-slate-800 leading-relaxed">
                {viewingDept.description || 'No description provided.'}
              </p>
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-slate-500">Department Head</span>
              <span className="font-medium text-slate-900">
                {viewingDept.departmentHead?.fullName ?? 'Unassigned'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Assigned Employees</span>
              <span className="font-semibold text-slate-900">{viewingDept.employeeCount ?? 0}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
