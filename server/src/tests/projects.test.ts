process.env.AUTH_BYPASS = 'false';

import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { ROLE_DEFINITIONS } from '../constants/permissions.js';
import { INITIAL_PROJECT_TEMPLATES } from '../constants/projectTemplates.js';
import { Department } from '../models/Department.js';
import { Project } from '../models/Project.js';
import { ProjectTemplate } from '../models/ProjectTemplate.js';
import { Role } from '../models/Role.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';

const TEST_MONGO_URI =
  process.env.TEST_PROJECTS_MONGODB_URI ??
  'mongodb://127.0.0.1:27017/sentiment_ai_pms_phase3_test';

class CookieJar {
  private cookies = new Map<string, string>();

  updateFromResponse(res: Response) {
    const setCookies = res.headers.getSetCookie?.() ?? [];
    for (const raw of setCookies) {
      const [pair] = raw.split(';');
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) continue;
      const name = pair.slice(0, eqIdx).trim();
      const val = pair.slice(eqIdx + 1).trim();
      if (!val || raw.toLowerCase().includes('max-age=0')) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  header(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}

async function apiCall(
  baseUrl: string,
  jar: CookieJar | null,
  path: string,
  options: RequestInit = {}
) {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (jar && jar.header()) {
    headers.set('Cookie', jar.header());
  }
  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  if (jar) jar.updateFromResponse(res);
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    data?: Record<string, unknown>;
  };
  return { status: res.status, json };
}

async function runPhase3Tests() {
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  for (const def of ROLE_DEFINITIONS) {
    await Role.create({
      name: def.name,
      description: def.description,
      permissions: def.permissions,
      isSystemRole: true,
    });
  }

  for (const tpl of INITIAL_PROJECT_TEMPLATES) {
    await ProjectTemplate.create({ ...tpl, isActive: true });
  }

  const roles = await Role.find().lean();
  const roleMap = new Map(roles.map((r) => [r.name, r._id]));

  const dept = await Department.create({ name: 'Engineering', status: 'ACTIVE' });
  const teamA = await Team.create({ name: 'Alpha Squad', departmentId: dept._id, status: 'ACTIVE' });
  const teamB = await Team.create({ name: 'Beta Squad', departmentId: dept._id, status: 'ACTIVE' });

  const pwHash = await bcrypt.hash('TestPass@123!', 10);

  const [adminUser, pmUser, devUser, observerUser] = await User.create([
    {
      employeeId: 'SAI-001',
      fullName: 'Admin User',
      email: 'admin@sentiment.ai',
      passwordHash: pwHash,
      designation: 'Admin',
      roleId: roleMap.get('ADMIN'),
      departmentId: dept._id,
      primaryTeamId: teamA._id,
      status: 'ACTIVE',
      joiningDate: new Date('2025-01-01'),
    },
    {
      employeeId: 'SAI-002',
      fullName: 'PM User',
      email: 'pm@sentiment.ai',
      passwordHash: pwHash,
      designation: 'Project Manager',
      roleId: roleMap.get('PROJECT MANAGER'),
      departmentId: dept._id,
      primaryTeamId: teamA._id,
      status: 'ACTIVE',
      joiningDate: new Date('2025-02-01'),
    },
    {
      employeeId: 'SAI-003',
      fullName: 'Dev User',
      email: 'dev@sentiment.ai',
      passwordHash: pwHash,
      designation: 'Software Engineer',
      roleId: roleMap.get('EMPLOYEE'),
      departmentId: dept._id,
      primaryTeamId: teamA._id,
      status: 'ACTIVE',
      joiningDate: new Date('2025-03-01'),
    },
    {
      employeeId: 'SAI-004',
      fullName: 'Observer Intern',
      email: 'intern@sentiment.ai',
      passwordHash: pwHash,
      designation: 'QA Intern',
      roleId: roleMap.get('INTERN'),
      departmentId: dept._id,
      primaryTeamId: teamB._id,
      status: 'ACTIVE',
      joiningDate: new Date('2025-04-01'),
    },
  ]);

  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    const adminJar = new CookieJar();
    const pmJar = new CookieJar();
    const devJar = new CookieJar();
    const internJar = new CookieJar();

    await apiCall(baseUrl, adminJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'SAI-001', password: 'TestPass@123!' }),
    });
    await apiCall(baseUrl, pmJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'SAI-002', password: 'TestPass@123!' }),
    });
    await apiCall(baseUrl, devJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'SAI-003', password: 'TestPass@123!' }),
    });
    await apiCall(baseUrl, internJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'SAI-004', password: 'TestPass@123!' }),
    });

    console.log('1. Testing Templates list, create, duplicate, and status toggle...');
    const tplList = await apiCall(baseUrl, adminJar, '/project-templates');
    assert.equal(tplList.status, 200);
    const templates = tplList.json.data?.items as { id: string; name: string }[];
    assert.equal(templates.length, 6);

    const tplCreate = await apiCall(baseUrl, pmJar, '/project-templates', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Custom LLM Agent Blueprint',
        projectType: 'AI/ML Project',
        description: 'Agentic workflow blueprint',
        defaultPriority: 'High',
        checklist: ['Define tools', 'Run evals'],
        milestones: [{ title: 'Alpha Eval', offsetDays: 10 }],
      }),
    });
    assert.equal(tplCreate.status, 201);
    const createdTplId = (tplCreate.json.data?.template as { id: string }).id;

    const tplDup = await apiCall(
      baseUrl,
      pmJar,
      `/project-templates/${createdTplId}/duplicate`,
      { method: 'POST' }
    );
    assert.equal(tplDup.status, 201);
    assert.ok((tplDup.json.data?.template as { name: string }).name.includes('(Copy)'));

    const tplDeactivate = await apiCall(
      baseUrl,
      pmJar,
      `/project-templates/${createdTplId}/status`,
      { method: 'PATCH', body: JSON.stringify({ isActive: false }) }
    );
    assert.equal(tplDeactivate.status, 200);

    console.log('2. Testing Project creation, validation, duplicate code & visibility rules...');
    // PM cannot create Company-wide project
    const pmCompanyWide = await apiCall(baseUrl, pmJar, '/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Forbidden Company Wide',
        projectCode: 'SAI-900',
        projectType: 'Web Application',
        projectManagerId: pmUser._id.toString(),
        startDate: '2026-12-01',
        deadline: '2026-12-30',
        visibility: 'Company-wide',
      }),
    });
    assert.equal(pmCompanyWide.status, 403);

    // Invalid dates rejected
    const badDates = await apiCall(baseUrl, pmJar, '/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Bad Dates',
        projectCode: 'SAI-901',
        projectType: 'Web Application',
        projectManagerId: pmUser._id.toString(),
        startDate: '2026-12-20',
        deadline: '2026-12-01',
        visibility: 'Private',
      }),
    });
    assert.equal(badDates.status, 400);

    // PM creates Private project from template with seeded checklist tasks
    const createPrivate = await apiCall(baseUrl, pmJar, '/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Private Sentiment R&D',
        projectCode: 'SAI-301',
        description: 'Confidential R&D',
        projectType: 'AI/ML Project',
        priority: 'Urgent',
        status: 'Active',
        projectManagerId: pmUser._id.toString(),
        startDate: '2026-12-01',
        deadline: '2026-12-31',
        visibility: 'Private',
        templateId: templates[0].id,
        seedChecklistTasks: true,
      }),
    });
    assert.equal(createPrivate.status, 201);
    const privateProjId = (createPrivate.json.data?.project as { id: string }).id;

    // Duplicate projectCode fails with 409
    const dupCode = await apiCall(baseUrl, pmJar, '/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Another Name',
        projectCode: 'SAI-301',
        projectType: 'Web Application',
        projectManagerId: pmUser._id.toString(),
        startDate: '2026-12-01',
        deadline: '2026-12-31',
        visibility: 'Private',
      }),
    });
    assert.equal(dupCode.status, 409);

    console.log('3. Testing permission-based project visibility...');
    // Dev (not a member of Private project) cannot view it
    assert.equal((await apiCall(baseUrl, devJar, `/projects/${privateProjId}`)).status, 403);
    assert.equal((await apiCall(baseUrl, internJar, `/projects/${privateProjId}`)).status, 403);
    // Admin CAN view all projects
    assert.equal((await apiCall(baseUrl, adminJar, `/projects/${privateProjId}`)).status, 200);

    // Team-scoped project for Team A visible to Dev (Team A) but NOT Intern (Team B)
    const createTeamProj = await apiCall(baseUrl, adminJar, '/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Team Alpha Portal',
        projectCode: 'SAI-302',
        projectType: 'Web Application',
        projectManagerId: adminUser._id.toString(),
        teamId: teamA._id.toString(),
        startDate: '2026-12-05',
        deadline: '2027-01-15',
        visibility: 'Team',
      }),
    });
    assert.equal(createTeamProj.status, 201);
    const teamProjId = (createTeamProj.json.data?.project as { id: string }).id;

    assert.equal((await apiCall(baseUrl, devJar, `/projects/${teamProjId}`)).status, 200);
    assert.equal((await apiCall(baseUrl, internJar, `/projects/${teamProjId}`)).status, 403);

    console.log('4. Testing Project Membership (add, duplicate prevention, role change, remove)...');
    const addDev = await apiCall(baseUrl, pmJar, `/projects/${privateProjId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId: devUser._id.toString(), projectRole: 'Developer' }),
    });
    assert.equal(addDev.status, 201);

    // Duplicate membership rejected
    const dupMember = await apiCall(baseUrl, pmJar, `/projects/${privateProjId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId: devUser._id.toString(), projectRole: 'Developer' }),
    });
    assert.equal(dupMember.status, 409);

    // Now Dev can view the Private project
    assert.equal((await apiCall(baseUrl, devJar, `/projects/${privateProjId}`)).status, 200);

    // Add Intern as Observer -> can view, CANNOT move board tasks
    await apiCall(baseUrl, pmJar, `/projects/${privateProjId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId: observerUser._id.toString(), projectRole: 'Observer' }),
    });
    assert.equal((await apiCall(baseUrl, internJar, `/projects/${privateProjId}`)).status, 200);

    // Change Dev role to AI/ML Engineer
    const changeRole = await apiCall(
      baseUrl,
      pmJar,
      `/projects/${privateProjId}/members/${devUser._id.toString()}`,
      { method: 'PATCH', body: JSON.stringify({ projectRole: 'AI/ML Engineer' }) }
    );
    assert.equal(changeRole.status, 200);

    console.log('5. Testing real Project Progress Calculation & Kanban Board moves...');
    const createEmptyProj = await apiCall(baseUrl, pmJar, '/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Progress Calc Verification',
        projectCode: 'SAI-303',
        projectType: 'Custom Software',
        projectManagerId: pmUser._id.toString(),
        memberIds: [devUser._id.toString()],
        startDate: '2026-12-01',
        deadline: '2026-12-28',
        visibility: 'Private',
      }),
    });
    assert.equal(createEmptyProj.status, 201);
    const calcProjId = (createEmptyProj.json.data?.project as { id: string; progress: number }).id;
    assert.equal((createEmptyProj.json.data?.project as { progress: number }).progress, 0);

    // Add 4 tasks: 1 Completed, 2 Open, 1 Cancelled (Cancelled must be excluded -> 1/3 = 33%)
    const t1 = await apiCall(baseUrl, pmJar, `/projects/${calcProjId}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ title: 'Task 1', status: 'Completed', priority: 'High' }),
    });
    const t2 = await apiCall(baseUrl, pmJar, `/projects/${calcProjId}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ title: 'Task 2', status: 'To Do', priority: 'Medium' }),
    });
    await apiCall(baseUrl, pmJar, `/projects/${calcProjId}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ title: 'Task 3', status: 'In Progress', priority: 'Low' }),
    });
    const t4 = await apiCall(baseUrl, pmJar, `/projects/${calcProjId}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ title: 'Task 4 Cancelled', status: 'Cancelled', priority: 'Low' }),
    });
    assert.equal(t1.status, 201);
    assert.equal(t4.json.data?.progress, 33);

    // Move Task 2 to Completed via Kanban Board API -> 2/3 = 67%
    const t2Id = (t2.json.data?.task as { id: string }).id;
    const moveRes = await apiCall(
      baseUrl,
      devJar,
      `/projects/${calcProjId}/tasks/${t2Id}/status`,
      { method: 'PATCH', body: JSON.stringify({ status: 'Completed' }) }
    );
    assert.equal(moveRes.status, 200);
    assert.equal(moveRes.json.data?.progress, 67);

    // Verify stored progress in MongoDB
    const dbProj = await Project.findById(calcProjId).lean();
    assert.equal(dbProj?.progress, 67);

    // Observer cannot move tasks on privateProjId
    const privTasksRes = await apiCall(baseUrl, pmJar, `/projects/${privateProjId}/tasks`);
    const firstPrivTaskId = (privTasksRes.json.data?.items as { id: string }[])[0].id;
    const observerMove = await apiCall(
      baseUrl,
      internJar,
      `/projects/${privateProjId}/tasks/${firstPrivTaskId}/status`,
      { method: 'PATCH', body: JSON.stringify({ status: 'In Progress' }) }
    );
    assert.equal(observerMove.status, 403);

    console.log('6. Testing search, filter, sort, pagination, timeline, activity, files & discussions...');
    const searchRes = await apiCall(
      baseUrl,
      adminJar,
      '/projects?search=Progress&sortBy=deadline&sortOrder=asc&page=1&limit=5'
    );
    assert.equal(searchRes.status, 200);
    assert.equal((searchRes.json.data?.items as unknown[]).length, 1);

    assert.equal((await apiCall(baseUrl, pmJar, `/projects/${calcProjId}/timeline`)).status, 200);
    assert.equal((await apiCall(baseUrl, pmJar, `/projects/${calcProjId}/activities`)).status, 200);
    assert.equal(
      (
        await apiCall(baseUrl, pmJar, `/projects/${calcProjId}/files`, {
          method: 'POST',
          body: JSON.stringify({ fileName: 'Spec.pdf', fileType: 'PDF' }),
        })
      ).status,
      201
    );
    assert.equal(
      (
        await apiCall(baseUrl, pmJar, `/projects/${calcProjId}/discussions`, {
          method: 'POST',
          body: JSON.stringify({ message: 'Ready for sprint review.' }),
        })
      ).status,
      201
    );

    console.log('7. Testing member removal revokes access & safe archival on delete...');
    const remIntern = await apiCall(
      baseUrl,
      pmJar,
      `/projects/${privateProjId}/members/${observerUser._id.toString()}`,
      { method: 'DELETE' }
    );
    assert.equal(remIntern.status, 200);
    assert.equal((await apiCall(baseUrl, internJar, `/projects/${privateProjId}`)).status, 403);

    // Deleting a project with tasks archives instead of hard-deleting
    const archiveRes = await apiCall(baseUrl, pmJar, `/projects/${calcProjId}`, {
      method: 'DELETE',
    });
    assert.equal(archiveRes.status, 200);
    assert.equal(archiveRes.json.data?.archived, true);
    const archivedDoc = await Project.findById(calcProjId).lean();
    assert.equal(archivedDoc?.isArchived, true);
    assert.equal(archivedDoc?.status, 'Cancelled');

    console.log('\nALL PHASE 3 PROJECT MANAGEMENT TESTS PASSED SUCCESSFULLY!');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

runPhase3Tests().catch((err) => {
  console.error('PHASE 3 TEST FAILED:', err);
  process.exit(1);
});
