import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Attachment } from '../models/Attachment.js';
import { Project } from '../models/Project.js';
import { ProjectTask, type TaskBoardStatus } from '../models/ProjectTask.js';
import { Subtask } from '../models/Subtask.js';
import { TaskActivity } from '../models/TaskActivity.js';
import { TaskComment } from '../models/TaskComment.js';
import { TimeEntry } from '../models/TimeEntry.js';
import {
  buildProjectVisibilityFilter,
  canManageProject,
  canViewProject,
} from '../services/projectAccess.js';
import { recalculateProjectProgress } from '../services/projectProgress.js';
import {
  createNotification,
  recordTaskActivity,
  resolveReviewerRecipient,
  userHasProjectAccess,
  validateTaskTransition,
} from '../services/taskAccess.js';
import {
  createFullTaskSchema,
  createSubtaskSchema,
  createTaskCommentSchema,
  transitionTaskStatusSchema,
  updateFullTaskSchema,
  updateSubtaskSchema,
} from '../utils/validators.js';

const router = Router();

router.use(requireAuth);

function serializeUserMini(u: unknown) {
  if (!u || typeof u !== 'object') return null;
  const obj = u as {
    _id: { toString(): string };
    fullName: string;
    employeeId: string;
    designation?: string;
    profileImage?: string;
  };
  return {
    id: obj._id.toString(),
    fullName: obj.fullName,
    employeeId: obj.employeeId,
    designation: obj.designation ?? '',
    profileImage: obj.profileImage ?? '',
  };
}

