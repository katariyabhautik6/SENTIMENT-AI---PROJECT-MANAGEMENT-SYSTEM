import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DATE_RANGE_OPTIONS } from '@/data/dashboardData';
import { useDashboard } from '@/hooks/useDashboardState';

export function ProjectProgressChart() {
  const { projectProgressData, dateRange } = useDashboard();
  const rangeLabel =
    DATE_RANGE_OPTIONS.find((opt) => opt.value === dateRange)?.label ?? 'Last 6 Months';

  return (
    <div className="saas-card p-5 flex flex-col">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Project Progress</h3>
          <p className="text-xs text-slate-500">
            Delivery velocity & completion index ({rangeLabel})
          </p>
        </div>
        <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
          On Track +6%
        </span>
      </div>

      <div className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={projectProgressData}
            margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
            <XAxis
              dataKey="month"
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#64748B', fontSize: 12 }}
              dy={8}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              domain={[0, 100]}
              tick={{ fill: '#64748B', fontSize: 12 }}
              tickFormatter={(value) => `${value}%`}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: '#FFFFFF',
                borderColor: '#E2E8F0',
                borderRadius: '10px',
                boxShadow: '0 8px 20px -4px rgba(15, 23, 42, 0.08)',
                fontSize: '12px',
              }}
              formatter={(value: number, name: string) => [`${value}%`, name]}
            />
            <Legend
              verticalAlign="top"
              align="right"
              iconType="circle"
              iconSize={8}
              wrapperStyle={{ fontSize: '12px', paddingBottom: '12px' }}
            />
            <Line
              type="monotone"
              dataKey="active"
              name="Sprint Velocity"
              stroke="#2563EB"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#2563EB', strokeWidth: 2, stroke: '#FFFFFF' }}
              activeDot={{ r: 5.5 }}
            />
            <Line
              type="monotone"
              dataKey="completed"
              name="Completed Rate"
              stroke="#10B981"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#10B981', strokeWidth: 2, stroke: '#FFFFFF' }}
              activeDot={{ r: 5.5 }}
            />
            <Line
              type="monotone"
              dataKey="target"
              name="Target Plan"
              stroke="#94A3B8"
              strokeWidth={1.75}
              strokeDasharray="4 4"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
