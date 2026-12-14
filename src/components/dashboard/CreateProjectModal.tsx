import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Modal } from '@/components/common/Modal';
import { useDashboard } from '@/hooks/useDashboardState';
import type { ProjectPriority, ProjectStatus, ProjectType } from '@/types/project';

const PROJECT_TYPES: [ProjectType, ...ProjectType[]] = [
  'Website Development',
  'Web Application',
  'AI/ML',
  'Mobile Application',
  'QA & Testing',
  'Custom Software',
];

const PROJECT_STATUSES: [ProjectStatus, ...ProjectStatus[]] = [
  'Planned',
  'Active',
  'In Review',
  'On Hold',
  'Completed',
];

const PROJECT_PRIORITIES: [ProjectPriority, ...ProjectPriority[]] = [
  'Low',
  'Medium',
  'High',
  'Urgent',
];

const createProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, 'Project name must be at least 3 characters')
      .max(80, 'Project name cannot exceed 80 characters'),
    type: z.enum(PROJECT_TYPES),
    manager: z
      .string()
      .trim()
      .min(2, 'Please specify a project manager')
      .max(50, 'Manager name is too long'),
    priority: z.enum(PROJECT_PRIORITIES),
    status: z.enum(PROJECT_STATUSES),
    startDate: z.string().min(1, 'Start date is required'),
    deadline: z.string().min(1, 'Deadline is required'),
    budgetHours: z.coerce
      .number({ invalid_type_error: 'Enter valid hours' })
      .min(10, 'Minimum 10 budget hours')
      .max(5000, 'Maximum 5000 budget hours'),
    description: z
      .string()
      .trim()
      .min(10, 'Provide a brief project scope (at least 10 characters)')
      .max(400, 'Description cannot exceed 400 characters'),
  })
  .refine((data) => data.deadline >= data.startDate, {
    message: 'Deadline must be on or after the start date',
    path: ['deadline'],
  });

type CreateProjectFormValues = z.infer<typeof createProjectSchema>;

export function CreateProjectModal() {
  const { isCreateProjectOpen, closeCreateProject, createProject } = useDashboard();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateProjectFormValues>({
    resolver: zodResolver(createProjectSchema),
    defaultValues: {
      name: '',
      type: 'AI/ML',
      manager: 'Elena Rostova',
      priority: 'High',
      status: 'Active',
      startDate: '2026-12-10',
      deadline: '2027-01-30',
      budgetHours: 200,
      description: '',
    },
  });

  useEffect(() => {
    if (isCreateProjectOpen) {
      reset();
    }
  }, [isCreateProjectOpen, reset]);

  const onSubmit = (values: CreateProjectFormValues) => {
    createProject(values);
    closeCreateProject();
  };

  return (
    <Modal
      isOpen={isCreateProjectOpen}
      onClose={closeCreateProject}
      title="Create New Project"
      subtitle="Saved to Phase 1 local workspace state (REST API sync arrives in Phase 3)."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div>
          <label htmlFor="proj-name" className="block text-xs font-medium text-slate-700 mb-1.5">
            Project Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="proj-name"
            type="text"
            placeholder="e.g., Enterprise Sentiment Webhook Gateway"
            className="saas-input"
            {...register('name')}
          />
          {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="proj-type" className="block text-xs font-medium text-slate-700 mb-1.5">
              Project Type <span className="text-rose-500">*</span>
            </label>
            <select id="proj-type" className="saas-input" {...register('type')}>
              {PROJECT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="proj-manager" className="block text-xs font-medium text-slate-700 mb-1.5">
              Project Manager <span className="text-rose-500">*</span>
            </label>
            <input
              id="proj-manager"
              type="text"
              placeholder="e.g., Aarav Mehta"
              className="saas-input"
              {...register('manager')}
            />
            {errors.manager && (
              <p className="mt-1 text-xs text-rose-600">{errors.manager.message}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="proj-status" className="block text-xs font-medium text-slate-700 mb-1.5">
              Initial Status
            </label>
            <select id="proj-status" className="saas-input" {...register('status')}>
              {PROJECT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="proj-priority" className="block text-xs font-medium text-slate-700 mb-1.5">
              Priority
            </label>
            <select id="proj-priority" className="saas-input" {...register('priority')}>
              {PROJECT_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priority}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="proj-budget" className="block text-xs font-medium text-slate-700 mb-1.5">
              Budget Hours
            </label>
            <input
              id="proj-budget"
              type="number"
              className="saas-input"
              {...register('budgetHours')}
            />
            {errors.budgetHours && (
              <p className="mt-1 text-xs text-rose-600">{errors.budgetHours.message}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="proj-start" className="block text-xs font-medium text-slate-700 mb-1.5">
              Start Date <span className="text-rose-500">*</span>
            </label>
            <input id="proj-start" type="date" className="saas-input" {...register('startDate')} />
            {errors.startDate && (
              <p className="mt-1 text-xs text-rose-600">{errors.startDate.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="proj-deadline" className="block text-xs font-medium text-slate-700 mb-1.5">
              Deadline <span className="text-rose-500">*</span>
            </label>
            <input id="proj-deadline" type="date" className="saas-input" {...register('deadline')} />
            {errors.deadline && (
              <p className="mt-1 text-xs text-rose-600">{errors.deadline.message}</p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="proj-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
            Project Scope & Summary <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="proj-desc"
            rows={3}
            placeholder="Describe key deliverables, milestones, or client objectives..."
            className="saas-input resize-none"
            {...register('description')}
          />
          {errors.description && (
            <p className="mt-1 text-xs text-rose-600">{errors.description.message}</p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
          <button type="button" onClick={closeCreateProject} className="saas-btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting} className="saas-btn-primary">
            Create Project
          </button>
        </div>
      </form>
    </Modal>
  );
}
