import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Building2, Lock, Save, Shield, Sun, User as UserIcon } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';

interface UserSettingsPayload {
  fullName?: string;
  phone?: string;
  profileImage?: string;
  themePreference: 'light' | 'dark';
  notificationPreferences: {
    inApp: boolean;
    taskAlerts: boolean;
    dwrAlerts: boolean;
    announcementAlerts: boolean;
    discussionAlerts: boolean;
  };
}

interface AdminSettingsPayload {
  companyName: string;
  companyLogo: string;
  projectDefaults: {
    defaultVisibility: 'Private' | 'Team' | 'Restricted' | 'Company-wide';
    defaultPriority: 'Low' | 'Medium' | 'High' | 'Urgent';
  };
  taskDefaults: {
    defaultPriority: 'Low' | 'Medium' | 'High' | 'Urgent';
    requireReviewForCompletion: boolean;
  };
  notificationDefaults: {
    realtimeSocketEnabled: boolean;
    dueSoonHoursWindow: number;
  };
  securityConfig: {
    sessionAccessMinutes: number;
    maxUploadMb: number;
    enforceStrictOriginCheck: boolean;
  };
}

export function applyThemePreference(theme: 'light' | 'dark') {
  if (typeof document === 'undefined') return;
  if (theme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}

export function SettingsPage({ defaultTab = 'user' }: { defaultTab?: 'user' | 'admin' }) {
  const { hasPermission, refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = hasPermission('settings:manage');

  const [activeTab, setActiveTab] = useState<'user' | 'admin'>(
    defaultTab === 'admin' && isAdmin ? 'admin' : 'user'
  );

  // User profile & preferences state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileImage, setProfileImage] = useState('');
  const [themePreference, setThemePreference] = useState<'light' | 'dark'>('light');
  const [notifPrefs, setNotifPrefs] = useState({
    inApp: true,
    taskAlerts: true,
    dwrAlerts: true,
    announcementAlerts: true,
    discussionAlerts: true,
  });

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Admin workspace settings state
  const [adminForm, setAdminForm] = useState<AdminSettingsPayload>({
    companyName: 'SENTIMENT AI',
    companyLogo: '',
    projectDefaults: { defaultVisibility: 'Team', defaultPriority: 'Medium' },
    taskDefaults: { defaultPriority: 'Medium', requireReviewForCompletion: false },
    notificationDefaults: { realtimeSocketEnabled: true, dueSoonHoursWindow: 24 },
    securityConfig: {
      sessionAccessMinutes: 15,
      maxUploadMb: 10,
      enforceStrictOriginCheck: true,
    },
  });

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { data: userSettingsData } = useQuery<{ settings: UserSettingsPayload }>({
    queryKey: ['settings', 'me'],
    queryFn: () => apiClient.get<{ settings: UserSettingsPayload }>('/settings/me'),
  });

  const { data: adminSettingsData } = useQuery<{ settings: AdminSettingsPayload }>({
    queryKey: ['settings', 'admin'],
    queryFn: () => apiClient.get<{ settings: AdminSettingsPayload }>('/settings/admin'),
  });

  useEffect(() => {
    const s = userSettingsData?.settings;
    if (!s) return;
    setFullName(s.fullName ?? '');
    setPhone(s.phone ?? '');
    setProfileImage(s.profileImage ?? '');
    const nextTheme = s.themePreference ?? 'light';
    setThemePreference(nextTheme);
    applyThemePreference(nextTheme);
    if (s.notificationPreferences) setNotifPrefs(s.notificationPreferences);
  }, [userSettingsData]);

  useEffect(() => {
    const a = adminSettingsData?.settings;
    if (!a) return;
    setAdminForm({
      companyName: a.companyName ?? 'SENTIMENT AI',
      companyLogo: a.companyLogo ?? '',
      projectDefaults: a.projectDefaults ?? { defaultVisibility: 'Team', defaultPriority: 'Medium' },
      taskDefaults: a.taskDefaults ?? {
        defaultPriority: 'Medium',
        requireReviewForCompletion: false,
      },
      notificationDefaults: a.notificationDefaults ?? {
        realtimeSocketEnabled: true,
        dueSoonHoursWindow: 24,
      },
      securityConfig: a.securityConfig ?? {
        sessionAccessMinutes: 15,
        maxUploadMb: 10,
        enforceStrictOriginCheck: true,
      },
    });
  }, [adminSettingsData]);

  useEffect(() => {
    if (defaultTab === 'admin' && isAdmin) setActiveTab('admin');
    if (defaultTab === 'user') setActiveTab('user');
  }, [defaultTab, isAdmin]);

  const saveUserMutation = useMutation({
    mutationFn: () =>
      apiClient.patch('/settings/me', {
        fullName,
        phone,
        profileImage,
        themePreference,
        notificationPreferences: notifPrefs,
      }),
    onSuccess: async () => {
      applyThemePreference(themePreference);
      await refreshUser();
      queryClient.invalidateQueries({ queryKey: ['settings', 'me'] });
      setNotice({ type: 'success', text: 'Your profile and preferences have been saved.' });
    },
    onError: (err) => {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to save user settings.',
      });
    },
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/settings/change-password', {
        currentPassword,
        newPassword,
        confirmPassword,
      }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice({ type: 'success', text: 'Password updated successfully.' });
    },
    onError: (err) => {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to change password.',
      });
    },
  });

  const saveAdminMutation = useMutation({
    mutationFn: () => apiClient.patch('/settings/admin', adminForm),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings', 'admin'] });
      setNotice({ type: 'success', text: 'Company workspace defaults saved.' });
    },
    onError: (err) => {
      setNotice({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to save company settings.',
      });
    },
  });

  const handleUserSubmit = (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    saveUserMutation.mutate();
  };

  const handlePasswordSubmit = (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    passwordMutation.mutate();
  };

  const handleAdminSubmit = (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    saveAdminMutation.mutate();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="Manage your profile, theme, notifications, security password, and company workspace defaults."
      />

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      {isAdmin && (
        <div className="flex gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('user')}
            className={`inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-xs font-medium ${
              activeTab === 'user'
                ? 'bg-blue-600 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <UserIcon className="h-3.5 w-3.5" />
            Personal Preferences
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('admin')}
            className={`inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-xs font-medium ${
              activeTab === 'admin'
                ? 'bg-blue-600 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Admin Workspace Config
          </button>
        </div>
      )}

      {activeTab === 'user' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <form onSubmit={handleUserSubmit} className="saas-card p-5 space-y-5 lg:col-span-2">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <UserIcon className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900">Profile & Preferences</h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Full Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="saas-input text-xs"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="saas-input text-xs"
                  placeholder="+1-555-0100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Profile Photo URL
                </label>
                <input
                  type="url"
                  value={profileImage}
                  onChange={(e) => setProfileImage(e.target.value)}
                  className="saas-input text-xs"
                  placeholder="https://..."
                />
              </div>
            </div>

            {/* Theme Preference */}
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-800">Appearance Theme</p>
              <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/60 p-3 text-xs font-medium text-blue-700">
                <Sun className="h-4 w-4 shrink-0" />
                <span>Pure White &amp; Slate SaaS Light Theme (Company Standard)</span>
              </div>
            </div>

            {/* Notification Preferences */}
            <div className="space-y-2.5 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-1.5">
                <Bell className="h-3.5 w-3.5 text-slate-500" />
                <p className="text-xs font-semibold text-slate-800">Notification Preferences</p>
              </div>
              {(
                [
                  ['inApp', 'Enable real-time in-app notifications'],
                  ['taskAlerts', 'Task assignments, status updates & overdue alerts'],
                  ['dwrAlerts', 'Daily Work Report submissions & manager reviews'],
                  ['announcementAlerts', 'Company-wide & team announcements'],
                  ['discussionAlerts', 'Project discussions & @mention alerts'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifPrefs[key]}
                    onChange={(e) => setNotifPrefs((p) => ({ ...p, [key]: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saveUserMutation.isPending}
                className="saas-btn-primary text-xs"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saveUserMutation.isPending ? 'Saving...' : 'Save Preferences'}</span>
              </button>
            </div>
          </form>

          {/* Change Password */}
          <form onSubmit={handlePasswordSubmit} className="saas-card p-5 space-y-4 h-fit">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Lock className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-semibold text-slate-900">Change Password</h2>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Current Password
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="saas-input text-xs"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">New Password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="saas-input text-xs"
                placeholder="Min 8 chars, upper, lower, number, symbol"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Confirm New Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="saas-input text-xs"
                required
              />
            </div>
            <button
              type="submit"
              disabled={passwordMutation.isPending}
              className="saas-btn-secondary w-full text-xs"
            >
              {passwordMutation.isPending ? 'Updating Password...' : 'Update Password'}
            </button>
          </form>
        </div>
      ) : (
        <form onSubmit={handleAdminSubmit} className="saas-card p-5 space-y-6">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Shield className="h-4 w-4 text-blue-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Company & Security Configuration
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Company Name</label>
              <input
                type="text"
                value={adminForm.companyName}
                onChange={(e) => setAdminForm((f) => ({ ...f, companyName: e.target.value }))}
                className="saas-input text-xs"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Company Logo URL
              </label>
              <input
                type="text"
                value={adminForm.companyLogo}
                onChange={(e) => setAdminForm((f) => ({ ...f, companyLogo: e.target.value }))}
                className="saas-input text-xs"
                placeholder="https://..."
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Default Project Visibility
              </label>
              <select
                value={adminForm.projectDefaults.defaultVisibility}
                onChange={(e) =>
                  setAdminForm((f) => ({
                    ...f,
                    projectDefaults: {
                      ...f.projectDefaults,
                      defaultVisibility: e.target.value as AdminSettingsPayload['projectDefaults']['defaultVisibility'],
                    },
                  }))
                }
                className="saas-input text-xs"
              >
                <option value="Private">Private</option>
                <option value="Team">Team</option>
                <option value="Restricted">Restricted</option>
                <option value="Company-wide">Company-wide</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Default Project Priority
              </label>
              <select
                value={adminForm.projectDefaults.defaultPriority}
                onChange={(e) =>
                  setAdminForm((f) => ({
                    ...f,
                    projectDefaults: {
                      ...f.projectDefaults,
                      defaultPriority: e.target.value as AdminSettingsPayload['projectDefaults']['defaultPriority'],
                    },
                  }))
                }
                className="saas-input text-xs"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Default Task Priority
              </label>
              <select
                value={adminForm.taskDefaults.defaultPriority}
                onChange={(e) =>
                  setAdminForm((f) => ({
                    ...f,
                    taskDefaults: {
                      ...f.taskDefaults,
                      defaultPriority: e.target.value as AdminSettingsPayload['taskDefaults']['defaultPriority'],
                    },
                  }))
                }
                className="saas-input text-xs"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Due Soon Alert Window (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={168}
                value={adminForm.notificationDefaults.dueSoonHoursWindow}
                onChange={(e) =>
                  setAdminForm((f) => ({
                    ...f,
                    notificationDefaults: {
                      ...f.notificationDefaults,
                      dueSoonHoursWindow: Number(e.target.value) || 24,
                    },
                  }))
                }
                className="saas-input text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Session Access Lifetime (Minutes)
              </label>
              <input
                type="number"
                min={5}
                max={120}
                value={adminForm.securityConfig.sessionAccessMinutes}
                onChange={(e) =>
                  setAdminForm((f) => ({
                    ...f,
                    securityConfig: {
                      ...f.securityConfig,
                      sessionAccessMinutes: Number(e.target.value) || 15,
                    },
                  }))
                }
                className="saas-input text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Max File Upload Limit (MB)
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={adminForm.securityConfig.maxUploadMb}
                onChange={(e) =>
                  setAdminForm((f) => ({
                    ...f,
                    securityConfig: {
                      ...f.securityConfig,
                      maxUploadMb: Number(e.target.value) || 10,
                    },
                  }))
                }
                className="saas-input text-xs"
              />
            </div>
          </div>

          <div className="space-y-2.5 border-t border-slate-100 pt-4">
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={adminForm.taskDefaults.requireReviewForCompletion}
                onChange={(e) =>
                  setAdminForm((f) => ({
                    ...f,
                    taskDefaults: { ...f.taskDefaults, requireReviewForCompletion: e.target.checked },
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>Require reviewer sign-off before completing tasks</span>
            </label>
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={adminForm.notificationDefaults.realtimeSocketEnabled}
                onChange={(e) =>
                  setAdminForm((f) => ({
                    ...f,
                    notificationDefaults: {
                      ...f.notificationDefaults,
                      realtimeSocketEnabled: e.target.checked,
                    },
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>Enable real-time Socket.IO workspace notifications</span>
            </label>
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={adminForm.securityConfig.enforceStrictOriginCheck}
                onChange={(e) =>
                  setAdminForm((f) => ({
                    ...f,
                    securityConfig: {
                      ...f.securityConfig,
                      enforceStrictOriginCheck: e.target.checked,
                    },
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>Enforce strict CSRF Origin verification on mutating API calls</span>
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saveAdminMutation.isPending}
              className="saas-btn-primary text-xs"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saveAdminMutation.isPending ? 'Saving...' : 'Save Workspace Config'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
