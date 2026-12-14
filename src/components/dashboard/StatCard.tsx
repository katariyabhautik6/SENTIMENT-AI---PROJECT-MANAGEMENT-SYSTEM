import {
  AlertTriangle,
  CheckCircle2,
  FolderKanban,
  Layers,
  type LucideIcon,
} from 'lucide-react';
import type { StatSummary } from '@/types/dashboard';

const ICON_MAP: Record<StatSummary['id'], { icon: LucideIcon; iconClass: string; bgClass: string }> = {
  total_projects: {
    icon: Layers,
    iconClass: 'text-blue-600',
    bgClass: 'bg-blue-50 border-blue-100',
  },
  active_projects: {
    icon: FolderKanban,
    iconClass: 'text-indigo-600',
    bgClass: 'bg-indigo-50 border-indigo-100',
  },
  completed_projects: {
    icon: CheckCircle2,
    iconClass: 'text-emerald-600',
    bgClass: 'bg-emerald-50 border-emerald-100',
  },
  overdue_tasks: {
    icon: AlertTriangle,
    iconClass: 'text-rose-600',
    bgClass: 'bg-rose-50 border-rose-100',
  },
};

interface StatCardProps {
  stat: StatSummary;
}

export function StatCard({ stat }: StatCardProps) {
  const { icon: Icon, iconClass, bgClass } = ICON_MAP[stat.id];

  return (
    <div className="saas-card saas-card-hover p-4 flex items-center gap-3.5">
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${bgClass}`}
      >
        <Icon className={`h-5 w-5 ${iconClass}`} />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-slate-500">{stat.label}</p>
        <p className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
          {stat.value}
        </p>
      </div>
    </div>
  );
}
