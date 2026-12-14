process.env.AUTH_BYPASS = 'false';

import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { ROLE_DEFINITIONS } from '../constants/permissions.js';
import { Department } from '../models/Department.js';
import { Project } from '../models/Project.js';
import { ProjectMember } from '../models/ProjectMember.js';
import { Role } from '../models/Role.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';

const TEST_MONGO_URI =
  process.env.TEST_PHASE4_MONGODB_URI ??
  'mongodb://127.0.0.1:27017/sentiment_ai_pms_phase4_test';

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

interface ApiTestResult {
  status: number;
  json: {
    success?: boolean;
    message?: string;
    data?: Record<string, unknown>;
  };
  text?: string;
  res: Response;
}

async function apiCall(
  baseUrl: string,
  jar: CookieJar | null,
  path: string,
  options: RequestInit = {}
): Promise<ApiTestResult> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (jar && jar.header()) {
    headers.set('Cookie', jar.header());
  }
  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  if (jar) jar.updateFromResponse(res);
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const json = (await res.json()) as ApiTestResult['json'];
    return { status: res.status, json, res };
  }
  const text = await res.text();
  return { status: res.status, json: {}, text, res };
}

async function runPhase4Tests() {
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

  const roles = await Role.find().lean();
  const roleMap = new Map(roles.map((r) => [r.name, r._id]));

  const dept = await Department.create({ name: 'Platform', status: 'ACTIVE' });
  const team = await Team.create({ name: 'Core Squad', departmentId: dept._id, status: 'ACTIVE' });
  const pwHash = await bcrypt.hash('Phase4@Pass1!', 10);

  const [adminUser, leadUser, empUser, outsiderUser] = await User.create([
    {
      employeeId: 'SAI-001',
      fullName: 'Admin User',
      email: 'admin@sentiment.ai',
      passwordHash: pwHash,
      designation: 'Admin',
      roleId: roleMap.get('ADMIN'),
      departmentId: dept._id,
      primaryTeamId: team._id,
      status: 'ACTIVE',
      joiningDate: new Date('2025-01-01'),
    },
    {
      employeeId: 'SAI-002',
      fullName: 'Lead User',
      email: 'lead@sentiment.ai',
      passwordHash: pwHash,
      designation: 'Team Lead',
      roleId: roleMap.get('TEAM LEAD'),
      departmentId: dept._id,
      primaryTeamId: team._id,
      status: 'ACTIVE',
      joiningDate: new Date('2025-02-01'),
    },
    {
      employeeId: 'SAI-003',
      fullName: 'Emp User',
      email: 'emp@sentiment.ai',
      passwordHash: pwHash,
      designation: 'Developer',
      roleId: roleMap.get('EMPLOYEE'),
      departmentId: dept._id,
      primaryTeamId: team._id,
      status: 'ACTIVE',
      joiningDate: new Date('2025-03-01'),
    },
    {
      employeeId: 'SAI-004',
      fullName: 'Outsider User',
      email: 'outsider@sentiment.ai',
      passwordHash: pwHash,
      designation: 'Intern',
      roleId: roleMap.get('INTERN'),
      departmentId: dept._id,
      status: 'ACTIVE',
      joiningDate: new Date('2025-04-01'),
    },
  ]);

  const project = await Project.create({
    name: 'Phase 4 Task Engine',
    projectCode: 'SAI-400',
    projectType: 'Web Application',
    projectManagerId: adminUser._id,
    teamLeadId: leadUser._id,
    memberIds: [adminUser._id, leadUser._id, empUser._id],
    visibility: 'Private',
    status: 'Active',
    startDate: new Date('2026-12-01'),
    deadline: new Date('2026-12-30'),
    createdBy: adminUser._id,
  });

  await ProjectMember.insertMany([
    { projectId: project._id, userId: adminUser._id, projectRole: 'Project Manager', addedBy: adminUser._id },
    { projectId: project._id, userId: leadUser._id, projectRole: 'Team Lead', addedBy: adminUser._id },
    { projectId: project._id, userId: empUser._id, projectRole: 'Developer', addedBy: adminUser._id },
  ]);

  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    const adminJar = new CookieJar();
    const leadJar = new CookieJar();
    const empJar = new CookieJar();
    const outsiderJar = new CookieJar();

    for (const [jar, id] of [
      [adminJar, 'SAI-001'],
      [leadJar, 'SAI-002'],
      [empJar, 'SAI-003'],
      [outsiderJar, 'SAI-004'],
    ] as const) {
      await apiCall(baseUrl, jar, '/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: id, password: 'Phase4@Pass1!' }),
      });
    }

    console.log('1. Testing Task creation, project-membership validation & invalid dates...');
    const invalidDateTask = await apiCall(baseUrl, adminJar, '/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Invalid dates task',
        projectId: project._id.toString(),
        startDate: '2026-12-20',
        dueDate: '2026-12-10',
      }),
    });
    assert.equal(invalidDateTask.status, 400);

    // Assigning outsider who has no access to Private project must fail
    const invalidAssignee = await apiCall(baseUrl, adminJar, '/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Unauthorized assignee',
        projectId: project._id.toString(),
        assigneeId: outsiderUser._id.toString(),
      }),
    });
    assert.equal(invalidAssignee.status, 400);

    const createdTaskRes = await apiCall(baseUrl, adminJar, '/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Build workflow state machine',
        description: 'Enforce transitions and notifications',
        projectId: project._id.toString(),
        taskType: 'Feature',
        assigneeId: empUser._id.toString(),
        reviewerId: leadUser._id.toString(),
        priority: 'High',
        status: 'To Do',
        startDate: '2026-12-05',
        dueDate: '2026-12-20',
        estimatedHours: 8,
        checklist: [{ title: 'Write unit tests', completed: false }],
        subtasks: [{ title: 'Define allowed transitions', assigneeId: empUser._id.toString() }],
        tags: ['Backend', 'Workflow'],
      }),
    });
    assert.equal(createdTaskRes.status, 201);
    const taskId = (createdTaskRes.json.data?.task as { id: string }).id;

    // Outsider cannot view unauthorized project task
    assert.equal((await apiCall(baseUrl, outsiderJar, `/tasks/${taskId}`)).status, 403);

    console.log('2. Testing workflow transitions, rejection reason, approval & project progress...');
    // Invalid jump To Do -> Completed must fail with 400
    assert.equal(
      (
        await apiCall(baseUrl, empJar, `/tasks/${taskId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Completed' }),
        })
      ).status,
      400
    );

    // Employee moves To Do -> In Progress -> In Review
    assert.equal(
      (
        await apiCall(baseUrl, empJar, `/tasks/${taskId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'In Progress' }),
        })
      ).status,
      200
    );
    assert.equal(
      (
        await apiCall(baseUrl, empJar, `/tasks/${taskId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'In Review' }),
        })
      ).status,
      200
    );

    // Reviewer received notification
    const leadNotifs = await apiCall(baseUrl, leadJar, '/notifications');
    assert.ok((leadNotifs.json.data?.unreadCount as number) >= 1);

    // Employee cannot approve their own task in review
    assert.equal(
      (
        await apiCall(baseUrl, empJar, `/tasks/${taskId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Completed' }),
        })
      ).status,
      403
    );

    // Lead rejecting without reason fails (400)
    assert.equal(
      (
        await apiCall(baseUrl, leadJar, `/tasks/${taskId}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'In Progress' }),
        })
      ).status,
      400
    );

    // Lead rejects WITH reason -> returns to In Progress
    const rejectRes = await apiCall(baseUrl, leadJar, `/tasks/${taskId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'In Progress', reviewReason: 'Add edge-case guard' }),
    });
    assert.equal(rejectRes.status, 200);

    // Employee re-submits -> Lead approves -> Project progress updates to 100%
    await apiCall(baseUrl, empJar, `/tasks/${taskId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'In Review' }),
    });
    const approveRes = await apiCall(baseUrl, leadJar, `/tasks/${taskId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'Completed' }),
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json.data?.projectProgress, 100);

    console.log('3. Testing Comments, Subtasks & Checklist updates...');
    const commentRes = await apiCall(baseUrl, empJar, `/tasks/${taskId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: 'Implemented guard', mentions: [leadUser._id.toString()] }),
    });
    assert.equal(commentRes.status, 201);
    const commentId = (commentRes.json.data?.comment as { id: string }).id;

    // Lead cannot edit Employee's comment
    assert.equal(
      (
        await apiCall(baseUrl, leadJar, `/tasks/${taskId}/comments/${commentId}`, {
          method: 'PATCH',
          body: JSON.stringify({ content: 'Tampered' }),
        })
      ).status,
      403
    );

    // Employee can edit & delete own comment
    assert.equal(
      (
        await apiCall(baseUrl, empJar, `/tasks/${taskId}/comments/${commentId}`, {
          method: 'PATCH',
          body: JSON.stringify({ content: 'Updated comment' }),
        })
      ).status,
      200
    );
    assert.equal(
      (await apiCall(baseUrl, empJar, `/tasks/${taskId}/comments/${commentId}`, { method: 'DELETE' }))
        .status,
      200
    );

    // Add subtask
    const subRes = await apiCall(baseUrl, empJar, `/tasks/${taskId}/subtasks`, {
      method: 'POST',
      body: JSON.stringify({ title: 'Follow-up docs', status: 'To Do' }),
    });
    assert.equal(subRes.status, 201);

    console.log('4. Testing Daily Work Reports (Draft -> Submit -> Request Changes -> Approve)...');
    const dwrDraft = await apiCall(baseUrl, empJar, '/daily-reports', {
      method: 'POST',
      body: JSON.stringify({
        reportDate: '2026-12-10',
        projectId: project._id.toString(),
        taskId,
        workCompleted: 'Built task state machine and workflow tests.',
        hoursWorked: 6.5,
        blockers: 'None',
        nextDayPlan: 'Start time tracking verification.',
        submitImmediately: false,
      }),
    });
    assert.equal(dwrDraft.status, 201);
    const dwrId = (dwrDraft.json.data?.report as { id: string }).id;

    assert.equal(
      (await apiCall(baseUrl, empJar, `/daily-reports/${dwrId}/submit`, { method: 'POST' })).status,
      200
    );

    // Outsider cannot review DWR
    assert.equal(
      (
        await apiCall(baseUrl, outsiderJar, `/daily-reports/${dwrId}/review`, {
          method: 'POST',
          body: JSON.stringify({ decision: 'Approved' }),
        })
      ).status,
      403
    );

    // Request changes requires reason
    assert.equal(
      (
        await apiCall(baseUrl, leadJar, `/daily-reports/${dwrId}/review`, {
          method: 'POST',
          body: JSON.stringify({ decision: 'Changes Requested', reviewReason: '' }),
        })
      ).status,
      400
    );

    assert.equal(
      (
        await apiCall(baseUrl, leadJar, `/daily-reports/${dwrId}/review`, {
          method: 'POST',
          body: JSON.stringify({ decision: 'Approved' }),
        })
      ).status,
      200
    );

    console.log('5. Testing Time Tracking (start/pause/resume/stop, single timer & manual overlap)...');
    const startRes = await apiCall(baseUrl, empJar, '/time-entries/start', {
      method: 'POST',
      body: JSON.stringify({ projectId: project._id.toString(), taskId, description: 'Coding' }),
    });
    assert.equal(startRes.status, 201);
    const timerId = (startRes.json.data?.timer as { id: string }).id;

    // Starting a second concurrent timer must fail with 409
    assert.equal(
      (
        await apiCall(baseUrl, empJar, '/time-entries/start', {
          method: 'POST',
          body: JSON.stringify({ projectId: project._id.toString(), taskId }),
        })
      ).status,
      409
    );

    assert.equal(
      (await apiCall(baseUrl, empJar, `/time-entries/${timerId}/pause`, { method: 'POST' })).status,
      200
    );
    assert.equal(
      (await apiCall(baseUrl, empJar, `/time-entries/${timerId}/resume`, { method: 'POST' })).status,
      200
    );
    const stopRes = await apiCall(baseUrl, empJar, `/time-entries/${timerId}/stop`, {
      method: 'POST',
    });
    assert.equal(stopRes.status, 200);

    // Manual entry + overlap rejection
    const manualOk = await apiCall(baseUrl, empJar, '/time-entries/manual', {
      method: 'POST',
      body: JSON.stringify({
        projectId: project._id.toString(),
        taskId,
        startTime: '2026-12-09T09:00:00.000Z',
        endTime: '2026-12-09T11:00:00.000Z',
        description: 'Morning sprint',
      }),
    });
    assert.equal(manualOk.status, 201);
    assert.ok((manualOk.json.data?.entry as { actualTaskHours: number }).actualTaskHours >= 2);

    const manualOverlap = await apiCall(baseUrl, empJar, '/time-entries/manual', {
      method: 'POST',
      body: JSON.stringify({
        projectId: project._id.toString(),
        taskId,
        startTime: '2026-12-09T10:00:00.000Z',
        endTime: '2026-12-09T12:00:00.000Z',
      }),
    });
    assert.equal(manualOverlap.status, 409);

    console.log('6. Testing Attachments upload, permission-checked download, Calendar & Dashboard...');
    const fd = new FormData();
    fd.append('file', new Blob(['hello attachment'], { type: 'text/plain' }), 'notes.txt');
    fd.append('projectId', project._id.toString());
    fd.append('taskId', taskId);

    const uploadRes = await apiCall(baseUrl, empJar, '/attachments', {
      method: 'POST',
      body: fd,
    });
    assert.equal(uploadRes.status, 201);
    const attId = (uploadRes.json.data?.attachment as { id: string }).id;

    // Outsider cannot download private project attachment
    assert.equal((await apiCall(baseUrl, outsiderJar, `/attachments/${attId}`)).status, 403);
    // Authorized employee can download
    assert.equal((await apiCall(baseUrl, empJar, `/attachments/${attId}`)).status, 200);
    // Delete attachment
    assert.equal(
      (await apiCall(baseUrl, empJar, `/attachments/${attId}`, { method: 'DELETE' })).status,
      200
    );

    // Calendar & Dashboard scoping
    const empCal = await apiCall(baseUrl, empJar, '/calendar');
    assert.equal(empCal.status, 200);
    assert.ok((empCal.json.data?.items as unknown[]).length >= 2);

    const outsiderCal = await apiCall(baseUrl, outsiderJar, '/calendar');
    assert.equal((outsiderCal.json.data?.items as unknown[]).length, 0);

    const empDash = await apiCall(baseUrl, empJar, '/dashboard/summary');
    assert.equal(empDash.status, 200);
    assert.equal((empDash.json.data?.stats as { totalProjects: number }).totalProjects, 1);

    const outsiderDash = await apiCall(baseUrl, outsiderJar, '/dashboard/summary');
    assert.equal((outsiderDash.json.data?.stats as { totalProjects: number }).totalProjects, 0);

    console.log('\nALL PHASE 4 TASK & PRODUCTIVITY TESTS PASSED SUCCESSFULLY!');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

runPhase4Tests().catch((err) => {
  console.error('PHASE 4 TEST FAILED:', err);
  process.exit(1);
});
