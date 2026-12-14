import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { Notification } from '../models/Notification.js';

const router = Router();

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const category = String(req.query.category ?? '').trim();
    const unreadOnly = req.query.unreadOnly === 'true';
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20)));

    const filter: Record<string, unknown> = { recipientId: auth.id };
    if (category) filter.category = category;
    if (unreadOnly) filter.read = false;

    const [total, unreadCount, items] = await Promise.all([
      Notification.countDocuments(filter),
      Notification.countDocuments({ recipientId: auth.id, read: false }),
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    res.json({
      success: true,
      data: {
        items: items.map((n) => ({
          id: n._id.toString(),
          type: n.type,
          category: n.category ?? 'SYSTEM',
          title: n.title,
          message: n.message,
          entityType: n.entityType,
          entityId: n.entityId,
          link: n.link,
          read: n.read,
          createdAt: n.createdAt,
        })),
        unreadCount,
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

router.patch('/:id/read', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    await Notification.updateOne(
      { _id: req.params.id, recipientId: auth.id },
      { $set: { read: true } }
    );
    res.json({ success: true, data: { read: true } });
  } catch (err) {
    next(err);
  }
});

router.post('/read-all', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    await Notification.updateMany(
      { recipientId: auth.id, read: false },
      { $set: { read: true } }
    );
    res.json({ success: true, data: { updated: true } });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const auth = req.authUser!;
    const result = await Notification.deleteOne({ _id: req.params.id, recipientId: auth.id });
    if (result.deletedCount === 0) {
      res.status(404).json({ success: false, message: 'Notification not found.' });
      return;
    }
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
});

export default router;
