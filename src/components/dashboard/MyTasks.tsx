import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/common/Badge';
import { SearchInput } from '@/components/common/SearchInput';
import { useDashboard } from '@/hooks/useDashboardState';
import type { TaskPriority, TaskStatus } from '@/types/task';
import { evaluateDeadline, formatDateShort } from '@/utils/formatters';
import {
  PRIORITY_DOT_COLORS,
  PRIORITY_STYLES,
  TASK_STATUS_STYLES,
} from '@/utils/statusStyles';

const STATUS_FILTERS: ('All' | TaskStatus)[] = [
  'All',
  'To Do',
  'In Progress',
  'In Review',
  'Completed',
  'Blocked',
];

const PRIORITY_FILTERS: ('All' | TaskPriority)[] = ['All', 'Urgent', 'High', 'Medium', 'Low'];

export function MyTasks() {
  const navigate = useNavigate();
  const { tasks, globalSearch } = useDashboard();
  const [localSearch, setLocalSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | TaskStatus>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TaskPriority>('All');

  const filteredTasks = useMemo(() => {
    const query = (localSearch || globalSearch).trim().toLowerCase();
    return tasks.filter((task) => {
      const matchesStatus = statusFilter === 'All' || task.status === statusFilter;
      const matchesPriority = priorityFilter === 'All' || task.priority === priorityFilter;
      const matchesQuery =
        !query ||
        task.title.toLowerCase().includes(query) ||
        task.projectName.toLowerCase().includes(query) ||
        task.assignee.toLowerCase().includes(query) ||
        task.key.toLowerCase().includes(query);
      return matchesStatus && matchesPriority && matchesQuery;
    });
  }, [tasks, localSearch, globalSearch, statusFilter, priorityFilter]);

  return (
    <div className="saas-card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">My Tasks</h3>
          <p className="text-xs text-slate-500">
            Click any task row to inspect details or update workflow status
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={localSearch}
            onChange={setLocalSearch}
            placeholder="Filter tasks..."
            className="w-full sm:w-48"
            ariaLabel="Filter tasks"
          />

          <select
            aria-label="Filter tasks by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | TaskStatus)}
            className="rounded-[10px] border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            {STATUS_FILTERS.map((status) => (
              <option key={status} value={status}>
                {status === 'All' ? 'All Statuses' : status}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter tasks by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | TaskPriority)}
            className="rounded-[10px] border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            {PRIORITY_FILTERS.map((priority) => (
              <option key={priority} value={priority}>
                {priority === 'All' ? 'All Priorities' : priority}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="px-5 py-3">Task Title</th>
              <th className="px-4 py-3">Project</th>
              <th className="px-4 py-3">Assignee</th>
              <th className="px-4 py-3">Priority</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-5 py-3 text-right">Due Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {filteredTasks.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-500">
                  No tasks match the current filters.
                </td>
              </tr>
            ) : (
              filteredTasks.map((task) => {
                const deadlineInfo = evaluateDeadline(task.dueDate, task.status);
                return (
                  <tr
                    key={task.id}
                    onClick={() => navigate(`/tasks/${task.id}`)}
                    className="group cursor-pointer hover:bg-slate-50/90 transition-colors"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold text-slate-400 shrink-0">
                          {task.key}
                        </span>
                        <span className="font-medium text-slate-900 group-hover:text-blue-600 transition-colors">
                          {task.title}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-xs text-slate-600 max-w-[190px] truncate">
                      {task.projectName}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white ${task.assigneeAvatarBg}`}
                        >
                          {task.assigneeInitials}
                        </span>
                        <span className="text-xs font-medium text-slate-700 whitespace-nowrap">
                          {task.assignee}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <Badge
                        label={task.priority}
                        className={PRIORITY_STYLES[task.priority]}
                        dotColor={PRIORITY_DOT_COLORS[task.priority]}
                      />
                    </td>

                    <td className="px-4 py-3.5">
                      <Badge
                        label={task.status}
                        className={TASK_STATUS_STYLES[task.status]}
                      />
                    </td>

                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          deadlineInfo.isOverdue
                            ? 'text-rose-600'
                            : deadlineInfo.isDueToday
                            ? 'text-amber-600'
                            : 'text-slate-600'
                        }`}
                      >
                        {formatDateShort(task.dueDate)}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
