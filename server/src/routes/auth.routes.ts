import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { recordAuditEvent } from '../utils/audit.js';
import {
  clearAuthCookies,
  generateOpaqueToken,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
  sha256,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/tokens.js';
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
} from '../utils/validators.js';
import { env } from '../config/env.js';

const router = Router();

function formatAuthUser(user: {
  _id: { toString(): string };
  employeeId: string;
  fullName: string;
  email?: string;
  phone?: string;
  profileImage?: string;
  designation: string;
  isLeadership?: boolean;
  employmentType?: string;
  status: string;
  joiningDate: Date | null;
  mustChangePassword?: boolean;
  departmentId?: unknown;
  primaryTeamId?: unknown;
  roleId: unknown;
}) {
  const role = user.roleId as {
    _id: { toString(): string };
    name: string;
    permissions: string[];
  };
  const department = user.departmentId as { _id: { toString(): string }; name: string } | null;
  const primaryTeam = user.primaryTeamId as { _id: { toString(): string }; name: string } | null;

  return {
    id: user._id.toString(),
    employeeId: user.employeeId,
    fullName: user.fullName,
    email: user.email ?? '',
    phone: user.phone ?? '',
    profileImage: user.profileImage ?? '',
    designation: user.designation,
    isLeadership: Boolean(user.isLeadership),
    employmentType: user.employmentType ?? 'Full-Time',
    status: user.status,
    joiningDate: user.joiningDate ? user.joiningDate.toISOString() : null,
    mustChangePassword: Boolean(user.mustChangePassword),
    role: {
      id: role._id.toString(),
      name: role.name,
      permissions: role.permissions ?? [],
    },
    department: department
      ? { id: department._id.toString(), name: department.name }
      : null,
    primaryTeam: primaryTeam
      ? { id: primaryTeam._id.toString(), name: primaryTeam.name }
      : null,
  };
}

