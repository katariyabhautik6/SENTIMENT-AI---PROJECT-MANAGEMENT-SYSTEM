import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requirePermissions } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { DEFAULT_WORKFLOW_STAGES } from '../models/Project.js';
import { ProjectTemplate } from '../models/ProjectTemplate.js';
import { recordAuditEvent } from '../utils/audit.js';
import {
  createProjectTemplateSchema,
  updateProjectTemplateSchema,
} from '../utils/validators.js';

const router = Router();

router.use(requireAuth);

function serializeTemplate(t: Record<string, unknown>) {
  return {
    id: (t._id as { toString(): string }).toString(),
    name: t.name,
    projectType: t.projectType,
    description: t.description ?? '',
    workflowStages: t.workflowStages ?? [],
    defaultPriority: t.defaultPriority,
    checklist: t.checklist ?? [],
    milestones: t.milestones ?? [],
    isActive: Boolean(t.isActive),
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

router.get('/', async (req, res, next) => {
  try {
    const activeOnly = req.query.activeOnly === 'true';
    const filter = activeOnly ? { isActive: true } : {};

    const templates = await ProjectTemplate.find(filter).sort({ name: 1 }).lean();

    res.json({
      success: true,
      data: {
        items: templates.map((t) => serializeTemplate(t as unknown as Record<string, unknown>)),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requirePermissions('projects:manage'),
  validateBody(createProjectTemplateSchema),
  async (req, res, next) => {
    try {
      const body = req.body as {
        name: string;
        projectType: string;
        description: string;
        workflowStages?: string[];
        defaultPriority: 'Low' | 'Medium' | 'High' | 'Urgent';
        checklist: string[];
        milestones: { title: string; offsetDays: number }[];
        isActive: boolean;
      };

      const created = await ProjectTemplate.create({
        name: body.name,
        projectType: body.projectType,
        description: body.description,
        workflowStages:
          body.workflowStages && body.workflowStages.length >= 2
            ? body.workflowStages
            : [...DEFAULT_WORKFLOW_STAGES],
        defaultPriority: body.defaultPriority,
        checklist: body.checklist,
        milestones: body.milestones,
        createdBy: req.authUser!.id,
        isActive: body.isActive,
      });

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: 'PROJECT_TEMPLATE_CREATED',
        entityType: 'PROJECT',
        entityId: created._id.toString(),
        metadata: { name: created.name, projectType: created.projectType },
      });

      res.status(201).json({
        success: true,
        data: { template: serializeTemplate(created.toObject() as unknown as Record<string, unknown>) },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id', async (req, res, next) => {
  try {
    const template = await ProjectTemplate.findById(req.params.id).lean();
    if (!template) {
      res.status(404).json({ success: false, message: 'Project template not found.' });
      return;
    }

    res.json({
      success: true,
      data: { template: serializeTemplate(template as unknown as Record<string, unknown>) },
    });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id',
  requirePermissions('projects:manage'),
  validateBody(updateProjectTemplateSchema),
  async (req, res, next) => {
    try {
      const template = await ProjectTemplate.findById(req.params.id);
      if (!template) {
        res.status(404).json({ success: false, message: 'Project template not found.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      if (typeof body.name === 'string') template.name = body.name;
      if (typeof body.projectType === 'string') {
        template.projectType = body.projectType as typeof template.projectType;
      }
      if (typeof body.description === 'string') template.description = body.description;
      if (Array.isArray(body.workflowStages)) {
        template.workflowStages = body.workflowStages as string[];
      }
      if (typeof body.defaultPriority === 'string') {
        template.defaultPriority = body.defaultPriority as typeof template.defaultPriority;
      }
      if (Array.isArray(body.checklist)) {
        template.checklist = body.checklist as string[];
      }
      if (Array.isArray(body.milestones)) {
        template.milestones = body.milestones as typeof template.milestones;
      }
      if (typeof body.isActive === 'boolean') template.isActive = body.isActive;

      await template.save();

      res.json({
        success: true,
        data: { template: serializeTemplate(template.toObject() as unknown as Record<string, unknown>) },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post('/:id/duplicate', requirePermissions('projects:manage'), async (req, res, next) => {
  try {
    const source = await ProjectTemplate.findById(req.params.id).lean();
    if (!source) {
      res.status(404).json({ success: false, message: 'Template not found.' });
      return;
    }

    let candidateName = `${source.name} (Copy)`;
    let suffix = 2;
    while (await ProjectTemplate.exists({ name: candidateName })) {
      candidateName = `${source.name} (Copy ${suffix++})`;
    }

    const duplicated = await ProjectTemplate.create({
      name: candidateName,
      projectType: source.projectType,
      description: source.description,
      workflowStages: [...source.workflowStages],
      defaultPriority: source.defaultPriority,
      checklist: [...source.checklist],
      milestones: source.milestones.map((m) => ({
        title: m.title,
        offsetDays: m.offsetDays,
      })),
      createdBy: req.authUser!.id,
      isActive: true,
    });

    res.status(201).json({
      success: true,
      data: { template: serializeTemplate(duplicated.toObject() as unknown as Record<string, unknown>) },
    });
  } catch (err) {
    next(err);
  }
});

const templateStatusSchema = z.object({ isActive: z.boolean() });

router.patch(
  '/:id/status',
  requirePermissions('projects:manage'),
  validateBody(templateStatusSchema),
  async (req, res, next) => {
    try {
      const { isActive } = req.body as { isActive: boolean };
      const updated = await ProjectTemplate.findByIdAndUpdate(
        req.params.id,
        { $set: { isActive } },
        { new: true }
      ).lean();

      if (!updated) {
        res.status(404).json({ success: false, message: 'Template not found.' });
        return;
      }

      res.json({
        success: true,
        data: { template: serializeTemplate(updated as unknown as Record<string, unknown>) },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
