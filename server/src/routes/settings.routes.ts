import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { requireAuth, requirePermissions } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { User } from '../models/User.js';
import { WorkspaceSettings } from '../models/WorkspaceSettings.js';
import { recordAuditEvent } from '../utils/audit.js';
import { strongPasswordSchema } from '../utils/validators.js';

const router = Router();

router.use(requireAuth);

const updateUserSettingsSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(25).optional(),
  profileImage: z.string().trim().max(500).optional(),
  themePreference: z.enum(['light', 'dark']).optional(),
  notificationPreferences: z
    .object({
      inApp: z.boolean(),
      taskAlerts: z.boolean(),
      dwrAlerts: z.boolean(),
      announcementAlerts: z.boolean(),
      discussionAlerts: z.boolean(),
    })
    .optional(),
});

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, 'Confirm your new password'),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'New passwords do not match',
    path: ['confirmPassword'],
  });

const updateAdminSettingsSchema = z.object({
  companyName: z.string().trim().min(2).max(100).optional(),
  companyLogo: z.string().trim().max(500).optional(),
  projectDefaults: z
    .object({
      defaultVisibility: z.enum(['Private', 'Team', 'Restricted', 'Company-wide']),
      defaultPriority: z.enum(['Low', 'Medium', 'High', 'Urgent']),
    })
    .optional(),
  taskDefaults: z
    .object({
      defaultPriority: z.enum(['Low', 'Medium', 'High', 'Urgent']),
      requireReviewForCompletion: z.boolean(),
    })
    .optional(),
  notificationDefaults: z
    .object({
      realtimeSocketEnabled: z.boolean(),
      dueSoonHoursWindow: z.coerce.number().min(1).max(168),
    })
    .optional(),
  securityConfig: z
    .object({
      sessionAccessMinutes: z.coerce.number().min(5).max(120),
      maxUploadMb: z.coerce.number().min(1).max(50),
      enforceStrictOriginCheck: z.boolean(),
    })
    .optional(),
});

router.get('/me', async (req, res, next) => {
  try {
    const user = await User.findById(req.authUser!.id)
      .select('fullName phone profileImage themePreference notificationPreferences')
      .lean();

    res.json({
      success: true,
      data: {
        settings: user ?? {
          themePreference: 'light',
          notificationPreferences: {
            inApp: true,
            taskAlerts: true,
            dwrAlerts: true,
            announcementAlerts: true,
            discussionAlerts: true,
          },
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/me', validateBody(updateUserSettingsSchema), async (req, res, next) => {
  try {
    const user = await User.findById(req.authUser!.id);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found.' });
      return;
    }

    const body = req.body as z.infer<typeof updateUserSettingsSchema>;
    if (body.fullName !== undefined) user.fullName = body.fullName;
    if (body.phone !== undefined) user.phone = body.phone;
    if (body.profileImage !== undefined) user.profileImage = body.profileImage;
    if (body.themePreference !== undefined) user.themePreference = body.themePreference;
    if (body.notificationPreferences !== undefined) {
      user.notificationPreferences = body.notificationPreferences;
    }

    await user.save();

    res.json({
      success: true,
      data: {
        settings: {
          fullName: user.fullName,
          phone: user.phone,
          profileImage: user.profileImage,
          themePreference: user.themePreference,
          notificationPreferences: user.notificationPreferences,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', validateBody(changePasswordSchema), async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;
    const user = await User.findById(req.authUser!.id).select('+passwordHash');
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found.' });
      return;
    }

    const valid = user.passwordHash
      ? await bcrypt.compare(currentPassword, user.passwordHash)
      : false;
    if (!valid) {
      res.status(400).json({ success: false, message: 'Current password is incorrect.' });
      return;
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.mustChangePassword = false;
    await user.save();

    await recordAuditEvent({
      actorUserId: user._id,
      action: 'PASSWORD_CHANGED',
      entityType: 'AUTH',
      entityId: user._id.toString(),
    });

    res.json({ success: true, message: 'Password changed successfully.' });
  } catch (err) {
    next(err);
  }
});

router.get('/admin', async (_req, res, next) => {
  try {
    const settings = await WorkspaceSettings.findOneAndUpdate(
      { key: 'default' },
      { $setOnInsert: { key: 'default', companyName: 'SENTIMENT AI' } },
      { upsert: true, new: true }
    ).lean();

    res.json({ success: true, data: { settings } });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/admin',
  requirePermissions('settings:manage'),
  validateBody(updateAdminSettingsSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof updateAdminSettingsSchema>;
      const updated = await WorkspaceSettings.findOneAndUpdate(
        { key: 'default' },
        { $set: body },
        { upsert: true, new: true }
      ).lean();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: 'ADMIN_SETTINGS_UPDATED',
        entityType: 'USER',
        entityId: 'default',
        metadata: { companyName: updated?.companyName },
      });

      res.json({ success: true, data: { settings: updated } });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
