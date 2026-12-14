import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useDashboard } from '@/hooks/useDashboardState';

export function TaskStatusChart() {
  const { taskStatusData, tasks } = useDashboard();
  const completedItem = taskStatusData.find((item) => item.name === 'Completed');
  const hasTasks = tasks.length > 0;
  const chartData = hasTasks
    ? taskStatusData
    : [{ name: 'No Tasks', count: 1, percentage: 0, color: '#E2E8F0' }];

  return (
    <div className="saas-card p-5 flex flex-col">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Task Status Breakdown</h3>
          <p className="text-xs text-slate-500">Live distribution across {tasks.length} tasks</p>
        </div>
        <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
          {completedItem?.percentage ?? 0}% Done
        </span>
      </div>

      <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-12 flex-1">
        <div className="relative h-[220px] sm:col-span-6">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="count"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={58}
                outerRadius={84}
                paddingAngle={hasTasks ? 3 : 0}
                strokeWidth={0}
              >
                {chartData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              {hasTasks && (
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '10px',
                    boxShadow: '0 8px 20px -4px rgba(15, 23, 42, 0.08)',
                    fontSize: '12px',
                  }}
                  formatter={(value: number, name: string) => {
                    const pct = tasks.length ? Math.round((value / tasks.length) * 100) : 0;
                    return [`${value} tasks (${pct}%)`, name];
                  }}
                />
              )}
            </PieChart>
          </ResponsiveContainer>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">{tasks.length}</span>
            <span className="text-[11px] font-medium text-slate-500">Total Tasks</span>
          </div>
        </div>

        <div className="space-y-2.5 sm:col-span-6">
          {taskStatusData.map((item) => (
            <div
              key={item.name}
              className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-1.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span className="truncate text-xs font-medium text-slate-700">{item.name}</span>
              </div>
              <div className="flex items-center gap-2 text-xs tabular-nums">
                <span className="font-semibold text-slate-900">{item.count}</span>
                <span className="w-9 text-right text-slate-500">{item.percentage}%</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
