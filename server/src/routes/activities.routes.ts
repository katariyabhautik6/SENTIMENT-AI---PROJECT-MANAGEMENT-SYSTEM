import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { AuditLog } from '../models/AuditLog.js';
import { Project } from '../models/Project.js';
import { ProjectActivity } from '../models/ProjectActivity.js';
import { ProjectTask } from '../models/ProjectTask.js';
import { TaskActivity } from '../models/TaskActivity.js';
import { buildProjectVisibilityFilter } from '../services/projectAccess.js';

const router = Router();

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const entityFilter = String(req.query.entityType ?? '').trim();

    const visFilter = buildProjectVisibilityFilter(auth, 'all');
    const projects = await Project.find(visFilter).select('_id name projectCode').lean();
    const projectIds = projects.map((p) => p._id);

    const tasks = await ProjectTask.find({ projectId: { $in: projectIds } })
      .select('_id taskKey title')
      .lean();
    const taskIds = tasks.map((t) => t._id);

    const [projActs, taskActs, auditActs] = await Promise.all([
      ProjectActivity.find({ projectId: { $in: projectIds } })
        .populate('actorId', 'fullName employeeId')
        .populate('projectId', 'name projectCode')
        .sort({ createdAt: -1 })
        .limit(40)
        .lean(),
      TaskActivity.find({ taskId: { $in: taskIds } })
        .populate('actorId', 'fullName employeeId')
        .populate('taskId', 'taskKey title')
        .sort({ createdAt: -1 })
        .limit(40)
        .lean(),
      auth.roleName === 'ADMIN'
        ? AuditLog.find()
            .populate('actorUserId', 'fullName employeeId')
            .sort({ timestamp: -1 })
            .limit(40)
            .lean()
        : Promise.resolve([]),
    ]);

    const feed = [
      ...projActs.map((a) => {
        const actor = a.actorId as unknown as { fullName: string; employeeId: string } | null;
        const proj = a.projectId as unknown as { name: string; projectCode: string } | null;
        return {
          id: `proj-${a._id.toString()}`,
          actor: actor ? `${actor.fullName} (${actor.employeeId})` : 'System',
          action: a.action,
          entityType: a.entityType,
          entityName: proj ? `${proj.projectCode} — ${proj.name}` : 'Project',
          metadata: a.metadata,
          timestamp: a.createdAt,
        };
      }),
      ...taskActs.map((a) => {
        const actor = a.actorId as unknown as { fullName: string; employeeId: string } | null;
        const t = a.taskId as unknown as { taskKey: string; title: string } | null;
        return {
          id: `task-${a._id.toString()}`,
          actor: actor ? `${actor.fullName} (${actor.employeeId})` : 'System',
          action: a.action,
          entityType: 'TASK',
          entityName: t ? `${t.taskKey} — ${t.title}` : 'Task',
          metadata: {
            ...(a.oldValue ? { from: a.oldValue } : {}),
            ...(a.newValue ? { to: a.newValue } : {}),
            ...(a.metadata ?? {}),
          },
          timestamp: a.createdAt,
        };
      }),
      ...auditActs.map((a) => {
        const actor = a.actorUserId as unknown as { fullName: string; employeeId: string } | null;
        return {
          id: `audit-${a._id.toString()}`,
          actor: actor ? `${actor.fullName} (${actor.employeeId})` : 'System',
          action: a.action,
          entityType: a.entityType,
          entityName: a.entityId ?? a.entityType,
          metadata: a.metadata,
          timestamp: a.timestamp,
        };
      }),
    ]
      .filter((item) => !entityFilter || item.entityType === entityFilter)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 60);

    res.json({ success: true, data: { items: feed } });
  } catch (err) {
    next(err);
  }
});

export default router;
