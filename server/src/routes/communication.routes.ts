import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth, requirePermissions } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Announcement } from '../models/Announcement.js';
import { Project } from '../models/Project.js';
import { ProjectDiscussion } from '../models/ProjectDiscussion.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';
import { buildProjectVisibilityFilter, canViewProject } from '../services/projectAccess.js';
import { createNotification } from '../services/taskAccess.js';
import { recordAuditEvent } from '../utils/audit.js';

const router = Router();

router.use(requireAuth);

const createDiscussionSchema = z.object({
  projectId: z.string().min(1, 'Project is required'),
  title: z.string().trim().max(180).optional().default(''),
  message: z.string().trim().min(1, 'Message cannot be empty').max(3000),
  parentDiscussionId: z.string().nullable().optional().default(null),
  mentions: z.array(z.string()).optional().default([]),
});

const editDiscussionSchema = z.object({
  title: z.string().trim().max(180).optional(),
  message: z.string().trim().min(1, 'Message cannot be empty').max(3000),
});

const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3, 'Title is required').max(160),
  description: z.string().trim().min(5, 'Description is required').max(4000),
  targetAudienceType: z.enum(['COMPANY', 'DEPARTMENTS', 'TEAMS', 'USERS']).default('COMPANY'),
  targetDepartmentIds: z.array(z.string()).optional().default([]),
  targetTeamIds: z.array(z.string()).optional().default([]),
  targetUserIds: z.array(z.string()).optional().default([]),
  expiryDate: z.string().nullable().optional().default(null),
  publishImmediately: z.boolean().optional().default(false),
});

const updateAnnouncementSchema = createAnnouncementSchema.partial();

// ==========================================
// PROJECT DISCUSSIONS
// ==========================================

