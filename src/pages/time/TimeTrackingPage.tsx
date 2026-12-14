import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock3, Pause, Play, Plus, Square } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { ModuleTabs, TASKS_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { apiClient, ApiError } from '@/services/apiClient';
import type { ProjectApi } from '@/types/projectApi';
import type { TaskApi, TimeEntryApi } from '@/types/productivity';
import { formatDateShort } from '@/utils/formatters';

interface TimeEntriesResponse {
  items: TimeEntryApi[];
  activeTimer: TimeEntryApi | null;
  summary: {
    todayHours: number;
    weeklyHours: number;
    byProject: { projectId: string; name: string; hours: number }[];
    byTask: { taskId: string; taskKey: string; title: string; hours: number }[];
  };
}

function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function TimeTrackingPage() {
  const queryClient = useQueryClient();
  const [tickNow, setTickNow] = useState(Date.now());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Start timer controls
  const [timerProjectId, setTimerProjectId] = useState('');
  const [timerTaskId, setTimerTaskId] = useState('');
  const [timerDesc, setTimerDesc] = useState('');

  // Manual entry modal
  const [manualOpen, setManualOpen] = useState(false);
  const [manualProjectId, setManualProjectId] = useState('');
  const [manualTaskId, setManualTaskId] = useState('');
  const [manualStart, setManualStart] = useState('');
  const [manualEnd, setManualEnd] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const { data, isLoading } = useQuery<TimeEntriesResponse>({
    queryKey: ['time-entries'],
    queryFn: () => apiClient.get<TimeEntriesResponse>('/time-entries'),
  });

  const { data: projectsData } = useQuery<{ items: ProjectApi[] }>({
    queryKey: ['projects', 'time-picker'],
    queryFn: () => apiClient.get<{ items: ProjectApi[] }>('/projects?limit=50'),
  });

  const activePickerProjectId = timerProjectId || projectsData?.items[0]?.id || '';

  const { data: tasksData } = useQuery<{ items: TaskApi[] }>({
    queryKey: ['tasks', 'time-picker', activePickerProjectId],
    queryFn: () =>
      apiClient.get<{ items: TaskApi[] }>(`/tasks?projectId=${activePickerProjectId}&limit=50`),
    enabled: Boolean(activePickerProjectId),
  });

  const { data: manualTasksData } = useQuery<{ items: TaskApi[] }>({
    queryKey: ['tasks', 'manual-time-picker', manualProjectId],
    queryFn: () =>
      apiClient.get<{ items: TaskApi[] }>(`/tasks?projectId=${manualProjectId}&limit=50`),
    enabled: Boolean(manualProjectId),
  });

  const activeTimer = data?.activeTimer ?? null;

  useEffect(() => {
    if (!activeTimer || activeTimer.status !== 'RUNNING') return;
    const interval = setInterval(() => setTickNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [activeTimer]);

  const computeLiveSeconds = (timer: TimeEntryApi): number => {
    if (timer.status === 'PAUSED') return timer.accumulatedSeconds;
    if (timer.status === 'RUNNING' && timer.lastResumedAt) {
      const delta = Math.max(
        0,
        Math.floor((tickNow - new Date(timer.lastResumedAt).getTime()) / 1000)
      );
      return timer.accumulatedSeconds + delta;
    }
    return timer.durationSeconds;
  };

  const refreshTime = () => {
    queryClient.invalidateQueries({ queryKey: ['time-entries'] });
    queryClient.invalidateQueries({ queryKey: ['tasks'] });
  };

  const startMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/time-entries/start', {
        projectId: activePickerProjectId,
        taskId: timerTaskId || tasksData?.items[0]?.id,
        description: timerDesc,
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setTimerDesc('');
      refreshTime();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to start timer.');
    },
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'pause' | 'resume' | 'stop' }) =>
      apiClient.post(`/time-entries/${id}/${action}`),
    onSuccess: () => {
      setErrorMsg(null);
      refreshTime();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Timer action failed.');
    },
  });

  const manualMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/time-entries/manual', {
        projectId: manualProjectId,
        taskId: manualTaskId,
        startTime: new Date(manualStart).toISOString(),
        endTime: new Date(manualEnd).toISOString(),
        description: manualDesc,
      }),
    onSuccess: () => {
      setManualError(null);
      setManualOpen(false);
      refreshTime();
    },
    onError: (err) => {
      setManualError(err instanceof ApiError ? err.message : 'Unable to log manual entry.');
    },
  });

  const openManualModal = () => {
    const firstProjId = projectsData?.items[0]?.id ?? '';
    const todayStr = new Date().toISOString().slice(0, 10);
    setManualProjectId(firstProjId);
    setManualTaskId('');
    setManualStart(`${todayStr}T09:00`);
    setManualEnd(`${todayStr}T11:00`);
    setManualDesc('');
    setManualError(null);
    setManualOpen(true);
  };

  const summary = data?.summary ?? {
    todayHours: 0,
    weeklyHours: 0,
    byProject: [],
    byTask: [],
  };
  const entries = data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Time Tracking"
        description="Track task execution time with persistent backend timers and validated manual entries."
        actions={
          <button type="button" onClick={openManualModal} className="saas-btn-secondary">
            <Plus className="h-4 w-4" />
            <span>Manual Entry</span>
          </button>
        }
      />

      <ModuleTabs tabs={TASKS_MODULE_TABS} />

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Active Timer or Start Timer Card */}
      <div className="saas-card p-5">
        {activeTimer ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    activeTimer.status === 'RUNNING' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                  }`}
                />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {activeTimer.status === 'RUNNING' ? 'Timer Running' : 'Timer Paused'}
                </span>
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                {activeTimer.task?.taskKey} — {activeTimer.task?.title}
              </h3>
              <p className="text-xs text-slate-500">
                {activeTimer.project?.projectCode} • {activeTimer.project?.name}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatDuration(computeLiveSeconds(activeTimer))}
              </span>

              {activeTimer.status === 'RUNNING' ? (
                <button
                  type="button"
                  onClick={() => actionMutation.mutate({ id: activeTimer.id, action: 'pause' })}
                  className="saas-btn-secondary text-xs"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => actionMutation.mutate({ id: activeTimer.id, action: 'resume' })}
                  className="saas-btn-primary text-xs"
                >
                  <Play className="h-3.5 w-3.5" />
                  Resume
                </button>
              )}

              <button
                type="button"
                onClick={() => actionMutation.mutate({ id: activeTimer.id, action: 'stop' })}
                className="inline-flex items-center gap-1.5 rounded-[10px] bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700"
              >
                <Square className="h-3.5 w-3.5" />
                Stop & Log
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 items-end">
            <div className="lg:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">Project</label>
              <select
                value={activePickerProjectId}
                onChange={(e) => {
                  setTimerProjectId(e.target.value);
                  setTimerTaskId('');
                }}
                className="saas-input py-2 text-xs"
              >
                {(projectsData?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">Task</label>
              <select
                value={timerTaskId || tasksData?.items[0]?.id || ''}
                onChange={(e) => setTimerTaskId(e.target.value)}
                className="saas-input py-2 text-xs"
              >
                {(tasksData?.items ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.taskKey} — {t.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">Work Note</label>
              <input
                type="text"
                value={timerDesc}
                onChange={(e) => setTimerDesc(e.target.value)}
                placeholder="What are you working on?"
                className="saas-input py-2 text-xs"
              />
            </div>
            <div className="lg:col-span-2">
              <button
                type="button"
                disabled={!(timerTaskId || tasksData?.items[0]?.id) || startMutation.isPending}
                onClick={() => startMutation.mutate()}
                className="saas-btn-primary w-full py-2 text-xs"
              >
                <Play className="h-3.5 w-3.5" />
                Start Timer
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Summary KPIs & Breakdown */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div className="saas-card p-4">
          <p className="text-xs text-slate-500">Today&apos;s Total Hours</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
            {summary.todayHours}h
          </p>
        </div>
        <div className="saas-card p-4">
          <p className="text-xs text-slate-500">Weekly Hours (7d)</p>
          <p className="mt-1 text-2xl font-bold text-blue-600 tabular-nums">
            {summary.weeklyHours}h
          </p>
        </div>
        <div className="saas-card p-4">
          <p className="text-xs text-slate-500 mb-1.5">Project-wise Hours</p>
          {summary.byProject.length === 0 ? (
            <p className="text-xs text-slate-400">No entries yet</p>
          ) : (
            <div className="space-y-1 text-xs">
              {summary.byProject.slice(0, 3).map((p) => (
                <div key={p.projectId} className="flex justify-between">
                  <span className="truncate text-slate-600 max-w-[140px]">{p.name}</span>
                  <span className="font-semibold text-slate-900">{p.hours}h</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="saas-card p-4">
          <p className="text-xs text-slate-500 mb-1.5">Task-wise Hours</p>
          {summary.byTask.length === 0 ? (
            <p className="text-xs text-slate-400">No entries yet</p>
          ) : (
            <div className="space-y-1 text-xs">
              {summary.byTask.slice(0, 3).map((t) => (
                <div key={t.taskId} className="flex justify-between">
                  <span className="truncate text-slate-600 max-w-[140px]">{t.taskKey}</span>
                  <span className="font-semibold text-slate-900">{t.hours}h</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Time Entries Table */}
      <div className="saas-card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3.5 flex items-center justify-between">
          <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Clock3 className="h-4 w-4 text-blue-600" />
            Logged Time Entries
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Task</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Loading time entries...
                  </td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No time entries recorded yet.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {formatDateShort(entry.startTime.slice(0, 10))}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
                      {entry.project?.projectCode} — {entry.project?.name}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {entry.task?.taskKey} • {entry.task?.title}
                    </td>
                    <td className="px-4 py-3 text-slate-500">{entry.description || '—'}</td>
                    <td className="px-4 py-3 uppercase text-[10px] font-semibold text-slate-500">
                      {entry.entryType}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        label={entry.status}
                        className={
                          entry.status === 'COMPLETED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }
                      />
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                      {formatDuration(
                        entry.status === 'COMPLETED'
                          ? entry.durationSeconds
                          : computeLiveSeconds(entry)
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual Time Entry Modal */}
      <Modal
        isOpen={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Log Manual Time Entry"
        subtitle="Backend validates duration and prevents overlapping sessions."
      >
        <div className="space-y-3 text-xs">
          {manualError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {manualError}
            </div>
          )}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Project</label>
            <select
              value={manualProjectId}
              onChange={(e) => {
                setManualProjectId(e.target.value);
                setManualTaskId('');
              }}
              className="saas-input"
            >
              {(projectsData?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.projectCode} — {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Task *</label>
            <select
              value={manualTaskId || manualTasksData?.items[0]?.id || ''}
              onChange={(e) => setManualTaskId(e.target.value)}
              className="saas-input"
            >
              <option value="">Select task...</option>
              {(manualTasksData?.items ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.taskKey} — {t.title}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Start Time</label>
              <input
                type="datetime-local"
                value={manualStart}
                onChange={(e) => setManualStart(e.target.value)}
                className="saas-input"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">End Time</label>
              <input
                type="datetime-local"
                value={manualEnd}
                onChange={(e) => setManualEnd(e.target.value)}
                className="saas-input"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Description</label>
            <input
              type="text"
              value={manualDesc}
              onChange={(e) => setManualDesc(e.target.value)}
              placeholder="Summary of work logged..."
              className="saas-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setManualOpen(false)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!(manualTaskId || manualTasksData?.items[0]?.id) || manualMutation.isPending}
              onClick={() => {
                if (!manualTaskId && manualTasksData?.items[0]?.id) {
                  setManualTaskId(manualTasksData.items[0].id);
                }
                manualMutation.mutate();
              }}
              className="saas-btn-primary"
            >
              Save Time Entry
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
