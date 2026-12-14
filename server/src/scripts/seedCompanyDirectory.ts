import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { ROLE_DEFINITIONS } from '../constants/permissions.js';
import { AuditLog } from '../models/AuditLog.js';
import { Department } from '../models/Department.js';
import { Notification } from '../models/Notification.js';
import { Project } from '../models/Project.js';
import { ProjectActivity } from '../models/ProjectActivity.js';
import { ProjectMember } from '../models/ProjectMember.js';
import { ProjectTask } from '../models/ProjectTask.js';
import { Role } from '../models/Role.js';
import { TaskActivity } from '../models/TaskActivity.js';
import { Team } from '../models/Team.js';
import { User, type EmploymentType } from '../models/User.js';
import { generateNextEmployeeId } from '../routes/users.routes.js';
import { recordAuditEvent } from '../utils/audit.js';

interface DirectorySeedEntry {
  fullName: string;
  designation: string;
  departmentName: 'Management' | 'Development' | 'Sales';
  roleName: 'ADMIN' | 'EMPLOYEE';
  isLeadership: boolean;
  employmentType: EmploymentType;
}

const COMPANY_DEPARTMENTS = [
  {
    name: 'Management',
    description: 'Executive leadership, strategic direction, and company governance.',
  },
  {
    name: 'Development',
    description: 'Web applications, full-stack systems, and software product engineering.',
  },
  {
    name: 'Sales',
    description: 'Client acquisition, enterprise partnerships, and revenue operations.',
  },
] as const;

export const SENTIMENT_AI_DIRECTORY: DirectorySeedEntry[] = [
  // 1. Company Leadership
  {
    fullName: 'Dhrumil Patel',
    designation: 'Co-Founder & Director',
    departmentName: 'Management',
    roleName: 'ADMIN',
    isLeadership: true,
    employmentType: 'Full-Time',
  },
  {
    fullName: 'Kirtan Ugreja',
    designation: 'Co-Founder & Director',
    departmentName: 'Management',
    roleName: 'ADMIN',
    isLeadership: true,
    employmentType: 'Full-Time',
  },
  // 2. Employees & Interns
  {
    fullName: 'Dipak Sonawane',
    designation: 'Web & Application Developer',
    departmentName: 'Development',
    roleName: 'EMPLOYEE',
    isLeadership: false,
    employmentType: 'Full-Time',
  },
  {
    fullName: 'Tisha Shaha',
    designation: 'Web & Application Developer',
    departmentName: 'Development',
    roleName: 'EMPLOYEE',
    isLeadership: false,
    employmentType: 'Full-Time',
  },
  {
    fullName: 'Sneh Darji',
    designation: 'Sales Executive',
    departmentName: 'Sales',
    roleName: 'EMPLOYEE',
    isLeadership: false,
    employmentType: 'Full-Time',
  },
  {
    fullName: 'Bhautik Katariya',
    designation: 'Full Stack Developer',
    departmentName: 'Development',
    roleName: 'EMPLOYEE',
    isLeadership: false,
    employmentType: 'Intern',
  },
  {
    fullName: 'Darshan Chopda',
    designation: 'Full Stack Developer',
    departmentName: 'Development',
    roleName: 'EMPLOYEE',
    isLeadership: false,
    employmentType: 'Intern',
  },
  {
    fullName: 'Palak Ramrakhyani',
    designation: 'Developer',
    departmentName: 'Development',
    roleName: 'EMPLOYEE',
    isLeadership: false,
    employmentType: 'Intern',
  },
];

