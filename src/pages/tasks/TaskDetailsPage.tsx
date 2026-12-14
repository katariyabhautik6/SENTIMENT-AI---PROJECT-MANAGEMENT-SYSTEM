import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  MessageSquare,
  Paperclip,
  Play,
  Plus,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type { ProjectMemberApi, ProjectPriorityApi, TaskBoardStatusApi } from '@/types/projectApi';
import type {
  AttachmentApi,
  SubtaskApi,
  TaskActivityApi,
  TaskApi,
  TaskCommentApi,
  TimeEntryApi,
} from '@/types/productivity';
import { formatDateShort, getInitials } from '@/utils/formatters';
import { PRIORITY_DOT_COLORS, PRIORITY_STYLES } from '@/utils/statusStyles';

interface TaskDetailsResponse {
  task: TaskApi;
  subtasks: SubtaskApi[];
  comments: TaskCommentApi[];
  attachments: AttachmentApi[];
  timeEntries: TimeEntryApi[];
  activities: TaskActivityApi[];
  permissions: {
    canEdit: boolean;
    canReview: boolean;
    canDelete: boolean;
  };
}

const TRANSITION_OPTIONS: TaskBoardStatusApi[] = [
  'Backlog',
  'To Do',
  'In Progress',
  'In Review',
  'Blocked',
  'Completed',
];

