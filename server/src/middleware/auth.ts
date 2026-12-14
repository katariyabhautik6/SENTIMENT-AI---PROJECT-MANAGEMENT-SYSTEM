import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { ACCESS_COOKIE_NAME, clearAuthCookies, verifyAccessToken } from '../utils/tokens.js';

export interface AuthUserContext {
  id: string;
  employeeId: string;
  fullName: string;
  email: string;
  roleId: string;
  roleName: string;
  permissions: string[];
  departmentId: string | null;
  primaryTeamId: string | null;
  status: 'ACTIVE' | 'INACTIVE';
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUserContext;
    }
  }
}

async function resolveDevBypassUser(req: Request): Promise<AuthUserContext | null> {
  if (env.isProd || process.env.AUTH_BYPASS !== 'true') {
    return null;
  }

  const adminRole = await Role.findOne({ name: 'ADMIN' }).select('_id').lean();
  const selectedAdminId = String(req.cookies?.sai_dev_admin_id ?? '').trim();

  let fallbackUser = null;
  if (selectedAdminId && /^[a-f\d]{24}$/i.test(selectedAdminId)) {
    fallbackUser = await User.findOne({
      _id: selectedAdminId,
      status: 'ACTIVE',
      ...(adminRole ? { roleId: adminRole._id } : {}),
    })
      .populate('roleId', 'name permissions')
      .lean();
  }

  if (!fallbackUser) {
    fallbackUser = await User.findOne({
      status: 'ACTIVE',
      ...(adminRole ? { roleId: adminRole._id } : {}),
    })
      .sort({ isLeadership: -1, employeeId: 1 })
      .populate('roleId', 'name permissions')
      .lean();
  }

  if (!fallbackUser) return null;

  const roleObj = fallbackUser.roleId as unknown as {
    _id: { toString(): string };
    name: string;
    permissions: string[];
  };

  return {
    id: fallbackUser._id.toString(),
    employeeId: fallbackUser.employeeId,
    fullName: fallbackUser.fullName,
    email: fallbackUser.email ?? '',
    roleId: roleObj._id.toString(),
    roleName: roleObj.name,
    permissions: roleObj.permissions ?? [],
    departmentId: fallbackUser.departmentId ? fallbackUser.departmentId.toString() : null,
    primaryTeamId: fallbackUser.primaryTeamId ? fallbackUser.primaryTeamId.toString() : null,
    status: fallbackUser.status,
  };
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

    const token = cookieToken || bearerToken;
    if (!token) {
      const bypass = await resolveDevBypassUser(req);
      if (bypass) {
        req.authUser = bypass;
        next();
        return;
      }

      res.status(401).json({
        success: false,
        message: 'Authentication required. Please sign in.',
      });
      return;
    }

    const decoded = verifyAccessToken(token);
    const user = await User.findById(decoded.sub)
      .populate('roleId', 'name permissions')
      .lean();

    if (!user) {
      const bypass = await resolveDevBypassUser(req);
      if (bypass) {
        clearAuthCookies(res);
        req.authUser = bypass;
        next();
        return;
      }

      res.status(401).json({
        success: false,
        message: 'Session invalid. Account no longer exists.',
      });
      return;
    }

    if (user.status !== 'ACTIVE') {
      res.status(403).json({
        success: false,
        message: 'Account is deactivated. Contact your administrator.',
      });
      return;
    }

    const populatedRole = user.roleId as unknown as {
      _id: { toString(): string };
      name: string;
      permissions: string[];
    };

    req.authUser = {
      id: user._id.toString(),
      employeeId: user.employeeId,
      fullName: user.fullName,
      email: user.email ?? '',
      roleId: populatedRole._id.toString(),
      roleName: populatedRole.name,
      permissions: populatedRole.permissions ?? [],
      departmentId: user.departmentId ? user.departmentId.toString() : null,
      primaryTeamId: user.primaryTeamId ? user.primaryTeamId.toString() : null,
      status: user.status,
    };

    next();
  } catch {
    const bypass = await resolveDevBypassUser(req);
    if (bypass) {
      clearAuthCookies(res);
      req.authUser = bypass;
      next();
      return;
    }

    res.status(401).json({
      success: false,
      message: 'Session expired or invalid. Please sign in again.',
    });
  }
}

export function requirePermissions(...required: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ success: false, message: 'Authentication required.' });
      return;
    }

    if (req.authUser.roleName === 'ADMIN') {
      next();
      return;
    }

    const userPerms = new Set(req.authUser.permissions);
    const hasAny = required.some((perm) => userPerms.has(perm));

    if (!hasAny) {
      res.status(403).json({
        success: false,
        message: 'You do not have permission to perform this action.',
      });
      return;
    }

    next();
  };
}
