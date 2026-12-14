import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { useDashboard } from '@/hooks/useDashboardState';
import { evaluateDeadline, formatDateShort } from '@/utils/formatters';
import { PRIORITY_DOT_COLORS, PRIORITY_STYLES } from '@/utils/statusStyles';

export function UpcomingDeadlines() {
  const navigate = useNavigate();
  const { tasks } = useDashboard();

  const deadlineItems = useMemo(() => {
    return tasks
      .filter((task) => task.status !== 'Completed')
      .map((task) => ({
        task,
        evalInfo: evaluateDeadline(task.dueDate, task.status),
      }))
      .sort((a, b) => a.task.dueDate.localeCompare(b.task.dueDate))
      .slice(0, 6);
  }, [tasks]);

  const overdueCount = deadlineItems.filter((item) => item.evalInfo.isOverdue).length;

  return (
    <div className="saas-card flex flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Active Tasks</h3>
          <p className="text-xs text-slate-500">Open tasks &amp; upcoming deadlines</p>
        </div>
        <div className="flex items-center gap-2">
          {overdueCount > 0 && (
            <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700">
              {overdueCount} Overdue
            </span>
          )}
          <button
            type="button"
            onClick={() => navigate('/tasks')}
            className="text-[11px] font-medium text-blue-600 hover:underline"
          >
            View All
          </button>
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {deadlineItems.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            No open tasks right now.
          </div>
        ) : (
          deadlineItems.map(({ task, evalInfo }) => (
            <button
              key={task.id}
              type="button"
              onClick={() => navigate(`/tasks/${task.id}`)}
              className={`flex w-full items-start justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-slate-50 ${
                evalInfo.isOverdue ? 'bg-rose-50/35' : ''
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-xs font-semibold text-slate-900">
                    {task.title}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">{task.projectName}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge
                    label={task.priority}
                    className={PRIORITY_STYLES[task.priority]}
                    dotColor={PRIORITY_DOT_COLORS[task.priority]}
                  />
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <CalendarClock className="h-3 w-3 text-slate-400" />
                    {formatDateShort(task.dueDate)}
                  </span>
                </div>
              </div>

              <span
                className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                  evalInfo.tone === 'overdue'
                    ? 'bg-rose-100/80 text-rose-700'
                    : evalInfo.tone === 'today'
                    ? 'bg-amber-100/80 text-amber-800'
                    : evalInfo.tone === 'soon'
                    ? 'bg-blue-50 text-blue-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {evalInfo.label}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
