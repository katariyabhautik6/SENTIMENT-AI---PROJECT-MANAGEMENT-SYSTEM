import { Router } from 'express';
import { requireAuth, requirePermissions } from '../middleware/auth.js';
import { AuditLog } from '../models/AuditLog.js';

const router = Router();

router.use(requireAuth);

router.get('/', requirePermissions('audit:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20)));
    const entityType = String(req.query.entityType ?? '').trim();

    const filter: Record<string, unknown> = {};
    if (entityType) filter.entityType = entityType;

    const [total, logs] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.find(filter)
        .populate('actorUserId', 'fullName employeeId email')
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    res.json({
      success: true,
      data: {
        items: logs.map((log) => {
          const actor = log.actorUserId as unknown as {
            _id: { toString(): string };
            fullName: string;
            employeeId: string;
          } | null;

          return {
            id: log._id.toString(),
            action: log.action,
            entityType: log.entityType,
            entityId: log.entityId,
            metadata: log.metadata,
            timestamp: log.timestamp,
            actor: actor
              ? {
                  id: actor._id.toString(),
                  fullName: actor.fullName,
                  employeeId: actor.employeeId,
                }
              : null,
          };
        }),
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

export default router;
