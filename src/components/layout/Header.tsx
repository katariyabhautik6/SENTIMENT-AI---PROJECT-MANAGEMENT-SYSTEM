import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
  LogOut,
  Menu,
  Plus,
  Settings,
  Shield,
  User as UserIcon,
} from 'lucide-react';
import { Dropdown } from '@/components/common/Dropdown';
import { SearchInput } from '@/components/common/SearchInput';
import { useAuth } from '@/context/AuthContext';
import { ALL_NAV_ITEMS } from '@/data/navigationData';
import { useDashboard } from '@/hooks/useDashboardState';
import { apiClient } from '@/services/apiClient';
import { formatHeaderDate, getInitials } from '@/utils/formatters';

interface SearchResultEntry {
  id: string;
  label: string;
  subtitle: string;
  link: string;
}

interface GlobalSearchResponse {
  projects: SearchResultEntry[];
  tasks: SearchResultEntry[];
  employees: SearchResultEntry[];
  teams: SearchResultEntry[];
  departments: SearchResultEntry[];
  discussions: SearchResultEntry[];
  files: SearchResultEntry[];
}

interface HeaderProps {
  onOpenMobileNav: () => void;
}

export function Header({ onOpenMobileNav }: HeaderProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user: authUser, logout, hasPermission, refreshUser } = useAuth();
  const {
    globalSearch,
    setGlobalSearch,
    notifications,
    unreadNotificationsCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useDashboard();

  const currentNav = useMemo(() => {
    if (location.pathname.startsWith('/employees/')) {
      return { label: 'Employee Profile', section: 'workspace' as const };
    }
    if (location.pathname === '/projects/new') {
      return { label: 'Create Project', section: 'workspace' as const };
    }
    if (location.pathname.endsWith('/edit') && location.pathname.startsWith('/projects/')) {
      return { label: 'Edit Project', section: 'workspace' as const };
    }
    if (location.pathname === '/tasks/new') {
      return { label: 'Create Task', section: 'workspace' as const };
    }
    if (location.pathname.endsWith('/edit') && location.pathname.startsWith('/tasks/')) {
      return { label: 'Edit Task', section: 'workspace' as const };
    }
    if (location.pathname.startsWith('/tasks/')) {
      return { label: 'Task Workspace', section: 'workspace' as const };
    }
    if (location.pathname.startsWith('/projects/')) {
      return { label: 'Project Workspace', section: 'workspace' as const };
    }
    const mapExtra: Record<string, { label: string; section: 'workspace' | 'administration' }> = {
      '/workspace': { label: 'My Workspace', section: 'workspace' },
      '/my-projects': { label: 'Projects', section: 'workspace' },
      '/project-templates': { label: 'Projects', section: 'workspace' },
      '/files': { label: 'Projects', section: 'workspace' },
      '/my-tasks': { label: 'Tasks', section: 'workspace' },
      '/kanban': { label: 'Tasks', section: 'workspace' },
      '/calendar': { label: 'Tasks', section: 'workspace' },
      '/time-tracking': { label: 'Tasks', section: 'workspace' },
      '/teams': { label: 'Employees & Teams', section: 'workspace' },
      '/admin/departments': { label: 'Employees & Teams', section: 'administration' },
      '/admin/roles': { label: 'Employees & Teams', section: 'administration' },
      '/activity': { label: 'Notifications', section: 'workspace' },
      '/admin/settings': { label: 'Settings', section: 'administration' },
    };
    if (mapExtra[location.pathname]) {
      return mapExtra[location.pathname];
    }
    return (
      ALL_NAV_ITEMS.find((item) => item.path === location.pathname) ?? {
        label: 'Dashboard',
        section: 'workspace' as const,
      }
    );
  }, [location.pathname]);

  const formattedDate = useMemo(() => formatHeaderDate(new Date()), []);
  const { data: adminsData } = useQuery<{
    items: {
      id: string;
      employeeId: string;
      fullName: string;
      designation: string;
      isLeadership: boolean;
      profileImage: string;
      role: string;
    }[];
  }>({
    queryKey: ['auth', 'admins'],
    queryFn: () => apiClient.get('/auth/admins'),
  });

  const switchFounderMutation = useMutation({
    mutationFn: (userId: string) => apiClient.post('/auth/switch-founder', { userId }),
    onSuccess: async () => {
      await refreshUser();
      queryClient.invalidateQueries();
    },
  });

  const companyAdmins = adminsData?.items ?? [];
  const activeAdminFallback = companyAdmins[0];

  const displayName = authUser?.fullName ?? activeAdminFallback?.fullName ?? 'Dhrumil Patel';
  const displayEmail = authUser?.email ?? '';
  const displayRole = authUser?.role?.name ?? activeAdminFallback?.role ?? 'ADMIN';
  const displayInitials = getInitials(displayName);
  const canCreateProject = hasPermission('projects:manage');

  // Debounced Backend Global Search
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<GlobalSearchResponse | null>(null);
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  const flatSearchItems = useMemo(() => {
    if (!searchResults) return [];
    const groups: [string, SearchResultEntry[]][] = [
      ['Projects', searchResults.projects],
      ['Tasks', searchResults.tasks],
      ['Employees', searchResults.employees],
      ['Teams', searchResults.teams],
      ['Departments', searchResults.departments],
      ['Discussions', searchResults.discussions],
      ['Files', searchResults.files],
    ];
    return groups.flatMap(([group, items]) => items.map((item) => ({ ...item, group })));
  }, [searchResults]);

  useEffect(() => {
    const q = globalSearch.trim();
    if (q.length < 2) {
      setSearchResults(null);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = window.setTimeout(() => {
      apiClient
        .get<GlobalSearchResponse>(`/search?q=${encodeURIComponent(q)}`)
        .then((res) => {
          setSearchResults(res);
          setHighlightedIdx(0);
          setSearchOpen(true);
        })
        .catch(() => setSearchResults(null))
        .finally(() => setSearching(false));
    }, 260);

    return () => window.clearTimeout(timer);
  }, [globalSearch]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const input = searchContainerRef.current?.querySelector('input');
        input?.focus();
        setSearchOpen(true);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const handleLogout = async (closeMenu: () => void) => {
    closeMenu();
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200/90 bg-white/95 px-4 backdrop-blur-sm sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="inline-flex rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="min-w-0">
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-medium text-slate-400 whitespace-nowrap">
            <span className="shrink-0">SENTIMENT AI</span>
            <ChevronRight className="h-3 w-3 shrink-0" />
            <span className="capitalize shrink-0">{currentNav.section}</span>
            <ChevronRight className="h-3 w-3 shrink-0" />
            <span className="text-slate-600 truncate">{currentNav.label}</span>
          </div>
          <h1 className="truncate text-base sm:text-lg font-semibold tracking-tight text-slate-900">
            {currentNav.label}
          </h1>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <div
          ref={searchContainerRef}
          className="relative hidden md:block w-44 lg:w-52 xl:w-64"
          onKeyDown={(e) => {
            if (!searchOpen || flatSearchItems.length === 0) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHighlightedIdx((i) => Math.min(flatSearchItems.length - 1, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlightedIdx((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter' && flatSearchItems[highlightedIdx]) {
              e.preventDefault();
              navigate(flatSearchItems[highlightedIdx].link);
              setSearchOpen(false);
            } else if (e.key === 'Escape') {
              setSearchOpen(false);
            }
          }}
        >
          <div onFocus={() => globalSearch.trim().length >= 2 && setSearchOpen(true)}>
            <SearchInput
              value={globalSearch}
              onChange={(v) => {
                setGlobalSearch(v);
                if (v.trim().length >= 2) setSearchOpen(true);
                else setSearchOpen(false);
              }}
              placeholder="Search anything... (Ctrl+K)"
              ariaLabel="Global search"
            />
          </div>

          {searchOpen && globalSearch.trim().length >= 2 && (
            <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-96 w-80 xl:w-96 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-elevated p-2">
              {searching ? (
                <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                  <span>Searching authorized workspace...</span>
                </div>
              ) : flatSearchItems.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No matching projects, tasks, people, or files.
                </p>
              ) : (
                <div className="space-y-1">
                  {flatSearchItems.map((item, idx) => (
                    <button
                      key={`${item.group}-${item.id}`}
                      type="button"
                      onClick={() => {
                        navigate(item.link);
                        setSearchOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors ${
                        idx === highlightedIdx ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-900">{item.label}</p>
                        <p className="truncate text-[11px] text-slate-500">{item.subtitle}</p>
                      </div>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {item.group}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="hidden xl:inline-flex items-center gap-1.5 rounded-[10px] border border-slate-200/80 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <Calendar className="h-3.5 w-3.5 text-slate-400" />
          <span>{formattedDate}</span>
        </div>

        {/* Notification Dropdown */}
        <Dropdown
          align="right"
          menuClassName="w-80 sm:w-96"
          trigger={({ toggle }) => (
            <button
              type="button"
              onClick={toggle}
              aria-label="Notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              <Bell className="h-4 w-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-semibold text-white ring-2 ring-white">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>
          )}
        >
          {(close) => (
            <div className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Notifications</h3>
                  <p className="text-xs text-slate-500">
                    {unreadNotificationsCount > 0
                      ? `${unreadNotificationsCount} unread alerts`
                      : 'All caught up'}
                  </p>
                </div>
                {unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 transition-colors"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {notifications.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-slate-500">
                    No notifications yet.
                  </p>
                ) : (
                  notifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        markNotificationRead(item.id);
                        if (item.link) {
                          close();
                          navigate(item.link);
                        }
                      }}
                      className={`w-full px-4 py-3 text-left transition-colors hover:bg-slate-50 ${
                        !item.read ? 'bg-blue-50/35' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900">{item.title}</p>
                        <span className="shrink-0 text-[11px] text-slate-400">{item.time}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 leading-relaxed">{item.message}</p>
                      {!item.read && (
                        <span className="mt-1.5 inline-block text-[10px] font-medium text-blue-600">
                          Click to open
                        </span>
                      )}
                    </button>
                  ))
                )}
              </div>

              <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-center">
                <button
                  type="button"
                  onClick={() => {
                    close();
                    navigate('/notifications');
                  }}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  Open Notification Center
                </button>
              </div>
            </div>
          )}
        </Dropdown>

        {/* Create Project CTA */}
        {canCreateProject && (
          <button
            type="button"
            onClick={() => navigate('/projects/new')}
            className="saas-btn-primary whitespace-nowrap px-3 py-2 text-xs sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Create Project</span>
            <span className="sm:hidden">New</span>
          </button>
        )}

        {/* User / Founders Admin Profile Dropdown */}
        <Dropdown
          align="right"
          menuClassName="w-72"
          trigger={({ toggle }) => (
            <button
              type="button"
              onClick={toggle}
              className="flex shrink-0 items-center gap-2 rounded-[10px] border border-slate-200 bg-white py-1 pl-1.5 pr-2.5 hover:bg-slate-50 transition-colors whitespace-nowrap"
              aria-label="User menu"
            >
              {companyAdmins.length >= 2 ? (
                <div className="flex items-center -space-x-1.5">
                  {companyAdmins.slice(0, 2).map((adm) =>
                    adm.profileImage ? (
                      <img
                        key={adm.id}
                        src={adm.profileImage}
                        alt={adm.fullName}
                        className={`h-7 w-7 rounded-full object-cover ring-2 ring-white ${
                          adm.id === authUser?.id ? 'z-10' : 'opacity-90'
                        }`}
                      />
                    ) : (
                      <div
                        key={adm.id}
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold text-white ring-2 ring-white ${
                          adm.id === authUser?.id ? 'z-10 bg-slate-900' : 'bg-blue-600'
                        }`}
                      >
                        {getInitials(adm.fullName)}
                      </div>
                    )
                  )}
                </div>
              ) : authUser?.profileImage ? (
                <img
                  src={authUser.profileImage}
                  alt={displayName}
                  className="h-7 w-7 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
                  {displayInitials}
                </div>
              )}

              <div className="hidden sm:block text-left whitespace-nowrap">
                <span className="block text-xs font-semibold text-slate-800 leading-tight">
                  {displayName}
                </span>
                <span className="block text-[10px] text-slate-400 leading-tight">
                  Co-Founders · {companyAdmins.length || 2} Admins
                </span>
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>
          )}
        >
          {(close) => (
            <div className="p-1.5">
              <div className="border-b border-slate-100 px-3 py-2.5 mb-1">
                <p className="text-xs font-semibold text-slate-900">{displayName}</p>
                {displayEmail && (
                  <p className="text-[11px] text-slate-500 truncate">{displayEmail}</p>
                )}
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white">
                    {displayRole}
                  </span>
                  {authUser?.employeeId && (
                    <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {authUser.employeeId}
                    </span>
                  )}
                </div>
              </div>

              {companyAdmins.length > 0 && (
                <div className="border-b border-slate-100 pb-1.5 mb-1">
                  <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Admin Workspace Accounts
                  </p>
                  {companyAdmins.map((adm) => {
                    const isActiveFounder = adm.id === authUser?.id;
                    return (
                      <button
                        key={adm.id}
                        type="button"
                        onClick={() => {
                          if (!isActiveFounder) {
                            switchFounderMutation.mutate(adm.id);
                          }
                          close();
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left transition-colors ${
                          isActiveFounder ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${
                              isActiveFounder ? 'bg-slate-900' : 'bg-blue-600'
                            }`}
                          >
                            {getInitials(adm.fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900">
                              {adm.fullName}
                            </p>
                            <p className="truncate text-[10px] text-slate-500">
                              {adm.designation} · {adm.employeeId}
                            </p>
                          </div>
                        </div>
                        {isActiveFounder ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                        ) : (
                          <Shield className="h-3 w-3 shrink-0 text-slate-400" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {authUser && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    navigate(`/employees/${authUser.id}`);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <UserIcon className="h-3.5 w-3.5 text-slate-400" />
                  My Employee Profile
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  close();
                  navigate('/settings');
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Settings className="h-3.5 w-3.5 text-slate-400" />
                Personal Settings
              </button>

              {hasPermission('settings:manage') && (
                <button
                  type="button"
                  onClick={() => {
                    close();
                    navigate('/admin/settings');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Settings className="h-3.5 w-3.5 text-slate-400" />
                  Admin Workspace Settings
                </button>
              )}

              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                onClick={() => handleLogout(close)}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          )}
        </Dropdown>
      </div>
    </header>
  );
}
