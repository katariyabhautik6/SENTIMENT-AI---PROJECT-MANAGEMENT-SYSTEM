import { Router } from 'express';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { requireAuth, requirePermissions } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { AuditLog } from '../models/AuditLog.js';
import { Department } from '../models/Department.js';
import { Project } from '../models/Project.js';
import { Role } from '../models/Role.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';
import { recordAuditEvent } from '../utils/audit.js';
import { generateOpaqueToken, sha256 } from '../utils/tokens.js';
import {
  createUserSchema,
  updateStatusSchema,
  updateUserSchema,
} from '../utils/validators.js';

const router = Router();

router.use(requireAuth);

function serializeUser(u: Record<string, unknown>) {
  const role = u.roleId as { _id: { toString(): string }; name: string } | null;
  const department = u.departmentId as { _id: { toString(): string }; name: string } | null;
  const primaryTeam = u.primaryTeamId as { _id: { toString(): string }; name: string } | null;

  return {
    id: (u._id as { toString(): string }).toString(),
    employeeId: u.employeeId,
    fullName: u.fullName,
    email: (u.email as string | undefined) ?? '',
    phone: (u.phone as string | undefined) ?? '',
    profileImage: (u.profileImage as string | undefined) ?? '',
    designation: u.designation,
    isLeadership: Boolean(u.isLeadership),
    employmentType: (u.employmentType as string | undefined) ?? 'Full-Time',
    status: u.status,
    joiningDate: u.joiningDate ?? null,
    accountActivated: Boolean(u.passwordHash),
    mustChangePassword: Boolean(u.mustChangePassword),
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    role: role ? { id: role._id.toString(), name: role.name } : null,
    department: department ? { id: department._id.toString(), name: department.name } : null,
    primaryTeam: primaryTeam ? { id: primaryTeam._id.toString(), name: primaryTeam.name } : null,
  };
}

