import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, CheckSquare, FolderKanban, Shield, Users } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { ModuleTabs, NOTIFICATIONS_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { apiClient } from '@/services/apiClient';

interface ActivityFeedItem {
  id: string;
  actor: string;
  action: string;
  entityType: string;
  entityName: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

const ENTITY_TABS = [
  { key: '', label: 'All Activity' },
  { key: 'PROJECT', label: 'Projects' },
  { key: 'TASK', label: 'Tasks' },
  { key: 'TEAM', label: 'Teams' },
  { key: 'USER', label: 'Employees' },
  { key: 'AUTH', label: 'Security' },
];

export function ActivityCenterPage() {
  const [entityType, setEntityType] = useState('');

  const { data, isLoading } = useQuery<{ items: ActivityFeedItem[] }>({
    queryKey: ['activities-center', entityType],
    queryFn: () =>
      apiClient.get<{ items: ActivityFeedItem[] }>(
        `/activities${entityType ? `?entityType=${encodeURIComponent(entityType)}` : ''}`
      ),
  });

  const items = data?.items ?? [];

  const getIcon = (type: string) => {
    if (type === 'PROJECT') return <FolderKanban className="h-4 w-4 text-blue-600" />;
    if (type === 'TASK') return <CheckSquare className="h-4 w-4 text-emerald-600" />;
    if (type === 'TEAM') return <Users className="h-4 w-4 text-indigo-600" />;
    if (type === 'AUTH') return <Shield className="h-4 w-4 text-amber-600" />;
    return <Activity className="h-4 w-4 text-slate-600" />;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Activity Center"
        description="Chronological stream of authorized project, task, team, and administrative actions."
      />

      <ModuleTabs tabs={NOTIFICATIONS_MODULE_TABS} />

      <div className="flex flex-wrap gap-2">
        {ENTITY_TABS.map((tab) => (
          <button
            key={tab.key || 'all'}
            type="button"
            onClick={() => setEntityType(tab.key)}
            className={`rounded-[10px] px-3.5 py-1.5 text-xs font-medium border transition-colors ${
              entityType === tab.key
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="saas-card divide-y divide-slate-100 overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-xs text-slate-500">Loading activity stream...</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Activity className="mx-auto h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-800">No Recent Activity</p>
            <p className="text-xs text-slate-500">
              Actions across projects, tasks, and workspaces will appear here.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <div key={item.id} className="flex items-start justify-between gap-4 px-5 py-4 hover:bg-slate-50/70">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                  {getIcon(item.entityType)}
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">{item.actor}</span>
                    <Badge
                      label={item.action.replace(/_/g, ' ')}
                      className="bg-blue-50 text-blue-700 border-blue-200/80 text-[10px]"
                    />
                    <Badge
                      label={item.entityType}
                      className="bg-slate-100 text-slate-600 border-slate-200 text-[10px]"
                    />
                  </div>
                  <p className="text-xs text-slate-600">{item.entityName}</p>
                  {item.metadata && Object.keys(item.metadata).length > 0 && (
                    <p className="text-[11px] text-slate-400">
                      {Object.entries(item.metadata)
                        .filter(([, v]) => v !== undefined && v !== null && v !== '')
                        .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
                        .join(' · ')}
                    </p>
                  )}
                </div>
              </div>
              <span className="shrink-0 text-[11px] text-slate-400 whitespace-nowrap">
                {new Date(item.timestamp).toLocaleString()}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