function serializeTask(t: Record<string, unknown>) {
  const project = t.projectId as {
    _id: { toString(): string };
    name: string;
    projectCode: string;
  } | null;

  const checklist = (t.checklist as Array<{
    _id?: { toString(): string };
    title: string;
    completed: boolean;
    completedAt?: Date | null;
  }>) ?? [];

  const checklistCompleted = checklist.filter((c) => c.completed).length;

  return {
    id: (t._id as { toString(): string }).toString(),
    taskId: t.taskKey,
    taskKey: t.taskKey,
    taskType: t.taskType ?? 'Feature',
    title: t.title,
    description: t.description ?? '',
    project: project
      ? { id: project._id.toString(), name: project.name, projectCode: project.projectCode }
      : null,
    assignee: serializeUserMini(t.assigneeId),
    collaborators: ((t.collaboratorIds as unknown[]) ?? []).map(serializeUserMini).filter(Boolean),
    reviewer: serializeUserMini(t.reviewerId),
    reviewFeedback: t.reviewFeedback ?? '',
    priority: t.priority,
    status: t.status,
    startDate: t.startDate ?? null,
    dueDate: t.dueDate ?? null,
    estimatedHours: Number(t.estimatedHours ?? 0),
    actualHours: Number(t.actualHours ?? 0),
    checklist: checklist.map((c) => ({
      id: c._id ? c._id.toString() : undefined,
      title: c.title,
      completed: Boolean(c.completed),
      completedAt: c.completedAt ?? null,
    })),
    checklistProgress: checklist.length
      ? Math.round((checklistCompleted / checklist.length) * 100)
      : 0,
    subtaskCount: Array.isArray(t.subtaskIds) ? t.subtaskIds.length : 0,
    tags: (t.tags as string[]) ?? [],
    isMilestone: Boolean(t.isMilestone),
    createdBy: serializeUserMini(t.createdBy),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

async function generateUniqueTaskKey(projectId: string, projectCode: string): Promise<string> {
  const count = await ProjectTask.countDocuments({ projectId });
  let candidateNum = count + 1;
  let candidate = `${projectCode}-${candidateNum}`;
  while (await ProjectTask.exists({ projectId, taskKey: candidate })) {
    candidateNum += 1;
    candidate = `${projectCode}-${candidateNum}`;
  }
  return candidate;
}

// GET /api/tasks — Authorized global or personal tasks with filters, stats, and pagination
router.get('/', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const scope = req.query.scope === 'my' ? 'my' : 'all';
    const projectId = String(req.query.projectId ?? '').trim();
    const status = String(req.query.status ?? '').trim();
    const priority = String(req.query.priority ?? '').trim();
    const assigneeId = String(req.query.assigneeId ?? '').trim();
    const dueFilter = String(req.query.dueFilter ?? '').trim();
    const search = String(req.query.search ?? '').trim();
    const sortBy = req.query.sortBy === 'dueDate' ? 'dueDate' : 'createdAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));

    // Resolve authorized projects first
    const visFilter = buildProjectVisibilityFilter(auth, 'all');
    const authorizedProjects = await Project.find({
      $and: [visFilter, { isArchived: { $ne: true } }],
    })
      .select('_id')
      .lean();
    const authorizedProjectIds = authorizedProjects.map((p) => p._id);

    const clauses: Record<string, unknown>[] = [{ projectId: { $in: authorizedProjectIds } }];

    if (scope === 'my') {
      clauses.push({
        $or: [{ assigneeId: auth.id }, { collaboratorIds: auth.id }],
      });
    }

    if (projectId && mongoose.isValidObjectId(projectId)) {
      const hasProjAccess = authorizedProjectIds.some((id) => id.toString() === projectId);
      if (!hasProjAccess) {
        res.status(403).json({ success: false, message: 'Forbidden: unauthorized project filter.' });
        return;
      }
      clauses.push({ projectId });
    }

    if (status) clauses.push({ status });
    if (priority) clauses.push({ priority });
    if (assigneeId && mongoose.isValidObjectId(assigneeId)) {
      clauses.push({ assigneeId });
    }

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(startOfToday);
    endOfToday.setDate(endOfToday.getDate() + 1);
    const endOfWeek = new Date(startOfToday);
    endOfWeek.setDate(endOfWeek.getDate() + 7);

    if (dueFilter === 'overdue') {
      clauses.push({
        dueDate: { $lt: startOfToday },
        status: { $nin: ['Completed', 'Cancelled'] },
      });
    } else if (dueFilter === 'today') {
      clauses.push({
        dueDate: { $gte: startOfToday, $lt: endOfToday },
      });
    } else if (dueFilter === 'week') {
      clauses.push({
        dueDate: { $gte: startOfToday, $lte: endOfWeek },
      });
    }

    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      clauses.push({
        $or: [{ title: regex }, { taskKey: regex }, { tags: regex }],
      });
    }

    const filter = clauses.length === 1 ? clauses[0] : { $and: clauses };

    // Summary stats across matching scope (ignoring status/page for KPI cards)
    const scopeFilter =
      scope === 'my'
        ? {
            projectId: { $in: authorizedProjectIds },
            $or: [{ assigneeId: auth.id }, { collaboratorIds: auth.id }],
          }
        : { projectId: { $in: authorizedProjectIds } };

    const [total, tasks, summaryDocs] = await Promise.all([
      ProjectTask.countDocuments(filter),
      ProjectTask.find(filter)
        .populate('projectId', 'name projectCode')
        .populate('assigneeId', 'fullName employeeId designation profileImage')
        .populate('collaboratorIds', 'fullName employeeId designation profileImage')
        .populate('reviewerId', 'fullName employeeId designation profileImage')
        .populate('createdBy', 'fullName employeeId')
        .sort({ [sortBy]: sortOrder, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ProjectTask.find({ ...scopeFilter, status: { $ne: 'Cancelled' } })
        .select('status dueDate')
        .lean(),
    ]);

    const summary = {
      total: summaryDocs.length,
      inProgress: summaryDocs.filter((d) => d.status === 'In Progress').length,
      inReview: summaryDocs.filter((d) => d.status === 'In Review').length,
      completed: summaryDocs.filter((d) => d.status === 'Completed').length,
      overdue: summaryDocs.filter(
        (d) => d.dueDate && new Date(d.dueDate) < startOfToday && d.status !== 'Completed'
      ).length,
    };

    res.json({
      success: true,
      data: {
        items: tasks.map((t) => serializeTask(t as unknown as Record<string, unknown>)),
        summary,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/tasks — Create task with project access & assignee membership checks
router.post('/', validateBody(createFullTaskSchema), async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const body = req.body as {
      title: string;
      description: string;
      projectId: string;
      taskType: 'Feature' | 'Bug' | 'Improvement' | 'Research' | 'QA' | 'Documentation';
      assigneeId: string | null;
      collaboratorIds: string[];
      reviewerId: string | null;
      priority: 'Low' | 'Medium' | 'High' | 'Urgent';
      status: TaskBoardStatus;
      startDate: string | null;
      dueDate: string | null;
      estimatedHours: number;
      checklist: { title: string; completed: boolean }[];
      subtasks: { title: string; assigneeId: string | null }[];
      tags: string[];
      isMilestone: boolean;
    };

    const project = await Project.findById(body.projectId);
    if (!project) {
      res.status(404).json({ success: false, message: 'Selected project not found.' });
      return;
    }

    if (!(await canManageProject(auth, project))) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: you do not have permission to create tasks in this project.',
      });
      return;
    }

    // Validate assignee, collaborators, and reviewer belong to / have access to project
    const usersToVerify = new Set<string>([
      ...(body.assigneeId ? [body.assigneeId] : []),
      ...body.collaboratorIds,
      ...(body.reviewerId ? [body.reviewerId] : []),
    ]);

    for (const uid of usersToVerify) {
      const hasAccess = await userHasProjectAccess(uid, project);
      if (!hasAccess) {
        res.status(400).json({
          success: false,
          message: 'Assigned employee, collaborator, or reviewer does not have access to this project.',
        });
        return;
      }
    }

    const taskKey = await generateUniqueTaskKey(project._id.toString(), project.projectCode);

    const created = await ProjectTask.create({
      projectId: project._id,
      taskKey,
      taskType: body.taskType,
      title: body.title,
      description: body.description,
      assigneeId: body.assigneeId || null,
      collaboratorIds: body.collaboratorIds,
      reviewerId: body.reviewerId || null,
      priority: body.priority,
      status: body.status,
      startDate: body.startDate ? new Date(body.startDate) : null,
      dueDate: body.dueDate ? new Date(body.dueDate) : null,
      estimatedHours: body.estimatedHours ?? 0,
      checklist: body.checklist.map((c) => ({
        title: c.title,
        completed: Boolean(c.completed),
        completedAt: c.completed ? new Date() : null,
      })),
      tags: body.tags,
      isMilestone: body.isMilestone,
      createdBy: auth.id,
    });

    if (body.subtasks.length > 0) {
      const subtaskDocs = await Subtask.insertMany(
        body.subtasks.map((s) => ({
          parentTaskId: created._id,
          projectId: project._id,
          title: s.title,
          assigneeId: s.assigneeId || null,
          status: 'To Do',
          createdBy: auth.id,
        }))
      );
      created.subtaskIds = subtaskDocs.map((s) => s._id as mongoose.Types.ObjectId);
      await created.save();
    }

    await Promise.all([
      recalculateProjectProgress(project._id),
      recordTaskActivity({
        taskId: created._id,
        actorId: auth.id,
        action: 'TASK_CREATED',
        newValue: created.status,
        metadata: { taskKey, title: created.title, priority: created.priority },
      }),
    ]);

    if (created.assigneeId) {
      await createNotification({
        recipientId: created.assigneeId,
        actorId: auth.id,
        type: 'TASK_ASSIGNED',
        title: 'New Task Assigned',
        message: `${auth.fullName} assigned ${taskKey}: "${created.title}" to you.`,
        entityType: 'TASK',
        entityId: created._id.toString(),
        link: `/tasks/${created._id.toString()}`,
      });
    }

    const populated = await ProjectTask.findById(created._id)
      .populate('projectId', 'name projectCode')
      .populate('assigneeId', 'fullName employeeId designation profileImage')
      .populate('collaboratorIds', 'fullName employeeId designation profileImage')
      .populate('reviewerId', 'fullName employeeId designation profileImage')
      .populate('createdBy', 'fullName employeeId')
      .lean();

    res.status(201).json({
      success: true,
      data: { task: serializeTask(populated as unknown as Record<string, unknown>) },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/tasks/:id — Full Task Workspace Detail
router.get('/:id', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const task = await ProjectTask.findById(req.params.id)
      .populate('projectId', 'name projectCode visibility projectManagerId teamLeadId teamId memberIds allowedUserIds allowedTeamIds')
      .populate('assigneeId', 'fullName employeeId designation profileImage')
      .populate('collaboratorIds', 'fullName employeeId designation profileImage')
      .populate('reviewerId', 'fullName employeeId designation profileImage')
      .populate('createdBy', 'fullName employeeId')
      .lean();

    if (!task) {
      res.status(404).json({ success: false, message: 'Task not found.' });
      return;
    }

    const project = await Project.findById(
      (task.projectId as { _id: mongoose.Types.ObjectId })._id
    );
    if (!project || !(await canViewProject(auth, project))) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: you do not have access to this task.',
      });
      return;
    }

    const [subtasks, comments, attachments, timeEntries, activities, canManage] =
      await Promise.all([
        Subtask.find({ parentTaskId: task._id })
          .populate('assigneeId', 'fullName employeeId designation')
          .sort({ createdAt: 1 })
          .lean(),
        TaskComment.find({ taskId: task._id })
          .populate('authorId', 'fullName employeeId designation profileImage')
          .populate('mentions', 'fullName employeeId')
          .sort({ createdAt: 1 })
          .lean(),
        Attachment.find({ taskId: task._id })
          .populate('uploadedBy', 'fullName employeeId')
          .sort({ createdAt: -1 })
          .lean(),
        TimeEntry.find({ taskId: task._id })
          .populate('employeeId', 'fullName employeeId')
          .sort({ startTime: -1 })
          .lean(),
        TaskActivity.find({ taskId: task._id })
          .populate('actorId', 'fullName employeeId')
          .sort({ createdAt: -1 })
          .lean(),
        canManageProject(auth, project),
      ]);

    const isAssignee =
      task.assigneeId &&
      (task.assigneeId as { _id: { toString(): string } })._id.toString() === auth.id;
    const isReviewer =
      task.reviewerId &&
      (task.reviewerId as { _id: { toString(): string } })._id.toString() === auth.id;
    const isTeamLead = auth.roleName === 'TEAM LEAD';

    res.json({
      success: true,
      data: {
        task: serializeTask(task as unknown as Record<string, unknown>),
        subtasks: subtasks.map((s) => ({
          id: s._id.toString(),
          title: s.title,
          description: s.description,
          status: s.status,
          assignee: serializeUserMini(s.assigneeId),
          createdAt: s.createdAt,
        })),
        comments: comments.map((c) => ({
          id: c._id.toString(),
          content: c.content,
          author: serializeUserMini(c.authorId),
          mentions: (c.mentions ?? []).map(serializeUserMini).filter(Boolean),
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
        })),
        attachments: attachments.map((a) => ({
          id: a._id.toString(),
          fileName: a.fileName,
          mimeType: a.mimeType,
          fileSize: a.fileSize,
          uploadedBy: serializeUserMini(a.uploadedBy),
          createdAt: a.createdAt,
        })),
        timeEntries: timeEntries.map((e) => ({
          id: e._id.toString(),
          employee: serializeUserMini(e.employeeId),
          startTime: e.startTime,
          endTime: e.endTime,
          durationSeconds: e.durationSeconds,
          description: e.description,
          entryType: e.entryType,
          status: e.status,
        })),
        activities: activities.map((a) => ({
          id: a._id.toString(),
          action: a.action,
          oldValue: a.oldValue,
          newValue: a.newValue,
          metadata: a.metadata,
          actor: serializeUserMini(a.actorId),
          createdAt: a.createdAt,
        })),
        permissions: {
          canEdit: canManage || isTeamLead || Boolean(isAssignee),
          canReview: canManage || isTeamLead || Boolean(isReviewer),
          canDelete: canManage || isTeamLead,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/tasks/:id — Edit task metadata, assignment, priority, checklist
router.patch('/:id', validateBody(updateFullTaskSchema), async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const task = await ProjectTask.findById(req.params.id);
    if (!task) {
      res.status(404).json({ success: false, message: 'Task not found.' });
      return;
    }

    const project = await Project.findById(task.projectId);
    if (!project || !(await canViewProject(auth, project))) {
      res.status(403).json({ success: false, message: 'Forbidden.' });
      return;
    }

    const isManager = await canManageProject(auth, project);
    const isTeamLead = auth.roleName === 'TEAM LEAD';
    const isAssignee = task.assigneeId?.toString() === auth.id;
    const isCollaborator = task.collaboratorIds.some((c) => c.toString() === auth.id);

    if (!isManager && !isTeamLead && !isAssignee && !isCollaborator) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: you do not have permission to edit this task.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;

    // Validate reassignment membership
    if (typeof body.assigneeId === 'string' && body.assigneeId) {
      if (!(await userHasProjectAccess(body.assigneeId, project))) {
        res.status(400).json({
          success: false,
          message: 'Assignee does not have access to this project.',
        });
        return;
      }
    }

    const prevAssignee = task.assigneeId?.toString() ?? null;
    const prevPriority = task.priority;

    if (typeof body.title === 'string') task.title = body.title;
    if (typeof body.description === 'string') task.description = body.description;
    if (typeof body.taskType === 'string') {
      task.taskType = body.taskType as typeof task.taskType;
    }
    if (body.assigneeId !== undefined) {
      task.assigneeId = body.assigneeId
        ? new mongoose.Types.ObjectId(String(body.assigneeId))
        : null;
    }
    if (Array.isArray(body.collaboratorIds)) {
      for (const cid of body.collaboratorIds as string[]) {
        if (!(await userHasProjectAccess(cid, project))) {
          res.status(400).json({
            success: false,
            message: 'One or more collaborators do not have access to this project.',
          });
          return;
        }
      }
      task.collaboratorIds = (body.collaboratorIds as string[]).map(
        (id) => new mongoose.Types.ObjectId(id)
      );
    }
    if (body.reviewerId !== undefined) {
      task.reviewerId = body.reviewerId
        ? new mongoose.Types.ObjectId(String(body.reviewerId))
        : null;
    }
    if (typeof body.priority === 'string') {
      task.priority = body.priority as typeof task.priority;
    }
    if (body.startDate !== undefined) {
      task.startDate = body.startDate ? new Date(String(body.startDate)) : null;
    }
    if (body.dueDate !== undefined) {
      task.dueDate = body.dueDate ? new Date(String(body.dueDate)) : null;
    }
    if (task.startDate && task.dueDate && task.dueDate < task.startDate) {
      res.status(400).json({
        success: false,
        message: 'Due date cannot be earlier than start date.',
      });
      return;
    }
    if (typeof body.estimatedHours === 'number') task.estimatedHours = body.estimatedHours;
    if (Array.isArray(body.tags)) task.tags = body.tags as string[];
    if (typeof body.isMilestone === 'boolean') task.isMilestone = body.isMilestone;
    if (Array.isArray(body.checklist)) {
      task.checklist = (
        body.checklist as Array<{ _id?: string; title: string; completed: boolean }>
      ).map((item) => ({
        title: item.title,
        completed: Boolean(item.completed),
        completedAt: item.completed ? new Date() : null,
      }));
    }

    await task.save();

    await recordTaskActivity({
      taskId: task._id,
      actorId: auth.id,
      action: 'TASK_UPDATED',
      metadata: {
        ...(prevPriority !== task.priority
          ? { priorityChanged: `${prevPriority} -> ${task.priority}` }
          : {}),
      },
    });

    const nextAssignee = task.assigneeId?.toString() ?? null;
    if (nextAssignee && nextAssignee !== prevAssignee) {
      await recordTaskActivity({
        taskId: task._id,
        actorId: auth.id,
        action: 'TASK_REASSIGNED',
        oldValue: prevAssignee,
        newValue: nextAssignee,
      });
      await createNotification({
        recipientId: nextAssignee,
        actorId: auth.id,
        type: 'TASK_REASSIGNED',
        title: 'Task Reassigned to You',
        message: `${auth.fullName} assigned ${task.taskKey}: "${task.title}" to you.`,
        entityType: 'TASK',
        entityId: task._id.toString(),
        link: `/tasks/${task._id.toString()}`,
      });
    }

    const updated = await ProjectTask.findById(task._id)
      .populate('projectId', 'name projectCode')
      .populate('assigneeId', 'fullName employeeId designation profileImage')
      .populate('collaboratorIds', 'fullName employeeId designation profileImage')
      .populate('reviewerId', 'fullName employeeId designation profileImage')
      .populate('createdBy', 'fullName employeeId')
      .lean();

    res.json({
      success: true,
      data: { task: serializeTask(updated as unknown as Record<string, unknown>) },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/tasks/:id/status — Workflow Transition, Review Approval/Rejection & Progress Recalc
router.patch(
  '/:id/status',
  validateBody(transitionTaskStatusSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const task = await ProjectTask.findById(req.params.id);
      if (!task) {
        res.status(404).json({ success: false, message: 'Task not found.' });
        return;
      }

      const project = await Project.findById(task.projectId);
      if (!project || !(await canViewProject(auth, project))) {
        res.status(403).json({ success: false, message: 'Forbidden.' });
        return;
      }

      const { status: nextStatus, reviewReason, order } = req.body as {
        status: TaskBoardStatus;
        reviewReason?: string;
        order?: number;
      };

      const prevStatus = task.status;
      const check = await validateTaskTransition(
        prevStatus,
        nextStatus,
        auth,
        project,
        task,
        reviewReason
      );

      if (!check.allowed) {
        res.status(check.statusCode ?? 403).json({
          success: false,
          message: check.message ?? 'Status transition not allowed.',
        });
        return;
      }

      task.status = nextStatus;
      if (order !== undefined) task.order = order;
      if (prevStatus === 'In Review' && nextStatus === 'In Progress' && reviewReason) {
        task.reviewFeedback = reviewReason;
      } else if (nextStatus === 'Completed') {
        task.reviewFeedback = '';
      }
      await task.save();

      const progressStats = await recalculateProjectProgress(project._id);

      await recordTaskActivity({
        taskId: task._id,
        actorId: auth.id,
        action:
          prevStatus === 'In Review' && nextStatus === 'Completed'
            ? 'TASK_APPROVED'
            : prevStatus === 'In Review' && nextStatus === 'In Progress'
            ? 'TASK_REJECTED'
            : 'STATUS_CHANGED',
        oldValue: prevStatus,
        newValue: nextStatus,
        metadata: reviewReason ? { reviewReason } : {},
      });

      // Workflow Notifications
      if (nextStatus === 'In Review') {
        const reviewer = await resolveReviewerRecipient(project, task.reviewerId);
        if (reviewer) {
          await createNotification({
            recipientId: reviewer,
            actorId: auth.id,
            type: 'TASK_SUBMITTED_REVIEW',
            title: 'Task Submitted for Review',
            message: `${auth.fullName} submitted ${task.taskKey} ("${task.title}") for review.`,
            entityType: 'TASK',
            entityId: task._id.toString(),
            link: `/tasks/${task._id.toString()}`,
          });
        }
      } else if (prevStatus === 'In Review' && nextStatus === 'Completed' && task.assigneeId) {
        await createNotification({
          recipientId: task.assigneeId,
          actorId: auth.id,
          type: 'TASK_APPROVED',
          title: 'Task Approved',
          message: `${auth.fullName} approved ${task.taskKey} ("${task.title}").`,
          entityType: 'TASK',
          entityId: task._id.toString(),
          link: `/tasks/${task._id.toString()}`,
        });
      } else if (prevStatus === 'In Review' && nextStatus === 'In Progress' && task.assigneeId) {
        await createNotification({
          recipientId: task.assigneeId,
          actorId: auth.id,
          type: 'TASK_REJECTED',
          title: 'Task Returned for Changes',
          message: `${auth.fullName} returned ${task.taskKey}: ${reviewReason ?? ''}`,
          entityType: 'TASK',
          entityId: task._id.toString(),
          link: `/tasks/${task._id.toString()}`,
        });
      }

      res.json({
        success: true,
        data: {
          id: task._id.toString(),
          status: task.status,
          reviewFeedback: task.reviewFeedback,
          projectProgress: progressStats.progress,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/tasks/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const task = await ProjectTask.findById(req.params.id);
    if (!task) {
      res.status(404).json({ success: false, message: 'Task not found.' });
      return;
    }

    const project = await Project.findById(task.projectId);
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }

    if (!(await canManageProject(auth, project))) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: only authorized managers or admins can delete tasks.',
      });
      return;
    }

    await Promise.all([
      Subtask.deleteMany({ parentTaskId: task._id }),
      TaskComment.deleteMany({ taskId: task._id }),
      TaskActivity.deleteMany({ taskId: task._id }),
      ProjectTask.deleteOne({ _id: task._id }),
    ]);

    const progressStats = await recalculateProjectProgress(project._id);

    res.json({
      success: true,
      data: { deleted: true, projectProgress: progressStats.progress },
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// COMMENTS ROUTES
// ==========================================

router.get('/:id/comments', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const task = await ProjectTask.findById(req.params.id).lean();
    if (!task) {
      res.status(404).json({ success: false, message: 'Task not found.' });
      return;
    }
    const project = await Project.findById(task.projectId).lean();
    if (!project || !(await canViewProject(auth, project))) {
      res.status(403).json({ success: false, message: 'Forbidden.' });
      return;
    }

    const comments = await TaskComment.find({ taskId: task._id })
      .populate('authorId', 'fullName employeeId designation profileImage')
      .populate('mentions', 'fullName employeeId')
      .sort({ createdAt: 1 })
      .lean();

    res.json({
      success: true,
      data: {
        items: comments.map((c) => ({
          id: c._id.toString(),
          content: c.content,
          author: serializeUserMini(c.authorId),
          mentions: (c.mentions ?? []).map(serializeUserMini).filter(Boolean),
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/comments',
  validateBody(createTaskCommentSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const task = await ProjectTask.findById(req.params.id);
      if (!task) {
        res.status(404).json({ success: false, message: 'Task not found.' });
        return;
      }
      const project = await Project.findById(task.projectId).lean();
      if (!project || !(await canViewProject(auth, project))) {
        res.status(403).json({ success: false, message: 'Forbidden.' });
        return;
      }

      const { content, mentions } = req.body as { content: string; mentions: string[] };
      const comment = await TaskComment.create({
        taskId: task._id,
        authorId: auth.id,
        content,
        mentions,
      });

      await recordTaskActivity({
        taskId: task._id,
        actorId: auth.id,
        action: 'COMMENT_ADDED',
        metadata: { commentId: comment._id.toString() },
      });

      const mentionedSet = new Set(mentions);
      for (const uid of mentionedSet) {
        await createNotification({
          recipientId: uid,
          actorId: auth.id,
          type: 'MENTIONED_IN_COMMENT',
          title: `Mentioned in ${task.taskKey}`,
          message: `${auth.fullName} mentioned you in a comment on "${task.title}".`,
          entityType: 'TASK',
          entityId: task._id.toString(),
          link: `/tasks/${task._id.toString()}`,
        });
      }
      if (task.assigneeId && !mentionedSet.has(task.assigneeId.toString())) {
        await createNotification({
          recipientId: task.assigneeId,
          actorId: auth.id,
          type: 'NEW_COMMENT',
          title: `New Comment on ${task.taskKey}`,
          message: `${auth.fullName} commented on "${task.title}".`,
          entityType: 'TASK',
          entityId: task._id.toString(),
          link: `/tasks/${task._id.toString()}`,
        });
      }

      const populated = await TaskComment.findById(comment._id)
        .populate('authorId', 'fullName employeeId designation profileImage')
        .populate('mentions', 'fullName employeeId')
        .lean();

      res.status(201).json({
        success: true,
        data: {
          comment: {
            id: comment._id.toString(),
            content: comment.content,
            author: serializeUserMini(populated?.authorId),
            mentions: (populated?.mentions ?? []).map(serializeUserMini).filter(Boolean),
            createdAt: comment.createdAt,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/comments/:commentId',
  validateBody(createTaskCommentSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const comment = await TaskComment.findOne({
        _id: req.params.commentId,
        taskId: req.params.id,
      });
      if (!comment) {
        res.status(404).json({ success: false, message: 'Comment not found.' });
        return;
      }
      if (comment.authorId.toString() !== auth.id && auth.roleName !== 'ADMIN') {
        res.status(403).json({ success: false, message: 'You can only edit your own comments.' });
        return;
      }

      const { content } = req.body as { content: string };
      comment.content = content;
      await comment.save();

      res.json({ success: true, data: { id: comment._id.toString(), content: comment.content } });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id/comments/:commentId', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const comment = await TaskComment.findOne({
      _id: req.params.commentId,
      taskId: req.params.id,
    });
    if (!comment) {
      res.status(404).json({ success: false, message: 'Comment not found.' });
      return;
    }
    if (comment.authorId.toString() !== auth.id && auth.roleName !== 'ADMIN') {
      res.status(403).json({ success: false, message: 'You can only delete your own comments.' });
      return;
    }

    await TaskComment.deleteOne({ _id: comment._id });
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// SUBTASKS ROUTES
// ==========================================

router.post(
  '/:id/subtasks',
  validateBody(createSubtaskSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const task = await ProjectTask.findById(req.params.id);
      if (!task) {
        res.status(404).json({ success: false, message: 'Parent task not found.' });
        return;
      }
      const project = await Project.findById(task.projectId);
      if (!project || !(await canViewProject(auth, project))) {
        res.status(403).json({ success: false, message: 'Forbidden.' });
        return;
      }

      const body = req.body as {
        title: string;
        description: string;
        assigneeId: string | null;
        status: 'To Do' | 'In Progress' | 'Completed';
      };

      if (body.assigneeId && !(await userHasProjectAccess(body.assigneeId, project))) {
        res.status(400).json({
          success: false,
          message: 'Subtask assignee does not have access to this project.',
        });
        return;
      }

      const subtask = await Subtask.create({
        parentTaskId: task._id,
        projectId: project._id,
        title: body.title,
        description: body.description,
        assigneeId: body.assigneeId || null,
        status: body.status,
        createdBy: auth.id,
      });

      task.subtaskIds.push(subtask._id as mongoose.Types.ObjectId);
      await task.save();

      await recordTaskActivity({
        taskId: task._id,
        actorId: auth.id,
        action: 'SUBTASK_ADDED',
        newValue: subtask.title,
      });

      const populated = await Subtask.findById(subtask._id)
        .populate('assigneeId', 'fullName employeeId designation')
        .lean();

      res.status(201).json({
        success: true,
        data: {
          subtask: {
            id: subtask._id.toString(),
            title: subtask.title,
            description: subtask.description,
            status: subtask.status,
            assignee: serializeUserMini(populated?.assigneeId),
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/subtasks/:subtaskId',
  validateBody(updateSubtaskSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const subtask = await Subtask.findOne({
        _id: req.params.subtaskId,
        parentTaskId: req.params.id,
      });
      if (!subtask) {
        res.status(404).json({ success: false, message: 'Subtask not found.' });
        return;
      }

      const project = await Project.findById(subtask.projectId);
      if (!project || !(await canViewProject(auth, project))) {
        res.status(403).json({ success: false, message: 'Forbidden.' });
        return;
      }

      const body = req.body as {
        title?: string;
        description?: string;
        assigneeId?: string | null;
        status?: 'To Do' | 'In Progress' | 'Completed';
      };

      if (body.title !== undefined) subtask.title = body.title;
      if (body.description !== undefined) subtask.description = body.description;
      if (body.assigneeId !== undefined) {
        if (body.assigneeId && !(await userHasProjectAccess(body.assigneeId, project))) {
          res.status(400).json({
            success: false,
            message: 'Subtask assignee does not have access to this project.',
          });
          return;
        }
        subtask.assigneeId = body.assigneeId
          ? new mongoose.Types.ObjectId(body.assigneeId)
          : null;
      }
      if (body.status !== undefined) subtask.status = body.status;

      await subtask.save();
      res.json({ success: true, data: { subtask } });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id/subtasks/:subtaskId', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const subtask = await Subtask.findOne({
      _id: req.params.subtaskId,
      parentTaskId: req.params.id,
    });
    if (!subtask) {
      res.status(404).json({ success: false, message: 'Subtask not found.' });
      return;
    }

    const project = await Project.findById(subtask.projectId);
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }

    const canDelete =
      (await canManageProject(auth, project)) ||
      auth.roleName === 'TEAM LEAD' ||
      subtask.createdBy.toString() === auth.id;

    if (!canDelete) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: you cannot delete this subtask.',
      });
      return;
    }

    await Promise.all([
      Subtask.deleteOne({ _id: subtask._id }),
      ProjectTask.findByIdAndUpdate(req.params.id, {
        $pull: { subtaskIds: subtask._id },
      }),
    ]);

    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

export default router;
