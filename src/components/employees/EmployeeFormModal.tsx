import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Copy, Loader2 } from 'lucide-react';
import { z } from 'zod';
import { Modal } from '@/components/common/Modal';
import { apiClient, ApiError } from '@/services/apiClient';
import type {
  DepartmentSummary,
  EmployeeUser,
  RoleSummary,
  TeamSummary,
} from '@/types/auth';

const employeeFormSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required'),
  employeeId: z.string().trim().max(24).optional().default(''),
  email: z
    .union([z.string().trim().email('Enter a valid email address'), z.literal('')])
    .optional()
    .default(''),
  phone: z.string().trim().max(25).optional().default(''),
  profileImage: z.string().trim().max(500).optional().default(''),
  departmentId: z.string().optional().default(''),
  designation: z.string().trim().min(2, 'Designation is required'),
  roleId: z.string().min(1, 'Role is required'),
  primaryTeamId: z.string().optional().default(''),
  isLeadership: z.boolean().optional().default(false),
  employmentType: z.enum(['Full-Time', 'Intern', 'Contract']).optional().default('Full-Time'),
  joiningDate: z.string().optional().default(''),
  status: z.enum(['ACTIVE', 'INACTIVE']),
  sendInvite: z.boolean().optional().default(false),
});

type EmployeeFormValues = z.infer<typeof employeeFormSchema>;

interface EmployeeFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingEmployee: EmployeeUser | null;
  roles: RoleSummary[];
  departments: DepartmentSummary[];
  teams: TeamSummary[];
}

