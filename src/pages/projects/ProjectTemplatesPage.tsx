import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  CheckSquare,
  Copy,
  Edit3,
  Layers,
  Loader2,
  Plus,
  Power,
  Rocket,
} from 'lucide-react';
import { z } from 'zod';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { ModuleTabs, PROJECTS_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type { ProjectTemplateApi } from '@/types/projectApi';
import { PRIORITY_STYLES } from '@/utils/statusStyles';

const PROJECT_TYPES = [
  'Website Development',
  'Web Application',
  'AI/ML Project',
  'Mobile Application',
  'QA & Testing',
  'Custom Software',
] as const;

const templateSchema = z.object({
  name: z.string().trim().min(2, 'Template name is required').max(100),
  projectType: z.enum(PROJECT_TYPES),
  description: z.string().trim().max(500).optional().default(''),
  defaultPriority: z.enum(['Low', 'Medium', 'High', 'Urgent']),
  stagesText: z.string().trim().min(3, 'Provide workflow stages'),
  checklistText: z.string().optional().default(''),
  milestonesText: z.string().optional().default(''),
});

type TemplateFormValues = z.infer<typeof templateSchema>;

export function ProjectTemplatesPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canManage = hasPermission('projects:manage');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTpl, setEditingTpl] = useState<ProjectTemplateApi | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{ items: ProjectTemplateApi[] }>({
    queryKey: ['project-templates'],
    queryFn: () => apiClient.get<{ items: ProjectTemplateApi[] }>('/project-templates'),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TemplateFormValues>({
    resolver: zodResolver(templateSchema),
    defaultValues: {
      name: '',
      projectType: 'Web Application',
      description: '',
      defaultPriority: 'Medium',
      stagesText: 'Backlog, To Do, In Progress, In Review, Blocked, Completed',
      checklistText: '',
      milestonesText: '',
    },
  });

  const openCreate = () => {
    setEditingTpl(null);
    setFormError(null);
    reset({
      name: '',
      projectType: 'Web Application',
      description: '',
      defaultPriority: 'Medium',
      stagesText: 'Backlog, To Do, In Progress, In Review, Blocked, Completed',
      checklistText: 'Architecture review\nCore implementation\nQA sign-off',
      milestonesText: 'Kickoff Sign-off:7\nBeta Review:21\nLaunch:35',
    });
    setModalOpen(true);
  };

  const openEdit = (tpl: ProjectTemplateApi) => {
    setEditingTpl(tpl);
    setFormError(null);
    reset({
      name: tpl.name,
      projectType: tpl.projectType,
      description: tpl.description,
      defaultPriority: tpl.defaultPriority,
      stagesText: tpl.workflowStages.join(', '),
      checklistText: tpl.checklist.join('\n'),
      milestonesText: tpl.milestones.map((m) => `${m.title}:${m.offsetDays}`).join('\n'),
    });
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (values: TemplateFormValues) => {
      const workflowStages = values.stagesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const checklist = values.checklistText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const milestones = values.milestonesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [title, offset] = line.split(':');
          return {
            title: (title ?? '').trim(),
            offsetDays: Number.isFinite(Number(offset)) ? Number(offset) : 14,
          };
        })
        .filter((m) => m.title.length > 0);

      const payload = {
        name: values.name,
        projectType: values.projectType,
        description: values.description ?? '',
        defaultPriority: values.defaultPriority,
        workflowStages,
        checklist,
        milestones,
      };

      return editingTpl
        ? apiClient.patch(`/project-templates/${editingTpl.id}`, payload)
        : apiClient.post('/project-templates', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-templates'] });
      setModalOpen(false);
      setFeedback(editingTpl ? 'Template updated.' : 'Template created.');
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save template.');
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/project-templates/${id}/duplicate`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-templates'] });
      setFeedback('Template duplicated successfully.');
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiClient.patch(`/project-templates/${id}/status`, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project-templates'] });
    },
  });

  const templates = data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Project Templates"
        description="Reusable delivery blueprints with workflow stages, default priorities, checklists, and milestones."
        actions={
          canManage && (
            <button type="button" onClick={openCreate} className="saas-btn-primary">
              <Plus className="h-4 w-4" />
              <span>Create Template</span>
            </button>
          )
        }
      />

      <ModuleTabs tabs={PROJECTS_MODULE_TABS} />

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {feedback}
        </div>
      )}

      {isLoading ? (
        <div className="saas-card p-10 text-center text-sm text-slate-500">
          Loading templates...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((tpl) => (
            <div key={tpl.id} className="saas-card saas-card-hover p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600">
                      <Layers className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{tpl.name}</h3>
                      <p className="text-[11px] text-slate-500">{tpl.projectType}</p>
                    </div>
                  </div>
                  <Badge
                    label={tpl.isActive ? 'Active' : 'Inactive'}
                    className={
                      tpl.isActive
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }
                  />
                </div>

                <p className="mt-3 text-xs text-slate-600 line-clamp-2 min-h-[32px]">
                  {tpl.description || 'Standard workflow template.'}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge
                    label={`${tpl.defaultPriority} Priority`}
                    className={PRIORITY_STYLES[tpl.defaultPriority]}
                  />
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                    <CheckSquare className="h-3 w-3" />
                    {tpl.checklist.length} checklist • {tpl.milestones.length} milestones
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-1 border-t border-slate-100 pt-3">
                  {tpl.workflowStages.slice(0, 4).map((stage) => (
                    <span
                      key={stage}
                      className="rounded border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                    >
                      {stage}
                    </span>
                  ))}
                  {tpl.workflowStages.length > 4 && (
                    <span className="text-[10px] text-slate-400">
                      +{tpl.workflowStages.length - 4} stages
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                {canManage && tpl.isActive ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/projects/new?templateId=${tpl.id}`)}
                    className="saas-btn-primary px-2.5 py-1.5 text-xs"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    <span>Use Template</span>
                  </button>
                ) : (
                  <span />
                )}

                {canManage && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Edit Template"
                      onClick={() => openEdit(tpl)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Duplicate Template"
                      onClick={() => duplicateMutation.mutate(tpl.id)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title={tpl.isActive ? 'Deactivate Template' : 'Activate Template'}
                      onClick={() =>
                        toggleStatusMutation.mutate({ id: tpl.id, isActive: !tpl.isActive })
                      }
                      className={`rounded-lg p-1.5 ${
                        tpl.isActive
                          ? 'text-slate-500 hover:bg-rose-50 hover:text-rose-600'
                          : 'text-slate-500 hover:bg-emerald-50 hover:text-emerald-600'
                      }`}
                    >
                      <Power className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTpl ? 'Edit Project Template' : 'Create Project Template'}
        subtitle="Configure default stages, checklist items, and milestones."
        maxWidthClass="max-w-xl"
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Template Name <span className="text-rose-500">*</span>
              </label>
              <input type="text" className="saas-input" {...register('name')} />
              {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Project Type</label>
              <select className="saas-input" {...register('projectType')}>
                {PROJECT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Default Priority
              </label>
              <select className="saas-input" {...register('defaultPriority')}>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Workflow Stages (Comma-separated)
              </label>
              <input type="text" className="saas-input" {...register('stagesText')} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea rows={2} className="saas-input resize-none" {...register('description')} />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Default Checklist (one per line)
              </label>
              <textarea rows={4} className="saas-input resize-none text-xs" {...register('checklistText')} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Milestones (Title:OffsetDays per line)
              </label>
              <textarea rows={4} className="saas-input resize-none text-xs" {...register('milestonesText')} />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => setModalOpen(false)} className="saas-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saveMutation.isPending} className="saas-btn-primary">
              {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{editingTpl ? 'Save Template' : 'Create Template'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
