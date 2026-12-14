import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Loader2, Paperclip, Plus, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { PageHeader } from '@/components/common/PageHeader';
import { apiClient, ApiError } from '@/services/apiClient';
import type { ProjectApi, ProjectMemberApi } from '@/types/projectApi';
import type { TaskApi } from '@/types/productivity';

const TASK_TYPES = ['Feature', 'Bug', 'Improvement', 'Research', 'QA', 'Documentation'] as const;
const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;
const STATUSES = ['Backlog', 'To Do', 'In Progress', 'In Review', 'Blocked', 'Completed'] as const;

const taskFormSchema = z
  .object({
    title: z.string().trim().min(2, 'Task title is required').max(160),
    description: z.string().trim().max(4000).optional().default(''),
    projectId: z.string().min(1, 'Please select a project'),
    taskType: z.enum(TASK_TYPES),
    assigneeId: z.string().optional().default(''),
    reviewerId: z.string().optional().default(''),
    priority: z.enum(PRIORITIES),
    status: z.enum(STATUSES),
    startDate: z.string().optional().default(''),
    dueDate: z.string().optional().default(''),
    estimatedHours: z.coerce.number().min(0).max(1000).default(0),
    tagsText: z.string().optional().default(''),
  })
  .refine((d) => !d.startDate || !d.dueDate || d.dueDate >= d.startDate, {
    message: 'Due date must be on or after the start date',
    path: ['dueDate'],
  });

type TaskFormValues = z.infer<typeof taskFormSchema>;