export async function generateNextEmployeeId(): Promise<string> {
  const docs = await User.find().select('employeeId').lean();
  let maxNum = 0;
  for (const d of docs) {
    const match = /^SAI-(\d+)$/i.exec(d.employeeId ?? '');
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  let candidate = `SAI-${String(maxNum + 1).padStart(3, '0')}`;
  while (await User.exists({ employeeId: candidate })) {
    maxNum += 1;
    candidate = `SAI-${String(maxNum + 1).padStart(3, '0')}`;
  }
  return candidate;
}

// GET /api/users — Paginated employee directory with summary & department counts
router.get('/', requirePermissions('users:read', 'users:manage'), async (req, res, next) => {
  try {
    const search = String(req.query.search ?? '').trim();
    const departmentId = String(req.query.departmentId ?? '').trim();
    const roleId = String(req.query.roleId ?? '').trim();
    const designation = String(req.query.designation ?? '').trim();
    const status = String(req.query.status ?? '').trim();
    const isLeadershipParam = String(req.query.isLeadership ?? '').trim();
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 10)));

    const filter: Record<string, unknown> = {};

    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { fullName: regex },
        { email: regex },
        { employeeId: regex },
        { designation: regex },
      ];
    }

    if (departmentId && mongoose.isValidObjectId(departmentId)) {
      filter.departmentId = departmentId;
    }

    if (roleId && mongoose.isValidObjectId(roleId)) {
      filter.roleId = roleId;
    }

    if (designation) {
      filter.designation = new RegExp(`^${designation.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }

    if (status === 'ACTIVE' || status === 'INACTIVE') {
      filter.status = status;
    }

    if (isLeadershipParam === 'true') {
      filter.isLeadership = true;
    } else if (isLeadershipParam === 'false') {
      filter.isLeadership = { $ne: true };
    }

    const [total, docs, totalEmployees, activeEmployees, leadershipCount, allDesignations, deptAgg] =
      await Promise.all([
        User.countDocuments(filter),
        User.find(filter)
          .select('+passwordHash')
          .populate('roleId', 'name')
          .populate('departmentId', 'name')
          .populate('primaryTeamId', 'name')
          .sort({ isLeadership: -1, employeeId: 1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        User.countDocuments(),
        User.countDocuments({ status: 'ACTIVE' }),
        User.countDocuments({ isLeadership: true }),
        User.distinct('designation'),
        User.aggregate<{ _id: mongoose.Types.ObjectId | null; count: number }>([
          { $group: { _id: '$departmentId', count: { $sum: 1 } } },
        ]),
      ]);

    const deptIds = deptAgg.map((d) => d._id).filter(Boolean) as mongoose.Types.ObjectId[];
    const deptDocs = await Department.find({ _id: { $in: deptIds } }).select('name').lean();
    const deptNameMap = new Map(deptDocs.map((d) => [d._id.toString(), d.name]));

    const departmentCounts = deptAgg
      .map((row) => ({
        departmentId: row._id ? row._id.toString() : null,
        departmentName: row._id ? deptNameMap.get(row._id.toString()) ?? 'Other' : 'Unassigned',
        count: row.count,
      }))
      .sort((a, b) => b.count - a.count || a.departmentName.localeCompare(b.departmentName));

    res.json({
      success: true,
      data: {
        items: docs.map((d) => serializeUser(d as unknown as Record<string, unknown>)),
        summary: {
          totalEmployees,
          activeEmployees,
          leadershipCount,
          departmentCounts,
          designations: (allDesignations as string[]).filter(Boolean).sort((a, b) => a.localeCompare(b)),
        },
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

// POST /api/users — Admin creates employee (auto ID, no auto-invented passwords)
router.post(
  '/',
  requirePermissions('users:manage'),
  validateBody(createUserSchema),
  async (req, res, next) => {
    try {
      const body = req.body as {
        employeeId?: string;
        fullName: string;
        email?: string;
        phone: string;
        profileImage: string;
        departmentId: string | null;
        primaryTeamId: string | null;
        designation: string;
        roleId: string;
        isLeadership: boolean;
        employmentType: 'Full-Time' | 'Intern' | 'Contract';
        joiningDate: string | null;
        status: 'ACTIVE' | 'INACTIVE';
        sendInvite: boolean;
        temporaryPassword?: string;
      };

      const resolvedEmployeeId = body.employeeId
        ? body.employeeId.toUpperCase()
        : await generateNextEmployeeId();

      const [existingEmpId, existingEmail, roleDoc] = await Promise.all([
        User.findOne({ employeeId: resolvedEmployeeId }).lean(),
        body.email ? User.findOne({ email: body.email.toLowerCase() }).lean() : Promise.resolve(null),
        Role.findById(body.roleId).lean(),
      ]);

      if (existingEmpId) {
        res.status(409).json({
          success: false,
          message: `Employee ID "${resolvedEmployeeId}" is already assigned.`,
        });
        return;
      }

      if (existingEmail) {
        res.status(409).json({
          success: false,
          message: `Email "${body.email}" is already registered.`,
        });
        return;
      }

      if (!roleDoc) {
        res.status(400).json({ success: false, message: 'Selected role does not exist.' });
        return;
      }

      if (body.sendInvite && !body.email) {
        res.status(400).json({
          success: false,
          message: 'An email address is required to send an onboarding invitation.',
        });
        return;
      }

      const passwordHash = body.temporaryPassword
        ? await bcrypt.hash(body.temporaryPassword, 12)
        : null;
      const inviteToken = body.sendInvite && body.email ? generateOpaqueToken(24) : null;

      const created = await User.create({
        employeeId: resolvedEmployeeId,
        fullName: body.fullName,
        ...(body.email ? { email: body.email.toLowerCase() } : {}),
        passwordHash,
        phone: body.phone ?? '',
        profileImage: body.profileImage ?? '',
        departmentId: body.departmentId || null,
        primaryTeamId: body.primaryTeamId || null,
        designation: body.designation,
        roleId: body.roleId,
        isLeadership: Boolean(body.isLeadership),
        employmentType: body.employmentType ?? 'Full-Time',
        status: body.status,
        joiningDate: body.joiningDate ? new Date(body.joiningDate) : null,
        mustChangePassword: Boolean(inviteToken || body.temporaryPassword),
        resetPasswordTokenHash: inviteToken ? sha256(inviteToken) : null,
        resetPasswordExpiresAt: inviteToken ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null,
      });

      if (body.primaryTeamId) {
        await Team.findByIdAndUpdate(body.primaryTeamId, {
          $addToSet: { memberIds: created._id },
        });
      }

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: 'EMPLOYEE_CREATED',
        entityType: 'USER',
        entityId: created._id.toString(),
        metadata: {
          employeeId: created.employeeId,
          role: roleDoc.name,
          status: created.status,
          isLeadership: created.isLeadership,
        },
      });

      const populated = await User.findById(created._id)
        .select('+passwordHash')
        .populate('roleId', 'name')
        .populate('departmentId', 'name')
        .populate('primaryTeamId', 'name')
        .lean();

      res.status(201).json({
        success: true,
        data: {
          user: serializeUser(populated as unknown as Record<string, unknown>),
          ...(inviteToken ? { invitationSetupToken: inviteToken } : {}),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/users/:id — Employee Profile + Assigned Projects + Recent Activity
router.get('/:id', async (req, res, next) => {
  try {
    const targetId = req.params.id;
    const isSelf = req.authUser!.id === targetId;
    const canReadDirectory =
      req.authUser!.roleName === 'ADMIN' ||
      req.authUser!.permissions.includes('users:read') ||
      req.authUser!.permissions.includes('users:manage');

    if (!isSelf && !canReadDirectory) {
      res.status(403).json({
        success: false,
        message: 'You are not authorized to view this employee profile.',
      });
      return;
    }

    const user = await User.findById(targetId)
      .select('+passwordHash')
      .populate('roleId', 'name permissions')
      .populate('departmentId', 'name')
      .populate('primaryTeamId', 'name')
      .lean();

    if (!user) {
      res.status(404).json({ success: false, message: 'Employee not found.' });
      return;
    }

    const [assignedProjects, recentActivity] = await Promise.all([
      Project.find({
        isArchived: { $ne: true },
        $or: [{ projectManagerId: targetId }, { teamLeadId: targetId }, { memberIds: targetId }],
      })
        .select('projectCode name projectType status progress startDate deadline')
        .sort({ deadline: 1 })
        .lean(),
      AuditLog.find({
        $or: [{ actorUserId: targetId }, { entityId: targetId }],
      })
        .sort({ timestamp: -1 })
        .limit(8)
        .lean(),
    ]);

    res.json({
      success: true,
      data: {
        user: serializeUser(user as unknown as Record<string, unknown>),
        assignedProjects: assignedProjects.map((p) => ({
          id: p._id.toString(),
          code: p.projectCode,
          name: p.name,
          type: p.projectType,
          status: p.status,
          progress: p.progress,
          startDate: p.startDate,
          deadline: p.deadline,
        })),
        recentActivity: recentActivity.map((a) => ({
          id: a._id.toString(),
          action: a.action,
          entityType: a.entityType,
          timestamp: a.timestamp,
          metadata: a.metadata,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/users/:id — Permission-checked profile & employee edit
router.patch('/:id', validateBody(updateUserSchema), async (req, res, next) => {
  try {
    const targetId = req.params.id;
    const isAdminOrManager =
      req.authUser!.roleName === 'ADMIN' || req.authUser!.permissions.includes('users:manage');
    const isSelf = req.authUser!.id === targetId;

    if (!isAdminOrManager && !isSelf) {
      res.status(403).json({
        success: false,
        message: 'You do not have permission to edit this employee.',
      });
      return;
    }

    const existing = await User.findById(targetId).populate('roleId', 'name');
    if (!existing) {
      res.status(404).json({ success: false, message: 'Employee not found.' });
      return;
    }

    const payload = req.body as Record<string, unknown>;

    // Non-admins editing their own profile may only edit permitted personal info
    if (!isAdminOrManager) {
      const restrictedKeys = [
        'employeeId',
        'email',
        'roleId',
        'departmentId',
        'primaryTeamId',
        'designation',
        'joiningDate',
        'isLeadership',
        'employmentType',
      ];
      const attemptedRestricted = restrictedKeys.some((k) => payload[k] !== undefined);
      if (attemptedRestricted) {
        res.status(403).json({
          success: false,
          message: 'Only administrators can modify role, department, designation, leadership, or employee ID.',
        });
        return;
      }

      if (typeof payload.fullName === 'string') existing.fullName = payload.fullName;
      if (typeof payload.phone === 'string') existing.phone = payload.phone;
      if (typeof payload.profileImage === 'string') existing.profileImage = payload.profileImage;
    } else {
      const previousRoleId = existing.roleId?._id?.toString() ?? existing.roleId?.toString();

      if (typeof payload.employeeId === 'string') {
        const dupEmp = await User.findOne({
          employeeId: payload.employeeId.toUpperCase(),
          _id: { $ne: targetId },
        }).lean();
        if (dupEmp) {
          res.status(409).json({
            success: false,
            message: `Employee ID "${payload.employeeId}" already exists.`,
          });
          return;
        }
        existing.employeeId = payload.employeeId.toUpperCase();
      }

      if (payload.email === null) {
        existing.set('email', undefined);
      } else if (typeof payload.email === 'string') {
        const dupEmail = await User.findOne({
          email: payload.email.toLowerCase(),
          _id: { $ne: targetId },
        }).lean();
        if (dupEmail) {
          res.status(409).json({
            success: false,
            message: `Email "${payload.email}" already exists.`,
          });
          return;
        }
        existing.email = payload.email.toLowerCase();
      }

      if (typeof payload.fullName === 'string') existing.fullName = payload.fullName;
      if (typeof payload.phone === 'string') existing.phone = payload.phone;
      if (typeof payload.profileImage === 'string') existing.profileImage = payload.profileImage;
      if (typeof payload.designation === 'string') existing.designation = payload.designation;
      if (typeof payload.isLeadership === 'boolean') existing.isLeadership = payload.isLeadership;
      if (typeof payload.employmentType === 'string') {
        existing.employmentType = payload.employmentType as 'Full-Time' | 'Intern' | 'Contract';
      }
      if (payload.departmentId !== undefined) {
        existing.departmentId = payload.departmentId
          ? new mongoose.Types.ObjectId(String(payload.departmentId))
          : null;
      }
      if (payload.primaryTeamId !== undefined) {
        existing.primaryTeamId = payload.primaryTeamId
          ? new mongoose.Types.ObjectId(String(payload.primaryTeamId))
          : null;
        if (payload.primaryTeamId) {
          await Team.findByIdAndUpdate(String(payload.primaryTeamId), {
            $addToSet: { memberIds: existing._id },
          });
        }
      }
      if (payload.joiningDate === null) {
        existing.joiningDate = null;
      } else if (typeof payload.joiningDate === 'string' && payload.joiningDate) {
        existing.joiningDate = new Date(payload.joiningDate);
      }
      if (typeof payload.roleId === 'string' && payload.roleId !== previousRoleId) {
        const newRole = await Role.findById(payload.roleId).lean();
        if (!newRole) {
          res.status(400).json({ success: false, message: 'Invalid role selected.' });
          return;
        }
        existing.roleId = new mongoose.Types.ObjectId(payload.roleId);
        await recordAuditEvent({
          actorUserId: req.authUser!.id,
          action: 'ROLE_CHANGED',
          entityType: 'USER',
          entityId: existing._id.toString(),
          metadata: { employeeId: existing.employeeId, newRole: newRole.name },
        });
      }
    }

    await existing.save();

    await recordAuditEvent({
      actorUserId: req.authUser!.id,
      action: 'EMPLOYEE_UPDATED',
      entityType: 'USER',
      entityId: existing._id.toString(),
      metadata: { employeeId: existing.employeeId },
    });

    const updated = await User.findById(existing._id)
      .select('+passwordHash')
      .populate('roleId', 'name')
      .populate('departmentId', 'name')
      .populate('primaryTeamId', 'name')
      .lean();

    res.json({
      success: true,
      data: { user: serializeUser(updated as unknown as Record<string, unknown>) },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/users/:id/invite — Admin generates secure one-time onboarding invitation link
router.post('/:id/invite', requirePermissions('users:manage'), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      res.status(404).json({ success: false, message: 'Employee not found.' });
      return;
    }

    if (!user.email) {
      res.status(400).json({
        success: false,
        message: 'Add an email address to this employee profile before generating an invitation.',
      });
      return;
    }

    const inviteToken = generateOpaqueToken(24);
    user.resetPasswordTokenHash = sha256(inviteToken);
    user.resetPasswordExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    user.mustChangePassword = true;
    await user.save();

    await recordAuditEvent({
      actorUserId: req.authUser!.id,
      action: 'EMPLOYEE_INVITED',
      entityType: 'USER',
      entityId: user._id.toString(),
      metadata: { employeeId: user.employeeId, email: user.email },
    });

    res.json({
      success: true,
      data: { invitationSetupToken: inviteToken },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/users/:id/status — Deactivate / Reactivate employee
router.patch(
  '/:id/status',
  requirePermissions('users:manage'),
  validateBody(updateStatusSchema),
  async (req, res, next) => {
    try {
      const targetId = req.params.id;
      const { status } = req.body as { status: 'ACTIVE' | 'INACTIVE' };

      if (targetId === req.authUser!.id && status === 'INACTIVE') {
        res.status(400).json({
          success: false,
          message: 'You cannot deactivate your own active administrator account.',
        });
        return;
      }

      const user = await User.findById(targetId);
      if (!user) {
        res.status(404).json({ success: false, message: 'Employee not found.' });
        return;
      }

      user.status = status;
      if (status === 'INACTIVE') {
        user.refreshTokenHash = null;
      }
      await user.save();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: status === 'INACTIVE' ? 'EMPLOYEE_DEACTIVATED' : 'EMPLOYEE_REACTIVATED',
        entityType: 'USER',
        entityId: user._id.toString(),
        metadata: { employeeId: user.employeeId, status },
      });

      const updated = await User.findById(user._id)
        .select('+passwordHash')
        .populate('roleId', 'name')
        .populate('departmentId', 'name')
        .populate('primaryTeamId', 'name')
        .lean();

      res.json({
        success: true,
        data: { user: serializeUser(updated as unknown as Record<string, unknown>) },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
