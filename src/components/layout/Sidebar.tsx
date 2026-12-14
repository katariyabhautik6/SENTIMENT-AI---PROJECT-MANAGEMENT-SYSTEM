import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { ADMIN_NAV_ITEMS, WORKSPACE_NAV_ITEMS, type NavItem } from '@/data/navigationData';
import { useDashboard } from '@/hooks/useDashboardState';
import { getInitials } from '@/utils/formatters';

interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

interface TooltipState {
  label: string;
  top: number;
}

export function Sidebar({
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { user: authUser, hasPermission } = useAuth();
  const { unreadNotificationsCount } = useDashboard();
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const visibleWorkspace = WORKSPACE_NAV_ITEMS.filter(
    (item) => !item.requiredPermissions || hasPermission(...item.requiredPermissions)
  );
  const visibleAdmin = ADMIN_NAV_ITEMS.filter(
    (item) => !item.requiredPermissions || hasPermission(...item.requiredPermissions)
  );

  const handleMouseEnter = (item: NavItem, el: HTMLElement) => {
    if (!isCollapsed) return;
    const rect = el.getBoundingClientRect();
    setTooltip({
      label: item.label,
      top: rect.top + rect.height / 2,
    });
  };

  const handleMouseLeave = () => {
    setTooltip(null);
  };

  const renderNavSection = (title: string, items: NavItem[], mobile = false) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        {(!isCollapsed || mobile) && (
          <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {title}
          </div>
        )}
        {isCollapsed && !mobile && <div className="mx-3 my-2 border-t border-slate-100" />}

        <nav className="space-y-0.5" aria-label={title}>
          {items.map((item) => {
            const Icon = item.icon;
            const showBadge = item.id === 'notifications' && unreadNotificationsCount > 0;

            return (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === '/'}
                onClick={() => {
                  if (mobile) onCloseMobile();
                  setTooltip(null);
                }}
                onMouseEnter={(e) => !mobile && handleMouseEnter(item, e.currentTarget)}
                onMouseLeave={handleMouseLeave}
                className={({ isActive }) =>
                  `group relative flex items-center gap-3 rounded-[10px] px-3 py-2 text-[13.5px] font-medium transition-all duration-150 ${
                    isCollapsed && !mobile ? 'justify-center px-2' : ''
                  } ${
                    isActive
                      ? 'bg-blue-50/90 text-blue-600'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                        isActive ? 'text-blue-600' : 'text-slate-400 group-hover:text-slate-600'
                      }`}
                    />
                    {(!isCollapsed || mobile) && (
                      <span className="truncate flex-1">{item.label}</span>
                    )}
                    {showBadge && (!isCollapsed || mobile) && (
                      <span className="ml-auto inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-semibold text-white">
                        {unreadNotificationsCount}
                      </span>
                    )}
                    {showBadge && isCollapsed && !mobile && (
                      <span className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-blue-600 ring-2 ring-white" />
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>
    );
  };

  const brandBlock = (mobile = false) => (
    <div
      className={`flex h-16 shrink-0 items-center border-b border-slate-200/80 bg-white px-4 ${
        isCollapsed && !mobile ? 'justify-center px-2' : 'justify-between'
      }`}
    >
      <NavLink
        to="/"
        onClick={mobile ? onCloseMobile : undefined}
        className="flex items-center gap-2.5 min-w-0"
      >
        <img
          src="/sentiment-ai-mark.png"
          alt="SENTIMENT AI"
          className={
            isCollapsed && !mobile
              ? 'h-6 w-auto object-contain'
              : 'h-7 w-auto shrink-0 object-contain'
          }
        />
        {(!isCollapsed || mobile) && (
          <div className="min-w-0">
            <span className="block truncate text-sm font-bold tracking-tight text-slate-900">
              SENTIMENT AI
            </span>
            <span className="block truncate text-[10px] font-medium uppercase tracking-wider text-slate-400">
              PMS Suite
            </span>
          </div>
        )}
      </NavLink>

      {!mobile ? (
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors ${
            isCollapsed ? 'hidden' : 'inline-flex'
          }`}
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
        >
          <X className="h-5 w-5" />
        </button>
      )}
    </div>
  );

  const profileName = authUser?.fullName ?? 'Dhrumil Patel';
  const profileRole = authUser?.role?.name ?? 'ADMIN';
  const profileInitials = getInitials(profileName);

  const profileFooter = (mobile = false) => (
    <div className="shrink-0 border-t border-slate-200/80 p-3">
      {isCollapsed && !mobile && (
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          className="mb-2 flex w-full items-center justify-center rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
      )}

      <NavLink
        to={authUser ? `/employees/${authUser.id}` : '/'}
        onClick={mobile ? onCloseMobile : undefined}
        className={`flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/70 p-2 hover:bg-slate-100/80 transition-colors ${
          isCollapsed && !mobile ? 'justify-center p-1.5' : ''
        }`}
      >
        <div className="relative shrink-0">
          {authUser?.profileImage ? (
            <img
              src={authUser.profileImage}
              alt={profileName}
              className="h-8 w-8 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
              {profileInitials}
            </div>
          )}
          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
        </div>
        {(!isCollapsed || mobile) && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-900">{profileName}</p>
            <p className="truncate text-[11px] text-slate-500">{profileRole}</p>
          </div>
        )}
      </NavLink>
    </div>
  );

  return (
    <>
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden lg:flex flex-col border-r border-slate-200/90 bg-white transition-all duration-200 ${
          isCollapsed ? 'w-[74px]' : 'w-[256px]'
        }`}
      >
        {brandBlock(false)}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {renderNavSection('Workspace', visibleWorkspace, false)}
          {renderNavSection('Administration', visibleAdmin, false)}
        </div>
        {profileFooter(false)}
      </aside>

      {isCollapsed && tooltip && (
        <div
          style={{ top: tooltip.top }}
          className="pointer-events-none fixed left-[82px] z-50 -translate-y-1/2 rounded-lg border border-slate-200 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg whitespace-nowrap hidden lg:block"
        >
          {tooltip.label}
        </div>
      )}

      {isMobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 flex w-[272px] max-w-[85vw] flex-col bg-white shadow-xl border-r border-slate-200">
            {brandBlock(true)}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
              {renderNavSection('Workspace', visibleWorkspace, true)}
              {renderNavSection('Administration', visibleAdmin, true)}
            </div>
            {profileFooter(true)}
          </aside>
        </div>
      )}
    </>
  );
}
