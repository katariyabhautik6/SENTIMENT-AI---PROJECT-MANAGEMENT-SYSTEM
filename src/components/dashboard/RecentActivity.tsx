import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  FolderPlus,
  MessageSquarePlus,
  RefreshCw,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { useDashboard } from '@/hooks/useDashboardState';
import type { ActivityType } from '@/types/dashboard';

const ACTIVITY_ICON_MAP: Record<
  ActivityType,
  { icon: LucideIcon; iconClass: string; bgClass: string }
> = {
  project_created: {
    icon: FolderPlus,
    iconClass: 'text-blue-600',
    bgClass: 'bg-blue-50 border-blue-100',
  },
  task_assigned: {
    icon: UserPlus,
    iconClass: 'text-indigo-600',
    bgClass: 'bg-indigo-50 border-indigo-100',
  },
  task_completed: {
    icon: CheckCircle2,
    iconClass: 'text-emerald-600',
    bgClass: 'bg-emerald-50 border-emerald-100',
  },
  project_updated: {
    icon: RefreshCw,
    iconClass: 'text-amber-600',
    bgClass: 'bg-amber-50 border-amber-100',
  },
  comment_added: {
    icon: MessageSquarePlus,
    iconClass: 'text-slate-600',
    bgClass: 'bg-slate-100 border-slate-200',
  },
};

export function RecentActivity() {
  const { activities } = useDashboard();

  return (
    <div className="saas-card flex flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Recent Activity</h3>
          <p className="text-xs text-slate-500">Workspace updates & audit stream</p>
        </div>
        <Link to="/activity" className="text-[11px] font-medium text-blue-600 hover:underline">
          View All
        </Link>
      </div>

      <div className="divide-y divide-slate-100">
        {activities.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            No recent activity recorded yet.
          </div>
        ) : (
          activities.slice(0, 6).map((item) => {
            const { icon: Icon, iconClass, bgClass } = ACTIVITY_ICON_MAP[item.type];
            return (
              <div key={item.id} className="flex items-start gap-3 px-5 py-3.5">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${bgClass}`}
                >
                  <Icon className={`h-4 w-4 ${iconClass}`} />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                    <span className="shrink-0 text-[11px] text-slate-400">{item.relativeTime}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">{item.description}</p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