export function TaskFormPage() {
  const { id } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const presetProjectId = searchParams.get('projectId') ?? '';
  const isEditing = Boolean(id);

  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [collaboratorIds, setCollaboratorIds] = useState<string[]>([]);
  const [checklistItems, setChecklistItems] = useState<{ title: string; completed: boolean }[]>([]);
  const [newChecklistText, setNewChecklistText] = useState('');
  const [subtaskDrafts, setSubtaskDrafts] = useState<{ title: string; assigneeId: string }[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const { data: projectsData } = useQuery<{ items: ProjectApi[] }>({
    queryKey: ['projects', 'task-form'],
    queryFn: () => apiClient.get<{ items: ProjectApi[] }>('/projects?limit=50'),
  });

  const { data: existingTaskData, isLoading: loadingExisting } = useQuery<{ task: TaskApi }>({
    queryKey: ['task', id],
    queryFn: () => apiClient.get<{ task: TaskApi }>(`/tasks/${id}`),
    enabled: isEditing,
  });

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: {
      title: '',
      description: '',
      projectId: presetProjectId,
      taskType: 'Feature',
      assigneeId: '',
      reviewerId: '',
      priority: 'Medium',
      status: 'To Do',
      startDate: '',
      dueDate: '',
      estimatedHours: 4,
      tagsText: '',
    },
  });

  const selectedProjectId = watch('projectId');

  // Load authorized members of the selected project
  const { data: projectMembersData } = useQuery<{ items: ProjectMemberApi[] }>({
    queryKey: ['project-members', selectedProjectId],
    queryFn: () =>
      apiClient.get<{ items: ProjectMemberApi[] }>(`/projects/${selectedProjectId}/members`),
    enabled: Boolean(selectedProjectId),
  });

  useEffect(() => {
    if (isEditing && existingTaskData?.task) {
      const t = existingTaskData.task;
      reset({
        title: t.title,
        description: t.description,
        projectId: t.project?.id ?? '',
        taskType: t.taskType,
        assigneeId: t.assignee?.id ?? '',
        reviewerId: t.reviewer?.id ?? '',
        priority: t.priority,
        status: t.status === 'Cancelled' ? 'Backlog' : t.status,
        startDate: t.startDate ? t.startDate.slice(0, 10) : '',
        dueDate: t.dueDate ? t.dueDate.slice(0, 10) : '',
        estimatedHours: t.estimatedHours,
        tagsText: t.tags.join(', '),
      });
      setCollaboratorIds(t.collaborators.map((c) => c.id));
      setChecklistItems(t.checklist.map((c) => ({ title: c.title, completed: c.completed })));
    }
  }, [isEditing, existingTaskData, reset]);

  const mutation = useMutation({
    mutationFn: async (values: TaskFormValues) => {
      const tags = values.tagsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const basePayload = {
        title: values.title,
        description: values.description ?? '',
        taskType: values.taskType,
        assigneeId: values.assigneeId || null,
        collaboratorIds,
        reviewerId: values.reviewerId || null,
        priority: values.priority,
        startDate: values.startDate || null,
        dueDate: values.dueDate || null,
        estimatedHours: values.estimatedHours,
        checklist: checklistItems,
        tags,
      };

      let savedTask: TaskApi;
      if (isEditing && id) {
        const res = await apiClient.patch<{ task: TaskApi }>(`/tasks/${id}`, basePayload);
        savedTask = res.task;
      } else {
        const res = await apiClient.post<{ task: TaskApi }>('/tasks', {
          ...basePayload,
          projectId: values.projectId,
          status: values.status,
          subtasks: subtaskDrafts.map((s) => ({
            title: s.title,
            assigneeId: s.assigneeId || null,
          })),
        });
        savedTask = res.task;
      }

      if (pendingFile && savedTask.project?.id) {
        const fd = new FormData();
        fd.append('file', pendingFile);
        fd.append('projectId', savedTask.project.id);
        fd.append('taskId', savedTask.id);
        await fetch('/api/attachments', {
          method: 'POST',
          body: fd,
          credentials: 'include',
        });
      }

      return savedTask;
    },
    onSuccess: (task) => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (id) queryClient.invalidateQueries({ queryKey: ['task', id] });
      navigate(`/tasks/${task.id}`);
    },
    onError: (err) => {
      setServerError(err instanceof ApiError ? err.message : 'Unable to save task.');
    },
  });

  const projectMembers = projectMembersData?.items ?? [];

  if (isEditing && loadingExisting) {
    return (
      <div className="saas-card p-10 text-center text-sm text-slate-500">Loading task...</div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link
        to={isEditing ? `/tasks/${id}` : '/tasks'}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {isEditing ? 'Back to Task Details' : 'Back to Tasks'}
      </Link>

      <PageHeader
        title={isEditing ? 'Edit Task' : 'Create Task'}
        description="Assign project-authorized contributors, configure dates, checklist items, and subtasks."
      />

      {serverError && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{serverError}</span>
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
        {/* Basic Info */}
        <div className="saas-card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
            Basic Information
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Task Title <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g., Implement batch inference caching"
                className="saas-input"
                {...register('title')}
              />
              {errors.title && (
                <p className="mt-1 text-xs text-rose-600">{errors.title.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Task Type</label>
              <select className="saas-input" {...register('taskType')}>
                {TASK_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Project <span className="text-rose-500">*</span>
              </label>
              <select className="saas-input" disabled={isEditing} {...register('projectId')}>
                <option value="">Select project...</option>
                {(projectsData?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} — {p.name}
                  </option>
                ))}
              </select>
              {errors.projectId && (
                <p className="mt-1 text-xs text-rose-600">{errors.projectId.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select className="saas-input" {...register('priority')}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            {!isEditing && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select className="saas-input" {...register('status')}>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={3}
              placeholder="Acceptance criteria, technical notes, and links..."
              className="saas-input resize-none"
              {...register('description')}
            />
          </div>
        </div>

        {/* Assignment & Scheduling */}
        <div className="saas-card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
            Assignment & Scheduling
          </h3>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assigned Employee (Project Members)
              </label>
              <select className="saas-input" {...register('assigneeId')}>
                <option value="">Unassigned</option>
                {projectMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName} ({m.projectRole})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reviewer (Optional)
              </label>
              <select className="saas-input" {...register('reviewerId')}>
                <option value="">Project Default (Team Lead / PM)</option>
                {projectMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName} ({m.projectRole})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {projectMembers.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Additional Collaborators
              </label>
              <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 p-3">
                {projectMembers.map((m) => (
                  <label
                    key={m.userId}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={collaboratorIds.includes(m.userId)}
                      onChange={() =>
                        setCollaboratorIds((prev) =>
                          prev.includes(m.userId)
                            ? prev.filter((x) => x !== m.userId)
                            : [...prev, m.userId]
                        )
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>{m.fullName}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
              <input type="date" className="saas-input" {...register('startDate')} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input type="date" className="saas-input" {...register('dueDate')} />
              {errors.dueDate && (
                <p className="mt-1 text-xs text-rose-600">{errors.dueDate.message}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Estimated Hours
              </label>
              <input type="number" step="0.5" className="saas-input" {...register('estimatedHours')} />
            </div>
          </div>
        </div>

        {/* Checklist, Subtasks, Tags & Attachment */}
        <div className="saas-card p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
            Checklist, Subtasks & Metadata
          </h3>

          {/* Checklist */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">Checklist Items</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newChecklistText}
                onChange={(e) => setNewChecklistText(e.target.value)}
                placeholder="Add acceptance step..."
                className="saas-input flex-1 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newChecklistText.trim()) return;
                  setChecklistItems((prev) => [
                    ...prev,
                    { title: newChecklistText.trim(), completed: false },
                  ]);
                  setNewChecklistText('');
                }}
                className="saas-btn-secondary text-xs shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
            {checklistItems.map((c, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
              >
                <span>{c.title}</span>
                <button
                  type="button"
                  onClick={() => setChecklistItems((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Subtasks on Create */}
          {!isEditing && (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">Initial Subtasks</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  placeholder="Add subtask title..."
                  className="saas-input flex-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newSubtaskTitle.trim()) return;
                    setSubtaskDrafts((prev) => [
                      ...prev,
                      { title: newSubtaskTitle.trim(), assigneeId: '' },
                    ]);
                    setNewSubtaskTitle('');
                  }}
                  className="saas-btn-secondary text-xs shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
              {subtaskDrafts.map((s, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                >
                  <span>{s.title}</span>
                  <button
                    type="button"
                    onClick={() => setSubtaskDrafts((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tags (Comma-separated)
              </label>
              <input
                type="text"
                placeholder="e.g., Backend, Performance, API"
                className="saas-input"
                {...register('tagsText')}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Attach File (Optional)
              </label>
              <label className="saas-input flex items-center gap-2 cursor-pointer text-xs text-slate-600">
                <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                <span className="truncate">
                  {pendingFile ? pendingFile.name : 'Choose PDF, image, doc, or zip (max 10MB)'}
                </span>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => setPendingFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <Link to={isEditing ? `/tasks/${id}` : '/tasks'} className="saas-btn-secondary">
            Cancel
          </Link>
          <button type="submit" disabled={mutation.isPending} className="saas-btn-primary">
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isEditing ? 'Save Changes' : 'Create Task'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
