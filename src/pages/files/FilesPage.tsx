import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Download,
  Eye,
  File as FileIcon,
  FileImage,
  FileText,
  FolderOpen,
  Trash2,
  Upload,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Modal } from '@/components/common/Modal';
import { ModuleTabs, PROJECTS_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { useAuth } from '@/context/AuthContext';
import { apiClient, ApiError } from '@/services/apiClient';
import type { ProjectApi } from '@/types/projectApi';
import type { TaskApi } from '@/types/productivity';
import { formatDateShort } from '@/utils/formatters';

interface CentralFileItem {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  project: { id: string; name: string; projectCode: string } | null;
  task: { id: string; taskKey: string; title: string } | null;
  uploadedBy: { id: string; fullName: string; employeeId: string } | null;
  createdAt: string;
}

interface FilesResponse {
  items: CentralFileItem[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isPreviewable(mime: string): boolean {
  return mime.startsWith('image/') || mime === 'application/pdf' || mime.startsWith('text/');
}

export function FilesPage() {
  const { user, hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState('');
  const [fileType, setFileType] = useState('');
  const [page, setPage] = useState(1);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadProjectId, setUploadProjectId] = useState('');
  const [uploadTaskId, setUploadTaskId] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [previewFile, setPreviewFile] = useState<CentralFileItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CentralFileItem | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const params = new URLSearchParams();
  if (search.trim()) params.set('search', search.trim());
  if (projectId) params.set('projectId', projectId);
  if (fileType) params.set('fileType', fileType);
  params.set('page', String(page));
  params.set('limit', '15');

  const { data, isLoading } = useQuery<FilesResponse>({
    queryKey: ['central-files', search, projectId, fileType, page],
    queryFn: () => apiClient.get<FilesResponse>(`/attachments?${params.toString()}`),
  });

  const { data: projectsData } = useQuery<{ items: ProjectApi[] }>({
    queryKey: ['projects', 'files-filter'],
    queryFn: () => apiClient.get<{ items: ProjectApi[] }>('/projects?limit=50'),
  });

  const activeUploadProject = uploadProjectId || projectsData?.items[0]?.id || '';
  const { data: projectTasksData } = useQuery<{ items: TaskApi[] }>({
    queryKey: ['tasks', 'files-picker', activeUploadProject],
    queryFn: () => apiClient.get<{ items: TaskApi[] }>(`/tasks?projectId=${activeUploadProject}&limit=50`),
    enabled: uploadOpen && Boolean(activeUploadProject),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/attachments/${id}`),
    onSuccess: () => {
      setDeleteTarget(null);
      setFeedbackError(null);
      queryClient.invalidateQueries({ queryKey: ['central-files'] });
    },
    onError: (err) => {
      setDeleteTarget(null);
      setFeedbackError(err instanceof ApiError ? err.message : 'Unable to delete file.');
    },
  });

  const handleUploadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setUploadError('Please choose a file to upload.');
      return;
    }
    if (!activeUploadProject) {
      setUploadError('Please select a project.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('projectId', activeUploadProject);
      if (uploadTaskId) fd.append('taskId', uploadTaskId);

      const res = await fetch('/api/attachments', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const json = (await res.json()) as { success: boolean; message?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.message ?? 'Upload failed.');
      }

      setUploadOpen(false);
      setSelectedFile(null);
      setUploadTaskId('');
      queryClient.invalidateQueries({ queryKey: ['central-files'] });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const items = data?.items ?? [];
  const pagination = data?.pagination;
  const projects = projectsData?.items ?? [];

  const renderIcon = (mime: string) => {
    if (mime.startsWith('image/')) return <FileImage className="h-4 w-4 text-blue-600" />;
    if (mime === 'application/pdf' || mime.includes('text') || mime.includes('word')) {
      return <FileText className="h-4 w-4 text-indigo-600" />;
    }
    return <FileIcon className="h-4 w-4 text-slate-500" />;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Files & Documents"
        description="Permission-verified project documents, deliverables, and task attachments."
        actions={
          <button
            type="button"
            onClick={() => {
              setUploadError(null);
              setUploadOpen(true);
            }}
            className="saas-btn-primary text-xs"
          >
            <Upload className="h-4 w-4" />
            <span>Upload File</span>
          </button>
        }
      />

      <ModuleTabs tabs={PROJECTS_MODULE_TABS} />

      {feedbackError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {feedbackError}
        </div>
      )}

      {/* Filters */}
      <div className="saas-card p-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search file name..."
        />
        <select
          value={projectId}
          onChange={(e) => {
            setProjectId(e.target.value);
            setPage(1);
          }}
          className="saas-input text-xs"
          aria-label="Filter by project"
        >
          <option value="">All Authorized Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.projectCode} — {p.name}
            </option>
          ))}
        </select>
        <select
          value={fileType}
          onChange={(e) => {
            setFileType(e.target.value);
            setPage(1);
          }}
          className="saas-input text-xs"
          aria-label="Filter by file type"
        >
          <option value="">All File Types</option>
          <option value="image">Images</option>
          <option value="pdf">PDF Documents</option>
          <option value="document">Docs, CSV & Text</option>
        </select>
      </div>

      {/* Table */}
      <div className="saas-card overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-xs text-slate-500">Loading documents...</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <FolderOpen className="mx-auto h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-800">No Files Found</p>
            <p className="text-xs text-slate-500">
              Upload documents to an authorized project or adjust your search filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">File</th>
                  <th className="py-3 px-4">Project</th>
                  <th className="py-3 px-4">Related Task</th>
                  <th className="py-3 px-4">Uploaded By</th>
                  <th className="py-3 px-4">Size</th>
                  <th className="py-3 px-4">Uploaded</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {items.map((item) => {
                  const canDelete =
                    hasPermission('projects:manage') ||
                    item.uploadedBy?.id === user?.id;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                            {renderIcon(item.mimeType)}
                          </div>
                          <div>
                            <p className="font-medium text-slate-900 break-all">{item.fileName}</p>
                            <p className="text-[11px] text-slate-400">{item.mimeType}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {item.project ? (
                          <Link
                            to={`/projects/${item.project.id}`}
                            className="font-medium text-blue-600 hover:underline"
                          >
                            {item.project.projectCode}
                          </Link>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {item.task ? (
                          <Link
                            to={`/tasks/${item.task.id}`}
                            className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                          >
                            {item.task.taskKey}
                          </Link>
                        ) : (
                          <Badge
                            label="Project File"
                            className="bg-slate-100 text-slate-500 border-slate-200"
                          />
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {item.uploadedBy ? item.uploadedBy.fullName : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {formatFileSize(item.fileSize)}
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        {formatDateShort(item.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          {isPreviewable(item.mimeType) && (
                            <button
                              type="button"
                              onClick={() => setPreviewFile(item)}
                              title="Preview"
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          )}
                          <a
                            href={`/api/attachments/${item.id}`}
                            download={item.fileName}
                            title="Download"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-600"
                          >
                            <Download className="h-4 w-4" />
                          </a>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              title="Delete"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} files)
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

      {/* Upload Modal */}
      <Modal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Project File"
        subtitle="Max 10 MB. Allowed: Images, PDF, Office Docs, CSV, JSON, Markdown, Text, ZIP."
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          {uploadError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {uploadError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Project *</label>
            <select
              value={activeUploadProject}
              onChange={(e) => {
                setUploadProjectId(e.target.value);
                setUploadTaskId('');
              }}
              className="saas-input text-xs"
              required
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.projectCode} — {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Related Task (Optional)
            </label>
            <select
              value={uploadTaskId}
              onChange={(e) => setUploadTaskId(e.target.value)}
              className="saas-input text-xs"
            >
              <option value="">General Project Document</option>
              {(projectTasksData?.items ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.taskKey} — {t.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Select File *</label>
            <input
              type="file"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="saas-input text-xs file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-1 file:text-xs file:font-medium file:text-blue-700"
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUploadOpen(false)}
              className="saas-btn-secondary text-xs"
            >
              Cancel
            </button>
            <button type="submit" disabled={uploading} className="saas-btn-primary text-xs">
              {uploading ? 'Uploading...' : 'Upload File'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal
        isOpen={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        title={previewFile?.fileName ?? 'Preview'}
        maxWidthClass="max-w-3xl"
      >
        {previewFile && (
          <div className="space-y-3">
            {previewFile.mimeType.startsWith('image/') ? (
              <img
                src={`/api/attachments/${previewFile.id}?preview=true`}
                alt={previewFile.fileName}
                className="max-h-[70vh] w-full rounded-lg border border-slate-200 object-contain bg-slate-50"
              />
            ) : (
              <iframe
                src={`/api/attachments/${previewFile.id}?preview=true`}
                title={previewFile.fileName}
                className="h-[70vh] w-full rounded-lg border border-slate-200 bg-white"
              />
            )}
            <div className="flex justify-end">
              <a
                href={`/api/attachments/${previewFile.id}`}
                download={previewFile.fileName}
                className="saas-btn-primary text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Original</span>
              </a>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete File"
        subtitle={`Are you sure you want to permanently remove "${deleteTarget?.fileName}"?`}
      >
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="saas-btn-secondary text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleteMutation.isPending}
            onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {deleteMutation.isPending ? 'Deleting...' : 'Delete Permanently'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
