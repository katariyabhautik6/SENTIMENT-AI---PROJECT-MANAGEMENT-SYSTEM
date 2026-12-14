import { ArrowLeft, Layers, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { NavItem } from '@/data/navigationData';

interface ComingSoonProps {
  navItem: NavItem;
}

export function ComingSoon({ navItem }: ComingSoonProps) {
  const Icon = navItem.icon;

  return (
    <div className="flex min-h-[calc(100vh-11rem)] items-center justify-center py-8">
      <div className="saas-card w-full max-w-xl p-6 sm:p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-blue-100 bg-blue-50 text-blue-600">
          <Icon className="h-6 w-6" />
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
          <Sparkles className="h-3.5 w-3.5 text-blue-600" />
          <span>Coming in upcoming phase ({navItem.phaseLabel ?? 'Phase 2–5'})</span>
        </div>

        <h2 className="mt-4 text-xl font-semibold tracking-tight text-slate-900">
          {navItem.label}
        </h2>

        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          {navItem.description ??
            'This module is scheduled for implementation in an upcoming phase of SENTIMENT AI PMS.'}
        </p>

        <div className="mt-6 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-left">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Layers className="h-4 w-4 text-blue-600" />
            <span>Phase 1 Scope Notice</span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
            Phase 1 delivers the core design system, responsive application shell, and the fully
            interactive executive Dashboard. Backend MongoDB/Express APIs, authentication, and
            dedicated feature modules will be activated progressively in Phases 2–5.
          </p>
        </div>

        <div className="mt-6 flex justify-center">
          <Link to="/" className="saas-btn-primary">
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
