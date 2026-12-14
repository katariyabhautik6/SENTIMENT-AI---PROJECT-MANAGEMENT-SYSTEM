import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { useDashboard } from '@/hooks/useDashboardState';
import type { ProjectType } from '@/types/project';
import { PROJECT_STATUS_STYLES, PROJECT_TYPE_STYLES } from '@/utils/statusStyles';

const TYPE_FILTERS: ('All' | ProjectType)[] = [
  'All',
  'AI/ML',
  'Web Application',
  'Website Development',
  'Mobile Application',
  'QA & Testing',
  'Custom Software',
];

export function ProjectOverview() {
  const navigate = useNavigate();
  const { projects, projectsLoading, globalSearch } = useDashboard();
  const [typeFilter, setTypeFilter] = useState<'All' | ProjectType>('All');

  const filteredProjects = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return projects.filter((project) => {
      const matchesType = typeFilter === 'All' || project.type === typeFilter;
      const matchesQuery =
        !q ||
        project.name.toLowerCase().includes(q) ||
        project.type.toLowerCase().includes(q) ||
        project.code.toLowerCase().includes(q);
      return matchesType && matchesQuery;
    });
  }, [projects, typeFilter, globalSearch]);

  const visibleProjects = filteredProjects.slice(0, 5);

  return (
    <div className="saas-card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Projects</h3>
          <p className="text-xs text-slate-500">
            Showing {visibleProjects.length} of {filteredProjects.length}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter projects by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'All' | ProjectType)}
            className="rounded-[10px] border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none"
          >
            {TYPE_FILTERS.map((type) => (
              <option key={type} value={type}>
                {type === 'All' ? 'All Types' : type}
              </option>
            ))}
          </select>

          <Link to="/projects" className="saas-btn-secondary px-3 py-1.5 text-xs">
            <span>View All ({filteredProjects.length})</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Mobile Card List (no horizontal overflow) */}
      <div className="divide-y divide-slate-100 sm:hidden">
        {projectsLoading ? (
          <div className="p-6 text-center text-xs text-slate-500">Loading projects...</div>
        ) : visibleProjects.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No projects match the active filter.
          </div>
        ) : (
          visibleProjects.map((project) => (
            <button
              key={project.id}
              type="button"
              onClick={() => navigate(`/projects/${project.id}`)}
              className="w-full p-4 text-left hover:bg-slate-50 transition-colors space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900 leading-snug">
                  <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                    {project.code}
                  </span>
                  {project.name}
                </p>
                <Badge
                  label={project.status}
                  className={
                    PROJECT_STATUS_STYLES[project.status] ??
                    'bg-slate-100 text-slate-700 border-slate-200'
                  }
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <Badge
                  label={project.type}
                  className={
                    PROJECT_TYPE_STYLES[project.type] ??
                    'bg-slate-100 text-slate-700 border-slate-200'
                  }
                />
                <span className="text-xs font-semibold text-slate-700 tabular-nums">
                  {project.progress}%
                </span>
              </div>
            </button>
          ))
        )}
      </div>

      {/* Desktop Compact Table */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="px-5 py-3">Project</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-5 py-3 text-right">Progress</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {projectsLoading ? (
              <tr>
                <td colSpan={4} className="px-5 py-10 text-center text-xs text-slate-500">
                  Loading projects...
                </td>
              </tr>
            ) : visibleProjects.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-10 text-center text-xs text-slate-500">
                  No projects match the active filter.
                </td>
              </tr>
            ) : (
              visibleProjects.map((project) => (
                <tr
                  key={project.id}
                  onClick={() => navigate(`/projects/${project.id}`)}
                  className="group cursor-pointer hover:bg-slate-50/90 transition-colors"
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {project.code}
                      </span>
                      <span className="text-xs font-medium text-slate-900 group-hover:text-blue-600 transition-colors">
                        {project.name}
                      </span>
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    <Badge
                      label={project.type}
                      className={
                        PROJECT_TYPE_STYLES[project.type] ??
                        'bg-slate-100 text-slate-700 border-slate-200'
                      }
                    />
                  </td>

                  <td className="px-4 py-3">
                    <Badge
                      label={project.status}
                      className={
                        PROJECT_STATUS_STYLES[project.status] ??
                        'bg-slate-100 text-slate-700 border-slate-200'
                      }
                    />
                  </td>

                  <td className="px-5 py-3">
                    <div className="flex items-center justify-end gap-2.5">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            project.progress === 100 ? 'bg-emerald-500' : 'bg-blue-600'
                          }`}
                          style={{ width: `${project.progress}%` }}
                        />
                      </div>
                      <span className="w-9 text-right text-xs font-semibold text-slate-700 tabular-nums">
                        {project.progress}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
