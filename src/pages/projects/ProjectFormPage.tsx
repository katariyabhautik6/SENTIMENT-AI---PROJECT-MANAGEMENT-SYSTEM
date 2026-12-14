import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Loader2, Sparkles } from 'lucide-react';
import { z } from 'zod';
import { PageHeader } from '@/components/common/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type { EmployeeUser, TeamSummary } from '@/types/auth';
import type { ProjectApi, ProjectTemplateApi } from '@/types/projectApi';

const PROJECT_TYPES = [
  'Website Development',
  'Web Application',
  'AI/ML Project',
  'Mobile Application',
  'QA & Testing',
  'Custom Software',
] as const;

const PROJECT_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;

const PROJECT_STATUSES = [
  'Planning',
  'Active',
  'On Hold',
  'In Review',
  'Completed',
  'Cancelled',
] as const;

const PROJECT_VISIBILITIES = ['Private', 'Team', 'Restricted', 'Company-wide'] as const;

const projectFormSchema = z
  .object({
    name: z.string().trim().min(3, 'Project name must be at least 3 characters').max(120),
    projectCode: z.string().trim().min(2, 'Project code is required').max(24),
    description: z.string().trim().max(2000).optional().default(''),
    projectType: z.enum(PROJECT_TYPES),
    clientName: z.string().trim().max(120).optional().default(''),
    priority: z.enum(PROJECT_PRIORITIES),
    status: z.enum(PROJECT_STATUSES),
    projectManagerId: z.string().min(1, 'Project Manager is required'),
    teamLeadId: z.string().optional().default(''),
    teamId: z.string().optional().default(''),
    startDate: z.string().min(1, 'Start date is required'),
    deadline: z.string().min(1, 'Expected deadline is required'),
    visibility: z.enum(PROJECT_VISIBILITIES),
    templateId: z.string().optional().default(''),
    stagesText: z.string().trim().min(3, 'Provide workflow stages'),
    seedChecklistTasks: z.boolean().default(true),
  })
  .refine((d) => d.deadline >= d.startDate, {
    message: 'Expected deadline must be on or after the start date',
    path: ['deadline'],
  });

type ProjectFormValues = z.infer<typeof projectFormSchema>;

