import { Calendar, Clock, FolderKanban, Tag } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { useDashboard } from '@/hooks/useDashboardState';
import type { TaskPriority, TaskStatus } from '@/types/task';
import { evaluateDeadline, formatDateShort } from '@/utils/formatters';
import {
  PRIORITY_DOT_COLORS,
  PRIORITY_STYLES,
  TASK_STATUS_STYLES,
} from '@/utils/statusStyles';

const TASK_STATUSES: TaskStatus[] = ['To Do', 'In Progress', 'In Review', 'Completed', 'Blocked'];
const TASK_PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High', 'Urgent'];

export function TaskDetailModal() {
  const { selectedTask, setSelectedTask, updateTaskStatus, updateTaskPriority } = useDashboard();

  if (!selectedTask) return null;

  const deadlineEval = evaluateDeadline(selectedTask.dueDate, selectedTask.status);

  return (
    <Modal
      isOpen={Boolean(selectedTask)}
      onClose={() => setSelectedTask(null)}
      title={selectedTask.title}
      subtitle={`${selectedTask.key} • ${selectedTask.projectName}`}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge label={selectedTask.status} className={TASK_STATUS_STYLES[selectedTask.status]} />
          <Badge
            label={selectedTask.priority}
            className={PRIORITY_STYLES[selectedTask.priority]}
            dotColor={PRIORITY_DOT_COLORS[selectedTask.priority]}
          />
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
              deadlineEval.isOverdue
                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                : deadlineEval.isDueToday
                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {deadlineEval.label}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
            Description
          </p>
          <p className="text-sm text-slate-700 leading-relaxed">{selectedTask.description}</p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 p-3">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white ${selectedTask.assigneeAvatarBg}`}
            >
              {selectedTask.assigneeInitials}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-slate-400">Assignee</p>
              <p className="truncate text-xs font-semibold text-slate-900">
                {selectedTask.assignee}
              </p>
              <p className="truncate text-[11px] text-slate-500">{selectedTask.assigneeRole}</p>
            </div>
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-200/80 p-3 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                <Calendar className="h-3.5 w-3.5" />
                Due Date
              </span>
              <span className="font-medium text-slate-900">
                {formatDateShort(selectedTask.dueDate)}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                <Clock className="h-3.5 w-3.5" />
                Estimate
              </span>
              <span className="font-medium text-slate-900">{selectedTask.estimatedHours} hrs</span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span className="inline-flex items-center gap-1.5 text-slate-400">
                <FolderKanban className="h-3.5 w-3.5" />
                Project
              </span>
              <span className="truncate max-w-[130px] font-medium text-slate-900">
                {selectedTask.projectName}
              </span>
            </div>
          </div>
        </div>

        {/* Interactive Status & Priority Editors */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-slate-200/80 p-3.5">
          <div>
            <label htmlFor="task-modal-status" className="block text-xs font-medium text-slate-600 mb-1">
              Update Status
            </label>
            <select
              id="task-modal-status"
              value={selectedTask.status}
              onChange={(e) => updateTaskStatus(selectedTask.id, e.target.value as TaskStatus)}
              className="saas-input py-1.5 text-xs"
            >
              {TASK_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="task-modal-priority" className="block text-xs font-medium text-slate-600 mb-1">
              Update Priority
            </label>
            <select
              id="task-modal-priority"
              value={selectedTask.priority}
              onChange={(e) => updateTaskPriority(selectedTask.id, e.target.value as TaskPriority)}
              className="saas-input py-1.5 text-xs"
            >
              {TASK_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priority}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedTask.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 text-slate-400 mr-1" />
            {selectedTask.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
