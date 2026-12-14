import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth, requirePermissions } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';
import { createNotification } from '../services/taskAccess.js';
import { recordAuditEvent } from '../utils/audit.js';
import {
  addTeamMemberSchema,
  createTeamSchema,
  updateTeamSchema,
} from '../utils/validators.js';

const router = Router();

router.use(requireAuth);

function serializeTeam(team: Record<string, unknown>) {
  const dept = team.departmentId as { _id: { toString(): string }; name: string } | null;
  const lead = team.teamLeadId as {
    _id: { toString(): string };
    fullName: string;
    employeeId: string;
    designation: string;
  } | null;
  const members = (team.memberIds as Array<{
    _id: { toString(): string };
    fullName: string;
    employeeId: string;
    designation: string;
    status: string;
  }>) ?? [];

  return {
    id: (team._id as { toString(): string }).toString(),
    name: team.name,
    description: team.description,
    department: dept ? { id: dept._id.toString(), name: dept.name } : null,
    teamLead: lead
      ? {
          id: lead._id.toString(),
          fullName: lead.fullName,
          employeeId: lead.employeeId,
          designation: lead.designation,
        }
      : null,
    members: members.map((m) => ({
      id: m._id.toString(),
      fullName: m.fullName,
      employeeId: m.employeeId,
      designation: m.designation,
      status: m.status,
    })),
    status: team.status,
    createdAt: team.createdAt,
    updatedAt: team.updatedAt,
  };
}

