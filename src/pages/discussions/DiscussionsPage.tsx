import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Check,
  Edit3,
  Megaphone,
  MessageSquare,
  Plus,
  Reply,
  Send,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type { DepartmentSummary, EmployeeUser, TeamSummary } from '@/types/auth';
import type { ProjectApi, ProjectMemberApi } from '@/types/projectApi';

interface DiscussionItemApi {
  id: string;
  project: { id: string; name: string; projectCode: string } | null;
  title: string;
  message: string;
  parentDiscussionId: string | null;
  author: { id: string; fullName: string; employeeId: string; designation: string } | null;
  mentions: { id: string; fullName: string; employeeId: string }[];
  createdAt: string;
}

interface AnnouncementItemApi {
  id: string;
  title: string;
  description: string;
  targetAudienceType: 'COMPANY' | 'DEPARTMENTS' | 'TEAMS' | 'USERS';
  targetDepartmentIds: string[];
  targetTeamIds: string[];
  targetUserIds: string[];
  publishedDate: string | null;
  expiryDate: string | null;
  status: 'Draft' | 'Published' | 'Archived';
  isRead: boolean;
  readCount: number;
  createdBy: { id: string; fullName: string; employeeId: string } | null;
  createdAt: string;
}

export function DiscussionsPage() {
  const { user, hasRole } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = hasRole('ADMIN');

  const [tab, setTab] = useState<'discussions' | 'announcements'>('discussions');
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [replyTo, setReplyTo] = useState<DiscussionItemApi | null>(null);
  const [mentionIds, setMentionIds] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  // Announcement Modal
  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [editingAnn, setEditingAnn] = useState<AnnouncementItemApi | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annDesc, setAnnDesc] = useState('');
  const [annAudience, setAnnAudience] = useState<'COMPANY' | 'DEPARTMENTS' | 'TEAMS' | 'USERS'>(
    'COMPANY'
  );
  const [annDepts, setAnnDepts] = useState<string[]>([]);
  const [annTeams, setAnnTeams] = useState<string[]>([]);
  const [annUsers, setAnnUsers] = useState<string[]>([]);
  const [annExpiry, setAnnExpiry] = useState('');
  const [annError, setAnnError] = useState<string | null>(null);

  const { data: projectsData } = useQuery<{ items: ProjectApi[] }>({
    queryKey: ['projects', 'discussions'],
    queryFn: () => apiClient.get<{ items: ProjectApi[] }>('/projects?limit=50'),
  });

  const projects = projectsData?.items ?? [];

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0].id);
    }
  }, [selectedProjectId, projects]);

  const { data: membersData } = useQuery<{ items: ProjectMemberApi[] }>({
    queryKey: ['project-members', selectedProjectId],
    queryFn: () =>
      apiClient.get<{ items: ProjectMemberApi[] }>(`/projects/${selectedProjectId}/members`),
    enabled: Boolean(selectedProjectId),
  });

  const discParams = new URLSearchParams({
    ...(selectedProjectId ? { projectId: selectedProjectId } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
  });

  const { data: discussionsData, isLoading: loadingDisc } = useQuery<{
    items: DiscussionItemApi[];
  }>({
    queryKey: ['discussions', { selectedProjectId, search }],
    queryFn: () =>
      apiClient.get<{ items: DiscussionItemApi[] }>(
        `/communication/discussions?${discParams.toString()}`
      ),
  });

  const { data: announcementsData, isLoading: loadingAnn } = useQuery<{
    items: AnnouncementItemApi[];
  }>({
    queryKey: ['announcements'],
    queryFn: () =>
      apiClient.get<{ items: AnnouncementItemApi[] }>('/communication/announcements'),
  });

  const { data: deptsData } = useQuery<{ items: DepartmentSummary[] }>({
    queryKey: ['departments', 'ann'],
    queryFn: () => apiClient.get<{ items: DepartmentSummary[] }>('/departments'),
    enabled: isAdmin,
  });
  const { data: teamsData } = useQuery<{ items: TeamSummary[] }>({
    queryKey: ['teams', 'ann'],
    queryFn: () => apiClient.get<{ items: TeamSummary[] }>('/teams'),
    enabled: isAdmin,
  });
  const { data: usersData } = useQuery<{ items: EmployeeUser[] }>({
    queryKey: ['employees', 'ann'],
    queryFn: () => apiClient.get<{ items: EmployeeUser[] }>('/users?limit=50'),
    enabled: isAdmin,
  });

  const postDiscMutation = useMutation({
    mutationFn: () =>
      apiClient.post('/communication/discussions', {
        projectId: selectedProjectId,
        title: replyTo ? '' : title,
        message,
        parentDiscussionId: replyTo?.id ?? null,
        mentions: mentionIds,
      }),
    onSuccess: () => {
      setTitle('');
      setMessage('');
      setReplyTo(null);
      setMentionIds([]);
      queryClient.invalidateQueries({ queryKey: ['discussions'] });
    },
  });

  const editDiscMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient.patch(`/communication/discussions/${id}`, { message: editingText }),
    onSuccess: () => {
      setEditingId(null);
      setEditingText('');
      queryClient.invalidateQueries({ queryKey: ['discussions'] });
    },
  });

  const deleteDiscMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/communication/discussions/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['discussions'] }),
  });

  const saveAnnMutation = useMutation({
    mutationFn: (publishImmediately: boolean) => {
      const payload = {
        title: annTitle,
        description: annDesc,
        targetAudienceType: annAudience,
        targetDepartmentIds: annAudience === 'DEPARTMENTS' ? annDepts : [],
        targetTeamIds: annAudience === 'TEAMS' ? annTeams : [],
        targetUserIds: annAudience === 'USERS' ? annUsers : [],
        expiryDate: annExpiry || null,
        ...(editingAnn ? {} : { publishImmediately }),
      };
      return editingAnn
        ? apiClient.patch(`/communication/announcements/${editingAnn.id}`, payload)
        : apiClient.post('/communication/announcements', payload);
    },
    onSuccess: () => {
      setAnnModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ['announcements'] });
    },
    onError: (err) => {
      setAnnError(err instanceof ApiError ? err.message : 'Unable to save announcement.');
    },
  });

  const publishAnnMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/communication/announcements/${id}/publish`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['announcements'] }),
  });

  const archiveAnnMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/communication/announcements/${id}/archive`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['announcements'] }),
  });

  const markAnnReadMutation = useMutation({
    mutationFn: (id: string) => apiClient.post(`/communication/announcements/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['announcements'] }),
  });

  const allDiscussions = discussionsData?.items ?? [];
  const rootThreads = allDiscussions.filter((d) => !d.parentDiscussionId);
  const repliesByParent = new Map<string, DiscussionItemApi[]>();
  for (const d of allDiscussions) {
    if (d.parentDiscussionId) {
      const list = repliesByParent.get(d.parentDiscussionId) ?? [];
      list.push(d);
      repliesByParent.set(d.parentDiscussionId, list);
    }
  }

  const announcements = announcementsData?.items ?? [];
  const unreadAnnCount = announcements.filter((a) => !a.isRead && a.status === 'Published').length;

  const openNewAnn = () => {
    setEditingAnn(null);
    setAnnTitle('');
    setAnnDesc('');
    setAnnAudience('COMPANY');
    setAnnDepts([]);
    setAnnTeams([]);
    setAnnUsers([]);
    setAnnExpiry('');
    setAnnError(null);
    setAnnModalOpen(true);
  };

  const openEditAnn = (a: AnnouncementItemApi) => {
    setEditingAnn(a);
    setAnnTitle(a.title);
    setAnnDesc(a.description);
    setAnnAudience(a.targetAudienceType);
    setAnnDepts(a.targetDepartmentIds);
    setAnnTeams(a.targetTeamIds);
    setAnnUsers(a.targetUserIds);
    setAnnExpiry(a.expiryDate ? a.expiryDate.slice(0, 10) : '');
    setAnnError(null);
    setAnnModalOpen(true);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Discussions & Announcements"
        description="Collaborate in project discussion channels and review company-wide announcements."
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-[10px] border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setTab('discussions')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 ${
                  tab === 'discussions' ? 'bg-blue-50 text-blue-600' : 'text-slate-600'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Project Discussions
              </button>
              <button
                type="button"
                onClick={() => setTab('announcements')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 ${
                  tab === 'announcements' ? 'bg-blue-50 text-blue-600' : 'text-slate-600'
                }`}
              >
                <Megaphone className="h-3.5 w-3.5" />
                Announcements
                {unreadAnnCount > 0 && (
                  <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] text-white">
                    {unreadAnnCount}
                  </span>
                )}
              </button>
            </div>

            {isAdmin && tab === 'announcements' && (
              <button type="button" onClick={openNewAnn} className="saas-btn-primary text-xs">
                <Plus className="h-3.5 w-3.5" />
                New Announcement
              </button>
            )}
          </div>
        }
      />

      {tab === 'discussions' ? (
        <div className="space-y-4">
          <div className="saas-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <select
              aria-label="Select project channel"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="saas-input py-1.5 text-xs sm:w-72"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.projectCode} — {p.name}
                </option>
              ))}
            </select>
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search discussions..."
              className="sm:w-72"
            />
          </div>

          {/* Post Composer */}
          {selectedProjectId && (
            <div className="saas-card p-4 space-y-3">
              {replyTo && (
                <div className="flex items-center justify-between rounded-lg bg-blue-50 px-3 py-1.5 text-xs text-blue-800">
                  <span>Replying to {replyTo.author?.fullName}: &ldquo;{replyTo.message.slice(0, 60)}&rdquo;</span>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    className="font-semibold hover:underline"
                  >
                    Cancel Reply
                  </button>
                </div>
              )}

              {!replyTo && (
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Discussion topic (optional)..."
                  className="saas-input text-xs"
                />
              )}

              <textarea
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Share updates, architectural decisions, or blockers..."
                className="saas-input resize-none text-xs"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500">Mention:</span>
                  {(membersData?.items ?? []).slice(0, 6).map((m) => (
                    <button
                      key={m.userId}
                      type="button"
                      onClick={() =>
                        setMentionIds((prev) =>
                          prev.includes(m.userId)
                            ? prev.filter((x) => x !== m.userId)
                            : [...prev, m.userId]
                        )
                      }
                      className={`rounded-md border px-2 py-0.5 ${
                        mentionIds.includes(m.userId)
                          ? 'border-blue-300 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-slate-50 text-slate-600'
                      }`}
                    >
                      @{m.fullName.split(' ')[0]}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={!message.trim() || postDiscMutation.isPending}
                  onClick={() => postDiscMutation.mutate()}
                  className="saas-btn-primary text-xs"
                >
                  <Send className="h-3.5 w-3.5" />
                  {replyTo ? 'Post Reply' : 'Post Discussion'}
                </button>
              </div>
            </div>
          )}

          {/* Threads */}
          {loadingDisc ? (
            <div className="saas-card p-10 text-center text-xs text-slate-500">
              Loading discussions...
            </div>
          ) : rootThreads.length === 0 ? (
            <div className="saas-card p-10 text-center text-xs text-slate-500">
              No discussions in this project channel yet.
            </div>
          ) : (
            <div className="space-y-3">
              {rootThreads.map((disc) => {
                const isMine = disc.author?.id === user?.id;
                const replies = repliesByParent.get(disc.id) ?? [];

                return (
                  <div key={disc.id} className="saas-card p-4 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {disc.title && (
                          <h4 className="text-sm font-semibold text-slate-900">{disc.title}</h4>
                        )}
                        <p className="text-[11px] text-slate-500">
                          <strong className="text-slate-700">{disc.author?.fullName}</strong> •{' '}
                          {new Date(disc.createdAt).toLocaleString()}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReplyTo(disc)}
                          className="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 inline-flex items-center gap-1"
                        >
                          <Reply className="h-3 w-3" />
                          Reply
                        </button>
                        {(isMine || isAdmin) && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(disc.id);
                                setEditingText(disc.message);
                              }}
                              className="rounded-lg p-1 text-slate-400 hover:text-blue-600"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteDiscMutation.mutate(disc.id)}
                              className="rounded-lg p-1 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {editingId === disc.id ? (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          className="saas-input flex-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => editDiscMutation.mutate(disc.id)}
                          className="saas-btn-primary text-xs"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {disc.message}
                      </p>
                    )}

                    {replies.length > 0 && (
                      <div className="ml-4 border-l-2 border-slate-200 pl-4 space-y-2.5 pt-1">
                        {replies.map((rep) => (
                          <div key={rep.id} className="space-y-0.5">
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span>
                                <strong className="text-slate-800">{rep.author?.fullName}</strong> •{' '}
                                {new Date(rep.createdAt).toLocaleString()}
                              </span>
                              {(rep.author?.id === user?.id || isAdmin) && (
                                <button
                                  type="button"
                                  onClick={() => deleteDiscMutation.mutate(rep.id)}
                                  className="text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                            <p className="text-slate-700">{rep.message}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {loadingAnn ? (
            <div className="saas-card p-10 text-center text-xs text-slate-500">
              Loading announcements...
            </div>
          ) : announcements.length === 0 ? (
            <div className="saas-card p-12 text-center text-xs text-slate-500">
              <Megaphone className="mx-auto mb-2 h-7 w-7 text-slate-300" />
              No active announcements for you right now.
            </div>
          ) : (
            announcements.map((ann) => (
              <div
                key={ann.id}
                className={`saas-card p-5 space-y-2.5 text-xs ${
                  !ann.isRead && ann.status === 'Published' ? 'border-blue-300 bg-blue-50/20' : ''
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{ann.title}</h3>
                      <Badge
                        label={ann.status}
                        className={
                          ann.status === 'Published'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : ann.status === 'Draft'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }
                      />
                      <Badge
                        label={ann.targetAudienceType}
                        className="bg-slate-100 text-slate-700 border-slate-200"
                      />
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      By {ann.createdBy?.fullName ?? 'Admin'} •{' '}
                      {ann.publishedDate
                        ? `Published ${new Date(ann.publishedDate).toLocaleDateString()}`
                        : 'Not published'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {ann.status === 'Published' && !ann.isRead && (
                      <button
                        type="button"
                        onClick={() => markAnnReadMutation.mutate(ann.id)}
                        className="saas-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        <Check className="h-3 w-3 text-emerald-600" />
                        Mark as Read
                      </button>
                    )}

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditAnn(ann)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {ann.status === 'Draft' && (
                          <button
                            type="button"
                            onClick={() => publishAnnMutation.mutate(ann.id)}
                            className="saas-btn-primary px-2.5 py-1 text-[11px]"
                          >
                            Publish
                          </button>
                        )}
                        {ann.status !== 'Archived' && (
                          <button
                            type="button"
                            onClick={() => archiveAnnMutation.mutate(ann.id)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                            title="Archive"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {ann.description}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Admin Create/Edit Announcement Modal */}
      <Modal
        isOpen={annModalOpen}
        onClose={() => setAnnModalOpen(false)}
        title={editingAnn ? 'Edit Announcement' : 'Create Company Announcement'}
        subtitle="Target the entire company or specific departments, teams, or employees."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-3 text-xs">
          {annError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
              {annError}
            </div>
          )}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Title *</label>
            <input
              type="text"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              className="saas-input"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Description *</label>
            <textarea
              rows={3}
              value={annDesc}
              onChange={(e) => setAnnDesc(e.target.value)}
              className="saas-input resize-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Target Audience</label>
              <select
                value={annAudience}
                onChange={(e) =>
                  setAnnAudience(e.target.value as 'COMPANY' | 'DEPARTMENTS' | 'TEAMS' | 'USERS')
                }
                className="saas-input"
              >
                <option value="COMPANY">Entire Company</option>
                <option value="DEPARTMENTS">Selected Departments</option>
                <option value="TEAMS">Selected Teams</option>
                <option value="USERS">Selected Users</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Expiry Date</label>
              <input
                type="date"
                value={annExpiry}
                onChange={(e) => setAnnExpiry(e.target.value)}
                className="saas-input"
              />
            </div>
          </div>

          {annAudience === 'DEPARTMENTS' && (
            <div className="rounded-xl border border-slate-200 p-2.5 max-h-28 overflow-y-auto space-y-1">
              {(deptsData?.items ?? []).map((d) => (
                <label key={d.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={annDepts.includes(d.id)}
                    onChange={() =>
                      setAnnDepts((p) =>
                        p.includes(d.id) ? p.filter((x) => x !== d.id) : [...p, d.id]
                      )
                    }
                  />
                  <span>{d.name}</span>
                </label>
              ))}
            </div>
          )}

          {annAudience === 'TEAMS' && (
            <div className="rounded-xl border border-slate-200 p-2.5 max-h-28 overflow-y-auto space-y-1">
              {(teamsData?.items ?? []).map((t) => (
                <label key={t.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={annTeams.includes(t.id)}
                    onChange={() =>
                      setAnnTeams((p) =>
                        p.includes(t.id) ? p.filter((x) => x !== t.id) : [...p, t.id]
                      )
                    }
                  />
                  <span>{t.name}</span>
                </label>
              ))}
            </div>
          )}

          {annAudience === 'USERS' && (
            <div className="rounded-xl border border-slate-200 p-2.5 max-h-28 overflow-y-auto space-y-1">
              {(usersData?.items ?? []).map((u) => (
                <label key={u.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={annUsers.includes(u.id)}
                    onChange={() =>
                      setAnnUsers((p) =>
                        p.includes(u.id) ? p.filter((x) => x !== u.id) : [...p, u.id]
                      )
                    }
                  />
                  <span>
                    {u.fullName} ({u.employeeId})
                  </span>
                </label>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setAnnModalOpen(false)}
              className="saas-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saveAnnMutation.isPending}
              onClick={() => saveAnnMutation.mutate(false)}
              className="saas-btn-secondary"
            >
              Save Draft
            </button>
            {!editingAnn && (
              <button
                type="button"
                disabled={saveAnnMutation.isPending}
                onClick={() => saveAnnMutation.mutate(true)}
                className="saas-btn-primary"
              >
                Publish Now
              </button>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
