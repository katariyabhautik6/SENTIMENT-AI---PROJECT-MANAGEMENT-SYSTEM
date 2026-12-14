import { CalendarRange } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { ProjectOverview } from '@/components/dashboard/ProjectOverview';
import { RecentActivity } from '@/components/dashboard/RecentActivity';
import { StatCard } from '@/components/dashboard/StatCard';
import { TaskPriorityChart } from '@/components/dashboard/TaskPriorityChart';
import { TaskStatusChart } from '@/components/dashboard/TaskStatusChart';
import { UpcomingDeadlines } from '@/components/dashboard/UpcomingDeadlines';
import { DATE_RANGE_OPTIONS } from '@/data/dashboardData';
import { useDashboard } from '@/hooks/useDashboardState';
import type { DateRangeFilter } from '@/types/dashboard';

export function Dashboard() {
  const { stats, dateRange, setDateRange, globalSearch, setGlobalSearch } = useDashboard();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Overview"
        description="Projects, tasks, and team activity overview."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {globalSearch && (
              <button
                type="button"
                onClick={() => setGlobalSearch('')}
                className="rounded-[10px] border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 transition-colors"
              >
                Clear: &ldquo;{globalSearch}&rdquo;
              </button>
            )}

            <div className="flex items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-2.5 py-1.5 shadow-xs">
              <CalendarRange className="h-4 w-4 text-slate-400" />
              <select
                aria-label="Dashboard date range filter"
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
                className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none cursor-pointer pr-1"
              >
                {DATE_RANGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        }
      />

      {/* 4 Clean KPI Cards */}
      <section aria-label="Dashboard statistics" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <StatCard key={stat.id} stat={stat} />
        ))}
      </section>

      {/* 2 Essential Charts */}
      <section aria-label="Dashboard analytics" className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <TaskStatusChart />
        <TaskPriorityChart />
      </section>

      {/* Clean Projects Table */}
      <section aria-label="Projects overview">
        <ProjectOverview />
      </section>

      {/* Tasks & Activity */}
      <section aria-label="Tasks and activity" className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <UpcomingDeadlines />
        <RecentActivity />
      </section>
    </div>
  );
}
