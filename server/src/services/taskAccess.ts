import type { Types } from 'mongoose';
import type { AuthUserContext } from '../middleware/auth.js';
import { Notification, type NotificationType } from '../models/Notification.js';
import type { IProject } from '../models/Project.js';
import { ProjectMember } from '../models/ProjectMember.js';
import { ProjectTask, type IProjectTask, type TaskBoardStatus } from '../models/ProjectTask.js';
import { Role } from '../models/Role.js';
import { TaskActivity } from '../models/TaskActivity.js';
import { TimeEntry } from '../models/TimeEntry.js';
import { User } from '../models/User.js';
import { canManageProject, canViewProject } from './projectAccess.js';
import { emitNotificationToUser } from './realtime.js';

export const ALLOWED_TRANSITIONS: Record<TaskBoardStatus, TaskBoardStatus[]> = {
  Backlog: ['To Do', 'In Progress', 'Blocked', 'Cancelled'],
  'To Do': ['Backlog', 'In Progress', 'Blocked', 'Cancelled'],
  'In Progress': ['To Do', 'In Review', 'Blocked', 'Completed', 'Cancelled'],
  'In Review': ['Completed', 'In Progress', 'Blocked'],
  Blocked: ['To Do', 'In Progress', 'In Review', 'Cancelled'],
  Completed: ['In Progress', 'In Review'],
  Cancelled: ['Backlog', 'To Do'],
};

function idStr(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && '_id' in (val as Record<string, unknown>)) {
    return String((val as { _id: unknown })._id);
  }
  return String(val);
}

/**
 * Checks whether a target user (e.g. assignee, collaborator, reviewer) has access to a project.
 */
export async function userHasProjectAccess(
  targetUserId: string,
  project: IProject
): Promise<boolean> {
  const user = await User.findById(targetUserId).populate('roleId', 'name permissions').lean();
  if (!user || user.status !== 'ACTIVE') return false;

  const roleObj = user.roleId as unknown as { name: string; permissions: string[] };
  const fakeAuth: AuthUserContext = {
    id: user._id.toString(),
    employeeId: user.employeeId,
    fullName: user.fullName,
    email: user.email ?? '',
    roleId: String(user.roleId),
    roleName: roleObj?.name ?? 'EMPLOYEE',
    permissions: roleObj?.permissions ?? [],
    departmentId: user.departmentId ? user.departmentId.toString() : null,
    primaryTeamId: user.primaryTeamId ? user.primaryTeamId.toString() : null,
    status: user.status,
  };

  return canViewProject(fakeAuth, project);
}

export interface TransitionCheckResult {
  allowed: boolean;
  statusCode?: number;
  message?: string;
}

/**
 * Validates task workflow transitions & role permissions.
 */
export async function validateTaskTransition(
  fromStatus: TaskBoardStatus,
  toStatus: TaskBoardStatus,
  auth: AuthUserContext,
  project: IProject,
  task: IProjectTask,
  reviewReason?: string
): Promise<TransitionCheckResult> {
  if (fromStatus === toStatus) {
    return { allowed: true };
  }

  const allowedTargets = ALLOWED_TRANSITIONS[fromStatus] ?? [];
  if (!allowedTargets.includes(toStatus)) {
    return {
      allowed: false,
      statusCode: 400,
      message: `Invalid workflow transition from "${fromStatus}" to "${toStatus}".`,
    };
  }

  // Check Observer membership block
  const membership = await ProjectMember.findOne({
    projectId: project._id,
    userId: auth.id,
    status: 'ACTIVE',
  }).lean();
  if (membership?.projectRole === 'Observer' && auth.roleName !== 'ADMIN') {
    return {
      allowed: false,
      statusCode: 403,
      message: 'Observers have read-only access and cannot change task statuses.',
    };
  }

  const isManager = await canManageProject(auth, project);
  const isAssignee = idStr(task.assigneeId) === auth.id;
  const isCollaborator = task.collaboratorIds?.some((id) => idStr(id) === auth.id) ?? false;
  const isReviewer = idStr(task.reviewerId) === auth.id;
  const isTeamLead = auth.roleName === 'TEAM LEAD' && (await canViewProject(auth, project));

  if (!isManager && !isTeamLead && !isAssignee && !isCollaborator && !isReviewer) {
    return {
      allowed: false,
      statusCode: 403,
      message: 'You can only update statuses of tasks assigned to you or your authorized team.',
    };
  }

  // Review gate rules: In Review -> Completed (Approval) or In Review -> In Progress (Rejection)
  if (fromStatus === 'In Review') {
    const canReview = isManager || isTeamLead || isReviewer;
    if (!canReview && (toStatus === 'Completed' || toStatus === 'In Progress')) {
      return {
        allowed: false,
        statusCode: 403,
        message: 'Only an authorized reviewer, Team Lead, Project Manager, or Admin can approve or reject tasks in review.',
      };
    }

    if (toStatus === 'In Progress' && (!reviewReason || !reviewReason.trim())) {
      return {
        allowed: false,
        statusCode: 400,
        message: 'A rejection reason is required when returning a task from In Review to In Progress.',
      };
    }
  }

  // Direct In Progress -> Completed requires Manager/Lead/Admin; Employees submit to In Review
  if (fromStatus === 'In Progress' && toStatus === 'Completed' && !isManager && !isTeamLead) {
    return {
      allowed: false,
      statusCode: 403,
      message: 'Submit your task to "In Review" for approval before marking it Completed.',
    };
  }

  // Cancelling requires manager/lead/admin
  if (toStatus === 'Cancelled' && !isManager && !isTeamLead) {
    return {
      allowed: false,
      statusCode: 403,
      message: 'Only Team Leads, Project Managers, or Admins can cancel tasks.',
    };
  }

  return { allowed: true };
}

