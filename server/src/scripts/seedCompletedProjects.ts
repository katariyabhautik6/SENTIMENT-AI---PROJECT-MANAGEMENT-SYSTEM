import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { Department } from '../models/Department.js';
import { Notification } from '../models/Notification.js';
import { PROJECT_TYPES, Project } from '../models/Project.js';
import { ProjectActivity } from '../models/ProjectActivity.js';
import { ProjectMember } from '../models/ProjectMember.js';
import { ProjectTask } from '../models/ProjectTask.js';
import { TaskActivity } from '../models/TaskActivity.js';
import { TaskComment } from '../models/TaskComment.js';
import { Subtask } from '../models/Subtask.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';

interface RealProjectDef {
  projectCode: string;
  name: string;
  projectType: (typeof PROJECT_TYPES)[number];
  description: string;
}

export const REAL_COMPLETED_PROJECTS: RealProjectDef[] = [
  {
    projectCode: 'SAI-101',
    name: 'Insurance Management Platform',
    projectType: 'Web Application',
    description: 'End-to-end policy administration, claims tracking, and client portal for insurance operations.',
  },
  {
    projectCode: 'SAI-102',
    name: 'Recycle Waste Management Software',
    projectType: 'Custom Software',
    description: 'Logistics, collection scheduling, and sustainability metrics software for recycling operations.',
  },
  {
    projectCode: 'SAI-103',
    name: 'AI Financial Trading System',
    projectType: 'AI/ML Project',
    description: 'Automated market intelligence, signal modeling, and risk evaluation platform.',
  },
  {
    projectCode: 'SAI-104',
    name: 'WTBTourism – Tourism Platform',
    projectType: 'Web Application',
    description: 'Travel discovery, itinerary management, and booking platform for WTBTourism.',
  },
  {
    projectCode: 'SAI-105',
    name: 'OnClicks – Business Website',
    projectType: 'Website Development',
    description: 'High-conversion corporate presence and service showcase website for OnClicks.',
  },
  {
    projectCode: 'SAI-106',
    name: 'Mechvac Technologies CRM',
    projectType: 'Custom Software',
    description: 'Custom lead pipeline, quotation tracking, and client management CRM for Mechvac Technologies.',
  },
  {
    projectCode: 'SAI-107',
    name: 'NexusSec – AI-Driven Enterprise VAPT Platform',
    projectType: 'AI/ML Project',
    description: 'AI-assisted vulnerability assessment, penetration testing workflow, and executive security reporting.',
  },
  {
    projectCode: 'SAI-108',
    name: 'Automated Infrastructure Security Assessment & Monitoring Tool',
    projectType: 'Custom Software',
    description: 'Continuous infrastructure posture checks, automated compliance scans, and alerting.',
  },
  {
    projectCode: 'SAI-109',
    name: 'SolarKwik – Solar Industry Management Software',
    projectType: 'Web Application',
    description: 'Project workflow, site survey tracking, and operational dashboard for solar installations.',
  },
  {
    projectCode: 'SAI-110',
    name: 'Invoice & Data Extraction Automation System',
    projectType: 'AI/ML Project',
    description: 'Automated OCR and structured data extraction pipeline for enterprise invoices and documents.',
  },
  {
    projectCode: 'SAI-111',
    name: 'Role-Based CRM Systems',
    projectType: 'Custom Software',
    description: 'Multi-role customer relationship management platform with granular access controls.',
  },
  {
    projectCode: 'SAI-112',
    name: 'AI-Powered Business Platforms',
    projectType: 'AI/ML Project',
    description: 'Intelligent business workflow automation and analytics software suite.',
  },
];

export async function syncRealCompletedProjects() {
  const dhrumil = await User.findOne({ fullName: /^Dhrumil Patel$/i });
  const kirtan = await User.findOne({ fullName: /^Kirtan Ugreja$/i });
  const allEmployees = await User.find({ status: 'ACTIVE' }).select('_id fullName').lean();

  if (!dhrumil) {
    throw new Error('Company Founder Dhrumil Patel not found. Run npm run seed:employees first.');
  }

  const primaryAdminId = dhrumil._id;
  const coAdminId = kirtan?._id ?? dhrumil._id;
  const allMemberIds = allEmployees.map((u) => u._id);

  // 1. Remove ALL dummy tasks, task activities, comments, subtasks, dummy projects, dummy teams & empty sample departments
  await Promise.all([
    TaskComment.deleteMany({}),
    Subtask.deleteMany({}),
    TaskActivity.deleteMany({}),
    ProjectTask.deleteMany({}),
    ProjectActivity.deleteMany({}),
    ProjectMember.deleteMany({}),
    Project.deleteMany({}),
    Notification.deleteMany({}),
    Team.deleteMany({ name: 'Core Platform Team' }),
    Department.deleteMany({
      name: {
        $in: [
          'Platform Engineering',
          'AI & ML Research',
          'Product Design',
          'Quality Assurance',
        ],
      },
    }),
  ]);

  // 2. Insert the 12 real completed Sentiment AI projects (progress: 100, status: 'Completed')
  const startDate = new Date('2025-01-15');
  const deadline = new Date('2026-11-30');

  for (let i = 0; i < REAL_COMPLETED_PROJECTS.length; i++) {
    const item = REAL_COMPLETED_PROJECTS[i];
    const pmId = i % 2 === 0 ? primaryAdminId : coAdminId;
    const leadId = i % 2 === 0 ? coAdminId : primaryAdminId;

    const proj = await Project.create({
      name: item.name,
      projectCode: item.projectCode,
      description: item.description,
      projectType: item.projectType,
      clientName: 'SENTIMENT AI',
      priority: 'High',
      status: 'Completed',
      projectManagerId: pmId,
      teamLeadId: leadId,
      teamId: null,
      memberIds: allMemberIds,
      startDate,
      deadline,
      visibility: 'Company-wide',
      progress: 100,
      createdBy: primaryAdminId,
    });

    await ProjectMember.insertMany(
      allMemberIds.map((uid) => ({
        projectId: proj._id,
        userId: uid,
        projectRole:
          uid.toString() === pmId.toString()
            ? 'Project Manager'
            : uid.toString() === leadId.toString()
            ? 'Team Lead'
            : 'Developer',
        addedBy: primaryAdminId,
      }))
    );

    await ProjectActivity.create({
      projectId: proj._id,
      actorId: pmId,
      action: 'PROJECT_COMPLETED',
      entityType: 'PROJECT',
      entityId: proj._id.toString(),
      metadata: { projectCode: proj.projectCode, name: proj.name, progress: 100 },
    });
  }

  return REAL_COMPLETED_PROJECTS.length;
}

const isMain = process.argv[1]?.includes('seedCompletedProjects');
if (isMain) {
  connectDatabase()
    .then(async () => {
      const count = await syncRealCompletedProjects();
      console.log(`\n[seed:projects] Synced ${count} real completed Sentiment AI projects and removed dummy data.`);
    })
    .finally(async () => {
      await disconnectDatabase();
    });
}
