import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useDashboard } from '@/hooks/useDashboardState';

export function TaskPriorityChart() {
  const { taskPriorityData } = useDashboard();

  return (
    <div className="saas-card p-5 flex flex-col">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Tasks by Priority</h3>
          <p className="text-xs text-slate-500">Urgency distribution across active backlog</p>
        </div>
      </div>

      <div className="h-[250px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={taskPriorityData}
            margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
            barSize={38}
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
            <XAxis
              dataKey="priority"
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
              formatter={(value: number) => [`${value} tasks`, 'Count']}
            />
            <Legend
              verticalAlign="top"
              align="right"
              wrapperStyle={{ fontSize: '12px', paddingBottom: '10px' }}
              payload={[
                { value: 'Low', type: 'square', color: '#94A3B8' },
                { value: 'Medium', type: 'square', color: '#38BDF8' },
                { value: 'High', type: 'square', color: '#F59E0B' },
                { value: 'Urgent', type: 'square', color: '#EF4444' },
              ]}
            />
            <Bar
              dataKey="count"
              name="Tasks"
              radius={[8, 8, 0, 0]}
              background={{ fill: '#F1F5F9', radius: 8 }}
            >
              {taskPriorityData.map((entry) => (
                <Cell key={entry.priority} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
