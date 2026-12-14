import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth, requirePermissions } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Department } from '../models/Department.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';
import { recordAuditEvent } from '../utils/audit.js';
import {
  createDepartmentSchema,
  updateDepartmentSchema,
  updateStatusSchema,
} from '../utils/validators.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  requirePermissions('departments:read', 'departments:manage', 'users:read'),
  async (req, res, next) => {
    try {
      const search = String(req.query.search ?? '').trim();
      const status = String(req.query.status ?? '').trim();

      const filter: Record<string, unknown> = {};
      if (search) {
        const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        filter.$or = [{ name: regex }, { description: regex }];
      }
      if (status === 'ACTIVE' || status === 'INACTIVE') {
        filter.status = status;
      }

      const [departments, employeeCounts] = await Promise.all([
        Department.find(filter)
          .populate('departmentHeadId', 'fullName employeeId designation')
          .sort({ name: 1 })
          .lean(),
        User.aggregate<{ _id: unknown; count: number }>([
          { $match: { departmentId: { $ne: null } } },
          { $group: { _id: '$departmentId', count: { $sum: 1 } } },
        ]),
      ]);

      const countMap = new Map<string, number>();
      for (const c of employeeCounts) {
        if (c._id) countMap.set(String(c._id), c.count);
      }

      res.json({
        success: true,
        data: {
          items: departments.map((dept) => {
            const head = dept.departmentHeadId as unknown as {
              _id: { toString(): string };
              fullName: string;
              employeeId: string;
              designation: string;
            } | null;

            return {
              id: dept._id.toString(),
              name: dept.name,
              description: dept.description,
              departmentHead: head
                ? {
                    id: head._id.toString(),
                    fullName: head.fullName,
                    employeeId: head.employeeId,
                    designation: head.designation,
                  }
                : null,
              employeeCount: countMap.get(dept._id.toString()) ?? 0,
              status: dept.status,
              createdAt: dept.createdAt,
              updatedAt: dept.updatedAt,
            };
          }),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requirePermissions('departments:manage'),
  validateBody(createDepartmentSchema),
  async (req, res, next) => {
    try {
      const { name, description, departmentHeadId, status } = req.body as {
        name: string;
        description: string;
        departmentHeadId: string | null;
        status: 'ACTIVE' | 'INACTIVE';
      };

      const created = await Department.create({
        name,
        description,
        departmentHeadId: departmentHeadId || null,
        status,
      });

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: 'DEPARTMENT_CREATED',
        entityType: 'DEPARTMENT',
        entityId: created._id.toString(),
        metadata: { name: created.name },
      });

      const populated = await Department.findById(created._id)
        .populate('departmentHeadId', 'fullName employeeId designation')
        .lean();

      res.status(201).json({
        success: true,
        data: { department: populated },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requirePermissions('departments:manage'),
  validateBody(updateDepartmentSchema),
  async (req, res, next) => {
    try {
      const dept = await Department.findById(req.params.id);
      if (!dept) {
        res.status(404).json({ success: false, message: 'Department not found.' });
        return;
      }

      const { name, description, departmentHeadId } = req.body as {
        name?: string;
        description?: string;
        departmentHeadId?: string | null;
      };

      if (name !== undefined) dept.name = name;
      if (description !== undefined) dept.description = description;
      if (departmentHeadId !== undefined) {
        dept.departmentHeadId = departmentHeadId
          ? new mongoose.Types.ObjectId(departmentHeadId)
          : null;
      }

      await dept.save();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: 'DEPARTMENT_UPDATED',
        entityType: 'DEPARTMENT',
        entityId: dept._id.toString(),
        metadata: { name: dept.name },
      });

      res.json({ success: true, data: { department: dept } });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/status',
  requirePermissions('departments:manage'),
  validateBody(updateStatusSchema),
  async (req, res, next) => {
    try {
      const dept = await Department.findById(req.params.id);
      if (!dept) {
        res.status(404).json({ success: false, message: 'Department not found.' });
        return;
      }

      const { status } = req.body as { status: 'ACTIVE' | 'INACTIVE' };
      const [activeEmployees, activeTeams] = await Promise.all([
        User.countDocuments({ departmentId: dept._id, status: 'ACTIVE' }),
        Team.countDocuments({ departmentId: dept._id, status: 'ACTIVE' }),
      ]);

      dept.status = status;
      await dept.save();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: status === 'INACTIVE' ? 'DEPARTMENT_DEACTIVATED' : 'DEPARTMENT_REACTIVATED',
        entityType: 'DEPARTMENT',
        entityId: dept._id.toString(),
        metadata: { name: dept.name, activeEmployees, activeTeams },
      });

      res.json({
        success: true,
        data: {
          department: dept,
          activeEmployees,
          activeTeams,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// Explicitly prevent hard deletion of departments that are in use
router.delete('/:id', requirePermissions('departments:manage'), async (req, res, next) => {
  try {
    const deptId = req.params.id;
    const [empCount, teamCount] = await Promise.all([
      User.countDocuments({ departmentId: deptId }),
      Team.countDocuments({ departmentId: deptId }),
    ]);

    if (empCount > 0 || teamCount > 0) {
      res.status(409).json({
        success: false,
        message:
          'Cannot delete a department that has assigned employees or teams. Use safe deactivation instead.',
      });
      return;
    }

    res.status(405).json({
      success: false,
      message: 'Departments are preserved for audit integrity. Deactivate the department instead.',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
