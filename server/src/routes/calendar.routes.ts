import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { Project } from '../models/Project.js';
import { ProjectTask } from '../models/ProjectTask.js';
import { buildProjectVisibilityFilter } from '../services/projectAccess.js';

const router = Router();

router.use(requireAuth);

export interface CalendarEventItem {
  id: string;
  eventType: 'task_due' | 'task_start' | 'project_deadline' | 'milestone';
  title: string;
  date: string;
  status: string;
  priority: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  taskId?: string;
  taskKey?: string;
  assignee?: { id: string; fullName: string; employeeId: string } | null;
  link: string;
}

router.get('/', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const projectId = String(req.query.projectId ?? '').trim();
    const employeeId = String(req.query.employeeId ?? '').trim();
    const status = String(req.query.status ?? '').trim();

    const visFilter = buildProjectVisibilityFilter(auth, 'all');
    const projClauses: Record<string, unknown>[] = [visFilter, { isArchived: { $ne: true } }];
    if (projectId && mongoose.isValidObjectId(projectId)) {
      projClauses.push({ _id: projectId });
    }

    const projects = await Project.find(
      projClauses.length === 1 ? projClauses[0] : { $and: projClauses }
    )
      .select('name projectCode deadline status priority')
      .lean();

    const projectIds = projects.map((p) => p._id);

    const taskClauses: Record<string, unknown>[] = [
      { projectId: { $in: projectIds }, status: { $ne: 'Cancelled' } },
    ];
    if (employeeId && mongoose.isValidObjectId(employeeId)) {
      taskClauses.push({ assigneeId: employeeId });
    }
    if (status) {
      taskClauses.push({ status });
    }

    const tasks = await ProjectTask.find(
      taskClauses.length === 1 ? taskClauses[0] : { $and: taskClauses }
    )
      .populate('projectId', 'name projectCode')
      .populate('assigneeId', 'fullName employeeId')
      .lean();

    const events: CalendarEventItem[] = [];

    for (const proj of projects) {
      if (!employeeId && (!status || proj.status === status)) {
        events.push({
          id: `proj-deadline-${proj._id.toString()}`,
          eventType: 'project_deadline',
          title: `${proj.projectCode} Deadline: ${proj.name}`,
          date: new Date(proj.deadline).toISOString().slice(0, 10),
          status: proj.status,
          priority: proj.priority,
          projectId: proj._id.toString(),
          projectCode: proj.projectCode,
          projectName: proj.name,
          link: `/projects/${proj._id.toString()}`,
        });
      }
    }

    for (const t of tasks) {
      const proj = t.projectId as unknown as {
        _id: { toString(): string };
        name: string;
        projectCode: string;
      } | null;
      const assignee = t.assigneeId as unknown as {
        _id: { toString(): string };
        fullName: string;
        employeeId: string;
      } | null;
      if (!proj) continue;

      if (t.startDate) {
        events.push({
          id: `task-start-${t._id.toString()}`,
          eventType: 'task_start',
          title: `Start: ${t.taskKey} ${t.title}`,
          date: new Date(t.startDate).toISOString().slice(0, 10),
          status: t.status,
          priority: t.priority,
          projectId: proj._id.toString(),
          projectCode: proj.projectCode,
          projectName: proj.name,
          taskId: t._id.toString(),
          taskKey: t.taskKey,
          assignee: assignee
            ? {
                id: assignee._id.toString(),
                fullName: assignee.fullName,
                employeeId: assignee.employeeId,
              }
            : null,
          link: `/tasks/${t._id.toString()}`,
        });
      }

      if (t.dueDate) {
        events.push({
          id: `task-due-${t._id.toString()}`,
          eventType: t.isMilestone ? 'milestone' : 'task_due',
          title: t.isMilestone
            ? `Milestone: ${t.taskKey} ${t.title}`
            : `Due: ${t.taskKey} ${t.title}`,
          date: new Date(t.dueDate).toISOString().slice(0, 10),
          status: t.status,
          priority: t.priority,
          projectId: proj._id.toString(),
          projectCode: proj.projectCode,
          projectName: proj.name,
          taskId: t._id.toString(),
          taskKey: t.taskKey,
          assignee: assignee
            ? {
                id: assignee._id.toString(),
                fullName: assignee.fullName,
                employeeId: assignee.employeeId,
              }
            : null,
          link: `/tasks/${t._id.toString()}`,
        });
      }
    }

    events.sort((a, b) => a.date.localeCompare(b.date));

    res.json({
      success: true,
      data: { items: events },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
