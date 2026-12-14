import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { ROLE_DEFINITIONS } from '../constants/permissions.js';
import { INITIAL_PROJECT_TEMPLATES } from '../constants/projectTemplates.js';
import { Department } from '../models/Department.js';
import { Project } from '../models/Project.js';
import { ProjectActivity } from '../models/ProjectActivity.js';
import { ProjectMember } from '../models/ProjectMember.js';
import { ProjectTask } from '../models/ProjectTask.js';
import { ProjectTemplate } from '../models/ProjectTemplate.js';
import { Role } from '../models/Role.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';
import { recalculateProjectProgress } from '../services/projectProgress.js';
import { recordAuditEvent } from '../utils/audit.js';

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function runSetup() {
  await connectDatabase();

  try {
    // 1. Ensure all 5 system roles exist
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

    // 2. Ensure all 6 initial project templates exist
    for (const tpl of INITIAL_PROJECT_TEMPLATES) {
      await ProjectTemplate.updateOne(
        { name: tpl.name },
        {
          $setOnInsert: {
            ...tpl,
            isActive: true,
          },
        },
        { upsert: true }
      );
    }

    const adminRole = await Role.findOne({ name: 'ADMIN' });
    if (!adminRole) {
      throw new Error('Failed to initialize ADMIN role');
    }

    // 3. Seed initial organizational departments if none exist
    let engineeringDept = await Department.findOne({ name: 'Platform Engineering' });
    if (!engineeringDept) {
      const createdDepts = await Department.insertMany([
        {
          name: 'Platform Engineering',
          description: 'Core web platform, APIs, cloud infrastructure, and SaaS architecture.',
          status: 'ACTIVE',
        },
        {
          name: 'AI & ML Research',
          description: 'NLP sentiment models, inference pipelines, and voice analytics.',
          status: 'ACTIVE',
        },
        {
          name: 'Product Design',
          description: 'Design system, UX research, and enterprise product interfaces.',
          status: 'ACTIVE',
        },
        {
          name: 'Quality Assurance',
          description: 'Automated E2E regression, load testing, and release sign-off.',
          status: 'ACTIVE',
        },
      ]);
      engineeringDept = createdDepts[0];
    }

    // 4. Seed initial team if none exist
    let coreTeam = await Team.findOne({ name: 'Core Platform Team' });
    if (!coreTeam && engineeringDept) {
      coreTeam = await Team.create({
        name: 'Core Platform Team',
        description: 'Primary engineering squad responsible for SENTIMENT AI PMS & billing.',
        departmentId: engineeringDept._id,
        status: 'ACTIVE',
      });
    }

    // 5. Check if an Admin user already exists
    let adminUser = await User.findOne({ roleId: adminRole._id });
    let generatedPassword = false;
    let password = '';

    if (!adminUser) {
      const email = (
        getArg('--email') ||
        process.env.INITIAL_ADMIN_EMAIL ||
        'admin@sentiment.ai'
      )
        .trim()
        .toLowerCase();

      const employeeId = (
        getArg('--employeeId') ||
        process.env.INITIAL_ADMIN_EMPLOYEE_ID ||
        'SAI-001'
      )
        .trim()
        .toUpperCase();

      const fullName = (
        getArg('--name') ||
        process.env.INITIAL_ADMIN_NAME ||
        'Dhrumil Patel'
      ).trim();

      password = getArg('--password') || process.env.INITIAL_ADMIN_PASSWORD || '';
      if (!password || password.startsWith('replace-with-')) {
        password = `Sai!${crypto.randomBytes(6).toString('base64url')}9`;
        generatedPassword = true;
      }

      const passwordHash = await bcrypt.hash(password, 12);

      adminUser = await User.create({
        employeeId,
        fullName,
        email,
        passwordHash,
        phone: '+1 (555) 204-8890',
        departmentId: engineeringDept?._id ?? null,
        primaryTeamId: coreTeam?._id ?? null,
        designation: 'Co-Founder & Director',
        roleId: adminRole._id,
        isLeadership: true,
        status: 'ACTIVE',
        joiningDate: new Date('2025-01-15'),
        mustChangePassword: false,
      });

      if (engineeringDept && !engineeringDept.departmentHeadId) {
        engineeringDept.departmentHeadId = adminUser._id;
        await engineeringDept.save();
      }

      if (coreTeam) {
        coreTeam.teamLeadId = adminUser._id;
        coreTeam.memberIds = [adminUser._id];
        await coreTeam.save();
      }

      await recordAuditEvent({
        actorUserId: adminUser._id,
        action: 'INITIAL_ADMIN_CREATED',
        entityType: 'USER',
        entityId: adminUser._id.toString(),
        metadata: { employeeId: adminUser.employeeId, email: adminUser.email },
      });

      console.log('\n================================================');
      console.log('SENTIMENT AI PMS — Initial Admin Setup Complete');
      console.log('================================================');
      console.log(`Employee ID : ${adminUser.employeeId}`);
      console.log(`Email       : ${adminUser.email}`);
      console.log(`Full Name   : ${adminUser.fullName}`);
      if (generatedPassword) {
        console.log(`One-Time PW : ${password}`);
        console.log('NOTE: Store this password safely and change it after login.');
      } else {
        console.log('Password    : (loaded from INITIAL_ADMIN_PASSWORD / --password)');
      }
      console.log('================================================\n');
    } else {
      console.log(
        `[setup:admin] Admin account already exists (${adminUser.employeeId} / ${adminUser.email}).`
      );
    }

    // 6. Seed starter Phase 3 projects if none exist in projects collection
    const existingProjCount = await Project.countDocuments();
    if (existingProjCount === 0 && adminUser) {
      const aiTemplate = await ProjectTemplate.findOne({ name: 'AI/ML Development' }).lean();
      const webTemplate = await ProjectTemplate.findOne({ name: 'Web Application' }).lean();

      const p1 = await Project.create({
        name: 'PulseNLP Sentiment Engine v3',
        projectCode: 'SAI-101',
        description:
          'Next-generation multilingual transformer pipeline for real-time enterprise customer sentiment classification and aspect extraction.',
        projectType: 'AI/ML Project',
        clientName: 'SENTIMENT AI Core',
        priority: 'Urgent',
        status: 'Active',
        projectManagerId: adminUser._id,
        teamLeadId: adminUser._id,
        teamId: coreTeam?._id ?? null,
        memberIds: [adminUser._id],
        startDate: new Date('2026-09-15'),
        deadline: new Date('2026-12-22'),
        visibility: 'Company-wide',
        templateId: aiTemplate?._id ?? null,
        createdBy: adminUser._id,
      });

      await ProjectMember.create({
        projectId: p1._id,
        userId: adminUser._id,
        projectRole: 'Project Manager',
        addedBy: adminUser._id,
      });

      await ProjectTask.insertMany([
        {
          projectId: p1._id,
          taskKey: 'SAI-101-1',
          title: 'Curate multilingual benchmark dataset',
          status: 'Completed',
          priority: 'High',
          assigneeId: adminUser._id,
          dueDate: new Date('2026-11-10'),
          isMilestone: true,
          createdBy: adminUser._id,
        },
        {
          projectId: p1._id,
          taskKey: 'SAI-101-2',
          title: 'Optimize ONNX tokenizer batching',
          status: 'Completed',
          priority: 'Urgent',
          assigneeId: adminUser._id,
          dueDate: new Date('2026-11-28'),
          createdBy: adminUser._id,
        },
        {
          projectId: p1._id,
          taskKey: 'SAI-101-3',
          title: 'Calibrate sarcasm detection threshold',
          status: 'In Progress',
          priority: 'High',
          assigneeId: adminUser._id,
          dueDate: new Date('2026-12-14'),
          createdBy: adminUser._id,
        },
        {
          projectId: p1._id,
          taskKey: 'SAI-101-4',
          title: 'Production cluster rollout & drift alerts',
          status: 'To Do',
          priority: 'Medium',
          assigneeId: adminUser._id,
          dueDate: new Date('2026-12-22'),
          isMilestone: true,
          createdBy: adminUser._id,
        },
      ]);

      await recalculateProjectProgress(p1._id);
      await ProjectActivity.create({
        projectId: p1._id,
        actorId: adminUser._id,
        action: 'PROJECT_CREATED',
        entityType: 'PROJECT',
        entityId: p1._id.toString(),
        metadata: { projectCode: p1.projectCode, status: p1.status },
      });

      const p2 = await Project.create({
        name: 'Client Portal & Billing Hub',
        projectCode: 'SAI-102',
        description:
          'Self-serve enterprise SaaS portal enabling workspace provisioning, API key rotation, and automated usage-based invoicing.',
        projectType: 'Web Application',
        clientName: 'Enterprise Cloud',
        priority: 'High',
        status: 'Active',
        projectManagerId: adminUser._id,
        teamId: coreTeam?._id ?? null,
        memberIds: [adminUser._id],
        startDate: new Date('2026-10-01'),
        deadline: new Date('2026-12-29'),
        visibility: 'Team',
        templateId: webTemplate?._id ?? null,
        createdBy: adminUser._id,
      });

      await ProjectMember.create({
        projectId: p2._id,
        userId: adminUser._id,
        projectRole: 'Project Manager',
        addedBy: adminUser._id,
      });

      await ProjectTask.insertMany([
        {
          projectId: p2._id,
          taskKey: 'SAI-102-1',
          title: 'API key scoping UI & copy-once flow',
          status: 'Completed',
          priority: 'Medium',
          assigneeId: adminUser._id,
          dueDate: new Date('2026-12-06'),
          createdBy: adminUser._id,
        },
        {
          projectId: p2._id,
          taskKey: 'SAI-102-2',
          title: 'Stripe webhook idempotency guard',
          status: 'In Review',
          priority: 'High',
          assigneeId: adminUser._id,
          dueDate: new Date('2026-12-15'),
          createdBy: adminUser._id,
        },
      ]);

      await recalculateProjectProgress(p2._id);
      await ProjectActivity.create({
        projectId: p2._id,
        actorId: adminUser._id,
        action: 'PROJECT_CREATED',
        entityType: 'PROJECT',
        entityId: p2._id.toString(),
        metadata: { projectCode: p2.projectCode, status: p2.status },
      });
    }
  } finally {
    await disconnectDatabase();
  }
}

runSetup().catch((err) => {
  console.error('[setup:admin] Error:', err);
  process.exit(1);
});