router.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { identifier, password, rememberMe } = req.body as {
      identifier: string;
      password: string;
      rememberMe: boolean;
    };

    const normalizedEmail = identifier.trim().toLowerCase();
    const normalizedEmpId = identifier.trim().toUpperCase();

    const user = await User.findOne({
      $or: [{ email: normalizedEmail }, { employeeId: normalizedEmpId }],
    })
      .select('+passwordHash +refreshTokenHash')
      .populate('roleId', 'name permissions')
      .populate('departmentId', 'name')
      .populate('primaryTeamId', 'name');

    if (!user) {
      await recordAuditEvent({
        actorUserId: null,
        action: 'LOGIN_FAILED',
        entityType: 'AUTH',
        metadata: { reason: 'account_not_found', identifier: normalizedEmail },
      });
      res.status(401).json({
        success: false,
        message: 'Invalid Employee ID/email or password.',
      });
      return;
    }

    if (user.status !== 'ACTIVE') {
      await recordAuditEvent({
        actorUserId: user._id,
        action: 'LOGIN_BLOCKED_INACTIVE',
        entityType: 'AUTH',
        entityId: user._id.toString(),
        metadata: { employeeId: user.employeeId },
      });
      res.status(403).json({
        success: false,
        message: 'Your account is currently deactivated. Please contact an administrator.',
      });
      return;
    }

    if (!user.passwordHash) {
      res.status(401).json({
        success: false,
        message: 'Account has not been activated for sign-in yet. Request an invitation link from an administrator.',
      });
      return;
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      await recordAuditEvent({
        actorUserId: user._id,
        action: 'LOGIN_FAILED',
        entityType: 'AUTH',
        entityId: user._id.toString(),
        metadata: { reason: 'invalid_password', employeeId: user.employeeId },
      });
      res.status(401).json({
        success: false,
        message: 'Invalid Employee ID/email or password.',
      });
      return;
    }

    const roleObj = user.roleId as unknown as { name: string };
    const accessToken = signAccessToken(user._id.toString(), roleObj.name);
    const refreshToken = signRefreshToken(user._id.toString(), rememberMe);

    user.refreshTokenHash = sha256(refreshToken);
    await user.save();

    setAuthCookies(res, accessToken, refreshToken, rememberMe);

    await recordAuditEvent({
      actorUserId: user._id,
      action: 'LOGIN_SUCCESS',
      entityType: 'AUTH',
      entityId: user._id.toString(),
      metadata: { employeeId: user.employeeId, rememberMe },
    });

    res.json({
      success: true,
      data: {
        user: formatAuthUser(user),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const refreshCookie = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    let actorId: string | null = null;

    if (refreshCookie) {
      try {
        const decoded = verifyRefreshToken(refreshCookie);
        actorId = decoded.sub;
        await User.findByIdAndUpdate(decoded.sub, { refreshTokenHash: null });
      } catch {
        // Proceed to clear cookies even if refresh token already expired
      }
    }

    clearAuthCookies(res);

    if (actorId) {
      await recordAuditEvent({
        actorUserId: actorId,
        action: 'LOGOUT',
        entityType: 'AUTH',
        entityId: actorId,
      });
    }

    res.json({ success: true, message: 'Signed out successfully.' });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', async (req, res, next) => {
  try {
    const refreshCookie = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    if (!refreshCookie) {
      res.status(401).json({ success: false, message: 'Refresh token missing.' });
      return;
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(refreshCookie);
    } catch {
      clearAuthCookies(res);
      res.status(401).json({ success: false, message: 'Invalid or expired refresh token.' });
      return;
    }

    const user = await User.findById(decoded.sub)
      .select('+refreshTokenHash')
      .populate('roleId', 'name permissions')
      .populate('departmentId', 'name')
      .populate('primaryTeamId', 'name');

    if (!user || user.status !== 'ACTIVE' || user.refreshTokenHash !== sha256(refreshCookie)) {
      clearAuthCookies(res);
      res.status(401).json({ success: false, message: 'Session revoked or expired.' });
      return;
    }

    const roleObj = user.roleId as unknown as { name: string };
    const newAccessToken = signAccessToken(user._id.toString(), roleObj.name);
    const newRefreshToken = signRefreshToken(user._id.toString(), false);

    user.refreshTokenHash = sha256(newRefreshToken);
    await user.save();

    setAuthCookies(res, newAccessToken, newRefreshToken, false);

    res.json({
      success: true,
      data: { user: formatAuthUser(user) },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/forgot-password', validateBody(forgotPasswordSchema), async (req, res, next) => {
  try {
    const { email } = req.body as { email: string };
    const user = await User.findOne({ email: email.toLowerCase() });

    let devResetToken: string | undefined;

    if (user && user.status === 'ACTIVE') {
      const rawToken = generateOpaqueToken(32);
      user.resetPasswordTokenHash = sha256(rawToken);
      user.resetPasswordExpiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 min single-use
      await user.save();

      await recordAuditEvent({
        actorUserId: user._id,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'AUTH',
        entityId: user._id.toString(),
        metadata: { email: user.email },
      });

      if (!env.isProd) {
        devResetToken = rawToken;
      }
    }

    res.json({
      success: true,
      message:
        'If an active account exists with that email address, a password reset link has been generated.',
      ...(devResetToken ? { devResetToken } : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/reset-password', validateBody(resetPasswordSchema), async (req, res, next) => {
  try {
    const { token, password } = req.body as { token: string; password: string };
    const tokenHash = sha256(token);

    const user = await User.findOne({
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpiresAt: { $gt: new Date() },
    }).select('+resetPasswordTokenHash +resetPasswordExpiresAt +passwordHash');

    if (!user) {
      res.status(400).json({
        success: false,
        message: 'Password reset token is invalid or has expired.',
      });
      return;
    }

    user.passwordHash = await bcrypt.hash(password, 12);
    user.resetPasswordTokenHash = null;
    user.resetPasswordExpiresAt = null;
    user.refreshTokenHash = null;
    user.mustChangePassword = false;
    await user.save();

    await recordAuditEvent({
      actorUserId: user._id,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'AUTH',
      entityId: user._id.toString(),
      metadata: { employeeId: user.employeeId },
    });

    res.json({
      success: true,
      message: 'Password updated successfully. You may now sign in with your new password.',
    });
  } catch (err) {
    next(err);
  }
});

router.get('/admins', requireAuth, async (_req, res, next) => {
  try {
    const adminRole = await Role.findOne({ name: 'ADMIN' }).select('_id name').lean();
    if (!adminRole) {
      res.json({ success: true, data: { items: [] } });
      return;
    }

    const admins = await User.find({ roleId: adminRole._id, status: 'ACTIVE' })
      .sort({ isLeadership: -1, employeeId: 1 })
      .select('employeeId fullName designation isLeadership profileImage status')
      .lean();

    res.json({
      success: true,
      data: {
        items: admins.map((a) => ({
          id: a._id.toString(),
          employeeId: a.employeeId,
          fullName: a.fullName,
          designation: a.designation,
          isLeadership: Boolean(a.isLeadership),
          profileImage: a.profileImage ?? '',
          role: 'ADMIN',
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/switch-founder', async (req, res, next) => {
  try {
    if (env.isProd || process.env.AUTH_BYPASS !== 'true') {
      res.status(403).json({
        success: false,
        message: 'Founder workspace switch is disabled when authentication enforcement is active.',
      });
      return;
    }

    const { userId } = (req.body ?? {}) as { userId?: string };
    const resolvedId = String(userId ?? '').trim();
    if (!resolvedId) {
      res.status(400).json({ success: false, message: 'Valid Admin userId is required.' });
      return;
    }

    const adminRole = await Role.findOne({ name: 'ADMIN' }).select('_id').lean();
    const target = await User.findOne({
      _id: resolvedId,
      status: 'ACTIVE',
      ...(adminRole ? { roleId: adminRole._id } : {}),
    })
      .populate('roleId', 'name permissions')
      .populate('departmentId', 'name')
      .populate('primaryTeamId', 'name');

    if (!target) {
      res.status(404).json({ success: false, message: 'Founder Admin profile not found.' });
      return;
    }

    res.cookie('sai_dev_admin_id', target._id.toString(), {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      data: { user: formatAuthUser(target) },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.authUser!.id)
      .populate('roleId', 'name permissions')
      .populate('departmentId', 'name')
      .populate('primaryTeamId', 'name');

    if (!user) {
      res.status(401).json({ success: false, message: 'User not found.' });
      return;
    }

    res.json({
      success: true,
      data: { user: formatAuthUser(user) },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
