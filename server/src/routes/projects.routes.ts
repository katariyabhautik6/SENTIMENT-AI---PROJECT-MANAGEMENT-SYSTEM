import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth, requirePermissions } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Project } from '../models/Project.js';
import { ProjectActivity } from '../models/ProjectActivity.js';
import { ProjectDiscussion } from '../models/ProjectDiscussion.js';
import { ProjectFile } from '../models/ProjectFile.js';
import { ProjectMember, type ProjectMemberRole } from '../models/ProjectMember.js';
import { ProjectTask } from '../models/ProjectTask.js';
import { ProjectTemplate } from '../models/ProjectTemplate.js';
import { User } from '../models/User.js';
import {
  buildProjectVisibilityFilter,
  canManageProject,
  canUpdateProjectTasks,
  canViewProject,
  recordProjectActivity,
} from '../services/projectAccess.js';
import { recalculateProjectProgress } from '../services/projectProgress.js';
import { createNotification } from '../services/taskAccess.js';
import { recordAuditEvent } from '../utils/audit.js';
import {
  addProjectMemberSchema,
  createProjectDiscussionSchema,
  createProjectFileSchema,
  createProjectSchema,
  createProjectTaskSchema,
  updateProjectMemberSchema,
  updateProjectSchema,
  updateProjectStatusSchema,
  updateProjectTaskStatusSchema,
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

function serializeProject(p: Record<string, unknown>, taskStats?: { total: number; completed: number }) {
  const team = p.teamId as { _id: { toString(): string }; name: string } | null;
  const members = ((p.memberIds as unknown[]) ?? []).map(serializeUserMini).filter(Boolean);

  return {
    id: (p._id as { toString(): string }).toString(),
    name: p.name,
    projectCode: p.projectCode,
    description: p.description ?? '',
    projectType: p.projectType,
    clientName: p.clientName ?? '',
    priority: p.priority,
    status: p.status,
    workflowStages: p.workflowStages ?? [],
    projectManager: serializeUserMini(p.projectManagerId),
    teamLead: serializeUserMini(p.teamLeadId),
    team: team ? { id: team._id.toString(), name: team.name } : null,
    members,
    memberCount: members.length,
    startDate: p.startDate,
    deadline: p.deadline,
    visibility: p.visibility,
    allowedUserIds: ((p.allowedUserIds as unknown[]) ?? []).map(String),
    allowedTeamIds: ((p.allowedTeamIds as unknown[]) ?? []).map(String),
    templateId: p.templateId ? String(p.templateId) : null,
    progress: Number(p.progress ?? 0),
    isArchived: Boolean(p.isArchived),
    taskStats: taskStats ?? { total: 0, completed: 0 },
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

// GET /api/projects — List authorized projects with filters, sorting, and pagination
router.get('/', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const scope = req.query.scope === 'my' ? 'my' : 'all';
    const search = String(req.query.search ?? '').trim();
    const projectType = String(req.query.projectType ?? '').trim();
    const status = String(req.query.status ?? '').trim();
    const priority = String(req.query.priority ?? '').trim();
    const managerId = String(req.query.managerId ?? '').trim();
    const includeArchived = req.query.includeArchived === 'true';
    const sortBy = req.query.sortBy === 'deadline' ? 'deadline' : 'createdAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 12)));

    const visibilityFilter = buildProjectVisibilityFilter(auth, scope);
    const clauses: Record<string, unknown>[] = [visibilityFilter];

    if (!includeArchived) {
      clauses.push({ isArchived: { $ne: true } });
    }

    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      clauses.push({
        $or: [{ name: regex }, { projectCode: regex }, { clientName: regex }],
      });
    }

    if (projectType) clauses.push({ projectType });
    if (status) clauses.push({ status });
    if (priority) clauses.push({ priority });
    if (managerId && mongoose.isValidObjectId(managerId)) {
      clauses.push({ projectManagerId: managerId });
    }

    const queryFilter = clauses.length === 1 ? clauses[0] : { $and: clauses };

    const [total, projects] = await Promise.all([
      Project.countDocuments(queryFilter),
      Project.find(queryFilter)
        .populate('projectManagerId', 'fullName employeeId designation profileImage')
        .populate('teamLeadId', 'fullName employeeId designation profileImage')
        .populate('teamId', 'name')
        .populate('memberIds', 'fullName employeeId designation profileImage')
        .sort({ [sortBy]: sortOrder })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    const projectIds = projects.map((p) => p._id);
    const taskAgg = await ProjectTask.aggregate<{
      _id: { projectId: mongoose.Types.ObjectId; status: string };
      count: number;
    }>([
      { $match: { projectId: { $in: projectIds }, status: { $ne: 'Cancelled' } } },
      { $group: { _id: { projectId: '$projectId', status: '$status' }, count: { $sum: 1 } } },
    ]);

    const statsMap = new Map<string, { total: number; completed: number }>();
    for (const row of taskAgg) {
      const pid = row._id.projectId.toString();
      const entry = statsMap.get(pid) ?? { total: 0, completed: 0 };
      entry.total += row.count;
      if (row._id.status === 'Completed') entry.completed += row.count;
      statsMap.set(pid, entry);
    }

    res.json({
      success: true,
      data: {
        items: projects.map((p) =>
          serializeProject(
            p as unknown as Record<string, unknown>,
            statsMap.get(p._id.toString())
          )
        ),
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

// POST /api/projects — Create a new project (ADMIN / PROJECT MANAGER)
router.post(
  '/',
  requirePermissions('projects:manage'),
  validateBody(createProjectSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const body = req.body as {
        name: string;
        projectCode: string;
        description: string;
        projectType: string;
        clientName: string;
        priority: 'Low' | 'Medium' | 'High' | 'Urgent';
        status: 'Planning' | 'Active' | 'On Hold' | 'In Review' | 'Completed' | 'Cancelled';
        workflowStages?: string[];
        projectManagerId: string;
        teamLeadId: string | null;
        teamId: string | null;
        memberIds: string[];
        startDate: string;
        deadline: string;
        visibility: 'Private' | 'Team' | 'Restricted' | 'Company-wide';
        allowedUserIds: string[];
        allowedTeamIds: string[];
        templateId: string | null;
        seedChecklistTasks: boolean;
      };

      if (body.visibility === 'Company-wide' && auth.roleName !== 'ADMIN') {
        res.status(403).json({
          success: false,
          message: 'Only administrators can create Company-wide visible projects.',
        });
        return;
      }

      const existingCode = await Project.findOne({
        projectCode: body.projectCode.toUpperCase(),
      }).lean();
      if (existingCode) {
        res.status(409).json({
          success: false,
          message: `Project code "${body.projectCode}" is already in use.`,
        });
        return;
      }

      // Validate referenced users exist
      const userIdsToCheck = new Set<string>([
        body.projectManagerId,
        ...(body.teamLeadId ? [body.teamLeadId] : []),
        ...body.memberIds,
      ]);

      const validUsers = await User.find({
        _id: { $in: [...userIdsToCheck] },
      })
        .select('_id')
        .lean();

      if (validUsers.length !== userIdsToCheck.size) {
        res.status(400).json({
          success: false,
          message: 'One or more assigned user IDs are invalid.',
        });
        return;
      }

      let workflowStages = body.workflowStages;
      let templateDoc = null;
      if (body.templateId) {
        templateDoc = await ProjectTemplate.findById(body.templateId).lean();
        if (!templateDoc) {
          res.status(400).json({ success: false, message: 'Selected project template not found.' });
          return;
        }
        if (!workflowStages || workflowStages.length === 0) {
          workflowStages = templateDoc.workflowStages;
        }
      }

      const memberIdSet = new Set<string>([
        body.projectManagerId,
        ...(body.teamLeadId ? [body.teamLeadId] : []),
        ...body.memberIds,
      ]);

      const created = await Project.create({
        name: body.name,
        projectCode: body.projectCode.toUpperCase(),
        description: body.description,
        projectType: body.projectType,
        clientName: body.clientName,
        priority: body.priority,
        status: body.status,
        workflowStages:
          workflowStages && workflowStages.length > 0
            ? workflowStages
            : ['Backlog', 'To Do', 'In Progress', 'In Review', 'Blocked', 'Completed'],
        projectManagerId: body.projectManagerId,
        teamLeadId: body.teamLeadId || null,
        teamId: body.teamId || null,
        memberIds: [...memberIdSet],
        startDate: new Date(body.startDate),
        deadline: new Date(body.deadline),
        visibility: body.visibility,
        allowedUserIds: body.allowedUserIds,
        allowedTeamIds: body.allowedTeamIds,
        templateId: body.templateId || null,
        progress: 0,
        createdBy: auth.id,
      });

      // Persist ProjectMember rows with project-specific roles
      const memberDocs = [...memberIdSet].map((uid) => {
        let projectRole: ProjectMemberRole = 'Developer';
        if (uid === body.projectManagerId) projectRole = 'Project Manager';
        else if (uid === body.teamLeadId) projectRole = 'Team Lead';

        return {
          projectId: created._id,
          userId: uid,
          projectRole,
          addedBy: auth.id,
          status: 'ACTIVE' as const,
        };
      });
      await ProjectMember.insertMany(memberDocs);

      // Optionally seed initial checklist & milestone tasks from template
      if (templateDoc && body.seedChecklistTasks) {
        let taskCounter = 1;
        const startMs = new Date(body.startDate).getTime();
        const tasksToCreate = [
          ...(templateDoc.checklist ?? []).map((title) => ({
            projectId: created._id,
            taskKey: `${created.projectCode}-${taskCounter++}`,
            title,
            description: `Seeded from ${templateDoc.name} template checklist`,
            status: 'To Do' as const,
            priority: body.priority,
            assigneeId: body.teamLeadId || body.projectManagerId,
            dueDate: new Date(body.deadline),
            isMilestone: false,
            createdBy: auth.id,
          })),
          ...(templateDoc.milestones ?? []).map((ms) => ({
            projectId: created._id,
            taskKey: `${created.projectCode}-${taskCounter++}`,
            title: ms.title,
            description: `Milestone seeded from ${templateDoc.name} template`,
            status: 'Backlog' as const,
            priority: body.priority,
            assigneeId: body.projectManagerId,
            dueDate: new Date(startMs + ms.offsetDays * 86400000),
            isMilestone: true,
            createdBy: auth.id,
          })),
        ];
        if (tasksToCreate.length > 0) {
          await ProjectTask.insertMany(tasksToCreate);
          await recalculateProjectProgress(created._id);
        }
      }

      await Promise.all([
        recordProjectActivity({
          projectId: created._id,
          actorId: auth.id,
          action: 'PROJECT_CREATED',
          entityType: 'PROJECT',
          entityId: created._id.toString(),
          metadata: {
            projectCode: created.projectCode,
            visibility: created.visibility,
            status: created.status,
          },
        }),
        recordAuditEvent({
          actorUserId: auth.id,
          action: 'PROJECT_CREATED',
          entityType: 'PROJECT',
          entityId: created._id.toString(),
          metadata: { projectCode: created.projectCode, name: created.name },
        }),
      ]);

      const populated = await Project.findById(created._id)
        .populate('projectManagerId', 'fullName employeeId designation profileImage')
        .populate('teamLeadId', 'fullName employeeId designation profileImage')
        .populate('teamId', 'name')
        .populate('memberIds', 'fullName employeeId designation profileImage')
        .lean();

      res.status(201).json({
        success: true,
        data: { project: serializeProject(populated as unknown as Record<string, unknown>) },
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/projects/:id — Full Project Workspace Detail
router.get('/:id', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const project = await Project.findById(req.params.id)
      .populate('projectManagerId', 'fullName employeeId designation profileImage')
      .populate('teamLeadId', 'fullName employeeId designation profileImage')
      .populate('teamId', 'name')
      .populate('memberIds', 'fullName employeeId designation profileImage')
      .lean();

    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }

    const allowed = await canViewProject(auth, project);
    if (!allowed) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: you do not have access to this project.',
      });
      return;
    }

    const [canManage, canUpdateTasks, taskAgg] = await Promise.all([
      canManageProject(auth, project),
      canUpdateProjectTasks(auth, project),
      ProjectTask.aggregate<{ _id: string; count: number }>([
        { $match: { projectId: project._id, status: { $ne: 'Cancelled' } } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    let total = 0;
    let completed = 0;
    for (const row of taskAgg) {
      total += row.count;
      if (row._id === 'Completed') completed += row.count;
    }

    res.json({
      success: true,
      data: {
        project: serializeProject(project as unknown as Record<string, unknown>, {
          total,
          completed,
        }),
        permissions: {
          canManage,
          canUpdateTasks,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/projects/:id — Edit Project details
router.patch('/:id', validateBody(updateProjectSchema), async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const project = await Project.findById(req.params.id);
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }

    if (!(await canManageProject(auth, project))) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: you do not have permission to edit this project.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;

    if (body.visibility === 'Company-wide' && auth.roleName !== 'ADMIN') {
      res.status(403).json({
        success: false,
        message: 'Only administrators can set Company-wide project visibility.',
      });
      return;
    }

    if (typeof body.projectCode === 'string') {
      const codeUpper = body.projectCode.toUpperCase();
      const dup = await Project.findOne({
        projectCode: codeUpper,
        _id: { $ne: project._id },
      }).lean();
      if (dup) {
        res.status(409).json({
          success: false,
          message: `Project code "${codeUpper}" is already in use.`,
        });
        return;
      }
      project.projectCode = codeUpper;
    }

    const prevStatus = project.status;
    const prevDeadline = project.deadline.toISOString().slice(0, 10);
    const prevVisibility = project.visibility;

    if (typeof body.name === 'string') project.name = body.name;
    if (typeof body.description === 'string') project.description = body.description;
    if (typeof body.projectType === 'string') {
      project.projectType = body.projectType as typeof project.projectType;
    }
    if (typeof body.clientName === 'string') project.clientName = body.clientName;
    if (typeof body.priority === 'string') {
      project.priority = body.priority as typeof project.priority;
    }
    if (typeof body.status === 'string') {
      project.status = body.status as typeof project.status;
    }
    if (Array.isArray(body.workflowStages)) {
      project.workflowStages = body.workflowStages as string[];
    }
    if (typeof body.projectManagerId === 'string') {
      project.projectManagerId = new mongoose.Types.ObjectId(body.projectManagerId);
      if (!project.memberIds.some((m) => m.toString() === body.projectManagerId)) {
        project.memberIds.push(new mongoose.Types.ObjectId(body.projectManagerId));
      }
      await ProjectMember.findOneAndUpdate(
        { projectId: project._id, userId: body.projectManagerId },
        {
          $set: { projectRole: 'Project Manager', status: 'ACTIVE' },
          $setOnInsert: { addedBy: auth.id, joinedAt: new Date() },
        },
        { upsert: true }
      );
    }
    if (body.teamLeadId !== undefined) {
      project.teamLeadId = body.teamLeadId
        ? new mongoose.Types.ObjectId(String(body.teamLeadId))
        : null;
      if (body.teamLeadId && !project.memberIds.some((m) => m.toString() === body.teamLeadId)) {
        project.memberIds.push(new mongoose.Types.ObjectId(String(body.teamLeadId)));
      }
    }
    if (body.teamId !== undefined) {
      project.teamId = body.teamId ? new mongoose.Types.ObjectId(String(body.teamId)) : null;
    }
    if (typeof body.startDate === 'string') project.startDate = new Date(body.startDate);
    if (typeof body.deadline === 'string') project.deadline = new Date(body.deadline);

    if (project.deadline < project.startDate) {
      res.status(400).json({
        success: false,
        message: 'Deadline cannot be earlier than start date.',
      });
      return;
    }

    if (typeof body.visibility === 'string') {
      project.visibility = body.visibility as typeof project.visibility;
    }
    if (Array.isArray(body.allowedUserIds)) {
      project.allowedUserIds = (body.allowedUserIds as string[]).map(
        (id) => new mongoose.Types.ObjectId(id)
      );
    }
    if (Array.isArray(body.allowedTeamIds)) {
      project.allowedTeamIds = (body.allowedTeamIds as string[]).map(
        (id) => new mongoose.Types.ObjectId(id)
      );
    }

    await project.save();

    const activityPromises: Promise<void>[] = [
      recordProjectActivity({
        projectId: project._id,
        actorId: auth.id,
        action: 'PROJECT_UPDATED',
        entityType: 'PROJECT',
        entityId: project._id.toString(),
        metadata: { name: project.name, projectCode: project.projectCode },
      }),
    ];

    if (project.status !== prevStatus) {
      activityPromises.push(
        recordProjectActivity({
          projectId: project._id,
          actorId: auth.id,
          action: 'STATUS_CHANGED',
          entityType: 'PROJECT',
          entityId: project._id.toString(),
          metadata: { from: prevStatus, to: project.status },
        })
      );
    }

    const nextDeadline = project.deadline.toISOString().slice(0, 10);
    if (nextDeadline !== prevDeadline) {
      activityPromises.push(
        recordProjectActivity({
          projectId: project._id,
          actorId: auth.id,
          action: 'DEADLINE_CHANGED',
          entityType: 'PROJECT',
          entityId: project._id.toString(),
          metadata: { from: prevDeadline, to: nextDeadline },
        })
      );
    }

    if (project.visibility !== prevVisibility) {
      activityPromises.push(
        recordProjectActivity({
          projectId: project._id,
          actorId: auth.id,
          action: 'VISIBILITY_CHANGED',
          entityType: 'PROJECT',
          entityId: project._id.toString(),
          metadata: { from: prevVisibility, to: project.visibility },
        })
      );
    }

    await Promise.all(activityPromises);

    const populated = await Project.findById(project._id)
      .populate('projectManagerId', 'fullName employeeId designation profileImage')
      .populate('teamLeadId', 'fullName employeeId designation profileImage')
      .populate('teamId', 'name')
      .populate('memberIds', 'fullName employeeId designation profileImage')
      .lean();

    res.json({
      success: true,
      data: { project: serializeProject(populated as unknown as Record<string, unknown>) },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/projects/:id/status
router.patch(
  '/:id/status',
  validateBody(updateProjectStatusSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const project = await Project.findById(req.params.id);
      if (!project) {
        res.status(404).json({ success: false, message: 'Project not found.' });
        return;
      }

      if (!(await canManageProject(auth, project))) {
        res.status(403).json({
          success: false,
          message: 'Forbidden: you do not have permission to change project status.',
        });
        return;
      }

      const prevStatus = project.status;
      const { status } = req.body as { status: typeof project.status };
      project.status = status;
      await project.save();

      await recordProjectActivity({
        projectId: project._id,
        actorId: auth.id,
        action: 'STATUS_CHANGED',
        entityType: 'PROJECT',
        entityId: project._id.toString(),
        metadata: { from: prevStatus, to: status },
      });

      res.json({ success: true, data: { status: project.status } });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/projects/:id — Dependency-checked safe archival/cancellation
router.delete('/:id', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const project = await Project.findById(req.params.id);
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }

    if (!(await canManageProject(auth, project))) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: you do not have permission to archive or delete this project.',
      });
      return;
    }

    const [taskCount, fileCount, activityCount] = await Promise.all([
      ProjectTask.countDocuments({ projectId: project._id }),
      ProjectFile.countDocuments({ projectId: project._id }),
      ProjectActivity.countDocuments({ projectId: project._id }),
    ]);

    if (taskCount > 0 || fileCount > 0 || activityCount > 1) {
      project.isArchived = true;
      if (project.status !== 'Completed') {
        project.status = 'Cancelled';
      }
      await project.save();

      await recordProjectActivity({
        projectId: project._id,
        actorId: auth.id,
        action: 'PROJECT_ARCHIVED',
        entityType: 'PROJECT',
        entityId: project._id.toString(),
        metadata: { taskCount, fileCount, activityCount },
      });

      res.json({
        success: true,
        data: {
          archived: true,
          message: 'Project has existing history/tasks and was safely archived.',
        },
      });
      return;
    }

    await Promise.all([
      ProjectMember.deleteMany({ projectId: project._id }),
      ProjectActivity.deleteMany({ projectId: project._id }),
      Project.deleteOne({ _id: project._id }),
    ]);

    res.json({
      success: true,
      data: { deleted: true, message: 'Project permanently removed from system.' },
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// PROJECT MEMBERS ROUTES
// ==========================================

router.get('/:id/members', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const project = await Project.findById(req.params.id).lean();
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }
    if (!(await canViewProject(auth, project))) {
      res.status(403).json({ success: false, message: 'Forbidden.' });
      return;
    }

    const members = await ProjectMember.find({ projectId: project._id, status: 'ACTIVE' })
      .populate({
        path: 'userId',
        select: 'fullName employeeId email designation profileImage roleId',
        populate: { path: 'roleId', select: 'name' },
      })
      .sort({ joinedAt: 1 })
      .lean();

    res.json({
      success: true,
      data: {
        items: members.map((m) => {
          const u = m.userId as unknown as {
            _id: { toString(): string };
            fullName: string;
            employeeId: string;
            email: string;
            designation: string;
            profileImage?: string;
            roleId?: { name: string } | null;
          };
          return {
            id: m._id.toString(),
            userId: u._id.toString(),
            fullName: u.fullName,
            employeeId: u.employeeId,
            email: u.email,
            designation: u.designation,
            profileImage: u.profileImage ?? '',
            companyRole: u.roleId?.name ?? 'EMPLOYEE',
            projectRole: m.projectRole,
            joinedAt: m.joinedAt,
          };
        }),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/members',
  validateBody(addProjectMemberSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const project = await Project.findById(req.params.id);
      if (!project) {
        res.status(404).json({ success: false, message: 'Project not found.' });
        return;
      }

      if (!(await canManageProject(auth, project))) {
        res.status(403).json({
          success: false,
          message: 'Forbidden: only authorized managers can manage project members.',
        });
        return;
      }

      const { userId, projectRole } = req.body as {
        userId: string;
        projectRole: ProjectMemberRole;
      };

      const userExists = await User.findById(userId).select('fullName employeeId status').lean();
      if (!userExists) {
        res.status(404).json({ success: false, message: 'Employee not found.' });
        return;
      }

      const existingMembership = await ProjectMember.findOne({
        projectId: project._id,
        userId,
      });

      if (existingMembership && existingMembership.status === 'ACTIVE') {
        res.status(409).json({
          success: false,
          message: `${userExists.fullName} is already an active member of this project.`,
        });
        return;
      }

      if (existingMembership) {
        existingMembership.status = 'ACTIVE';
        existingMembership.projectRole = projectRole;
        existingMembership.joinedAt = new Date();
        existingMembership.addedBy = new mongoose.Types.ObjectId(auth.id);
        await existingMembership.save();
      } else {
        await ProjectMember.create({
          projectId: project._id,
          userId,
          projectRole,
          addedBy: auth.id,
          status: 'ACTIVE',
        });
      }

      if (!project.memberIds.some((id) => id.toString() === userId)) {
        project.memberIds.push(new mongoose.Types.ObjectId(userId));
      }
      if (projectRole === 'Project Manager') {
        project.projectManagerId = new mongoose.Types.ObjectId(userId);
      } else if (projectRole === 'Team Lead') {
        project.teamLeadId = new mongoose.Types.ObjectId(userId);
      }
      await project.save();

      await recordProjectActivity({
        projectId: project._id,
        actorId: auth.id,
        action: 'MEMBER_ADDED',
        entityType: 'MEMBER',
        entityId: userId,
        metadata: {
          employeeId: userExists.employeeId,
          fullName: userExists.fullName,
          projectRole,
        },
      });

      await createNotification({
        recipientId: userId,
        actorId: auth.id,
        type: 'ADDED_TO_PROJECT',
        title: `Added to ${project.projectCode}`,
        message: `${auth.fullName} added you to "${project.name}" as ${projectRole}.`,
        entityType: 'PROJECT',
        entityId: project._id.toString(),
        link: `/projects/${project._id.toString()}`,
      });

      res.status(201).json({
        success: true,
        data: { message: `${userExists.fullName} added as ${projectRole}.` },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/members/:userId',
  validateBody(updateProjectMemberSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const project = await Project.findById(req.params.id);
      if (!project) {
        res.status(404).json({ success: false, message: 'Project not found.' });
        return;
      }
      if (!(await canManageProject(auth, project))) {
        res.status(403).json({ success: false, message: 'Forbidden.' });
        return;
      }

      const targetUserId = String(req.params.userId);
      const { projectRole } = req.body as { projectRole: ProjectMemberRole };
      const membership = await ProjectMember.findOne({
        projectId: project._id,
        userId: targetUserId,
        status: 'ACTIVE',
      });

      if (!membership) {
        res.status(404).json({ success: false, message: 'Project member not found.' });
        return;
      }

      const previousRole = membership.projectRole;
      membership.projectRole = projectRole;
      await membership.save();

      if (projectRole === 'Project Manager') {
        project.projectManagerId = new mongoose.Types.ObjectId(targetUserId);
        await project.save();
      } else if (projectRole === 'Team Lead') {
        project.teamLeadId = new mongoose.Types.ObjectId(targetUserId);
        await project.save();
      }

      await recordProjectActivity({
        projectId: project._id,
        actorId: auth.id,
        action: 'MEMBER_ROLE_CHANGED',
        entityType: 'MEMBER',
        entityId: targetUserId,
        metadata: { from: previousRole, to: projectRole },
      });

      res.json({ success: true, data: { projectRole } });
    } catch (err) {
      next(err);
    }
  }
);

router.delete('/:id/members/:userId', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const project = await Project.findById(req.params.id);
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }
    if (!(await canManageProject(auth, project))) {
      res.status(403).json({ success: false, message: 'Forbidden.' });
      return;
    }

    if (project.projectManagerId.toString() === req.params.userId) {
      res.status(400).json({
        success: false,
        message: 'Assign another Project Manager before removing the current manager.',
      });
      return;
    }

    await ProjectMember.updateOne(
      { projectId: project._id, userId: req.params.userId },
      { $set: { status: 'REMOVED' } }
    );

    project.memberIds = project.memberIds.filter((id) => id.toString() !== req.params.userId);
    if (project.teamLeadId?.toString() === req.params.userId) {
      project.teamLeadId = null;
    }
    await project.save();

    await recordProjectActivity({
      projectId: project._id,
      actorId: auth.id,
      action: 'MEMBER_REMOVED',
      entityType: 'MEMBER',
      entityId: req.params.userId,
    });

    res.json({ success: true, data: { removed: true } });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// PROJECT ACTIVITIES & TIMELINE
// ==========================================

router.get('/:id/activities', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const project = await Project.findById(req.params.id).lean();
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }
    if (!(await canViewProject(auth, project))) {
      res.status(403).json({ success: false, message: 'Forbidden.' });
      return;
    }

    const activities = await ProjectActivity.find({ projectId: project._id })
      .populate('actorId', 'fullName employeeId')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    res.json({
      success: true,
      data: {
        items: activities.map((a) => ({
          id: a._id.toString(),
          action: a.action,
          entityType: a.entityType,
          entityId: a.entityId,
          metadata: a.metadata,
          actor: serializeUserMini(a.actorId),
          createdAt: a.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/timeline', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const project = await Project.findById(req.params.id).lean();
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }
    if (!(await canViewProject(auth, project))) {
      res.status(403).json({ success: false, message: 'Forbidden.' });
      return;
    }

    const tasks = await ProjectTask.find({
      projectId: project._id,
      status: { $ne: 'Cancelled' },
    })
      .populate('assigneeId', 'fullName employeeId')
      .sort({ dueDate: 1, createdAt: 1 })
      .lean();

    const items = [
      {
        id: `start-${project._id.toString()}`,
        kind: 'start' as const,
        title: `Project Kickoff: ${project.name}`,
        date: project.startDate,
        status: project.status,
        priority: project.priority,
        assignee: null,
      },
      ...tasks.map((t) => ({
        id: t._id.toString(),
        kind: (t.isMilestone ? 'milestone' : 'task') as 'milestone' | 'task',
        taskKey: t.taskKey,
        title: t.title,
        date: t.dueDate ?? project.deadline,
        status: t.status,
        priority: t.priority,
        assignee: serializeUserMini(t.assigneeId),
      })),
      {
        id: `deadline-${project._id.toString()}`,
        kind: 'deadline' as const,
        title: `Target Delivery Deadline (${project.projectCode})`,
        date: project.deadline,
        status: project.status,
        priority: project.priority,
        assignee: null,
      },
    ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    res.json({
      success: true,
      data: { items },
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// PROJECT TASKS & BOARD (Phase 3 Foundation + Progress Calculation)
// ==========================================

router.get('/:id/tasks', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const project = await Project.findById(req.params.id).lean();
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }
    if (!(await canViewProject(auth, project))) {
      res.status(403).json({ success: false, message: 'Forbidden.' });
      return;
    }

    const tasks = await ProjectTask.find({ projectId: project._id })
      .populate('assigneeId', 'fullName employeeId designation')
      .sort({ order: 1, createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: {
        items: tasks.map((t) => ({
          id: t._id.toString(),
          taskKey: t.taskKey,
          title: t.title,
          description: t.description,
          status: t.status,
          priority: t.priority,
          assignee: serializeUserMini(t.assigneeId),
          dueDate: t.dueDate,
          isMilestone: t.isMilestone,
          order: t.order,
          createdAt: t.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/tasks',
  validateBody(createProjectTaskSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const project = await Project.findById(req.params.id);
      if (!project) {
        res.status(404).json({ success: false, message: 'Project not found.' });
        return;
      }

      if (!(await canUpdateProjectTasks(auth, project))) {
        res.status(403).json({
          success: false,
          message: 'Forbidden: you cannot create tasks in this project.',
        });
        return;
      }

      const body = req.body as {
        title: string;
        description: string;
        status: 'Backlog' | 'To Do' | 'In Progress' | 'In Review' | 'Blocked' | 'Completed' | 'Cancelled';
        priority: 'Low' | 'Medium' | 'High' | 'Urgent';
        assigneeId: string | null;
        dueDate: string | null;
        isMilestone: boolean;
      };

      const count = await ProjectTask.countDocuments({ projectId: project._id });
      const taskKey = `${project.projectCode}-${count + 1}`;

      const created = await ProjectTask.create({
        projectId: project._id,
        taskKey,
        title: body.title,
        description: body.description,
        status: body.status,
        priority: body.priority,
        assigneeId: body.assigneeId || null,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        isMilestone: body.isMilestone,
        createdBy: auth.id,
      });

      const progressStats = await recalculateProjectProgress(project._id);

      await recordProjectActivity({
        projectId: project._id,
        actorId: auth.id,
        action: 'TASK_CREATED',
        entityType: 'TASK',
        entityId: created._id.toString(),
        metadata: { taskKey, title: created.title, status: created.status },
      });

      const populated = await ProjectTask.findById(created._id)
        .populate('assigneeId', 'fullName employeeId designation')
        .lean();

      res.status(201).json({
        success: true,
        data: {
          task: {
            id: created._id.toString(),
            taskKey: created.taskKey,
            title: created.title,
            description: created.description,
            status: created.status,
            priority: created.priority,
            assignee: serializeUserMini(populated?.assigneeId),
            dueDate: created.dueDate,
            isMilestone: created.isMilestone,
          },
          progress: progressStats.progress,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/tasks/:taskId/status',
  validateBody(updateProjectTaskStatusSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const project = await Project.findById(req.params.id);
      if (!project) {
        res.status(404).json({ success: false, message: 'Project not found.' });
        return;
      }

      if (!(await canUpdateProjectTasks(auth, project))) {
        res.status(403).json({
          success: false,
          message: 'Forbidden: you do not have permission to update board tasks.',
        });
        return;
      }

      const task = await ProjectTask.findOne({
        _id: req.params.taskId,
        projectId: project._id,
      });
      if (!task) {
        res.status(404).json({ success: false, message: 'Task not found in this project.' });
        return;
      }

      const { status, order } = req.body as {
        status: typeof task.status;
        order?: number;
      };
      const prevStatus = task.status;
      task.status = status;
      if (order !== undefined) task.order = order;
      await task.save();

      const progressStats = await recalculateProjectProgress(project._id);

      await recordProjectActivity({
        projectId: project._id,
        actorId: auth.id,
        action: 'TASK_MOVED',
        entityType: 'TASK',
        entityId: task._id.toString(),
        metadata: { taskKey: task.taskKey, from: prevStatus, to: status },
      });

      res.json({
        success: true,
        data: {
          taskId: task._id.toString(),
          status: task.status,
          progress: progressStats.progress,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// ==========================================
// PROJECT FILES & DISCUSSIONS (Phase 3 Scaffold)
// ==========================================

router.get('/:id/files', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const project = await Project.findById(req.params.id).lean();
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }
    if (!(await canViewProject(auth, project))) {
      res.status(403).json({ success: false, message: 'Forbidden.' });
      return;
    }

    const canManage = await canManageProject(auth, project);
    const files = await ProjectFile.find({ projectId: project._id })
      .populate('uploadedBy', 'fullName employeeId')
      .sort({ createdAt: -1 })
      .lean();

    const filtered = files.filter(
      (f) => f.accessLevel === 'All Members' || canManage || auth.roleName === 'ADMIN'
    );

    res.json({
      success: true,
      data: {
        items: filtered.map((f) => ({
          id: f._id.toString(),
          fileName: f.fileName,
          fileType: f.fileType,
          sizeLabel: f.sizeLabel,
          accessLevel: f.accessLevel,
          notes: f.notes,
          uploadedBy: serializeUserMini(f.uploadedBy),
          createdAt: f.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/files',
  validateBody(createProjectFileSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const project = await Project.findById(req.params.id).lean();
      if (!project) {
        res.status(404).json({ success: false, message: 'Project not found.' });
        return;
      }
      if (!(await canUpdateProjectTasks(auth, project))) {
        res.status(403).json({ success: false, message: 'Forbidden.' });
        return;
      }

      const body = req.body as {
        fileName: string;
        fileType: string;
        sizeLabel: string;
        accessLevel: 'All Members' | 'Managers Only' | 'Restricted';
        notes: string;
      };

      const file = await ProjectFile.create({
        projectId: project._id,
        fileName: body.fileName,
        fileType: body.fileType,
        sizeLabel: body.sizeLabel,
        accessLevel: body.accessLevel,
        notes: body.notes,
        uploadedBy: auth.id,
      });

      await recordProjectActivity({
        projectId: project._id,
        actorId: auth.id,
        action: 'FILE_ATTACHED',
        entityType: 'FILE',
        entityId: file._id.toString(),
        metadata: { fileName: file.fileName, accessLevel: file.accessLevel },
      });

      res.status(201).json({ success: true, data: { file } });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id/discussions', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const project = await Project.findById(req.params.id).lean();
    if (!project) {
      res.status(404).json({ success: false, message: 'Project not found.' });
      return;
    }
    if (!(await canViewProject(auth, project))) {
      res.status(403).json({ success: false, message: 'Forbidden.' });
      return;
    }

    const messages = await ProjectDiscussion.find({ projectId: project._id })
      .populate('authorId', 'fullName employeeId designation')
      .sort({ createdAt: -1 })
      .limit(40)
      .lean();

    res.json({
      success: true,
      data: {
        items: messages.map((m) => ({
          id: m._id.toString(),
          message: m.message,
          author: serializeUserMini(m.authorId),
          createdAt: m.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:id/discussions',
  validateBody(createProjectDiscussionSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const project = await Project.findById(req.params.id).lean();
      if (!project) {
        res.status(404).json({ success: false, message: 'Project not found.' });
        return;
      }
      if (!(await canViewProject(auth, project))) {
        res.status(403).json({ success: false, message: 'Forbidden.' });
        return;
      }

      const { message } = req.body as { message: string };
      const created = await ProjectDiscussion.create({
        projectId: project._id,
        authorId: auth.id,
        message,
      });

      await recordProjectActivity({
        projectId: project._id,
        actorId: auth.id,
        action: 'DISCUSSION_POSTED',
        entityType: 'DISCUSSION',
        entityId: created._id.toString(),
      });

      res.status(201).json({ success: true, data: { id: created._id.toString() } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