router.get('/discussions', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const projectId = String(req.query.projectId ?? '').trim();
    const search = String(req.query.search ?? '').trim();

    const visFilter = buildProjectVisibilityFilter(auth, 'all');
    const authorizedProjects = await Project.find({
      $and: [visFilter, { isArchived: { $ne: true } }],
    })
      .select('_id')
      .lean();
    const authorizedIds = authorizedProjects.map((p) => p._id);

    const clauses: Record<string, unknown>[] = [{ projectId: { $in: authorizedIds } }];
    if (projectId && mongoose.isValidObjectId(projectId)) {
      if (!authorizedIds.some((id) => id.toString() === projectId)) {
        res.status(403).json({ success: false, message: 'Forbidden: unauthorized project.' });
        return;
      }
      clauses.push({ projectId });
    }
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      clauses.push({ $or: [{ title: regex }, { message: regex }] });
    }

    const filter = clauses.length === 1 ? clauses[0] : { $and: clauses };
    const docs = await ProjectDiscussion.find(filter)
      .populate('projectId', 'name projectCode')
      .populate('authorId', 'fullName employeeId designation profileImage')
      .populate('mentions', 'fullName employeeId')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json({
      success: true,
      data: {
        items: docs.map((d) => {
          const proj = d.projectId as unknown as {
            _id: { toString(): string };
            name: string;
            projectCode: string;
          } | null;
          const author = d.authorId as unknown as {
            _id: { toString(): string };
            fullName: string;
            employeeId: string;
            designation?: string;
          } | null;
          return {
            id: d._id.toString(),
            project: proj
              ? { id: proj._id.toString(), name: proj.name, projectCode: proj.projectCode }
              : null,
            title: d.title ?? '',
            message: d.message,
            parentDiscussionId: d.parentDiscussionId ? d.parentDiscussionId.toString() : null,
            author: author
              ? {
                  id: author._id.toString(),
                  fullName: author.fullName,
                  employeeId: author.employeeId,
                  designation: author.designation ?? '',
                }
              : null,
            mentions: ((d.mentions ?? []) as unknown as Array<{
              _id: { toString(): string };
              fullName: string;
              employeeId: string;
            }>).map((m) => ({
              id: m._id.toString(),
              fullName: m.fullName,
              employeeId: m.employeeId,
            })),
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          };
        }),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/discussions', validateBody(createDiscussionSchema), async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const { projectId, title, message, parentDiscussionId, mentions } = req.body as {
      projectId: string;
      title: string;
      message: string;
      parentDiscussionId: string | null;
      mentions: string[];
    };

    const project = await Project.findById(projectId);
    if (!project || !(await canViewProject(auth, project))) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: you do not have access to this project channel.',
      });
      return;
    }

    const created = await ProjectDiscussion.create({
      projectId: project._id,
      authorId: auth.id,
      title,
      message,
      parentDiscussionId: parentDiscussionId || null,
      mentions,
    });

    // Notify mentioned users & project manager/lead
    const notified = new Set<string>();
    for (const uid of mentions) {
      notified.add(uid);
      await createNotification({
        recipientId: uid,
        actorId: auth.id,
        type: 'MENTIONED_IN_COMMENT',
        title: `Mentioned in ${project.projectCode}`,
        message: `${auth.fullName} mentioned you in a discussion on ${project.name}.`,
        entityType: 'COMMUNICATION',
        entityId: created._id.toString(),
        link: '/discussions',
      });
    }

    for (const memberId of project.memberIds) {
      const mStr = memberId.toString();
      if (!notified.has(mStr)) {
        await createNotification({
          recipientId: mStr,
          actorId: auth.id,
          type: 'NEW_DISCUSSION',
          title: `New Discussion in ${project.projectCode}`,
          message: `${auth.fullName}: ${title || message.slice(0, 80)}`,
          entityType: 'COMMUNICATION',
          entityId: created._id.toString(),
          link: '/discussions',
        });
      }
    }

    res.status(201).json({
      success: true,
      data: { id: created._id.toString() },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/discussions/:id', validateBody(editDiscussionSchema), async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const doc = await ProjectDiscussion.findById(req.params.id);
    if (!doc) {
      res.status(404).json({ success: false, message: 'Discussion not found.' });
      return;
    }

    if (doc.authorId.toString() !== auth.id && auth.roleName !== 'ADMIN') {
      res.status(403).json({
        success: false,
        message: 'You can only edit your own discussions.',
      });
      return;
    }

    const { title, message } = req.body as { title?: string; message: string };
    if (title !== undefined) doc.title = title;
    doc.message = message;
    await doc.save();

    res.json({ success: true, data: { id: doc._id.toString(), message: doc.message } });
  } catch (err) {
    next(err);
  }
});

