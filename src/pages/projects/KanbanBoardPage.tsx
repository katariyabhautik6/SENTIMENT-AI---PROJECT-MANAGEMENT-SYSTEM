import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Kanban, Plus } from 'lucide-react';
import { ModuleTabs, TASKS_MODULE_TABS } from '@/components/common/ModuleTabs';
import { PageHeader } from '@/components/common/PageHeader';
import { DndKanbanBoard } from '@/components/tasks/DndKanbanBoard';
import { apiClient, ApiError } from '@/services/apiClient';
import type { ProjectApi, TaskBoardStatusApi } from '@/types/projectApi';
import type { TaskApi } from '@/types/productivity';

export function KanbanBoardPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedProjectId, setSelectedProjectId] = useState('');

  const { data: projectsData, isLoading: loadingProjects } = useQuery<{ items: ProjectApi[] }>({
    queryKey: ['projects', 'kanban-selector'],
    queryFn: () => apiClient.get<{ items: ProjectApi[] }>('/projects?limit=50'),
  });

  const projects = projectsData?.items ?? [];

  useEffect(() => {
    if (!selectedProjectId && projects.length > 0) {
      setSelectedProjectId(projects[0].id);
    }
  }, [selectedProjectId, projects]);

  const activeProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  const { data: tasksData, isLoading: loadingTasks } = useQuery<{ items: TaskApi[] }>({
    queryKey: ['tasks', 'kanban', selectedProjectId],
    queryFn: () =>
      apiClient.get<{ items: TaskApi[] }>(`/tasks?projectId=${selectedProjectId}&limit=100`),
    enabled: Boolean(selectedProjectId),
  });

  const transitionMutation = useMutation({
    mutationFn: ({
      taskId,
      status,
      reviewReason,
    }: {
      taskId: string;
      status: TaskBoardStatusApi;
      reviewReason?: string;
    }) => apiClient.patch(`/tasks/${taskId}/status`, { status, reviewReason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const handleTransition = async (
    taskId: string,
    targetStatus: TaskBoardStatusApi,
    reviewReason?: string
  ) => {
    try {
      await transitionMutation.mutateAsync({ taskId, status: targetStatus, reviewReason });
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : 'Status transition rejected.');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Kanban Board"
        description="Drag and drop tasks across workflow columns with backend permission & review enforcement."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select project board"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="saas-input py-1.5 text-xs w-64"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.projectCode} — {p.name} ({p.progress}%)
                </option>
              ))}
            </select>
            {activeProject && (
              <>
                <Link
                  to={`/tasks/new?projectId=${activeProject.id}`}
                  className="saas-btn-primary text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Task
                </Link>
                <Link
                  to={`/projects/${activeProject.id}?tab=board`}
                  className="saas-btn-secondary text-xs"
                >
                  Open Project
                </Link>
              </>
            )}
          </div>
        }
      />

      <ModuleTabs tabs={TASKS_MODULE_TABS} />

      {loadingProjects || loadingTasks ? (
        <div className="saas-card p-12 text-center text-sm text-slate-500">
          Loading Kanban board...
        </div>
      ) : projects.length === 0 ? (
        <div className="saas-card p-12 text-center space-y-2">
          <Kanban className="mx-auto h-8 w-8 text-slate-300" />
          <p className="text-sm font-medium text-slate-800">No Authorized Projects</p>
        </div>
      ) : (
        <DndKanbanBoard
          tasks={tasksData?.items ?? []}
          onTransition={handleTransition}
          onSelectTask={(t) => navigate(`/tasks/${t.id}`)}
        />
      )}
    </div>
  );
}