export async function seedSentimentAiDirectory(): Promise<{
  createdCount: number;
  skippedCount: number;
  employees: { employeeId: string; fullName: string; designation: string; department: string; role: string }[];
}> {
  // Replace legacy non-partial unique email index if present so omitted emails never collide
  const indexes = await User.collection.indexes().catch(() => []);
  const legacyEmailIdx = indexes.find(
    (idx) => idx.name === 'email_1' && !idx.partialFilterExpression
  );
  if (legacyEmailIdx) {
    await User.collection.dropIndex('email_1');
  }
  await User.syncIndexes();

  // Ensure system roles exist
  for (const def of ROLE_DEFINITIONS) {
    await Role.updateOne(
      { name: def.name },
      {
        $setOnInsert: {
          name: def.name,
          description: def.description,
          permissions: def.permissions,
          isSystemRole: true,
        },
      },
      { upsert: true }
    );
  }

  const roles = await Role.find().lean();
  const roleMap = new Map(roles.map((r) => [r.name, r._id]));

  // Ensure Management, Development, Sales departments exist
  const deptMap = new Map<string, string>();
  for (const deptDef of COMPANY_DEPARTMENTS) {
    const dept = await Department.findOneAndUpdate(
      { name: deptDef.name },
      {
        $setOnInsert: {
          name: deptDef.name,
          description: deptDef.description,
          status: 'ACTIVE',
        },
      },
      { upsert: true, new: true }
    );
    deptMap.set(deptDef.name, dept._id.toString());
  }

  let createdCount = 0;
  let skippedCount = 0;
  const processed: {
    employeeId: string;
    fullName: string;
    designation: string;
    department: string;
    role: string;
  }[] = [];

  for (const person of SENTIMENT_AI_DIRECTORY) {
    const escapedName = person.fullName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existing = await User.findOne({
      fullName: new RegExp(`^${escapedName}$`, 'i'),
    });

    if (existing) {
      // Ensure leadership & employmentType metadata match without inventing personal info
      let dirty = false;
      if (existing.isLeadership !== person.isLeadership) {
        existing.isLeadership = person.isLeadership;
        dirty = true;
      }
      if (existing.employmentType !== person.employmentType) {
        existing.employmentType = person.employmentType;
        dirty = true;
      }
      if (dirty) await existing.save();

      skippedCount += 1;
      processed.push({
        employeeId: existing.employeeId,
        fullName: existing.fullName,
        designation: existing.designation,
        department: person.departmentName,
        role: person.roleName,
      });
      continue;
    }

    const employeeId = await generateNextEmployeeId();
    const roleId = roleMap.get(person.roleName);
    const departmentId = deptMap.get(person.departmentName);

    if (!roleId) {
      throw new Error(`Missing role definition for ${person.roleName}`);
    }

    const created = await User.create({
      employeeId,
      fullName: person.fullName,
      passwordHash: null,
      phone: '',
      profileImage: '',
      departmentId: departmentId ?? null,
      primaryTeamId: null,
      designation: person.designation,
      roleId,
      isLeadership: person.isLeadership,
      employmentType: person.employmentType,
      status: 'ACTIVE',
      joiningDate: null,
      mustChangePassword: false,
    });

    if (person.fullName === 'Dhrumil Patel' && departmentId) {
      await Department.findOneAndUpdate(
        { _id: departmentId, departmentHeadId: null },
        { $set: { departmentHeadId: created._id } }
      );
    }

    await recordAuditEvent({
      actorUserId: null,
      action: 'EMPLOYEE_DIRECTORY_SEEDED',
      entityType: 'USER',
      entityId: created._id.toString(),
      metadata: {
        employeeId: created.employeeId,
        fullName: created.fullName,
        designation: created.designation,
        department: person.departmentName,
        role: person.roleName,
        isLeadership: person.isLeadership,
      },
    });

    createdCount += 1;
    processed.push({
      employeeId: created.employeeId,
      fullName: created.fullName,
      designation: created.designation,
      department: person.departmentName,
      role: person.roleName,
    });
  }

  // Reassign any legacy bootstrap admin record (SAI-001 / admin@sentiment.ai) to Founders if present
  const legacyDoc = await User.findOne({ employeeId: 'SAI-001', email: 'admin@sentiment.ai' });
  const dhrumilDoc = await User.findOne({ fullName: /^Dhrumil Patel$/i });
  const kirtanDoc = await User.findOne({ fullName: /^Kirtan Ugreja$/i });

  if (legacyDoc && dhrumilDoc) {
    const oldId = legacyDoc._id;
    const primaryFounderId = dhrumilDoc._id;
    const coFounderId = kirtanDoc?._id ?? primaryFounderId;

    await Promise.all([
      Project.updateMany({ projectManagerId: oldId }, { $set: { projectManagerId: primaryFounderId } }),
      Project.updateMany({ teamLeadId: oldId }, { $set: { teamLeadId: coFounderId } }),
      Project.updateMany({ createdBy: oldId }, { $set: { createdBy: primaryFounderId } }),
      Project.updateMany(
        { memberIds: oldId },
        { $addToSet: { memberIds: { $each: [primaryFounderId, coFounderId] } } }
      ),
      Project.updateMany({ memberIds: oldId }, { $pull: { memberIds: oldId } }),
      ProjectTask.updateMany({ assigneeId: oldId }, { $set: { assigneeId: primaryFounderId } }),
      ProjectTask.updateMany({ reviewerId: oldId }, { $set: { reviewerId: coFounderId } }),
      ProjectTask.updateMany({ createdBy: oldId }, { $set: { createdBy: primaryFounderId } }),
      ProjectActivity.updateMany({ actorId: oldId }, { $set: { actorId: primaryFounderId } }),
      TaskActivity.updateMany({ actorId: oldId }, { $set: { actorId: primaryFounderId } }),
      Department.updateMany({ departmentHeadId: oldId }, { $set: { departmentHeadId: primaryFounderId } }),
      Team.updateMany({ teamLeadId: oldId }, { $set: { teamLeadId: primaryFounderId } }),
      Team.updateMany(
        { memberIds: oldId },
        { $addToSet: { memberIds: { $each: [primaryFounderId, coFounderId] } } }
      ),
      Team.updateMany({ memberIds: oldId }, { $pull: { memberIds: oldId } }),
      Notification.updateMany({ recipientId: oldId }, { $set: { recipientId: primaryFounderId } }),
      Notification.updateMany({ actorId: oldId }, { $set: { actorId: primaryFounderId } }),
      AuditLog.updateMany({ actorUserId: oldId }, { $set: { actorUserId: primaryFounderId } }),
    ]);

    const oldMemberships = await ProjectMember.find({ userId: oldId }).lean();
    for (const m of oldMemberships) {
      await ProjectMember.updateOne(
        { projectId: m.projectId, userId: primaryFounderId },
        {
          $setOnInsert: {
            projectId: m.projectId,
            userId: primaryFounderId,
            projectRole: 'Project Manager',
            addedBy: primaryFounderId,
          },
        },
        { upsert: true }
      );
      if (kirtanDoc) {
        await ProjectMember.updateOne(
          { projectId: m.projectId, userId: coFounderId },
          {
            $setOnInsert: {
              projectId: m.projectId,
              userId: coFounderId,
              projectRole: 'Team Lead',
              addedBy: primaryFounderId,
            },
          },
          { upsert: true }
        );
      }
    }
    await ProjectMember.deleteMany({ userId: oldId });
    await User.deleteOne({ _id: oldId });
  }

  return { createdCount, skippedCount, employees: processed };
}

// Run when invoked directly via CLI
const isMain = process.argv[1]?.includes('seedCompanyDirectory');
if (isMain) {
  connectDatabase()
    .then(async () => {
      const result = await seedSentimentAiDirectory();
      console.log(
        `\n[seed:employees] Created: ${result.createdCount}, Existing skipped: ${result.skippedCount}`
      );
      console.table(result.employees);
    })
    .finally(async () => {
      await disconnectDatabase();
    });
}
