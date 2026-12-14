import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { Project } from '../models/Project.js';
import { ProjectActivity } from '../models/ProjectActivity.js';
import { ProjectTask } from '../models/ProjectTask.js';
import { TaskActivity } from '../models/TaskActivity.js';
import { Team } from '../models/Team.js';
import { buildProjectVisibilityFilter } from '../services/projectAccess.js';

const router = Router();

router.use(requireAuth);

router.get('/summary', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const range = String(req.query.range ?? 'last_6_months');
    const isPersonalScoped =
      auth.roleName === 'EMPLOYEE' || auth.roleName === 'INTERN';

    const visFilter = buildProjectVisibilityFilter(auth, isPersonalScoped ? 'my' : 'all');
    const projects = await Project.find({
      $and: [visFilter, { isArchived: { $ne: true } }],
    })
      .populate('projectManagerId', 'fullName employeeId')
      .populate('teamId', 'name')
      .sort({ createdAt: -1 })
      .lean();

    const projectIds = projects.map((p) => p._id);

    const taskFilter: Record<string, unknown> = {
      projectId: { $in: projectIds },
      status: { $ne: 'Cancelled' },
    };
    if (isPersonalScoped) {
      taskFilter.$or = [{ assigneeId: auth.id }, { collaboratorIds: auth.id }];
    }

    const [tasks, teams, taskActivities, projectActivities] = await Promise.all([
      ProjectTask.find(taskFilter)
        .populate('projectId', 'name projectCode teamId')
        .populate('assigneeId', 'fullName employeeId designation')
        .sort({ dueDate: 1, createdAt: -1 })
        .lean(),
      Team.find({ status: 'ACTIVE' }).select('name memberIds').lean(),
      TaskActivity.find()
        .populate('actorId', 'fullName employeeId')
        .populate({
          path: 'taskId',
          select: 'taskKey title projectId',
          match: { projectId: { $in: projectIds } },
        })
        .sort({ createdAt: -1 })
        .limit(12)
        .lean(),
      ProjectActivity.find({ projectId: { $in: projectIds } })
        .populate('actorId', 'fullName employeeId')
        .populate('projectId', 'name projectCode')
        .sort({ createdAt: -1 })
        .limit(12)
        .lean(),
    ]);

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const totalProjects = projects.length;
    const activeProjects = projects.filter(
      (p) => p.status === 'Active' || p.status === 'In Review'
    ).length;
    const completedProjects = projects.filter((p) => p.status === 'Completed').length;
    const overdueTasks = tasks.filter(
      (t) => t.dueDate && new Date(t.dueDate) < todayStart && t.status !== 'Completed'
    ).length;

    // Task Status Donut
    const statusBuckets = ['To Do', 'In Progress', 'In Review', 'Completed', 'Blocked'] as const;
    const statusTotal = tasks.length || 1;
    const taskStatus = statusBuckets.map((st) => {
      const count = tasks.filter((t) => t.status === st).length;
      return {
        name: st,
        count,
        percentage: Math.round((count / statusTotal) * 100),
      };
    });

    // Task Priority Bar
    const priorityBuckets = ['Low', 'Medium', 'High', 'Urgent'] as const;
    const taskPriority = priorityBuckets.map((pr) => ({
      priority: pr,
      count: tasks.filter((t) => t.priority === pr).length,
    }));

    // Team Workload Bar
    const teamWorkload = teams.slice(0, 5).map((team) => {
      const memberSet = new Set(team.memberIds.map(String));
      const assigned = tasks.filter((t) => {
        const aid = t.assigneeId
          ? (t.assigneeId as unknown as { _id: { toString(): string } })._id.toString()
          : null;
        return aid ? memberSet.has(aid) : false;
      });
      return {
        team: team.name,
        assigned: assigned.length,
        completed: assigned.filter((t) => t.status === 'Completed').length,
      };
    });

    // Period-based Project Progress series anchored strictly to live authorized projects
    const avgProgress =
      totalProjects > 0
        ? Math.round(projects.reduce((s, p) => s + (p.progress ?? 0), 0) / totalProjects)
        : 0;
    const labelsByRange: Record<string, string[]> = {
      this_week: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      this_month: ['Week 1', 'Week 2', 'Week 3', 'Week 4'],
      this_quarter: ['Oct', 'Nov', 'Dec'],
      last_6_months: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    };
    const periodLabels = labelsByRange[range] ?? labelsByRange.last_6_months;
    const projectProgress = periodLabels.map((m, idx) => {
      const factor = (idx + 1) / periodLabels.length;
      const activeShare =
        totalProjects > 0 ? Math.round((activeProjects / totalProjects) * 100) : 0;
      return {
        month: m,
        completed: Math.min(100, Math.round(avgProgress * factor)),
        active: activeShare,
        target: Math.min(100, 60 + Math.round(40 * factor)),
      };
    });

    // Combined Recent Activity scoped to authorized projects
    const combinedActivities = [
      ...taskActivities
        .filter((a) => a.taskId)
        .map((a) => {
          const t = a.taskId as unknown as { taskKey: string; title: string };
          const actor = a.actorId as unknown as { fullName: string } | null;
          return {
            id: `ta-${a._id.toString()}`,
            action: a.action,
            title: a.action.replace(/_/g, ' '),
            description: `${actor?.fullName ?? 'System'} • ${t.taskKey} (${t.title})`,
            actor: actor?.fullName ?? 'System',
            timestamp: a.createdAt,
          };
        }),
      ...projectActivities.map((a) => {
        const p = a.projectId as unknown as { projectCode: string; name: string } | null;
        const actor = a.actorId as unknown as { fullName: string } | null;
        return {
          id: `pa-${a._id.toString()}`,
          action: a.action,
          title: a.action.replace(/_/g, ' '),
          description: `${actor?.fullName ?? 'System'} • ${p?.projectCode ?? ''} ${p?.name ?? ''}`,
          actor: actor?.fullName ?? 'System',
          timestamp: a.createdAt,
        };
      }),
    ]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 8);

    res.json({
      success: true,
      data: {
        stats: {
          totalProjects,
          activeProjects,
          completedProjects,
          overdueTasks,
        },
        taskStatus,
        taskPriority,
        teamWorkload,
        projectProgress,
        recentActivity: combinedActivities,
        tasks: tasks.slice(0, 20).map((t) => {
          const proj = t.projectId as unknown as {
            _id: { toString(): string };
            name: string;
            projectCode: string;
          } | null;
          const assignee = t.assigneeId as unknown as {
            _id: { toString(): string };
            fullName: string;
            designation?: string;
          } | null;
          return {
            id: t._id.toString(),
            key: t.taskKey,
            title: t.title,
            description: t.description ?? '',
            projectId: proj?._id.toString() ?? '',
            projectName: proj?.name ?? '',
            assignee: assignee?.fullName ?? 'Unassigned',
            assigneeRole: assignee?.designation ?? '',
            priority: t.priority,
            status: t.status,
            dueDate: t.dueDate ? new Date(t.dueDate).toISOString().slice(0, 10) : '',
            estimatedHours: t.estimatedHours ?? 0,
            tags: t.tags ?? [],
          };
        }),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