export function TaskDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [newCheckItem, setNewCheckItem] = useState('');
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newComment, setNewComment] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [mentionIds, setMentionIds] = useState<string[]>([]);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const { data, isLoading, isError, error } = useQuery<TaskDetailsResponse>({
    queryKey: ['task', id],
    queryFn: () => apiClient.get<TaskDetailsResponse>(`/tasks/${id}`),
    enabled: Boolean(id),
  });

  const projectId = data?.task.project?.id ?? '';

  const { data: membersData } = useQuery<{ items: ProjectMemberApi[] }>({
    queryKey: ['project-members', projectId],
    queryFn: () => apiClient.get<{ items: ProjectMemberApi[] }>(`/projects/${projectId}/members`),
    enabled: Boolean(projectId),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['task', id] });
    queryClient.invalidateQueries({ queryKey: ['tasks'] });
    queryClient.invalidateQueries({ queryKey: ['projects'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const statusMutation = useMutation({
    mutationFn: ({ status, reviewReason }: { status: TaskBoardStatusApi; reviewReason?: string }) =>
      apiClient.patch(`/tasks/${id}/status`, { status, reviewReason }),
    onSuccess: () => {
      setErrorMsg(null);
      setRejectModalOpen(false);
      invalidateAll();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Status transition failed.');
    },
  });

  const patchTaskMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => apiClient.patch(`/tasks/${id}`, payload),
    onSuccess: () => {
      setErrorMsg(null);
      invalidateAll();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to update task.');
    },
  });

  const addSubtaskMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/tasks/${id}/subtasks`, {
        title: newSubtaskTitle.trim(),
        status: 'To Do',
      }),
    onSuccess: () => {
      setNewSubtaskTitle('');
      invalidateAll();
    },
  });

  const updateSubtaskMutation = useMutation({
    mutationFn: ({
      subtaskId,
      status,
    }: {
      subtaskId: string;
      status: 'To Do' | 'In Progress' | 'Completed';
    }) => apiClient.patch(`/tasks/${id}/subtasks/${subtaskId}`, { status }),
    onSuccess: () => invalidateAll(),
  });

  const deleteSubtaskMutation = useMutation({
    mutationFn: (subtaskId: string) => apiClient.delete(`/tasks/${id}/subtasks/${subtaskId}`),
    onSuccess: () => invalidateAll(),
  });

  const addCommentMutation = useMutation({
    mutationFn: () =>
      apiClient.post(`/tasks/${id}/comments`, {
        content: newComment.trim(),
        mentions: mentionIds,
      }),
    onSuccess: () => {
      setNewComment('');
      setMentionIds([]);
      invalidateAll();
    },
  });

  const editCommentMutation = useMutation({
    mutationFn: (commentId: string) =>
      apiClient.patch(`/tasks/${id}/comments/${commentId}`, {
        content: editingCommentText.trim(),
      }),
    onSuccess: () => {
      setEditingCommentId(null);
      setEditingCommentText('');
      invalidateAll();
    },
  });

  const deleteCommentMutation = useMutation({
    mutationFn: (commentId: string) => apiClient.delete(`/tasks/${id}/comments/${commentId}`),
    onSuccess: () => invalidateAll(),
  });

  const startTimerMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/time-entries/start', {
        projectId,
        taskId: id,
        description: `Working on ${data?.task.taskKey ?? ''}`,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['time-entries'] });
      navigate('/time-tracking');
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to start timer.');
    },
  });

  const handleFileUpload = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('projectId', projectId);
    fd.append('taskId', id ?? '');
    const res = await fetch('/api/attachments', {
      method: 'POST',
      body: fd,
      credentials: 'include',
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { message?: string };
      setErrorMsg(json.message ?? 'Upload failed.');
      return;
    }
    invalidateAll();
  };

  if (isLoading) {
    return (
      <div className="saas-card p-12 text-center text-sm text-slate-500">
        Loading task workspace...
      </div>
    );
  }

  if (isError || !data?.task) {
    return (
      <div className="saas-card p-8 text-center space-y-3">
        <p className="text-sm font-medium text-rose-600">
          {error instanceof Error ? error.message : 'Task unavailable.'}
        </p>
        <Link to="/tasks" className="saas-btn-secondary inline-flex text-xs">
          Back to Tasks
        </Link>
      </div>
    );
  }

  const { task, subtasks, comments, attachments, timeEntries, activities, permissions } = data;
  const projectMembers = membersData?.items ?? [];

  const toggleChecklistItem = (index: number) => {
    const next = task.checklist.map((item, idx) =>
      idx === index ? { title: item.title, completed: !item.completed } : { title: item.title, completed: item.completed }
    );
    patchTaskMutation.mutate({ checklist: next });
  };

  const addChecklistItem = () => {
    if (!newCheckItem.trim()) return;
    const next = [
      ...task.checklist.map((c) => ({ title: c.title, completed: c.completed })),
      { title: newCheckItem.trim(), completed: false },
    ];
    setNewCheckItem('');
    patchTaskMutation.mutate({ checklist: next });
  };

  const deleteChecklistItem = (index: number) => {
    const next = task.checklist
      .filter((_, idx) => idx !== index)
      .map((c) => ({ title: c.title, completed: c.completed }));
    patchTaskMutation.mutate({ checklist: next });
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/tasks"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to All Tasks
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => startTimerMutation.mutate()}
            className="saas-btn-secondary text-xs"
          >
            <Play className="h-3.5 w-3.5 text-emerald-600" />
            <span>Start Timer</span>
          </button>

          {permissions.canEdit && (
            <Link to={`/tasks/${task.id}/edit`} className="saas-btn-secondary text-xs">
              <Edit3 className="h-3.5 w-3.5" />
              <span>Edit Task</span>
            </Link>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Header Card */}
      <div className="saas-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                {task.taskKey}
              </span>
              <Badge
                label={task.taskType}
                className="bg-indigo-50 text-indigo-700 border-indigo-200"
              />
              <Badge
                label={task.priority}
                className={PRIORITY_STYLES[task.priority]}
                dotColor={PRIORITY_DOT_COLORS[task.priority]}
              />
              {task.project && (
                <Link
                  to={`/projects/${task.project.id}`}
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  {task.project.projectCode} — {task.project.name}
                </Link>
              )}
            </div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">{task.title}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Task Status"
              value={task.status}
              onChange={(e) => {
                const next = e.target.value as TaskBoardStatusApi;
                if (task.status === 'In Review' && next === 'In Progress') {
                  setRejectReason('');
                  setRejectModalOpen(true);
                } else {
                  statusMutation.mutate({ status: next });
                }
              }}
              className="saas-input py-1.5 text-xs w-36 font-medium"
            >
              {TRANSITION_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            {task.status === 'In Review' && permissions.canReview && (
              <>
                <button
                  type="button"
                  onClick={() => statusMutation.mutate({ status: 'Completed' })}
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRejectReason('');
                    setRejectModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </button>
              </>
            )}
          </div>
        </div>

        {task.reviewFeedback && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <strong>Review Feedback:</strong> {task.reviewFeedback}
          </div>
        )}
      </div>

      {/* Main Content + Metadata Sidebar */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-5">
          {/* A. Description */}
          <div className="saas-card p-5 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Description</h3>
            <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">
              {task.description || 'No description provided.'}
            </p>
          </div>

          {/* B. Checklist */}
          <div className="saas-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Checklist ({task.checklist.filter((c) => c.completed).length}/
                {task.checklist.length})
              </h3>
              <span className="text-xs font-semibold text-blue-600 tabular-nums">
                {task.checklistProgress}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-blue-600 transition-all"
                style={{ width: `${task.checklistProgress}%` }}
              />
            </div>

            <div className="space-y-1.5">
              {task.checklist.map((item, idx) => (
                <div
                  key={item.id ?? idx}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-xs"
                >
                  <label className="flex items-center gap-2.5 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      checked={item.completed}
                      onChange={() => toggleChecklistItem(idx)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <span className={item.completed ? 'line-through text-slate-400' : 'text-slate-800'}>
                      {item.title}
                    </span>
                  </label>
                  {permissions.canEdit && (
                    <button
                      type="button"
                      onClick={() => deleteChecklistItem(idx)}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {permissions.canEdit && (
              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newCheckItem}
                  onChange={(e) => setNewCheckItem(e.target.value)}
                  placeholder="Add checklist item..."
                  className="saas-input flex-1 text-xs"
                />
                <button
                  type="button"
                  onClick={addChecklistItem}
                  className="saas-btn-secondary text-xs shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            )}
          </div>

          {/* C. Subtasks */}
          <div className="saas-card p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Subtasks ({subtasks.length})
            </h3>
            <div className="divide-y divide-slate-100">
              {subtasks.map((sub) => (
                <div key={sub.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p
                      className={`font-medium ${
                        sub.status === 'Completed'
                          ? 'line-through text-slate-400'
                          : 'text-slate-900'
                      }`}
                    >
                      {sub.title}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {sub.assignee?.fullName ?? 'Unassigned'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={sub.status}
                      onChange={(e) =>
                        updateSubtaskMutation.mutate({
                          subtaskId: sub.id,
                          status: e.target.value as 'To Do' | 'In Progress' | 'Completed',
                        })
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                    >
                      <option value="To Do">To Do</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                    </select>
                    {permissions.canDelete && (
                      <button
                        type="button"
                        onClick={() => deleteSubtaskMutation.mutate(sub.id)}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                placeholder="Create a subtask..."
                className="saas-input flex-1 text-xs"
              />
              <button
                type="button"
                disabled={!newSubtaskTitle.trim() || addSubtaskMutation.isPending}
                onClick={() => addSubtaskMutation.mutate()}
                className="saas-btn-secondary text-xs shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Subtask
              </button>
            </div>
          </div>

          {/* D. Comments */}
          <div className="saas-card p-5 space-y-4">
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
              <MessageSquare className="h-4 w-4 text-blue-600" />
              Comments ({comments.length})
            </h3>

            <div className="space-y-2">
              <textarea
                rows={2}
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Write a comment or update..."
                className="saas-input resize-none text-xs"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500">Mention:</span>
                  {projectMembers.slice(0, 5).map((m) => (
                    <button
                      key={m.userId}
                      type="button"
                      onClick={() =>
                        setMentionIds((prev) =>
                          prev.includes(m.userId)
                            ? prev.filter((x) => x !== m.userId)
                            : [...prev, m.userId]
                        )
                      }
                      className={`rounded-md border px-2 py-0.5 ${
                        mentionIds.includes(m.userId)
                          ? 'border-blue-300 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      @{m.fullName.split(' ')[0]}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!newComment.trim() || addCommentMutation.isPending}
                  onClick={() => addCommentMutation.mutate()}
                  className="saas-btn-primary text-xs"
                >
                  <Send className="h-3.5 w-3.5" />
                  Post Comment
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {comments.map((c) => {
                const isMine = c.author?.id === currentUser?.id;
                return (
                  <div key={c.id} className="py-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        {c.author?.fullName ?? 'Member'}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">
                          {new Date(c.createdAt).toLocaleString()}
                        </span>
                        {isMine && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCommentId(c.id);
                                setEditingCommentText(c.content);
                              }}
                              className="text-slate-400 hover:text-blue-600"
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteCommentMutation.mutate(c.id)}
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {editingCommentId === c.id ? (
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          value={editingCommentText}
                          onChange={(e) => setEditingCommentText(e.target.value)}
                          className="saas-input flex-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => editCommentMutation.mutate(c.id)}
                          className="saas-btn-primary text-xs"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <p className="text-slate-600 leading-relaxed">{c.content}</p>
                    )}

                    {c.mentions.length > 0 && (
                      <div className="flex gap-1">
                        {c.mentions.map((m) => (
                          <span
                            key={m.id}
                            className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700"
                          >
                            @{m.fullName}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* E. Attachments */}
          <div className="saas-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Paperclip className="h-4 w-4 text-blue-600" />
                Attachments ({attachments.length})
              </h3>
              <label className="saas-btn-secondary text-xs cursor-pointer">
                <Plus className="h-3.5 w-3.5" />
                <span>Upload File</span>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f);
                  }}
                />
              </label>
            </div>

            {attachments.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No files attached to this task.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{att.fileName}</p>
                      <p className="text-[11px] text-slate-500">
                        {Math.round(att.fileSize / 1024)} KB • {att.mimeType} • Uploaded by{' '}
                        {att.uploadedBy?.fullName ?? 'User'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={`/api/attachments/${att.id}?preview=true`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                        title="Preview"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </a>
                      <a
                        href={`/api/attachments/${att.id}`}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                        title="Download"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Metadata, Time Entries & Activity History */}
        <div className="lg:col-span-4 space-y-5">
          <div className="saas-card p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-slate-900">Task Details</h3>

            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Assignee</label>
              <select
                disabled={!permissions.canEdit}
                value={task.assignee?.id ?? ''}
                onChange={(e) =>
                  patchTaskMutation.mutate({ assigneeId: e.target.value || null })
                }
                className="saas-input py-1.5 text-xs"
              >
                <option value="">Unassigned</option>
                {projectMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Priority</label>
              <select
                disabled={!permissions.canEdit}
                value={task.priority}
                onChange={(e) =>
                  patchTaskMutation.mutate({ priority: e.target.value as ProjectPriorityApi })
                }
                className="saas-input py-1.5 text-xs"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>

            <div className="flex justify-between border-t border-slate-100 pt-2.5">
              <span className="text-slate-500">Reviewer</span>
              <span className="font-medium text-slate-900">
                {task.reviewer?.fullName ?? 'Default Lead/PM'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Start Date</span>
              <span className="font-medium text-slate-900">
                {task.startDate ? formatDateShort(task.startDate.slice(0, 10)) : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Due Date</span>
              <span className="font-medium text-slate-900">
                {task.dueDate ? formatDateShort(task.dueDate.slice(0, 10)) : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Estimated / Actual</span>
              <span className="font-semibold text-slate-900">
                {task.estimatedHours}h / {task.actualHours}h
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Created By</span>
              <span className="font-medium text-slate-900">
                {task.createdBy?.fullName ?? '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Created Date</span>
              <span className="text-slate-700">
                {formatDateShort(task.createdAt.slice(0, 10))}
              </span>
            </div>

            {task.collaborators.length > 0 && (
              <div className="border-t border-slate-100 pt-2.5">
                <p className="text-[11px] text-slate-500 mb-1.5">Collaborators</p>
                <div className="flex flex-wrap gap-1.5">
                  {task.collaborators.map((c) => (
                    <span
                      key={c.id}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700"
                    >
                      <span className="h-4 w-4 rounded-full bg-blue-600 text-white text-[9px] flex items-center justify-center">
                        {getInitials(c.fullName)}
                      </span>
                      {c.fullName}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* F. Time Entries */}
          <div className="saas-card p-5 space-y-3 text-xs">
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Clock className="h-4 w-4 text-blue-600" />
              Time Entries ({timeEntries.length})
            </h3>
            {timeEntries.length === 0 ? (
              <p className="text-slate-500">No time logged on this task yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {timeEntries.slice(0, 5).map((te) => (
                  <div key={te.id} className="py-2 flex justify-between">
                    <div>
                      <p className="font-medium text-slate-800">{te.employee?.fullName}</p>
                      <p className="text-[11px] text-slate-500">{te.description || te.entryType}</p>
                    </div>
                    <span className="font-semibold text-slate-700 tabular-nums">
                      {(te.durationSeconds / 3600).toFixed(2)}h
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* G. Activity History */}
          <div className="saas-card p-5 space-y-3 text-xs">
            <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Activity className="h-4 w-4 text-blue-600" />
              Activity History
            </h3>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {activities.map((act) => (
                <div key={act.id} className="py-2">
                  <p className="font-semibold text-slate-800">{act.action}</p>
                  {(act.oldValue || act.newValue) && (
                    <p className="text-[11px] text-slate-600">
                      {act.oldValue ? `${act.oldValue} → ` : ''}
                      {act.newValue}
                    </p>
                  )}
                  <p className="text-[10px] text-slate-400">
                    {act.actor?.fullName ?? 'System'} •{' '}
                    {new Date(act.createdAt).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Reject Reason Modal */}
      <Modal
        isOpen={rejectModalOpen}
        onClose={() => setRejectModalOpen(false)}
        title="Reject / Return Task to In Progress"
        subtitle="Provide a clear reason for returning this task from review."
      >
        <div className="space-y-4 text-xs">
          <textarea
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Explain what needs to be updated..."
            className="saas-input resize-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRejectModalOpen(false)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!rejectReason.trim() || statusMutation.isPending}
              onClick={() =>
                statusMutation.mutate({
                  status: 'In Progress',
                  reviewReason: rejectReason.trim(),
                })
              }
              className="saas-btn-primary"
            >
              Confirm Return
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
