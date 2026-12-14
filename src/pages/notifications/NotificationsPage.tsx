import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { ModuleTabs, NOTIFICATIONS_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { apiClient } from '@/services/apiClient';
import type { NotificationApi } from '@/types/productivity';

const CATEGORY_TABS = [
  { key: '', label: 'All' },
  { key: 'PROJECT', label: 'Projects' },
  { key: 'TASK', label: 'Tasks' },
  { key: 'DWR', label: 'Daily Reports' },
  { key: 'TEAM', label: 'Teams' },
  { key: 'COMMUNICATION', label: 'Communication' },
];

export function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [category, setCategory] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);

  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (unreadOnly) params.set('unreadOnly', 'true');
  params.set('page', String(page));
  params.set('limit', '15');

  const { data, isLoading } = useQuery<{
    items: NotificationApi[];
    unreadCount: number;
    pagination: { total: number; page: number; limit: number; totalPages: number };
  }>({
    queryKey: ['notifications', 'center', category, unreadOnly, page],
    queryFn: () => apiClient.get(`/notifications?${params.toString()}`),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiClient.patch(`/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiClient.post('/notifications/read-all'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/notifications/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const items = data?.items ?? [];
  const unreadCount = data?.unreadCount ?? 0;
  const pagination = data?.pagination;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notification Center"
        description="Real-time alerts across projects, task assignments, Daily Work Reports, and mentions."
        actions={
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => {
                  setUnreadOnly(e.target.checked);
                  setPage(1);
                }}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              Unread only
            </label>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllMutation.mutate()}
                className="saas-btn-secondary text-xs"
              >
                <CheckCheck className="h-4 w-4 text-blue-600" />
                <span>Mark All Read ({unreadCount})</span>
              </button>
            )}
          </div>
        }
      />

      <ModuleTabs tabs={NOTIFICATIONS_MODULE_TABS} />

      {/* Category Filter */}
      <div className="flex flex-wrap gap-2">
        {CATEGORY_TABS.map((tab) => (
          <button
            key={tab.key || 'all'}
            type="button"
            onClick={() => {
              setCategory(tab.key);
              setPage(1);
            }}
            className={`rounded-[10px] px-3.5 py-1.5 text-xs font-medium border transition-colors ${
              category === tab.key
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="saas-card overflow-hidden divide-y divide-slate-100">
        {isLoading ? (
          <div className="p-10 text-center text-xs text-slate-500">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Bell className="mx-auto h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-800">All Caught Up</p>
            <p className="text-xs text-slate-500">No notifications match the selected filter.</p>
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              onClick={() => {
                if (!n.read) markReadMutation.mutate(n.id);
                if (n.link && n.link !== '/notifications') navigate(n.link);
              }}
              className={`flex items-start justify-between gap-4 px-5 py-4 cursor-pointer hover:bg-slate-50 transition-colors ${
                !n.read ? 'bg-blue-50/35' : ''
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  {!n.read && <span className="h-2 w-2 rounded-full bg-blue-600" />}
                  <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                  {n.category && (
                    <Badge
                      label={n.category}
                      className="bg-slate-100 text-slate-600 border-slate-200 text-[10px]"
                    />
                  )}
                </div>
                <p className="text-xs text-slate-600">{n.message}</p>
                <p className="text-[11px] text-slate-400">
                  {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                aria-label="Delete notification"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteMutation.mutate(n.id);
                }}
                className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 text-xs text-slate-500">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} alerts)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="saas-btn-secondary py-1 px-2.5 text-xs"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="saas-btn-secondary py-1 px-2.5 text-xs"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
