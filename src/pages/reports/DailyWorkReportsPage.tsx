import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, FileText, Loader2, Plus, Send, XCircle } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type { ProjectApi } from '@/types/projectApi';
import type { DailyReportApi, DailyReportStatusApi, TaskApi } from '@/types/productivity';
import { formatDateShort } from '@/utils/formatters';

const STATUS_BADGE: Record<DailyReportStatusApi, string> = {
  Draft: 'bg-slate-100 text-slate-700 border-slate-200',
  Submitted: 'bg-blue-50 text-blue-700 border-blue-200/80',
  'Under Review': 'bg-amber-50 text-amber-700 border-amber-200/80',
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  'Changes Requested': 'bg-rose-50 text-rose-700 border-rose-200/80',
};

export function DailyWorkReportsPage() {
  const { user, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const canReviewAny = hasPermission('reports:review');

  const [scopeFilter, setScopeFilter] = useState<'all' | 'my'>(canReviewAny ? 'all' : 'my');
  const [statusFilter, setStatusFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingReport, setEditingReport] = useState<DailyReportApi | null>(null);
  const [viewingReport, setViewingReport] = useState<DailyReportApi | null>(null);
  const [reviewingReport, setReviewingReport] = useState<DailyReportApi | null>(null);
  const [reviewReason, setReviewReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10));
  const [projectId, setProjectId] = useState('');
  const [taskId, setTaskId] = useState('');
  const [workCompleted, setWorkCompleted] = useState('');
  const [hoursWorked, setHoursWorked] = useState('6');
  const [blockers, setBlockers] = useState('');
  const [nextDayPlan, setNextDayPlan] = useState('');

  const params = new URLSearchParams({
    scope: scopeFilter,
    ...(statusFilter ? { status: statusFilter } : {}),
  });

  const { data, isLoading } = useQuery<{ items: DailyReportApi[] }>({
    queryKey: ['daily-reports', { scopeFilter, statusFilter }],
    queryFn: () => apiClient.get<{ items: DailyReportApi[] }>(`/daily-reports?${params.toString()}`),
  });

  const { data: projectsData } = useQuery<{ items: ProjectApi[] }>({
    queryKey: ['projects', 'dwr-picker'],
    queryFn: () => apiClient.get<{ items: ProjectApi[] }>('/projects?limit=50'),
  });

  const { data: tasksData } = useQuery<{ items: TaskApi[] }>({
    queryKey: ['tasks', 'dwr-picker', projectId],
    queryFn: () => apiClient.get<{ items: TaskApi[] }>(`/tasks?projectId=${projectId}&limit=50`),
    enabled: Boolean(projectId),
  });

  const openCreate = () => {
    setEditingReport(null);
    setFormError(null);
    setReportDate(new Date().toISOString().slice(0, 10));
    setProjectId(projectsData?.items[0]?.id ?? '');
    setTaskId('');
    setWorkCompleted('');
    setHoursWorked('6');
    setBlockers('');
    setNextDayPlan('');
    setFormOpen(true);
  };

  const openEdit = (rep: DailyReportApi) => {
    setEditingReport(rep);
    setFormError(null);
    setReportDate(rep.reportDate.slice(0, 10));
    setProjectId(rep.project?.id ?? '');
    setTaskId(rep.task?.id ?? '');
    setWorkCompleted(rep.workCompleted);
    setHoursWorked(String(rep.hoursWorked));
    setBlockers(rep.blockers);
    setNextDayPlan(rep.nextDayPlan);
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: (submitImmediately: boolean) => {
      const payload = {
        reportDate,
        projectId,
        taskId: taskId || null,
        workCompleted,
        hoursWorked: Number(hoursWorked),
        blockers,
        nextDayPlan,
        ...(editingReport ? {} : { submitImmediately }),
      };

      if (editingReport) {
        return apiClient.patch(`/daily-reports/${editingReport.id}`, payload);
      }
      return apiClient.post('/daily-reports', payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['daily-reports'] });
      setFormOpen(false);
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : 'Unable to save daily report.');
    },
  });

  const submitDraftMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/daily-reports/${id}/submit`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['daily-reports'] }),
  });

  const reviewMutation = useMutation({
    mutationFn: ({
      id,
      decision,
      reason,
    }: {
      id: string;
      decision: 'Approved' | 'Changes Requested';
      reason?: string;
    }) =>
      apiClient.post(`/daily-reports/${id}/review`, {
        decision,
        reviewReason: reason ?? '',
      }),
    onSuccess: () => {
      setReviewingReport(null);
      setReviewReason('');
      queryClient.invalidateQueries({ queryKey: ['daily-reports'] });
    },
  });

  const reports = data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Daily Work Reports"
        description="Log daily progress, hours, blockers, and next-day plans with manager review workflows."
        actions={
          <button type="button" onClick={openCreate} className="saas-btn-primary">
            <Plus className="h-4 w-4" />
            <span>New Work Report</span>
          </button>
        }
      />

      <div className="saas-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {canReviewAny && (
            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as 'all' | 'my')}
              className="saas-input py-1.5 text-xs w-44"
            >
              <option value="all">All Team & Project Reports</option>
              <option value="my">My Reports Only</option>
            </select>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="saas-input py-1.5 text-xs w-44"
          >
            <option value="">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Submitted">Submitted</option>
            <option value="Approved">Approved</option>
            <option value="Changes Requested">Changes Requested</option>
          </select>
        </div>
        <span className="text-xs text-slate-500">
          Showing <strong>{reports.length}</strong> report(s)
        </span>
      </div>

      {isLoading ? (
        <div className="saas-card p-10 text-center text-sm text-slate-500">
          Loading daily work reports...
        </div>
      ) : reports.length === 0 ? (
        <div className="saas-card p-12 text-center space-y-2">
          <FileText className="mx-auto h-8 w-8 text-slate-300" />
          <p className="text-sm font-medium text-slate-800">No Daily Work Reports Yet</p>
          <p className="text-xs text-slate-500">
            Submit your first end-of-day update to track progress and blockers.
          </p>
        </div>
      ) : (
        <div className="saas-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Project / Task</th>
                  <th className="px-4 py-3">Hours</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((rep) => {
                  const isOwner = rep.employee?.id === user?.id;
                  const canEditDraft =
                    isOwner && (rep.status === 'Draft' || rep.status === 'Changes Requested');

                  return (
                    <tr key={rep.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                        {formatDateShort(rep.reportDate.slice(0, 10))}
                      </td>
                      <td className="px-4 py-3 text-slate-900 font-medium whitespace-nowrap">
                        {rep.employee?.fullName ?? 'Employee'}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800">
                          {rep.project?.projectCode} — {rep.project?.name}
                        </p>
                        {rep.task && (
                          <p className="text-[11px] text-slate-500">
                            {rep.task.taskKey}: {rep.task.title}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">
                        {rep.hoursWorked}h
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge label={rep.status} className={STATUS_BADGE[rep.status]} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingReport(rep)}
                            className="saas-btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            View
                          </button>

                          {canEditDraft && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(rep)}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                                title="Edit Draft"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => submitDraftMutation.mutate(rep.id)}
                                className="saas-btn-primary px-2.5 py-1 text-[11px]"
                              >
                                <Send className="h-3 w-3" />
                                Submit
                              </button>
                            </>
                          )}

                          {canReviewAny &&
                            (rep.status === 'Submitted' || rep.status === 'Under Review') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    reviewMutation.mutate({ id: rep.id, decision: 'Approved' })
                                  }
                                  className="rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReviewReason('');
                                    setReviewingReport(rep);
                                  }}
                                  className="rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                                >
                                  Request Changes
                                </button>
                              </>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit DWR Modal */}
      <Modal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingReport ? 'Edit Daily Work Report' : 'New Daily Work Report'}
        subtitle="Save as Draft or Submit directly for Team Lead / PM review."
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-3.5 text-xs">
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Report Date</label>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="saas-input"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Hours Worked</label>
              <input
                type="number"
                step="0.25"
                value={hoursWorked}
                onChange={(e) => setHoursWorked(e.target.value)}
                className="saas-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Project *</label>
              <select
                value={projectId}
                onChange={(e) => {
                  setProjectId(e.target.value);
                  setTaskId('');
                }}
                className="saas-input"
              >
                <option value="">Select project...</option>
                {(projectsData?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Related Task</label>
              <select
                value={taskId}
                onChange={(e) => setTaskId(e.target.value)}
                className="saas-input"
              >
                <option value="">General Project Work</option>
                {(tasksData?.items ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.taskKey} — {t.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Work Completed Today *</label>
            <textarea
              rows={3}
              value={workCompleted}
              onChange={(e) => setWorkCompleted(e.target.value)}
              placeholder="Summarize completed deliverables and PRs..."
              className="saas-input resize-none"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Problems or Blockers</label>
            <textarea
              rows={2}
              value={blockers}
              onChange={(e) => setBlockers(e.target.value)}
              placeholder="Any dependencies, environment issues, or review waits..."
              className="saas-input resize-none"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Next Day Plan</label>
            <textarea
              rows={2}
              value={nextDayPlan}
              onChange={(e) => setNextDayPlan(e.target.value)}
              placeholder="Priorities for tomorrow..."
              className="saas-input resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate(false)}
              className="saas-btn-secondary"
            >
              Save Draft
            </button>
            {!editingReport && (
              <button
                type="button"
                disabled={saveMutation.isPending}
                onClick={() => saveMutation.mutate(true)}
                className="saas-btn-primary"
              >
                {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Submit Report</span>
              </button>
            )}
          </div>
        </div>
      </Modal>

      {/* View DWR Modal */}
      <Modal
        isOpen={Boolean(viewingReport)}
        onClose={() => setViewingReport(null)}
        title={`Work Report — ${viewingReport?.employee?.fullName ?? ''}`}
        subtitle={`${viewingReport?.project?.projectCode ?? ''} • ${
          viewingReport ? formatDateShort(viewingReport.reportDate.slice(0, 10)) : ''
        }`}
      >
        {viewingReport && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <Badge label={viewingReport.status} className={STATUS_BADGE[viewingReport.status]} />
              <span className="font-semibold text-slate-800">
                {viewingReport.hoursWorked} hrs logged
              </span>
            </div>
            <div>
              <p className="font-semibold text-slate-500 mb-1">Work Completed</p>
              <p className="text-slate-800 leading-relaxed whitespace-pre-wrap">
                {viewingReport.workCompleted}
              </p>
            </div>
            {viewingReport.blockers && (
              <div>
                <p className="font-semibold text-slate-500 mb-1">Blockers</p>
                <p className="text-slate-700">{viewingReport.blockers}</p>
              </div>
            )}
            {viewingReport.nextDayPlan && (
              <div>
                <p className="font-semibold text-slate-500 mb-1">Next Day Plan</p>
                <p className="text-slate-700">{viewingReport.nextDayPlan}</p>
              </div>
            )}
            {viewingReport.reviewReason && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800">
                <strong>Reviewer Feedback:</strong> {viewingReport.reviewReason}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Request Changes Modal */}
      <Modal
        isOpen={Boolean(reviewingReport)}
        onClose={() => setReviewingReport(null)}
        title="Request Changes on Work Report"
        subtitle="Provide a required reason for requesting revisions."
      >
        <div className="space-y-4 text-xs">
          <textarea
            rows={3}
            value={reviewReason}
            onChange={(e) => setReviewReason(e.target.value)}
            placeholder="Specify missing details or corrections needed..."
            className="saas-input resize-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReviewingReport(null)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!reviewReason.trim() || reviewMutation.isPending}
              onClick={() =>
                reviewingReport &&
                reviewMutation.mutate({
                  id: reviewingReport.id,
                  decision: 'Changes Requested',
                  reason: reviewReason.trim(),
                })
              }
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-rose-600 px-3.5 py-2 font-medium text-white hover:bg-rose-700"
            >
              <XCircle className="h-3.5 w-3.5" />
              Request Changes
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