router.get('/', requirePermissions('teams:read', 'teams:manage'), async (req, res, next) => {
  try {
    const search = String(req.query.search ?? '').trim();
    const departmentId = String(req.query.departmentId ?? '').trim();
    const status = String(req.query.status ?? '').trim();

    const filter: Record<string, unknown> = {};
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: regex }, { description: regex }];
    }
    if (departmentId && mongoose.isValidObjectId(departmentId)) {
      filter.departmentId = departmentId;
    }
    if (status === 'ACTIVE' || status === 'INACTIVE') {
      filter.status = status;
    }

    const teams = await Team.find(filter)
      .populate('departmentId', 'name')
      .populate('teamLeadId', 'fullName employeeId designation')
      .populate('memberIds', 'fullName employeeId designation status')
      .sort({ name: 1 })
      .lean();

    res.json({
      success: true,
      data: {
        items: teams.map((t) => serializeTeam(t as unknown as Record<string, unknown>)),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requirePermissions('teams:manage'),
  validateBody(createTeamSchema),
  async (req, res, next) => {
    try {
      const { name, description, departmentId, teamLeadId, memberIds, status } = req.body as {
        name: string;
        description: string;
        departmentId: string;
        teamLeadId: string | null;
        memberIds: string[];
        status: 'ACTIVE' | 'INACTIVE';
      };

      const uniqueMemberIds = new Set(memberIds);
      if (teamLeadId) uniqueMemberIds.add(teamLeadId);

      const created = await Team.create({
        name,
        description,
        departmentId,
        teamLeadId: teamLeadId || null,
        memberIds: [...uniqueMemberIds],
        status,
      });

      if (uniqueMemberIds.size > 0) {
        await User.updateMany(
          { _id: { $in: [...uniqueMemberIds] }, primaryTeamId: null },
          { $set: { primaryTeamId: created._id } }
        );
      }

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: 'TEAM_CREATED',
        entityType: 'TEAM',
        entityId: created._id.toString(),
        metadata: { name: created.name, memberCount: uniqueMemberIds.size },
      });

      const populated = await Team.findById(created._id)
        .populate('departmentId', 'name')
        .populate('teamLeadId', 'fullName employeeId designation')
        .populate('memberIds', 'fullName employeeId designation status')
        .lean();

      res.status(201).json({
        success: true,
        data: { team: serializeTeam(populated as unknown as Record<string, unknown>) },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:id', requirePermissions('teams:read', 'teams:manage'), async (req, res, next) => {
  try {
    const team = await Team.findById(req.params.id)
      .populate('departmentId', 'name')
      .populate('teamLeadId', 'fullName employeeId designation')
      .populate('memberIds', 'fullName employeeId designation status')
      .lean();

    if (!team) {
      res.status(404).json({ success: false, message: 'Team not found.' });
      return;
    }

    res.json({
      success: true,
      data: { team: serializeTeam(team as unknown as Record<string, unknown>) },
    });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/:id',
  requirePermissions('teams:manage'),
  validateBody(updateTeamSchema),
  async (req, res, next) => {
    try {
      const team = await Team.findById(req.params.id);
      if (!team) {
        res.status(404).json({ success: false, message: 'Team not found.' });
        return;
      }

      const { name, description, departmentId, teamLeadId, status } = req.body as {
        name?: string;
        description?: string;
        departmentId?: string;
        teamLeadId?: string | null;
        status?: 'ACTIVE' | 'INACTIVE';
      };

      if (name !== undefined) team.name = name;
      if (description !== undefined) team.description = description;
      if (departmentId !== undefined) {
        team.departmentId = new mongoose.Types.ObjectId(departmentId);
      }
      if (teamLeadId !== undefined) {
        team.teamLeadId = teamLeadId ? new mongoose.Types.ObjectId(teamLeadId) : null;
        if (teamLeadId && !team.memberIds.some((id) => id.toString() === teamLeadId)) {
          team.memberIds.push(new mongoose.Types.ObjectId(teamLeadId));
        }
      }
      if (status !== undefined) team.status = status;

      await team.save();

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: 'TEAM_UPDATED',
        entityType: 'TEAM',
        entityId: team._id.toString(),
        metadata: { name: team.name, status: team.status },
      });

      const populated = await Team.findById(team._id)
        .populate('departmentId', 'name')
        .populate('teamLeadId', 'fullName employeeId designation')
        .populate('memberIds', 'fullName employeeId designation status')
        .lean();

      res.json({
        success: true,
        data: { team: serializeTeam(populated as unknown as Record<string, unknown>) },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/members',
  requirePermissions('teams:manage'),
  validateBody(addTeamMemberSchema),
  async (req, res, next) => {
    try {
      const { userId, setAsPrimaryTeam } = req.body as {
        userId: string;
        setAsPrimaryTeam: boolean;
      };

      const [team, user] = await Promise.all([
        Team.findById(req.params.id),
        User.findById(userId),
      ]);

      if (!team) {
        res.status(404).json({ success: false, message: 'Team not found.' });
        return;
      }
      if (!user) {
        res.status(404).json({ success: false, message: 'Employee not found.' });
        return;
      }

      if (!team.memberIds.some((id) => id.toString() === userId)) {
        team.memberIds.push(user._id);
        await team.save();
      }

      if (setAsPrimaryTeam || !user.primaryTeamId) {
        user.primaryTeamId = team._id;
        await user.save();
      }

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: 'TEAM_MEMBER_ADDED',
        entityType: 'TEAM',
        entityId: team._id.toString(),
        metadata: { teamName: team.name, memberEmployeeId: user.employeeId },
      });

      await createNotification({
        recipientId: user._id,
        actorId: req.authUser!.id,
        type: 'TEAM_ADDED',
        title: `Added to ${team.name}`,
        message: `${req.authUser!.fullName} added you to the team "${team.name}".`,
        entityType: 'TEAM',
        entityId: team._id.toString(),
        link: '/teams',
      });

      const populated = await Team.findById(team._id)
        .populate('departmentId', 'name')
        .populate('teamLeadId', 'fullName employeeId designation')
        .populate('memberIds', 'fullName employeeId designation status')
        .lean();

      res.json({
        success: true,
        data: { team: serializeTeam(populated as unknown as Record<string, unknown>) },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id/members/:userId',
  requirePermissions('teams:manage'),
  async (req, res, next) => {
    try {
      const { id, userId } = req.params;
      const team = await Team.findById(id);
      if (!team) {
        res.status(404).json({ success: false, message: 'Team not found.' });
        return;
      }

      team.memberIds = team.memberIds.filter((m) => m.toString() !== userId);
      if (team.teamLeadId && team.teamLeadId.toString() === userId) {
        team.teamLeadId = null;
      }
      await team.save();

      await User.updateOne(
        { _id: userId, primaryTeamId: team._id },
        { $set: { primaryTeamId: null } }
      );

      await recordAuditEvent({
        actorUserId: req.authUser!.id,
        action: 'TEAM_MEMBER_REMOVED',
        entityType: 'TEAM',
        entityId: team._id.toString(),
        metadata: { teamName: team.name, removedUserId: userId },
      });

      await createNotification({
        recipientId: String(userId),
        actorId: req.authUser!.id,
        type: 'TEAM_REMOVED',
        title: `Removed from ${team.name}`,
        message: `You were removed from the team "${team.name}".`,
        entityType: 'TEAM',
        entityId: team._id.toString(),
        link: '/teams',
      });

      const populated = await Team.findById(team._id)
        .populate('departmentId', 'name')
        .populate('teamLeadId', 'fullName employeeId designation')
        .populate('memberIds', 'fullName employeeId designation status')
        .lean();

      res.json({
        success: true,
        data: { team: serializeTeam(populated as unknown as Record<string, unknown>) },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
