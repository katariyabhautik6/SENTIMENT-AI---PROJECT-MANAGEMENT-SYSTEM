import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DATE_RANGE_OPTIONS } from '@/data/dashboardData';
import { useDashboard } from '@/hooks/useDashboardState';

export function TeamWorkloadChart() {
  const { teamWorkloadData, dateRange } = useDashboard();
  const rangeLabel =
    DATE_RANGE_OPTIONS.find((opt) => opt.value === dateRange)?.label ?? 'Last 6 Months';

  return (
    <div className="saas-card p-5 flex flex-col">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Team Workload</h3>
          <p className="text-xs text-slate-500">
            Assigned vs completed tasks by department ({rangeLabel})
          </p>
        </div>
      </div>

      <div className="h-[250px] w-full">
        {teamWorkloadData.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
            No active team task assignments yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={teamWorkloadData}
              margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
              barGap={6}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
              <XAxis
                dataKey="team"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#64748B', fontSize: 12 }}
                dy={6}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
                tick={{ fill: '#64748B', fontSize: 12 }}
              />
              <Tooltip
                cursor={{ fill: '#F1F5F9' }}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#E2E8F0',
                  borderRadius: '10px',
                  boxShadow: '0 8px 20px -4px rgba(15, 23, 42, 0.08)',
                  fontSize: '12px',
                }}
              />
              <Legend
                verticalAlign="top"
                align="right"
                iconType="circle"
                iconSize={8}
                wrapperStyle={{ fontSize: '12px', paddingBottom: '10px' }}
              />
              <Bar
                dataKey="assigned"
                name="Assigned Tasks"
                fill="#3B82F6"
                radius={[6, 6, 0, 0]}
                barSize={20}
              />
              <Bar
                dataKey="completed"
                name="Completed Tasks"
                fill="#10B981"
                radius={[6, 6, 0, 0]}
                barSize={20}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
