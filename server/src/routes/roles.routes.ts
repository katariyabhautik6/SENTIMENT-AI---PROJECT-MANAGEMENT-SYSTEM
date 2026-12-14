import { Router } from 'express';
import { requireAuth, requirePermissions } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { recordAuditEvent } from '../utils/audit.js';
import { createRoleSchema, updateRoleSchema } from '../utils/validators.js';

const router = Router();

router.use(requireAuth);

router.get('/', requirePermissions('roles:read', 'users:read', 'users:manage'), async (_req, res, next) => {
  try {
    const [roles, counts] = await Promise.all([
      Role.find().sort({ isSystemRole: -1, name: 1 }).lean(),
      User.aggregate<{ _id: unknown; count: number }>([
        { $group: { _id: '$roleId', count: { $sum: 1 } } },
      ]),
    ]);

    const countMap = new Map<string, number>();
    for (const c of counts) {
      if (c._id) countMap.set(String(c._id), c.count);
    }

    res.json({
      success: true,
      data: {
        items: roles.map((r) => ({
          id: r._id.toString(),
          name: r.name,
          description: r.description,
          permissions: r.permissions,
          isSystemRole: r.isSystemRole,
          userCount: countMap.get(r._id.toString()) ?? 0,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requirePermissions('roles:manage'),
  validateBody(createRoleSchema),
  async (req, res, next) => {
    try {
      const { name, description, permissions } = req.body as {
        name: string;
        description: string;
        permissions: string[];
      };

      const role = await Role.create({
        name: name.toUpperCase(),
        description,
        permissions: [...new Set(permissions)],
        isSystemRole: false,
      });

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: 'ROLE_CREATED',
        entityType: 'ROLE',
        entityId: role._id.toString(),
        metadata: { name: role.name },
      });

      res.status(201).json({
        success: true,
        data: {
          role: {
            id: role._id.toString(),
            name: role.name,
            description: role.description,
            permissions: role.permissions,
            isSystemRole: role.isSystemRole,
            userCount: 0,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requirePermissions('roles:manage'),
  validateBody(updateRoleSchema),
  async (req, res, next) => {
    try {
      const role = await Role.findById(req.params.id);
      if (!role) {
        res.status(404).json({ success: false, message: 'Role not found.' });
        return;
      }

      const { description, permissions } = req.body as {
        description?: string;
        permissions?: string[];
      };

      if (description !== undefined) role.description = description;
      if (permissions !== undefined) role.permissions = [...new Set(permissions)];

      await role.save();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: 'ROLE_UPDATED',
        entityType: 'ROLE',
        entityId: role._id.toString(),
        metadata: { name: role.name, permissionCount: role.permissions.length },
      });

      res.json({
        success: true,
        data: {
          role: {
            id: role._id.toString(),
            name: role.name,
            description: role.description,
            permissions: role.permissions,
            isSystemRole: role.isSystemRole,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