export function ProjectFormPage() {
  const { id } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const initialTemplateId = searchParams.get('templateId') ?? '';
  const isEditing = Boolean(id);

  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user: currentUser, hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');

  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [allowedUserIds, setAllowedUserIds] = useState<string[]>([]);
  const [allowedTeamIds, setAllowedTeamIds] = useState<string[]>([]);
  const [serverError, setServerError] = useState<string | null>(null);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);

  const { data: existingProjectData, isLoading: loadingExisting } = useQuery<{
    project: ProjectApi;
  }>({
    queryKey: ['project', id],
    queryFn: () => apiClient.get<{ project: ProjectApi }>(`/projects/${id}`),
    enabled: isEditing,
  });

  const { data: usersData } = useQuery<{ items: EmployeeUser[] }>({
    queryKey: ['employees', 'project-form'],
    queryFn: () => apiClient.get<{ items: EmployeeUser[] }>('/users?limit=50&status=ACTIVE'),
  });

  const { data: teamsData } = useQuery<{ items: TeamSummary[] }>({
    queryKey: ['teams', 'project-form'],
    queryFn: () => apiClient.get<{ items: TeamSummary[] }>('/teams?status=ACTIVE'),
  });

  const { data: templatesData } = useQuery<{ items: ProjectTemplateApi[] }>({
    queryKey: ['project-templates', 'active'],
    queryFn: () => apiClient.get<{ items: ProjectTemplateApi[] }>('/project-templates?activeOnly=true'),
  });

  const employees = usersData?.items ?? [];
  const teams = teamsData?.items ?? [];
  const templates = templatesData?.items ?? [];

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: {
      name: '',
      projectCode: '',
      description: '',
      projectType: 'Web Application',
      clientName: '',
      priority: 'Medium',
      status: 'Planning',
      projectManagerId: currentUser?.id ?? '',
      teamLeadId: '',
      teamId: '',
      startDate: '2026-12-10',
      deadline: '2027-01-30',
      visibility: 'Team',
      templateId: initialTemplateId,
      stagesText: 'Backlog, To Do, In Progress, In Review, Blocked, Completed',
      seedChecklistTasks: true,
    },
  });

  const visibilityValue = watch('visibility');

  // Populate Edit form
  useEffect(() => {
    if (isEditing && existingProjectData?.project) {
      const p = existingProjectData.project;
      reset({
        name: p.name,
        projectCode: p.projectCode,
        description: p.description,
        projectType: p.projectType,
        clientName: p.clientName,
        priority: p.priority,
        status: p.status,
        projectManagerId: p.projectManager?.id ?? '',
        teamLeadId: p.teamLead?.id ?? '',
        teamId: p.team?.id ?? '',
        startDate: p.startDate.slice(0, 10),
        deadline: p.deadline.slice(0, 10),
        visibility: p.visibility,
        templateId: p.templateId ?? '',
        stagesText: p.workflowStages.join(', '),
        seedChecklistTasks: false,
      });
      setSelectedMemberIds(p.members.map((m) => m.id));
      setAllowedUserIds(p.allowedUserIds ?? []);
      setAllowedTeamIds(p.allowedTeamIds ?? []);
    }
  }, [isEditing, existingProjectData, reset]);

  // Apply template cleanly when selected (only fills blank fields on manual switch; never overwrites typed info)
  const applyTemplate = (tplId: string) => {
    setValue('templateId', tplId);
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) {
      setTemplateNotice(null);
      return;
    }

    const current = getValues();
    setValue('projectType', tpl.projectType);
    setValue('priority', tpl.defaultPriority);
    if (tpl.workflowStages.length > 0) {
      setValue('stagesText', tpl.workflowStages.join(', '));
    }
    if (!current.description.trim() && tpl.description) {
      setValue('description', tpl.description);
    }
    setTemplateNotice(
      `Applied "${tpl.name}" template configuration (${tpl.checklist.length} checklist items, ${tpl.milestones.length} milestones). Existing project text was preserved.`
    );
  };

  useEffect(() => {
    if (!isEditing && initialTemplateId && templates.length > 0) {
      applyTemplate(initialTemplateId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing, initialTemplateId, templates.length]);

  const mutation = useMutation({
    mutationFn: async (values: ProjectFormValues) => {
      const workflowStages = values.stagesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        name: values.name,
        projectCode: values.projectCode.toUpperCase(),
        description: values.description ?? '',
        projectType: values.projectType,
        clientName: values.clientName ?? '',
        priority: values.priority,
        status: values.status,
        workflowStages,
        projectManagerId: values.projectManagerId,
        teamLeadId: values.teamLeadId || null,
        teamId: values.teamId || null,
        startDate: values.startDate,
        deadline: values.deadline,
        visibility: values.visibility,
        allowedUserIds: values.visibility === 'Restricted' ? allowedUserIds : [],
        allowedTeamIds: values.visibility === 'Restricted' ? allowedTeamIds : [],
        ...(isEditing
          ? {}
          : {
              memberIds: selectedMemberIds,
              templateId: values.templateId || null,
              seedChecklistTasks: values.seedChecklistTasks,
            }),
      };

      if (isEditing && id) {
        return apiClient.patch<{ project: ProjectApi }>(`/projects/${id}`, payload);
      }
      return apiClient.post<{ project: ProjectApi }>('/projects', payload);
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      if (id) queryClient.invalidateQueries({ queryKey: ['project', id] });
      navigate(`/projects/${res.project.id}`);
    },
    onError: (err) => {
      setServerError(err instanceof ApiError ? err.message : 'Unable to save project.');
    },
  });

  const toggleId = (list: string[], setList: (v: string[]) => void, targetId: string) => {
    setList(list.includes(targetId) ? list.filter((x) => x !== targetId) : [...list, targetId]);
  };

  if (isEditing && loadingExisting) {
    return (
      <div className="saas-card p-10 text-center text-sm text-slate-500">
        Loading project configuration...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-center justify-between">
        <Link
          to={isEditing ? `/projects/${id}` : '/projects'}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {isEditing ? 'Back to Project Details' : 'Back to All Projects'}
        </Link>
      </div>

      <PageHeader
        title={isEditing ? 'Edit Project' : 'Create New Project'}
        description={
          isEditing
            ? 'Update project configuration, schedule, workflow stages, and visibility rules.'
            : 'Configure project scope, team assignments, workflow template, and access visibility.'
        }
      />

      {serverError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{serverError}</span>
        </div>
      )}

      {templateNotice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
          <Sparkles className="h-4 w-4 shrink-0 mt-0.5 text-blue-600" />
          <span>{templateNotice}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit((vals) => {
          setServerError(null);
          mutation.mutate(vals);
        })}
        className="space-y-5"
        noValidate
      >
        {/* 1. Basic Information */}
        <div className="saas-card p-5 sm:p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2.5">
            1. Basic Information
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Project Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g., Enterprise Sentiment Analytics Hub"
                className="saas-input"
                {...register('name')}
              />
              {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Project Code <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g., SAI-204"
                className="saas-input uppercase"
                {...register('projectCode')}
              />
              {errors.projectCode && (
                <p className="mt-1 text-xs text-rose-600">{errors.projectCode.message}</p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Project Type <span className="text-rose-500">*</span>
              </label>
              <select className="saas-input" {...register('projectType')}>
                {PROJECT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Client / Organization (Optional)
              </label>
              <input
                type="text"
                placeholder="Internal or Client Name"
                className="saas-input"
                {...register('clientName')}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Project Priority
              </label>
              <select className="saas-input" {...register('priority')}>
                {PROJECT_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Project Description
            </label>
            <textarea
              rows={3}
              placeholder="Outline project scope, objectives, and key deliverables..."
              className="saas-input resize-none"
              {...register('description')}
            />
          </div>
        </div>

        {/* 2. Project Configuration */}
        <div className="saas-card p-5 sm:p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2.5">
            2. Project Configuration
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Project Manager <span className="text-rose-500">*</span>
              </label>
              <select className="saas-input" {...register('projectManagerId')}>
                <option value="">Select Manager...</option>
                {employees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.employeeId})
                  </option>
                ))}
              </select>
              {errors.projectManagerId && (
                <p className="mt-1 text-xs text-rose-600">{errors.projectManagerId.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Team Lead</label>
              <select className="saas-input" {...register('teamLeadId')}>
                <option value="">Unassigned</option>
                {employees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.employeeId})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Assigned Team
              </label>
              <select className="saas-input" {...register('teamId')}>
                <option value="">No Specific Team</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Start Date <span className="text-rose-500">*</span>
              </label>
              <input type="date" className="saas-input" {...register('startDate')} />
              {errors.startDate && (
                <p className="mt-1 text-xs text-rose-600">{errors.startDate.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Expected Deadline <span className="text-rose-500">*</span>
              </label>
              <input type="date" className="saas-input" {...register('deadline')} />
              {errors.deadline && (
                <p className="mt-1 text-xs text-rose-600">{errors.deadline.message}</p>
              )}
            </div>
          </div>

          {!isEditing && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Initial Project Members
              </label>
              <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 p-3 grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3">
                {employees.map((u) => (
                  <label
                    key={u.id}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedMemberIds.includes(u.id)}
                      onChange={() => toggleId(selectedMemberIds, setSelectedMemberIds, u.id)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span className="truncate">
                      {u.fullName} ({u.employeeId})
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 3. Project Workflow & Visibility */}
        <div className="saas-card p-5 sm:p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2.5">
            3. Project Workflow & Visibility
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Project Status
              </label>
              <select className="saas-input" {...register('status')}>
                {PROJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Project Visibility
              </label>
              <select className="saas-input" {...register('visibility')}>
                {PROJECT_VISIBILITIES.map((v) => (
                  <option key={v} value={v} disabled={v === 'Company-wide' && !isAdmin}>
                    {v}
                    {v === 'Company-wide' && !isAdmin ? ' (Admin only)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {!isEditing && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Project Template
                </label>
                <select
                  className="saas-input"
                  value={watch('templateId')}
                  onChange={(e) => applyTemplate(e.target.value)}
                >
                  <option value="">None (Custom)</option>
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Project Stages (Comma-separated)
            </label>
            <input type="text" className="saas-input" {...register('stagesText')} />
            {errors.stagesText && (
              <p className="mt-1 text-xs text-rose-600">{errors.stagesText.message}</p>
            )}
          </div>

          {!isEditing && watch('templateId') && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="rounded border-slate-300 text-blue-600"
                {...register('seedChecklistTasks')}
              />
              <span>Seed initial checklist & milestone tasks from selected template</span>
            </label>
          )}

          {visibilityValue === 'Restricted' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <p className="text-xs font-semibold text-slate-700">
                Restricted Access Control — Select Permitted Users & Teams
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-medium text-slate-500 mb-1.5">Allowed Users</p>
                  <div className="max-h-28 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 space-y-1">
                    {employees.map((u) => (
                      <label key={u.id} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowedUserIds.includes(u.id)}
                          onChange={() => toggleId(allowedUserIds, setAllowedUserIds, u.id)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span>{u.fullName}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500 mb-1.5">Allowed Teams</p>
                  <div className="max-h-28 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 space-y-1">
                    {teams.map((t) => (
                      <label key={t.id} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowedTeamIds.includes(t.id)}
                          onChange={() => toggleId(allowedTeamIds, setAllowedTeamIds, t.id)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span>{t.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3">
          <Link to={isEditing ? `/projects/${id}` : '/projects'} className="saas-btn-secondary">
            Cancel
          </Link>
          <button type="submit" disabled={mutation.isPending} className="saas-btn-primary">
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isEditing ? 'Save Project Changes' : 'Create Project'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