export function EmployeeFormModal({
  isOpen,
  onClose,
  editingEmployee,
  roles,
  departments,
  teams,
}: EmployeeFormModalProps) {
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const isEditing = Boolean(editingEmployee);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeFormSchema),
    defaultValues: {
      fullName: '',
      employeeId: '',
      email: '',
      phone: '',
      profileImage: '',
      departmentId: '',
      designation: '',
      roleId: '',
      primaryTeamId: '',
      isLeadership: false,
      employmentType: 'Full-Time',
      joiningDate: '',
      status: 'ACTIVE',
      sendInvite: false,
    },
  });

  const emailValue = watch('email');

  useEffect(() => {
    if (!isOpen) return;
    setServerError(null);
    setInviteToken(null);
    setCopied(false);

    if (editingEmployee) {
      reset({
        fullName: editingEmployee.fullName,
        employeeId: editingEmployee.employeeId,
        email: editingEmployee.email ?? '',
        phone: editingEmployee.phone ?? '',
        profileImage: editingEmployee.profileImage ?? '',
        departmentId: editingEmployee.department?.id ?? '',
        designation: editingEmployee.designation,
        roleId: editingEmployee.role?.id ?? '',
        primaryTeamId: editingEmployee.primaryTeam?.id ?? '',
        isLeadership: Boolean(editingEmployee.isLeadership),
        employmentType: editingEmployee.employmentType ?? 'Full-Time',
        joiningDate: editingEmployee.joiningDate ? editingEmployee.joiningDate.slice(0, 10) : '',
        status: editingEmployee.status,
        sendInvite: false,
      });
    } else {
      const defaultRole = roles.find((r) => r.name === 'EMPLOYEE') ?? roles[0];
      reset({
        fullName: '',
        employeeId: '',
        email: '',
        phone: '',
        profileImage: '',
        departmentId: departments.find((d) => d.name === 'Development')?.id ?? departments[0]?.id ?? '',
        designation: '',
        roleId: defaultRole?.id ?? '',
        primaryTeamId: '',
        isLeadership: false,
        employmentType: 'Full-Time',
        joiningDate: '',
        status: 'ACTIVE',
        sendInvite: false,
      });
    }
  }, [isOpen, editingEmployee, roles, departments, reset]);

  const mutation = useMutation({
    mutationFn: async (values: EmployeeFormValues) => {
      const payload = {
        fullName: values.fullName,
        ...(values.employeeId.trim() ? { employeeId: values.employeeId.trim().toUpperCase() } : {}),
        email: values.email.trim() ? values.email.trim().toLowerCase() : isEditing ? null : '',
        phone: values.phone ?? '',
        profileImage: values.profileImage ?? '',
        departmentId: values.departmentId || null,
        primaryTeamId: values.primaryTeamId || null,
        designation: values.designation,
        roleId: values.roleId,
        isLeadership: Boolean(values.isLeadership),
        employmentType: values.employmentType,
        joiningDate: values.joiningDate?.trim() ? values.joiningDate.trim() : null,
        ...(isEditing
          ? {}
          : {
              status: values.status,
              sendInvite: Boolean(values.sendInvite && values.email.trim()),
            }),
      };

      if (editingEmployee) {
        return apiClient.patch<{ user: EmployeeUser }>(`/users/${editingEmployee.id}`, payload);
      }
      return apiClient.post<{ user: EmployeeUser; invitationSetupToken?: string }>(
        '/users',
        payload
      );
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['employees'] });
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      queryClient.invalidateQueries({ queryKey: ['teams'] });

      if (
        !isEditing &&
        'invitationSetupToken' in data &&
        typeof data.invitationSetupToken === 'string' &&
        data.invitationSetupToken
      ) {
        setInviteToken(data.invitationSetupToken);
      } else {
        onClose();
      }
    },
    onError: (err) => {
      setServerError(err instanceof ApiError ? err.message : 'Failed to save employee.');
    },
  });

  const inviteUrl = inviteToken
    ? `${window.location.origin}/reset-password?token=${encodeURIComponent(inviteToken)}`
    : '';

  const copyInviteLink = async () => {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Edit Employee' : 'Add New Employee'}
      subtitle={
        isEditing
          ? `Updating ${editingEmployee?.employeeId} (${editingEmployee?.fullName})`
          : 'Employee ID is generated automatically if left blank. No default passwords are created.'
      }
      maxWidthClass="max-w-2xl"
    >
      {inviteToken ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold">Employee Record Created & Invite Ready</p>
              <p className="mt-1 text-emerald-800">
                Share the single-use onboarding link below so the employee can set their own
                password securely.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              One-Time Onboarding Link (Valid 24 Hours)
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteUrl}
                className="saas-input bg-white text-xs font-mono"
              />
              <button type="button" onClick={copyInviteLink} className="saas-btn-secondary shrink-0">
                <Copy className="h-3.5 w-3.5" />
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button type="button" onClick={onClose} className="saas-btn-primary">
              Done
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit((vals) => {
            setServerError(null);
            mutation.mutate(vals);
          })}
          className="space-y-4"
          noValidate
        >
          {serverError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{serverError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Full Name <span className="text-rose-500">*</span>
              </label>
              <input type="text" className="saas-input" {...register('fullName')} />
              {errors.fullName && (
                <p className="mt-1 text-xs text-rose-600">{errors.fullName.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Employee ID (Auto-generated if blank)
              </label>
              <input
                type="text"
                placeholder="Auto-assigned (e.g., SAI-010)"
                className="saas-input uppercase"
                {...register('employeeId')}
              />
              {errors.employeeId && (
                <p className="mt-1 text-xs text-rose-600">{errors.employeeId.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Email Address (Optional)
              </label>
              <input
                type="email"
                placeholder="Leave blank if not issued"
                className="saas-input"
                {...register('email')}
              />
              {errors.email && (
                <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Phone Number (Optional)
              </label>
              <input
                type="text"
                placeholder="Leave blank if not provided"
                className="saas-input"
                {...register('phone')}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Designation <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g., Full Stack Developer"
                className="saas-input"
                {...register('designation')}
              />
              {errors.designation && (
                <p className="mt-1 text-xs text-rose-600">{errors.designation.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Company Role <span className="text-rose-500">*</span>
              </label>
              <select className="saas-input" {...register('roleId')}>
                <option value="">Select role...</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              {errors.roleId && (
                <p className="mt-1 text-xs text-rose-600">{errors.roleId.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Department</label>
              <select className="saas-input" {...register('departmentId')}>
                <option value="">Unassigned</option>
                {departments
                  .filter((d) => d.status === 'ACTIVE' || d.id === editingEmployee?.department?.id)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Primary Team</label>
              <select className="saas-input" {...register('primaryTeamId')}>
                <option value="">Unassigned</option>
                {teams
                  .filter((t) => t.status === 'ACTIVE' || t.id === editingEmployee?.primaryTeam?.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Employment Type
              </label>
              <select className="saas-input" {...register('employmentType')}>
                <option value="Full-Time">Full-Time</option>
                <option value="Intern">Intern</option>
                <option value="Contract">Contract</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Joining Date (Optional)
              </label>
              <input type="date" className="saas-input" {...register('joiningDate')} />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Profile Photo URL (Optional)
              </label>
              <input
                type="url"
                placeholder="https://..."
                className="saas-input"
                {...register('profileImage')}
              />
            </div>

            {!isEditing && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Employment Status
                </label>
                <select className="saas-input" {...register('status')}>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3">
            <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
                {...register('isLeadership')}
              />
              <span>Identify as Company Leadership</span>
            </label>

            {!isEditing && (
              <label
                className={`flex items-center gap-2.5 text-xs font-medium cursor-pointer ${
                  emailValue?.trim() ? 'text-slate-700' : 'text-slate-400'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!emailValue?.trim()}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-40"
                  {...register('sendInvite')}
                />
                <span>
                  Generate one-time account activation invite link (requires email address; no default password is created)
                </span>
              </label>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button type="button" onClick={onClose} className="saas-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={mutation.isPending} className="saas-btn-primary">
              {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{isEditing ? 'Save Changes' : 'Add Employee'}</span>
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