export async function recordTaskActivity(input: {
  taskId: string | Types.ObjectId;
  actorId?: string | Types.ObjectId | null;
  action: string;
  oldValue?: string | null;
  newValue?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await TaskActivity.create({
      taskId: input.taskId,
      actorId: input.actorId ?? null,
      action: input.action,
      oldValue: input.oldValue ?? null,
      newValue: input.newValue ?? null,
      metadata: input.metadata ?? {},
      createdAt: new Date(),
    });
  } catch (err) {
    console.error('[TaskActivity] Failed to log:', (err as Error).message);
  }
}

export async function recalculateTaskActualHours(
  taskId: string | Types.ObjectId
): Promise<number> {
  const entries = await TimeEntry.find({
    taskId,
    status: 'COMPLETED',
  })
    .select('durationSeconds')
    .lean();

  const totalSeconds = entries.reduce((sum, e) => sum + (e.durationSeconds ?? 0), 0);
  const actualHours = Math.round((totalSeconds / 3600) * 100) / 100;
  await ProjectTask.findByIdAndUpdate(taskId, { $set: { actualHours } });
  return actualHours;
}

function inferCategory(type: NotificationType): 'PROJECT' | 'TASK' | 'DWR' | 'TEAM' | 'COMMUNICATION' | 'SYSTEM' {
  if (type.startsWith('PROJECT_') || type === 'ADDED_TO_PROJECT' || type === 'REMOVED_FROM_PROJECT') {
    return 'PROJECT';
  }
  if (type.startsWith('TASK_')) return 'TASK';
  if (type.startsWith('DWR_')) return 'DWR';
  if (type.startsWith('TEAM_')) return 'TEAM';
  if (
    type === 'NEW_DISCUSSION' ||
    type === 'NEW_COMMENT' ||
    type === 'MENTIONED_IN_COMMENT' ||
    type === 'NEW_ANNOUNCEMENT'
  ) {
    return 'COMMUNICATION';
  }
  return 'SYSTEM';
}

export async function createNotification(input: {
  recipientId: string | Types.ObjectId;
  actorId?: string | Types.ObjectId | null;
  type: NotificationType;
  title: string;
  message: string;
  entityType: 'TASK' | 'PROJECT' | 'DWR' | 'TEAM' | 'COMMUNICATION' | 'SYSTEM';
  entityId?: string | null;
  link?: string;
}): Promise<void> {
  try {
    if (input.actorId && String(input.recipientId) === String(input.actorId)) {
      return;
    }

    const recipient = await User.findById(input.recipientId)
      .select('status notificationPreferences')
      .lean();
    if (!recipient || recipient.status !== 'ACTIVE') return;
    if (recipient.notificationPreferences?.inApp === false) return;

    const category = inferCategory(input.type);
    const created = await Notification.create({
      recipientId: input.recipientId,
      actorId: input.actorId ?? null,
      type: input.type,
      category,
      title: input.title,
      message: input.message,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      link: input.link ?? '/',
      read: false,
      createdAt: new Date(),
    });

    emitNotificationToUser(String(input.recipientId), {
      id: created._id.toString(),
      type: created.type,
      category: created.category,
      title: created.title,
      message: created.message,
      entityType: created.entityType,
      entityId: created.entityId,
      link: created.link,
      read: created.read,
      createdAt: created.createdAt,
    });
  } catch (err) {
    console.error('[Notification] Failed to create:', (err as Error).message);
  }
}

/**
 * Finds an authorized reviewer (explicit reviewer, team lead, project manager, or an admin) for notifications.
 */
export async function resolveReviewerRecipient(
  project: IProject,
  preferredReviewerId?: string | Types.ObjectId | null
): Promise<string | null> {
  if (preferredReviewerId) return String(preferredReviewerId);
  if (project.teamLeadId) return String(project.teamLeadId);
  if (project.projectManagerId) return String(project.projectManagerId);

  const adminRole = await Role.findOne({ name: 'ADMIN' }).select('_id').lean();
  if (adminRole) {
    const admin = await User.findOne({ roleId: adminRole._id, status: 'ACTIVE' })
      .select('_id')
      .lean();
    if (admin) return admin._id.toString();
  }
  return null;
}
