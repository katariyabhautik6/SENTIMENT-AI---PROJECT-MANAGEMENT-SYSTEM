import { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { Link } from 'react-router-dom';
import { AlertCircle, Calendar, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import type { TaskBoardStatusApi } from '@/types/projectApi';
import type { TaskApi } from '@/types/productivity';
import { evaluateDeadline, formatDateShort, getInitials } from '@/utils/formatters';
import { PRIORITY_DOT_COLORS, PRIORITY_STYLES } from '@/utils/statusStyles';

const BOARD_COLUMNS: TaskBoardStatusApi[] = [
  'Backlog',
  'To Do',
  'In Progress',
  'In Review',
  'Blocked',
  'Completed',
];

interface DndKanbanBoardProps {
  tasks: TaskApi[];
  onTransition: (
    taskId: string,
    targetStatus: TaskBoardStatusApi,
    reviewReason?: string
  ) => Promise<void>;
  onSelectTask?: (task: TaskApi) => void;
}

function DraggableTaskCard({
  task,
  onSelectTask,
}: {
  task: TaskApi;
  onSelectTask?: (task: TaskApi) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: task.id,
    data: { task },
  });

  const style = {
    transform: CSS.Translate.toString(transform),
  };

  const deadlineInfo = task.dueDate ? evaluateDeadline(task.dueDate, task.status) : null;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={`rounded-xl border border-slate-200 bg-white p-3 shadow-card space-y-2.5 cursor-grab active:cursor-grabbing hover:border-blue-300 transition-colors ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-slate-400">{task.taskKey}</span>
        <Badge
          label={task.priority}
          className={PRIORITY_STYLES[task.priority]}
          dotColor={PRIORITY_DOT_COLORS[task.priority]}
        />
      </div>

      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => onSelectTask?.(task)}
        className="text-left text-xs font-semibold text-slate-900 hover:text-blue-600 leading-snug block w-full"
      >
        {task.title}
      </button>

      {task.project && (
        <p className="truncate text-[11px] font-medium text-slate-500">
          {task.project.projectCode} • {task.project.name}
        </p>
      )}

      <div className="flex items-center justify-between pt-1 border-t border-slate-100">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[9px] font-semibold text-white">
            {getInitials(task.assignee?.fullName ?? 'UN')}
          </span>
          <span className="truncate text-[11px] text-slate-600 max-w-[95px]">
            {task.assignee?.fullName ?? 'Unassigned'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {task.dueDate && (
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                deadlineInfo?.isOverdue ? 'text-rose-600' : 'text-slate-500'
              }`}
            >
              <Calendar className="h-3 w-3" />
              {formatDateShort(task.dueDate.slice(0, 10))}
            </span>
          )}
          <Link
            to={`/tasks/${task.id}`}
            onPointerDown={(e) => e.stopPropagation()}
            title="Open Task Workspace"
            className="rounded p-0.5 text-slate-400 hover:text-blue-600"
          >
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}

function DroppableColumn({
  status,
  tasks,
  onSelectTask,
}: {
  status: TaskBoardStatusApi;
  tasks: TaskApi[];
  onSelectTask?: (task: TaskApi) => void;
}) {
  const { isOver, setNodeRef } = useDroppable({ id: status });

  return (
    <div
      ref={setNodeRef}
      className={`w-72 shrink-0 rounded-xl border p-3 flex flex-col min-h-[460px] max-h-[680px] transition-colors ${
        isOver
          ? 'border-blue-400 bg-blue-50/40'
          : 'border-slate-200/90 bg-slate-50/80'
      }`}
    >
      <div className="mb-3 flex items-center justify-between px-1">
        <span className="text-xs font-semibold text-slate-800">{status}</span>
        <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
          {tasks.length}
        </span>
      </div>

      <div className="space-y-2.5 overflow-y-auto flex-1 pr-0.5">
        {tasks.map((task) => (
          <DraggableTaskCard key={task.id} task={task} onSelectTask={onSelectTask} />
        ))}
      </div>
    </div>
  );
}

export function DndKanbanBoard({ tasks, onTransition, onSelectTask }: DndKanbanBoardProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const [activeTask, setActiveTask] = useState<TaskApi | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);

  // Rejection reason modal when moving In Review -> In Progress
  const [pendingReject, setPendingReject] = useState<{
    taskId: string;
    targetStatus: TaskBoardStatusApi;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const handleDragStart = (event: DragStartEvent) => {
    const task = tasks.find((t) => t.id === event.active.id) ?? null;
    setActiveTask(task);
    setBoardError(null);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveTask(null);
    const { active, over } = event;
    if (!over) return;

    const taskId = String(active.id);
    const targetStatus = String(over.id) as TaskBoardStatusApi;
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === targetStatus) return;

    if (task.status === 'In Review' && targetStatus === 'In Progress') {
      setRejectReason('');
      setPendingReject({ taskId, targetStatus });
      return;
    }

    try {
      await onTransition(taskId, targetStatus);
    } catch (err) {
      setBoardError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const submitRejectReason = async () => {
    if (!pendingReject || !rejectReason.trim()) return;
    try {
      await onTransition(
        pendingReject.taskId,
        pendingReject.targetStatus,
        rejectReason.trim()
      );
      setPendingReject(null);
    } catch (err) {
      setPendingReject(null);
      setBoardError(err instanceof Error ? err.message : 'Unable to reject task.');
    }
  };

  return (
    <div className="space-y-3">
      {boardError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{boardError}</span>
          </div>
          <button
            type="button"
            onClick={() => setBoardError(null)}
            className="font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="flex gap-3.5 overflow-x-auto pb-3">
          {BOARD_COLUMNS.map((col) => (
            <DroppableColumn
              key={col}
              status={col}
              tasks={tasks.filter((t) => t.status === col)}
              onSelectTask={onSelectTask}
            />
          ))}
        </div>

        <DragOverlay>
          {activeTask ? (
            <div className="w-72 rounded-xl border border-blue-400 bg-white p-3 shadow-elevated">
              <p className="text-[11px] font-semibold text-slate-400">{activeTask.taskKey}</p>
              <p className="mt-1 text-xs font-semibold text-slate-900">{activeTask.title}</p>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <Modal
        isOpen={Boolean(pendingReject)}
        onClose={() => setPendingReject(null)}
        title="Return Task from Review"
        subtitle="Provide a required reason for returning this task to In Progress."
      >
        <div className="space-y-4 text-xs">
          <textarea
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Describe required changes or failed acceptance criteria..."
            className="saas-input resize-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingReject(null)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!rejectReason.trim()}
              onClick={submitRejectReason}
              className="saas-btn-primary"
            >
              Return to In Progress
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
