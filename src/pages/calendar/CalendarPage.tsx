import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { ModuleTabs, TASKS_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { apiClient } from '@/services/apiClient';
import type { EmployeeUser } from '@/types/auth';
import type { ProjectApi } from '@/types/projectApi';
import type { CalendarEventApi } from '@/types/productivity';

const EVENT_COLORS: Record<CalendarEventApi['eventType'], string> = {
  task_due: 'bg-blue-50 text-blue-700 border-blue-200',
  task_start: 'bg-slate-100 text-slate-700 border-slate-200',
  project_deadline: 'bg-rose-50 text-rose-700 border-rose-200',
  milestone: 'bg-violet-50 text-violet-700 border-violet-200',
};

export function CalendarPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();

  const [view, setView] = useState<'month' | 'week' | 'day'>('month');
  const [cursorDate, setCursorDate] = useState(() => new Date('2026-12-10T00:00:00'));
  const [projectId, setProjectId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const params = new URLSearchParams({
    ...(projectId ? { projectId } : {}),
    ...(employeeId ? { employeeId } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
  });

  const { data, isLoading } = useQuery<{ items: CalendarEventApi[] }>({
    queryKey: ['calendar', { projectId, employeeId, statusFilter }],
    queryFn: () => apiClient.get<{ items: CalendarEventApi[] }>(`/calendar?${params.toString()}`),
  });

  const { data: projectsData } = useQuery<{ items: ProjectApi[] }>({
    queryKey: ['projects', 'calendar-filter'],
    queryFn: () => apiClient.get<{ items: ProjectApi[] }>('/projects?limit=50'),
  });

  const { data: usersData } = useQuery<{ items: EmployeeUser[] }>({
    queryKey: ['employees', 'calendar-filter'],
    queryFn: () => apiClient.get<{ items: EmployeeUser[] }>('/users?limit=50'),
    enabled: hasPermission('users:read'),
  });

  const events = data?.items ?? [];

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventApi[]>();
    for (const ev of events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [events]);

  const stepDate = (dir: -1 | 1) => {
    const next = new Date(cursorDate);
    if (view === 'month') next.setMonth(next.getMonth() + dir);
    else if (view === 'week') next.setDate(next.getDate() + dir * 7);
    else next.setDate(next.getDate() + dir);
    setCursorDate(next);
  };

  const monthDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay();
    const gridStart = new Date(year, month, 1 - startOffset);

    const cells: Date[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      cells.push(d);
    }
    return cells;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const start = new Date(cursorDate);
    start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursorDate]);

  const cursorIso = cursorDate.toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Calendar & Deadlines"
        description="Unified schedule of authorized task deadlines, start dates, milestones, and project target dates."
        actions={
          <div className="inline-flex rounded-[10px] border border-slate-200 bg-white p-0.5">
            {(['month', 'week', 'day'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setView(mode)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                  view === mode ? 'bg-blue-50 text-blue-600' : 'text-slate-600'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        }
      />

      <ModuleTabs tabs={TASKS_MODULE_TABS} />

      {/* Controls & Filters */}
      <div className="saas-card p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => stepDate(-1)}
            className="saas-btn-secondary p-2"
            aria-label="Previous period"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setCursorDate(new Date())}
            className="saas-btn-secondary px-3 py-1.5 text-xs"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => stepDate(1)}
            className="saas-btn-secondary p-2"
            aria-label="Next period"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="ml-2 text-sm font-semibold text-slate-900">
            {cursorDate.toLocaleDateString('en-US', {
              month: 'long',
              year: 'numeric',
              ...(view === 'day' ? { day: 'numeric' } : {}),
            })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by Project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="saas-input py-1.5 text-xs w-44"
          >
            <option value="">All Projects</option>
            {(projectsData?.items ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.projectCode} — {p.name}
              </option>
            ))}
          </select>

          {hasPermission('users:read') && (
            <select
              aria-label="Filter by Employee"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="saas-input py-1.5 text-xs w-40"
            >
              <option value="">All Employees</option>
              {(usersData?.items ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filter by Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="saas-input py-1.5 text-xs w-36"
          >
            <option value="">All Statuses</option>
            <option value="To Do">To Do</option>
            <option value="In Progress">In Progress</option>
            <option value="In Review">In Review</option>
            <option value="Blocked">Blocked</option>
            <option value="Completed">Completed</option>
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="saas-card p-12 text-center text-sm text-slate-500">
          Loading calendar events...
        </div>
      ) : view === 'month' ? (
        <div className="saas-card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50/70 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 py-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {monthDays.map((day) => {
              const iso = day.toISOString().slice(0, 10);
              const inMonth = day.getMonth() === cursorDate.getMonth();
              const dayEvents = eventsByDate.get(iso) ?? [];

              return (
                <div
                  key={iso}
                  className={`min-h-[104px] p-1.5 ${inMonth ? 'bg-white' : 'bg-slate-50/60'}`}
                >
                  <div className="mb-1 flex justify-end">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-medium ${
                        iso === cursorIso
                          ? 'bg-blue-600 text-white'
                          : inMonth
                          ? 'text-slate-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {day.getDate()}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {dayEvents.slice(0, 3).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => navigate(ev.link)}
                        className={`block w-full truncate rounded border px-1.5 py-0.5 text-left text-[10px] font-medium hover:opacity-80 ${EVENT_COLORS[ev.eventType]}`}
                        title={ev.title}
                      >
                        {ev.title}
                      </button>
                    ))}
                    {dayEvents.length > 3 && (
                      <span className="block px-1 text-[10px] text-slate-400">
                        +{dayEvents.length - 3} more
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : view === 'week' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
          {weekDays.map((day) => {
            const iso = day.toISOString().slice(0, 10);
            const dayEvents = eventsByDate.get(iso) ?? [];
            return (
              <div key={iso} className="saas-card p-3 space-y-2 min-h-[220px]">
                <div className="border-b border-slate-100 pb-2 text-xs font-semibold text-slate-800">
                  {day.toLocaleDateString('en-US', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </div>
                {dayEvents.length === 0 ? (
                  <p className="text-[11px] text-slate-400">No events</p>
                ) : (
                  dayEvents.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => navigate(ev.link)}
                      className={`block w-full rounded-lg border p-2 text-left text-[11px] font-medium ${EVENT_COLORS[ev.eventType]}`}
                    >
                      {ev.title}
                    </button>
                  ))
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="saas-card p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <CalendarIcon className="h-4 w-4 text-blue-600" />
            <span>
              Events on{' '}
              {cursorDate.toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })}
            </span>
          </div>
          {(eventsByDate.get(cursorIso) ?? []).length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No scheduled deadlines or milestones on this day.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {(eventsByDate.get(cursorIso) ?? []).map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => navigate(ev.link)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-slate-50 px-2 rounded-lg text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{ev.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {ev.projectCode} — {ev.projectName}
                      {ev.assignee ? ` • ${ev.assignee.fullName}` : ''}
                    </p>
                  </div>
                  <Badge label={ev.status} className={EVENT_COLORS[ev.eventType]} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
