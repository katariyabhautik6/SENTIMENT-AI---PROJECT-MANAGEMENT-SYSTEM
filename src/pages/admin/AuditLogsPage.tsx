import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { PageHeader } from '@/components/common/PageHeader';
import { apiClient } from '@/services/apiClient';
import type { AuditLogEntry } from '@/types/auth';

interface AuditLogsResponse {
  items: AuditLogEntry[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export function AuditLogsPage() {
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);

  const params = new URLSearchParams({
    page: String(page),
    limit: '15',
    ...(entityType ? { entityType } : {}),
  });

  const { data, isLoading, isError, error } = useQuery<AuditLogsResponse>({
    queryKey: ['audit-logs', { entityType, page }],
    queryFn: () => apiClient.get<AuditLogsResponse>(`/audit-logs?${params.toString()}`),
  });

  const logs = data?.items ?? [];
  const pagination = data?.pagination ?? { total: 0, page: 1, limit: 15, totalPages: 1 };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Audit Logs"
        description="Immutable security, authentication, and organizational governance trail."
        actions={
          <select
            aria-label="Filter by Entity Type"
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
            className="saas-input py-1.5 text-xs w-44"
          >
            <option value="">All Events</option>
            <option value="AUTH">Authentication</option>
            <option value="USER">Employees</option>
            <option value="ROLE">Roles</option>
            <option value="DEPARTMENT">Departments</option>
            <option value="TEAM">Teams</option>
          </select>
        }
      />

      <div className="saas-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-5 py-3">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-500">
                    Loading audit logs...
                  </td>
                </tr>
              ) : isError ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-rose-600">
                    <ShieldAlert className="mx-auto mb-2 h-5 w-5" />
                    {error instanceof Error ? error.message : 'Unable to load audit logs.'}
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-500">
                    No audit records found.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 text-slate-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge
                        label={log.entityType}
                        className="bg-slate-100 text-slate-700 border-slate-200"
                      />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                      {log.actor
                        ? `${log.actor.fullName} (${log.actor.employeeId})`
                        : 'System / Anonymous'}
                    </td>
                    <td className="px-5 py-3 text-slate-500 font-mono text-[11px] max-w-[300px] truncate">
                      {JSON.stringify(log.metadata)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
          <span>
            Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> (
            {pagination.total} events)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="saas-btn-secondary px-2.5 py-1 text-xs"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="saas-btn-secondary px-2.5 py-1 text-xs"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