router.delete('/discussions/:id', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const doc = await ProjectDiscussion.findById(req.params.id);
    if (!doc) {
      res.status(404).json({ success: false, message: 'Discussion not found.' });
      return;
    }

    if (doc.authorId.toString() !== auth.id && auth.roleName !== 'ADMIN') {
      res.status(403).json({
        success: false,
        message: 'You can only delete your own discussions.',
      });
      return;
    }

    await Promise.all([
      ProjectDiscussion.deleteMany({ parentDiscussionId: doc._id }),
      ProjectDiscussion.deleteOne({ _id: doc._id }),
    ]);

    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// COMPANY ANNOUNCEMENTS
// ==========================================

async function resolveAnnouncementRecipients(ann: {
  targetAudienceType: string;
  targetDepartmentIds: mongoose.Types.ObjectId[];
  targetTeamIds: mongoose.Types.ObjectId[];
  targetUserIds: mongoose.Types.ObjectId[];
}): Promise<string[]> {
  if (ann.targetAudienceType === 'COMPANY') {
    const users = await User.find({ status: 'ACTIVE' }).select('_id').lean();
    return users.map((u) => u._id.toString());
  }
  if (ann.targetAudienceType === 'DEPARTMENTS') {
    const users = await User.find({
      status: 'ACTIVE',
      departmentId: { $in: ann.targetDepartmentIds },
    })
      .select('_id')
      .lean();
    return users.map((u) => u._id.toString());
  }
  if (ann.targetAudienceType === 'TEAMS') {
    const teams = await Team.find({ _id: { $in: ann.targetTeamIds } })
      .select('memberIds teamLeadId')
      .lean();
    const ids = new Set<string>();
    for (const t of teams) {
      if (t.teamLeadId) ids.add(t.teamLeadId.toString());
      for (const m of t.memberIds) ids.add(m.toString());
    }
    return [...ids];
  }
  return ann.targetUserIds.map((u) => u.toString());
}

router.get('/announcements', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const isAdmin = auth.roleName === 'ADMIN';

    let filter: Record<string, unknown> = {};
    if (!isAdmin) {
      const myTeams = await Team.find({
        $or: [{ memberIds: auth.id }, { teamLeadId: auth.id }],
      })
        .select('_id')
        .lean();
      const myTeamIds = myTeams.map((t) => t._id);
      if (auth.primaryTeamId) myTeamIds.push(new mongoose.Types.ObjectId(auth.primaryTeamId));

      const now = new Date();
      filter = {
        status: 'Published',
        $and: [
          { $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }] },
          {
            $or: [
              { targetAudienceType: 'COMPANY' },
              ...(auth.departmentId
                ? [{ targetAudienceType: 'DEPARTMENTS', targetDepartmentIds: auth.departmentId }]
                : []),
              ...(myTeamIds.length > 0
                ? [{ targetAudienceType: 'TEAMS', targetTeamIds: { $in: myTeamIds } }]
                : []),
              { targetAudienceType: 'USERS', targetUserIds: auth.id },
            ],
          },
        ],
      };
    }

    const items = await Announcement.find(filter)
      .populate('createdBy', 'fullName employeeId')
      .sort({ publishedDate: -1, createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: {
        items: items.map((a) => {
          const creator = a.createdBy as unknown as {
            _id: { toString(): string };
            fullName: string;
            employeeId: string;
          } | null;
          return {
            id: a._id.toString(),
            title: a.title,
            description: a.description,
            targetAudienceType: a.targetAudienceType,
            targetDepartmentIds: a.targetDepartmentIds.map(String),
            targetTeamIds: a.targetTeamIds.map(String),
            targetUserIds: a.targetUserIds.map(String),
            publishedDate: a.publishedDate,
            expiryDate: a.expiryDate,
            status: a.status,
            isRead: a.readByUserIds.some((u) => u.toString() === auth.id),
            readCount: a.readByUserIds.length,
            createdBy: creator
              ? { id: creator._id.toString(), fullName: creator.fullName, employeeId: creator.employeeId }
              : null,
            createdAt: a.createdAt,
          };
        }),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/announcements',
  requirePermissions('settings:manage'),
  validateBody(createAnnouncementSchema),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const body = req.body as {
        title: string;
        description: string;
        targetAudienceType: 'COMPANY' | 'DEPARTMENTS' | 'TEAMS' | 'USERS';
        targetDepartmentIds: string[];
        targetTeamIds: string[];
        targetUserIds: string[];
        expiryDate: string | null;
        publishImmediately: boolean;
      };

      const created = await Announcement.create({
        title: body.title,
        description: body.description,
        createdBy: auth.id,
        targetAudienceType: body.targetAudienceType,
        targetDepartmentIds: body.targetDepartmentIds,
        targetTeamIds: body.targetTeamIds,
        targetUserIds: body.targetUserIds,
        expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
        status: body.publishImmediately ? 'Published' : 'Draft',
        publishedDate: body.publishImmediately ? new Date() : null,
        readByUserIds: [auth.id],
      });

      if (body.publishImmediately) {
        const recipients = await resolveAnnouncementRecipients(created);
        for (const uid of recipients) {
          await createNotification({
            recipientId: uid,
            actorId: auth.id,
            type: 'NEW_ANNOUNCEMENT',
            title: `Announcement: ${created.title}`,
            message: created.description.slice(0, 120),
            entityType: 'COMMUNICATION',
            entityId: created._id.toString(),
            link: '/discussions',
          });
        }
        await recordAuditEvent({
          actorUserId: auth.id,
          action: 'ANNOUNCEMENT_PUBLISHED',
          entityType: 'USER',
          entityId: created._id.toString(),
          metadata: { title: created.title, audience: created.targetAudienceType },
        });
      }

      res.status(201).json({ success: true, data: { id: created._id.toString(), status: created.status } });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/announcements/:id',
  requirePermissions('settings:manage'),
  validateBody(updateAnnouncementSchema),
  async (req, res, next) => {
    try {
      const ann = await Announcement.findById(req.params.id);
      if (!ann) {
        res.status(404).json({ success: false, message: 'Announcement not found.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      if (typeof body.title === 'string') ann.title = body.title;
      if (typeof body.description === 'string') ann.description = body.description;
      if (typeof body.targetAudienceType === 'string') {
        ann.targetAudienceType = body.targetAudienceType as typeof ann.targetAudienceType;
      }
      if (Array.isArray(body.targetDepartmentIds)) {
        ann.targetDepartmentIds = (body.targetDepartmentIds as string[]).map(
          (id) => new mongoose.Types.ObjectId(id)
        );
      }
      if (Array.isArray(body.targetTeamIds)) {
        ann.targetTeamIds = (body.targetTeamIds as string[]).map(
          (id) => new mongoose.Types.ObjectId(id)
        );
      }
      if (Array.isArray(body.targetUserIds)) {
        ann.targetUserIds = (body.targetUserIds as string[]).map(
          (id) => new mongoose.Types.ObjectId(id)
        );
      }
      if (body.expiryDate !== undefined) {
        ann.expiryDate = body.expiryDate ? new Date(String(body.expiryDate)) : null;
      }

      await ann.save();
      res.json({ success: true, data: { id: ann._id.toString() } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/announcements/:id/publish',
  requirePermissions('settings:manage'),
  async (req, res, next) => {
    try {
      const auth = req.authUser!;
      const ann = await Announcement.findById(req.params.id);
      if (!ann) {
        res.status(404).json({ success: false, message: 'Announcement not found.' });
        return;
      }

      ann.status = 'Published';
      ann.publishedDate = new Date();
      await ann.save();

      const recipients = await resolveAnnouncementRecipients(ann);
      for (const uid of recipients) {
        await createNotification({
          recipientId: uid,
          actorId: auth.id,
          type: 'NEW_ANNOUNCEMENT',
          title: `Announcement: ${ann.title}`,
          message: ann.description.slice(0, 120),
          entityType: 'COMMUNICATION',
          entityId: ann._id.toString(),
          link: '/discussions',
        });
      }

      await recordAuditEvent({
        actorUserId: auth.id,
        action: 'ANNOUNCEMENT_PUBLISHED',
        entityType: 'USER',
        entityId: ann._id.toString(),
        metadata: { title: ann.title },
      });

      res.json({ success: true, data: { status: ann.status } });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/announcements/:id/archive',
  requirePermissions('settings:manage'),
  async (req, res, next) => {
    try {
      const ann = await Announcement.findByIdAndUpdate(
        req.params.id,
        { $set: { status: 'Archived' } },
        { new: true }
      );
      if (!ann) {
        res.status(404).json({ success: false, message: 'Announcement not found.' });
        return;
      }
      res.json({ success: true, data: { status: ann.status } });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/announcements/:id/read', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    await Announcement.findByIdAndUpdate(req.params.id, {
      $addToSet: { readByUserIds: auth.id },
    });
    res.json({ success: true, data: { read: true } });
  } catch (err) {
    next(err);
  }
});

export default router;
