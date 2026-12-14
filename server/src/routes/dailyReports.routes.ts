import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { DailyReport } from '../models/DailyReport.js';
import { Project } from '../models/Project.js';
import {
  buildProjectVisibilityFilter,
  canManageProject,
  canViewProject,
} from '../services/projectAccess.js';
import { createNotification, resolveReviewerRecipient } from '../services/taskAccess.js';
import {
  createDwrSchema,
  reviewDwrSchema,
  updateDwrSchema,
} from '../utils/validators.js';

const router = Router();

router.use(requireAuth);

function serializeDwr(r: Record<string, unknown>) {
  const emp = r.employeeId as {
    _id: { toString(): string };
    fullName: string;
    employeeId: string;
    designation?: string;
  } | null;
  const proj = r.projectId as {
    _id: { toString(): string };
    name: string;
    projectCode: string;
  } | null;
  const task = r.taskId as {
    _id: { toString(): string };
    taskKey: string;
    title: string;
  } | null;
  const rev = r.reviewerId as {
    _id: { toString(): string };
    fullName: string;
    employeeId: string;
  } | null;

  return {
    id: (r._id as { toString(): string }).toString(),
    employee: emp
      ? {
          id: emp._id.toString(),
          fullName: emp.fullName,
          employeeId: emp.employeeId,
          designation: emp.designation ?? '',
        }
      : null,
    reportDate: r.reportDate,
    project: proj
      ? { id: proj._id.toString(), name: proj.name, projectCode: proj.projectCode }
      : null,
    task: task ? { id: task._id.toString(), taskKey: task.taskKey, title: task.title } : null,
    workCompleted: r.workCompleted,
    hoursWorked: r.hoursWorked,
    blockers: r.blockers ?? '',
    nextDayPlan: r.nextDayPlan ?? '',
    attachments: r.attachments ?? [],
    status: r.status,
    reviewer: rev
      ? { id: rev._id.toString(), fullName: rev.fullName, employeeId: rev.employeeId }
      : null,
    reviewReason: r.reviewReason ?? '',
    reviewedAt: r.reviewedAt ?? null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

// GET /api/daily-reports
router.get('/', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const status = String(req.query.status ?? '').trim();
    const projectId = String(req.query.projectId ?? '').trim();
    const scope = String(req.query.scope ?? '').trim();

    let baseFilter: Record<string, unknown> = {};

    if (auth.roleName === 'ADMIN') {
      baseFilter = scope === 'my' ? { employeeId: auth.id } : {};
    } else if (auth.roleName === 'PROJECT MANAGER' || auth.roleName === 'TEAM LEAD') {
      if (scope === 'my') {
        baseFilter = { employeeId: auth.id };
      } else {
        const visFilter = buildProjectVisibilityFilter(auth, 'my');
        const managedProjects = await Project.find(visFilter).select('_id').lean();
        const projIds = managedProjects.map((p) => p._id);
        baseFilter = {
          $or: [{ employeeId: auth.id }, { projectId: { $in: projIds } }],
        };
      }
    } else {
      baseFilter = { employeeId: auth.id };
    }

    const clauses: Record<string, unknown>[] = [baseFilter];
    if (status) clauses.push({ status });
    if (projectId && mongoose.isValidObjectId(projectId)) clauses.push({ projectId });

    const reports = await DailyReport.find(
      clauses.length === 1 ? clauses[0] : { $and: clauses }
    )
      .populate('employeeId', 'fullName employeeId designation')
      .populate('projectId', 'name projectCode')
      .populate('taskId', 'taskKey title')
      .populate('reviewerId', 'fullName employeeId')
      .sort({ reportDate: -1, createdAt: -1 })
      .limit(100)
      .lean();

    res.json({
      success: true,
      data: {
        items: reports.map((r) => serializeDwr(r as unknown as Record<string, unknown>)),
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/daily-reports
router.post('/', validateBody(createDwrSchema), async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const body = req.body as {
      reportDate: string;
      projectId: string;
      taskId: string | null;
      workCompleted: string;
      hoursWorked: number;
      blockers: string;
      nextDayPlan: string;
      attachments: string[];
      submitImmediately: boolean;
    };

    const project = await Project.findById(body.projectId);
    if (!project || !(await canViewProject(auth, project))) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: you cannot file a work report for an unauthorized project.',
      });
      return;
    }

    const created = await DailyReport.create({
      employeeId: auth.id,
      reportDate: new Date(body.reportDate),
      projectId: project._id,
      taskId: body.taskId || null,
      workCompleted: body.workCompleted,
      hoursWorked: body.hoursWorked,
      blockers: body.blockers,
      nextDayPlan: body.nextDayPlan,
      attachments: body.attachments,
      status: body.submitImmediately ? 'Submitted' : 'Draft',
    });

    if (body.submitImmediately) {
      const reviewerId = await resolveReviewerRecipient(project);
      if (reviewerId) {
        await createNotification({
          recipientId: reviewerId,
          actorId: auth.id,
          type: 'DWR_SUBMITTED',
          title: 'Daily Work Report Submitted',
          message: `${auth.fullName} submitted a DWR for ${project.projectCode} (${body.hoursWorked}h).`,
          entityType: 'DWR',
          entityId: created._id.toString(),
          link: '/daily-reports',
        });
      }
    }

    const populated = await DailyReport.findById(created._id)
      .populate('employeeId', 'fullName employeeId designation')
      .populate('projectId', 'name projectCode')
      .populate('taskId', 'taskKey title')
      .lean();

    res.status(201).json({
      success: true,
      data: { report: serializeDwr(populated as unknown as Record<string, unknown>) },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/daily-reports/:id
router.get('/:id', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const report = await DailyReport.findById(req.params.id)
      .populate('employeeId', 'fullName employeeId designation')
      .populate('projectId', 'name projectCode')
      .populate('taskId', 'taskKey title')
      .populate('reviewerId', 'fullName employeeId')
      .populate('attachments', 'fileName mimeType fileSize')
      .lean();

    if (!report) {
      res.status(404).json({ success: false, message: 'Daily report not found.' });
      return;
    }

    const ownerId = (report.employeeId as { _id: { toString(): string } })._id.toString();
    const project = await Project.findById(
      (report.projectId as { _id: mongoose.Types.ObjectId })._id
    );
    const canReview =
      auth.roleName === 'ADMIN' ||
      (project && (await canManageProject(auth, project))) ||
      (auth.roleName === 'TEAM LEAD' && project && (await canViewProject(auth, project)));

    if (ownerId !== auth.id && !canReview) {
      res.status(403).json({ success: false, message: 'Forbidden.' });
      return;
    }

    res.json({
      success: true,
      data: { report: serializeDwr(report as unknown as Record<string, unknown>) },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/daily-reports/:id — Edit Draft or Changes Requested
router.patch('/:id', validateBody(updateDwrSchema), async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const report = await DailyReport.findById(req.params.id);
    if (!report) {
      res.status(404).json({ success: false, message: 'Daily report not found.' });
      return;
    }

    if (report.employeeId.toString() !== auth.id && auth.roleName !== 'ADMIN') {
      res.status(403).json({ success: false, message: 'You can only edit your own reports.' });
      return;
    }

    if (report.status === 'Approved') {
      res.status(400).json({ success: false, message: 'Approved reports cannot be modified.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    if (typeof body.reportDate === 'string') report.reportDate = new Date(body.reportDate);
    if (typeof body.projectId === 'string') {
      report.projectId = new mongoose.Types.ObjectId(body.projectId);
    }
    if (body.taskId !== undefined) {
      report.taskId = body.taskId ? new mongoose.Types.ObjectId(String(body.taskId)) : null;
    }
    if (typeof body.workCompleted === 'string') report.workCompleted = body.workCompleted;
    if (typeof body.hoursWorked === 'number') report.hoursWorked = body.hoursWorked;
    if (typeof body.blockers === 'string') report.blockers = body.blockers;
    if (typeof body.nextDayPlan === 'string') report.nextDayPlan = body.nextDayPlan;
    if (Array.isArray(body.attachments)) {
      report.attachments = (body.attachments as string[]).map(
        (id) => new mongoose.Types.ObjectId(id)
      );
    }

    await report.save();
    res.json({ success: true, data: { id: report._id.toString(), status: report.status } });
  } catch (err) {
    next(err);
  }
});

// POST /api/daily-reports/:id/submit
router.post('/:id/submit', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const report = await DailyReport.findById(req.params.id);
    if (!report) {
      res.status(404).json({ success: false, message: 'Daily report not found.' });
      return;
    }

    if (report.employeeId.toString() !== auth.id) {
      res.status(403).json({ success: false, message: 'Only the author can submit this report.' });
      return;
    }

    if (report.status !== 'Draft' && report.status !== 'Changes Requested') {
      res.status(400).json({
        success: false,
        message: 'Only Draft or Changes Requested reports can be submitted.',
      });
      return;
    }

    report.status = 'Submitted';
    await report.save();

    const project = await Project.findById(report.projectId);
    if (project) {
      const reviewerId = await resolveReviewerRecipient(project);
      if (reviewerId) {
        await createNotification({
          recipientId: reviewerId,
          actorId: auth.id,
          type: 'DWR_SUBMITTED',
          title: 'Daily Work Report Submitted',
          message: `${auth.fullName} submitted a DWR for ${project.projectCode}.`,
          entityType: 'DWR',
          entityId: report._id.toString(),
          link: '/daily-reports',
        });
      }
    }

    res.json({ success: true, data: { status: report.status } });
  } catch (err) {
    next(err);
  }
});

// POST /api/daily-reports/:id/review — Approve or Request Changes with Reason
router.post('/:id/review', validateBody(reviewDwrSchema), async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const report = await DailyReport.findById(req.params.id);
    if (!report) {
      res.status(404).json({ success: false, message: 'Daily report not found.' });
      return;
    }

    const project = await Project.findById(report.projectId);
    const canReview =
      auth.roleName === 'ADMIN' ||
      (project && (await canManageProject(auth, project))) ||
      (auth.roleName === 'TEAM LEAD' && project && (await canViewProject(auth, project)));

    if (!canReview) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: only Team Leads, Project Managers, or Admins can review reports.',
      });
      return;
    }

    const { decision, reviewReason } = req.body as {
      decision: 'Approved' | 'Changes Requested';
      reviewReason: string;
    };

    report.status = decision;
    report.reviewerId = new mongoose.Types.ObjectId(auth.id);
    report.reviewReason = reviewReason ?? '';
    report.reviewedAt = new Date();
    await report.save();

    await createNotification({
      recipientId: report.employeeId,
      actorId: auth.id,
      type: decision === 'Approved' ? 'DWR_APPROVED' : 'DWR_CHANGES_REQUESTED',
      title: decision === 'Approved' ? 'Daily Work Report Approved' : 'DWR Changes Requested',
      message:
        decision === 'Approved'
          ? `${auth.fullName} approved your Daily Work Report.`
          : `${auth.fullName} requested changes: ${reviewReason}`,
      entityType: 'DWR',
      entityId: report._id.toString(),
      link: '/daily-reports',
    });

    res.json({
      success: true,
      data: { status: report.status, reviewReason: report.reviewReason },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
