import { Calendar, Clock, Users } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { useDashboard } from '@/hooks/useDashboardState';
import type { ProjectStatus } from '@/types/project';
import { formatDateShort } from '@/utils/formatters';
import {
  PRIORITY_DOT_COLORS,
  PRIORITY_STYLES,
  PROJECT_STATUS_STYLES,
  PROJECT_TYPE_STYLES,
  TASK_STATUS_STYLES,
} from '@/utils/statusStyles';

const PROJECT_STATUSES: ProjectStatus[] = ['Planned', 'Active', 'In Review', 'On Hold', 'Completed'];

export function ProjectDetailModal() {
  const {
    selectedProject,
    setSelectedProject,
    tasks,
    setSelectedTask,
    updateProjectProgress,
  } = useDashboard();

  if (!selectedProject) return null;

  const projectTasks = tasks.filter((t) => t.projectId === selectedProject.id);

  return (
    <Modal
      isOpen={Boolean(selectedProject)}
      onClose={() => setSelectedProject(null)}
      title={selectedProject.name}
      subtitle={`${selectedProject.code} • Managed by ${selectedProject.manager}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            label={selectedProject.type}
            className={PROJECT_TYPE_STYLES[selectedProject.type]}
          />
          <Badge
            label={selectedProject.status}
            className={PROJECT_STATUS_STYLES[selectedProject.status]}
          />
          <Badge
            label={`${selectedProject.priority} Priority`}
            className={PRIORITY_STYLES[selectedProject.priority]}
            dotColor={PRIORITY_DOT_COLORS[selectedProject.priority]}
          />
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">{selectedProject.description}</p>

        {/* Key Timeline & Hours */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Calendar className="h-3.5 w-3.5" />
              <span>Start Date</span>
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {formatDateShort(selectedProject.startDate)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Calendar className="h-3.5 w-3.5" />
              <span>Deadline</span>
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {formatDateShort(selectedProject.deadline)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Clock className="h-3.5 w-3.5" />
              <span>Logged / Budget</span>
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {selectedProject.loggedHours} / {selectedProject.budgetHours} hrs
            </p>
          </div>
        </div>

        {/* Interactive Progress & Status Control */}
        <div className="rounded-xl border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Delivery Progress & Status
            </span>
            <span className="text-sm font-semibold text-blue-600">{selectedProject.progress}%</span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-300"
              style={{ width: `${selectedProject.progress}%` }}
            />
          </div>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <label htmlFor="detail-proj-status" className="text-xs font-medium text-slate-600">
                Status:
              </label>
              <select
                id="detail-proj-status"
                value={selectedProject.status}
                onChange={(e) => {
                  const nextStatus = e.target.value as ProjectStatus;
                  const nextProgress =
                    nextStatus === 'Completed' ? 100 : selectedProject.progress;
                  updateProjectProgress(selectedProject.id, nextProgress, nextStatus);
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                {PROJECT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  updateProjectProgress(
                    selectedProject.id,
                    Math.min(100, selectedProject.progress + 10),
                    selectedProject.progress + 10 >= 100 ? 'Completed' : selectedProject.status
                  )
                }
                className="saas-btn-secondary px-2.5 py-1.5 text-xs"
              >
                +10% Progress
              </button>
            </div>
          </div>
        </div>

        {/* Assigned Team */}
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Users className="h-3.5 w-3.5" />
            <span>Assigned Team ({selectedProject.team.length})</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {selectedProject.team.map((member) => (
              <div
                key={member.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200/80 bg-slate-50/60 px-2.5 py-1.5"
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white ${member.avatarBg}`}
                >
                  {member.initials}
                </span>
                <div>
                  <p className="text-xs font-medium text-slate-800 leading-none">{member.name}</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">{member.role}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Linked Tasks */}
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Linked Tasks ({projectTasks.length})
          </h4>
          {projectTasks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-xs text-slate-400">
              No tasks linked to this project yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
              {projectTasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => {
                    setSelectedProject(null);
                    setSelectedTask(task);
                  }}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-slate-900">
                      <span className="mr-1.5 text-slate-400">{task.key}</span>
                      {task.title}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {task.assignee} • Due {formatDateShort(task.dueDate)}
                    </p>
                  </div>
                  <Badge label={task.status} className={TASK_STATUS_STYLES[task.status]} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
