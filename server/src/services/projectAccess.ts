import type { Types } from 'mongoose';
import type { AuthUserContext } from '../middleware/auth.js';
import type { IProject } from '../models/Project.js';
import { ProjectActivity, type IProjectActivity } from '../models/ProjectActivity.js';
import { ProjectMember } from '../models/ProjectMember.js';

function idStr(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && '_id' in (val as Record<string, unknown>)) {
    return String((val as { _id: unknown })._id);
  }
  return String(val);
}

/**
 * MongoDB filter enforcing hybrid permission-based project visibility.
 */
export function buildProjectVisibilityFilter(
  auth: AuthUserContext,
  scope: 'all' | 'my' = 'all'
): Record<string, unknown> {
  const myMembershipClauses: Record<string, unknown>[] = [
    { projectManagerId: auth.id },
    { teamLeadId: auth.id },
    { memberIds: auth.id },
  ];

  if (scope === 'my') {
    if (auth.primaryTeamId) {
      myMembershipClauses.push({ teamId: auth.primaryTeamId });
    }
    return { $or: myMembershipClauses };
  }

  if (auth.roleName === 'ADMIN' || auth.permissions.includes('projects:read_all')) {
    return {};
  }

  const clauses: Record<string, unknown>[] = [
    { visibility: 'Company-wide' },
    { projectManagerId: auth.id },
    { teamLeadId: auth.id },
    { memberIds: auth.id },
    { allowedUserIds: auth.id },
  ];

  if (auth.primaryTeamId) {
    clauses.push({
      visibility: 'Team',
      $or: [{ teamId: auth.primaryTeamId }, { allowedTeamIds: auth.primaryTeamId }],
    });
    clauses.push({
      visibility: 'Restricted',
      allowedTeamIds: auth.primaryTeamId,
    });
  }

  return { $or: clauses };
}

/**
 * Verifies whether an authenticated user can access a specific project document.
 */
export async function canViewProject(
  auth: AuthUserContext,
  project: Pick<
    IProject,
    | '_id'
    | 'visibility'
    | 'projectManagerId'
    | 'teamLeadId'
    | 'teamId'
    | 'memberIds'
    | 'allowedUserIds'
    | 'allowedTeamIds'
  >
): Promise<boolean> {
  if (auth.roleName === 'ADMIN' || auth.permissions.includes('projects:read_all')) {
    return true;
  }

  if (project.visibility === 'Company-wide') {
    return true;
  }

  if (idStr(project.projectManagerId) === auth.id || idStr(project.teamLeadId) === auth.id) {
    return true;
  }

  if (project.memberIds?.some((m) => idStr(m) === auth.id)) {
    return true;
  }

  if (project.allowedUserIds?.some((u) => idStr(u) === auth.id)) {
    return true;
  }

  if (auth.primaryTeamId) {
    if (
      project.visibility === 'Team' &&
      (idStr(project.teamId) === auth.primaryTeamId ||
        project.allowedTeamIds?.some((t) => idStr(t) === auth.primaryTeamId))
    ) {
      return true;
    }
    if (
      project.visibility === 'Restricted' &&
      project.allowedTeamIds?.some((t) => idStr(t) === auth.primaryTeamId)
    ) {
      return true;
    }
  }

  // Fallback check against active ProjectMember records
  const membership = await ProjectMember.findOne({
    projectId: project._id,
    userId: auth.id,
    status: 'ACTIVE',
  }).lean();

  return Boolean(membership);
}

/**
 * Verifies whether the user can edit project metadata, change status, or manage members.
 */
export async function canManageProject(
  auth: AuthUserContext,
  project: Pick<IProject, '_id' | 'projectManagerId' | 'teamLeadId'>
): Promise<boolean> {
  if (auth.roleName === 'ADMIN') return true;

  if (
    auth.permissions.includes('projects:manage') &&
    (idStr(project.projectManagerId) === auth.id || idStr(project.teamLeadId) === auth.id)
  ) {
    return true;
  }

  const membership = await ProjectMember.findOne({
    projectId: project._id,
    userId: auth.id,
    status: 'ACTIVE',
    projectRole: { $in: ['Project Manager', 'Team Lead'] },
  }).lean();

  return Boolean(membership);
}

/**
 * Verifies whether the user can move tasks on the Kanban board / update task status inside a project.
 */
export async function canUpdateProjectTasks(
  auth: AuthUserContext,
  project: Pick<
    IProject,
    | '_id'
    | 'visibility'
    | 'projectManagerId'
    | 'teamLeadId'
    | 'teamId'
    | 'memberIds'
    | 'allowedUserIds'
    | 'allowedTeamIds'
  >
): Promise<boolean> {
  if (await canManageProject(auth, project)) return true;

  const membership = await ProjectMember.findOne({
    projectId: project._id,
    userId: auth.id,
    status: 'ACTIVE',
  }).lean();

  if (membership) {
    return membership.projectRole !== 'Observer';
  }

  const hasView = await canViewProject(auth, project);
  return (
    hasView &&
    (auth.permissions.includes('tasks:manage') ||
      auth.permissions.includes('tasks:update_assigned'))
  );
}

export async function recordProjectActivity(input: {
  projectId: string | Types.ObjectId;
  actorId?: string | Types.ObjectId | null;
  action: string;
  entityType: IProjectActivity['entityType'];
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await ProjectActivity.create({
      projectId: input.projectId,
      actorId: input.actorId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? {},
      createdAt: new Date(),
    });
  } catch (err) {
    console.error('[ProjectActivity] Failed to record:', (err as Error).message);
  }
}
