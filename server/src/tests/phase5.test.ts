process.env.AUTH_BYPASS = 'false';

import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { ROLE_DEFINITIONS } from '../constants/permissions.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { initSocketServer } from '../services/realtime.js';

const TEST_MONGO_URI =
  process.env.TEST_PHASE5_MONGODB_URI ??
  'mongodb://127.0.0.1:27017/sentiment_ai_pms_phase5_test';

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
  buffer?: ArrayBuffer;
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
  if (contentType.includes('application/pdf')) {
    const buffer = await res.arrayBuffer();
    return { status: res.status, json: {}, buffer, res };
  }
  const text = await res.text();
  return { status: res.status, json: {}, text, res };
}

async function runPhase5Tests() {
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
  const roleMap = new Map(roles.map((r) => [r.name, r._id.toString()]));
  const commonPw = 'Phase5@Pass1!';
  const pwHash = await bcrypt.hash(commonPw, 10);

  await User.create({
    employeeId: 'SAI-001',
    fullName: 'Dhrumil Patel',
    email: 'admin@sentiment.ai',
    passwordHash: pwHash,
    designation: 'Co-Founder & Director',
    roleId: roleMap.get('ADMIN'),
    isLeadership: true,
    status: 'ACTIVE',
    joiningDate: new Date('2025-01-01'),
  });

  const app = createApp();
  const httpServer = http.createServer(app);
  const io = initSocketServer(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const port = (httpServer.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    // 1. Admin logs in
    const adminJar = new CookieJar();
    const loginAdmin = await apiCall(baseUrl, adminJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'admin@sentiment.ai', password: commonPw }),
    });
    assert.equal(loginAdmin.status, 200, 'Step 1: Admin login should succeed');

    // 2. Admin creates Department and Teams (Step 3)
    const deptRes = await apiCall(baseUrl, adminJar, '/departments', {
      method: 'POST',
      body: JSON.stringify({ name: 'Applied AI', description: 'AI Delivery Division' }),
    });
    assert.equal(deptRes.status, 201);
    const deptObj = deptRes.json.data!.department as { id?: string; _id?: string };
    const deptId = String(deptObj.id ?? deptObj._id ?? '');
    assert.ok(deptId, 'Department ID should be returned');

    // 3. Admin creates Employees: PM, Team Lead, Employee, Outsider (Step 2)
    const createEmp = async (
      employeeId: string,
      fullName: string,
      email: string,
      roleName: string,
      designation: string
    ) => {
      const r = await apiCall(baseUrl, adminJar, '/users', {
        method: 'POST',
        body: JSON.stringify({
          employeeId,
          fullName,
          email,
          departmentId: deptId,
          designation,
          roleId: roleMap.get(roleName),
          status: 'ACTIVE',
          joiningDate: '2026-01-10',
          temporaryPassword: commonPw,
        }),
      });
      assert.equal(r.status, 201, `Creating ${employeeId} failed: ${r.json.message}`);
      return (r.json.data!.user as { id: string }).id;
    };

    const pmId = await createEmp('SAI-010', 'Marcus Vance', 'pm@sentiment.ai', 'PROJECT MANAGER', 'Project Manager');
    const leadId = await createEmp('SAI-011', 'Nadia Patel', 'lead@sentiment.ai', 'TEAM LEAD', 'Team Lead');
    const empId = await createEmp('SAI-012', 'Arjun Mehta', 'emp@sentiment.ai', 'EMPLOYEE', 'ML Engineer');
    const outsiderId = await createEmp('SAI-099', 'Liam Carter', 'outsider@sentiment.ai', 'EMPLOYEE', 'QA Analyst');

    // Admin creates Teams & adds Team Lead + Employee (triggers TEAM_ADDED notification)
    const teamRes = await apiCall(baseUrl, adminJar, '/teams', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Pulse Core Squad',
        description: 'Core delivery squad',
        departmentId: deptId,
        teamLeadId: leadId,
      }),
    });
    assert.equal(teamRes.status, 201, `Team create failed: ${JSON.stringify(teamRes.json)}`);
    const teamId = (teamRes.json.data!.team as { id: string }).id;

    const addTeamMember = await apiCall(baseUrl, adminJar, `/teams/${teamId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId: empId }),
    });
    assert.equal(addTeamMember.status, 200, `Add team member failed: ${JSON.stringify(addTeamMember.json)}`);

    // 4. PM logs in and creates Private Project
    const pmJar = new CookieJar();
    const loginPm = await apiCall(baseUrl, pmJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'pm@sentiment.ai', password: commonPw }),
    });
    assert.equal(loginPm.status, 200);

    const projRes = await apiCall(baseUrl, pmJar, '/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Sentiment Pulse Engine',
        projectCode: 'PULSE-500',
        description: 'Private Phase 5 flagship project',
        projectType: 'AI/ML Project',
        priority: 'High',
        status: 'Active',
        visibility: 'Private',
        projectManagerId: pmId,
        teamLeadId: leadId,
        teamId,
        startDate: '2026-12-01',
        deadline: '2026-12-30',
      }),
    });
    assert.equal(projRes.status, 201, `PM project creation failed: ${projRes.json.message}`);
    const projectId = (projRes.json.data!.project as { id: string }).id;

    // 5. PM adds Employee as Project Member (triggers ADDED_TO_PROJECT); adding Team Lead again returns 409 duplicate check
    const addLeadMember = await apiCall(baseUrl, pmJar, `/projects/${projectId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId: leadId, projectRole: 'Team Lead' }),
    });
    assert.equal(addLeadMember.status, 409);

    const addEmpMember = await apiCall(baseUrl, pmJar, `/projects/${projectId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId: empId, projectRole: 'AI/ML Engineer' }),
    });
    assert.equal(addEmpMember.status, 201);

    // 6. PM creates a Task in Project (triggers TASK_ASSIGNED & Notification + Project Progress calc)
    const taskRes = await apiCall(baseUrl, pmJar, '/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Deploy Real-Time Sentiment Pipeline',
        description: 'Implement Socket.IO alerts and analytics rollup',
        projectId,
        taskType: 'Feature',
        assigneeId: empId,
        reviewerId: leadId,
        priority: 'High',
        status: 'To Do',
        dueDate: '2026-12-20',
        estimatedHours: 8,
      }),
    });
    assert.equal(taskRes.status, 201, `Task creation failed: ${taskRes.json.message}`);
    const taskId = (taskRes.json.data!.task as { id: string }).id;

    // 7. Employee logs in & receives Notifications
    const empJar = new CookieJar();
    const loginEmp = await apiCall(baseUrl, empJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'emp@sentiment.ai', password: commonPw }),
    });
    assert.equal(loginEmp.status, 200);

    const empNotifs = await apiCall(baseUrl, empJar, '/notifications');
    assert.equal(empNotifs.status, 200);
    const notifList = empNotifs.json.data!.items as { id: string; type: string; category: string }[];
    assert.ok(notifList.length >= 2, 'Step 7: Employee should receive project, team, and task alerts');
    assert.ok(notifList.some((n) => n.type === 'TASK_ASSIGNED'));
    assert.ok(notifList.some((n) => n.type === 'ADDED_TO_PROJECT'));

    // Category filter & Delete notification test
    const filteredNotifs = await apiCall(baseUrl, empJar, '/notifications?category=TASK&unreadOnly=true');
    assert.equal(filteredNotifs.status, 200);
    const firstTaskNotif = (filteredNotifs.json.data!.items as { id: string }[])[0];
    assert.ok(firstTaskNotif);
    const delNotif = await apiCall(baseUrl, empJar, `/notifications/${firstTaskNotif.id}`, {
      method: 'DELETE',
    });
    assert.equal(delNotif.status, 200);

    // 8. Employee updates Task progress -> In Progress -> In Review & logs manual hours
    const moveProg = await apiCall(baseUrl, empJar, `/tasks/${taskId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'In Progress' }),
    });
    assert.equal(moveProg.status, 200);

    const moveReview = await apiCall(baseUrl, empJar, `/tasks/${taskId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'In Review' }),
    });
    assert.equal(moveReview.status, 200);

    // Add comment mentioning Team Lead
    const commentRes = await apiCall(baseUrl, empJar, `/tasks/${taskId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: 'Pipeline ready for review', mentions: [leadId] }),
    });
    assert.equal(commentRes.status, 201);

    // Log manual time (2 hours)
    const timeRes = await apiCall(baseUrl, empJar, '/time-entries/manual', {
      method: 'POST',
      body: JSON.stringify({
        projectId,
        taskId,
        startTime: '2026-12-10T09:00:00.000Z',
        endTime: '2026-12-10T11:00:00.000Z',
        description: 'Built sentiment analytics service',
      }),
    });
    assert.equal(timeRes.status, 201);

    // 9. Employee submits Daily Work Report
    const dwrDraft = await apiCall(baseUrl, empJar, '/daily-reports', {
      method: 'POST',
      body: JSON.stringify({
        reportDate: '2026-12-10',
        projectId,
        taskId,
        workCompleted: 'Completed Pulse streaming pipeline integration',
        hoursWorked: 6.5,
        blockers: 'None',
        nextDayPlan: 'Performance tuning',
      }),
    });
    assert.equal(dwrDraft.status, 201);
    const dwrId = (dwrDraft.json.data!.report as { id: string }).id;

    const dwrSubmit = await apiCall(baseUrl, empJar, `/daily-reports/${dwrId}/submit`, {
      method: 'POST',
    });
    assert.equal(dwrSubmit.status, 200);

    // 10. Team Lead logs in, approves DWR, and completes Task
    const leadJar = new CookieJar();
    const loginLead = await apiCall(baseUrl, leadJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'lead@sentiment.ai', password: commonPw }),
    });
    assert.equal(loginLead.status, 200);

    const dwrApprove = await apiCall(baseUrl, leadJar, `/daily-reports/${dwrId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision: 'Approved', reviewReason: 'Great execution' }),
    });
    assert.equal(dwrApprove.status, 200);

    const taskComplete = await apiCall(baseUrl, leadJar, `/tasks/${taskId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'Completed' }),
    });
    assert.equal(taskComplete.status, 200);

    // 11. PM checks Project Progress === 100
    const projDetails = await apiCall(baseUrl, pmJar, `/projects/${projectId}`);
    assert.equal(projDetails.status, 200);
    const progress = (projDetails.json.data!.project as { progress: number }).progress;
    assert.equal(progress, 100, 'Step 11: Project progress should recalculate to 100%');

    // Discussions CRUD + reply + mention + search
    const discCreate = await apiCall(baseUrl, pmJar, '/communication/discussions', {
      method: 'POST',
      body: JSON.stringify({
        projectId,
        title: 'Release Architecture Signoff',
        message: 'Confirming final production cutover plan',
        mentions: [empId],
      }),
    });
    assert.equal(discCreate.status, 201);
    const discId = String(discCreate.json.data!.id ?? '');
    assert.ok(discId);

    const discReply = await apiCall(baseUrl, empJar, '/communication/discussions', {
      method: 'POST',
      body: JSON.stringify({
        projectId,
        message: 'All latency benchmarks verified',
        parentDiscussionId: discId,
      }),
    });
    assert.equal(discReply.status, 201);
    const replyId = String(discReply.json.data!.id ?? '');
    assert.ok(replyId);

    const discEdit = await apiCall(baseUrl, empJar, `/communication/discussions/${replyId}`, {
      method: 'PATCH',
      body: JSON.stringify({ message: 'All latency benchmarks verified under 45ms' }),
    });
    assert.equal(discEdit.status, 200);

    // Company Announcements (Team-targeted)
    const annCreate = await apiCall(baseUrl, adminJar, '/communication/announcements', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Pulse Squad Q4 Release Freeze',
        description: 'Code freeze begins Friday 6pm UTC.',
        targetAudienceType: 'TEAMS',
        targetTeamIds: [teamId],
        publishImmediately: true,
      }),
    });
    assert.equal(annCreate.status, 201);
    const annId = String(annCreate.json.data!.id ?? '');
    assert.ok(annId);

    const empAnns = await apiCall(baseUrl, empJar, '/communication/announcements');
    assert.equal(empAnns.status, 200);
    assert.ok(
      (empAnns.json.data!.items as { id: string }[]).some((a) => a.id === annId),
      'Targeted squad employee should view team announcement'
    );

    const markAnnRead = await apiCall(baseUrl, empJar, `/communication/announcements/${annId}/read`, {
      method: 'POST',
    });
    assert.equal(markAnnRead.status, 200);

    // Outsider logs in & is denied Private Project, Announcements, Analytics export of private project, Search results
    const outsiderJar = new CookieJar();
    const loginOutsider = await apiCall(baseUrl, outsiderJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'outsider@sentiment.ai', password: commonPw }),
    });
    assert.equal(loginOutsider.status, 200);

    const outsiderAnns = await apiCall(baseUrl, outsiderJar, '/communication/announcements');
    assert.equal(outsiderAnns.status, 200);
    assert.equal(
      (outsiderAnns.json.data!.items as { id: string }[]).some((a) => a.id === annId),
      false,
      'Outsider NOT in target team must not see targeted announcement'
    );

    const outsiderSearch = await apiCall(baseUrl, outsiderJar, '/search?q=Pulse');
    assert.equal(outsiderSearch.status, 200);
    assert.equal(
      (outsiderSearch.json.data!.projects as unknown[]).length,
      0,
      'Outsider must not discover Private project via Global Search'
    );
    assert.equal(
      (outsiderSearch.json.data!.tasks as unknown[]).length,
      0,
      'Outsider must not discover Private tasks via Global Search'
    );
    assert.equal(
      (outsiderSearch.json.data!.discussions as unknown[]).length,
      0,
      'Outsider must not discover Private discussions via Global Search'
    );

    const empSearch = await apiCall(baseUrl, empJar, '/search?q=Pulse');
    assert.equal(empSearch.status, 200);
    assert.equal((empSearch.json.data!.projects as unknown[]).length, 1);

    // Central Files upload & IDOR protection
    const fd = new FormData();
    fd.append('file', new Blob(['Release checklist ok'], { type: 'text/plain' }), 'release-notes.txt');
    fd.append('projectId', projectId);
    fd.append('taskId', taskId);
    const fileUp = await apiCall(baseUrl, empJar, '/attachments', {
      method: 'POST',
      body: fd,
    });
    assert.equal(fileUp.status, 201);
    const fileId = (fileUp.json.data!.attachment as { id: string }).id;

    const centralFiles = await apiCall(baseUrl, empJar, '/attachments?search=release');
    assert.equal(centralFiles.status, 200);
    assert.equal((centralFiles.json.data!.items as unknown[]).length, 1);

    const outsiderFileDownload = await apiCall(baseUrl, outsiderJar, `/attachments/${fileId}`);
    assert.equal(outsiderFileDownload.status, 403, 'Outsider cannot download private project file');

    // 12. Admin Analytics & CSV / PDF Export (zero leaked secrets)
    const analytics = await apiCall(baseUrl, adminJar, '/analytics/overview');
    assert.equal(analytics.status, 200);
    const projStats = analytics.json.data!.projectAnalytics as {
      totalProjects: number;
      completionPercentage: number;
    };
    assert.equal(projStats.totalProjects, 1);
    assert.equal(projStats.completionPercentage, 100);

    const csvExport = await apiCall(baseUrl, adminJar, '/analytics/export?format=csv');
    assert.equal(csvExport.status, 200);
    assert.ok(csvExport.text?.includes('SENTIMENT AI PMS'));
    assert.ok(csvExport.text?.includes('PULSE-500'));
    assert.equal(csvExport.text?.includes('passwordHash'), false);
    assert.equal(csvExport.text?.includes(pwHash), false);

    const pdfExport = await apiCall(baseUrl, adminJar, '/analytics/export?format=pdf');
    assert.equal(pdfExport.status, 200);
    assert.ok((pdfExport.buffer?.byteLength ?? 0) > 200, 'PDF binary buffer should be non-empty');

    // Activity Center & Audit Logs
    const actCenter = await apiCall(baseUrl, empJar, '/activities');
    assert.equal(actCenter.status, 200);
    assert.ok((actCenter.json.data!.items as unknown[]).length > 0);

    const auditDenied = await apiCall(baseUrl, outsiderJar, '/audit-logs');
    assert.equal(auditDenied.status, 403);

    // User & Admin Settings
    const userSettingsPatch = await apiCall(baseUrl, empJar, '/settings/me', {
      method: 'PATCH',
      body: JSON.stringify({ themePreference: 'dark' }),
    });
    assert.equal(userSettingsPatch.status, 200);

    const adminSettingsDenied = await apiCall(baseUrl, outsiderJar, '/settings/admin', {
      method: 'PATCH',
      body: JSON.stringify({ companyName: 'Hacked' }),
    });
    assert.equal(adminSettingsDenied.status, 403);

    const adminSettingsPatch = await apiCall(baseUrl, adminJar, '/settings/admin', {
      method: 'PATCH',
      body: JSON.stringify({ companyName: 'SENTIMENT AI Enterprise' }),
    });
    assert.equal(adminSettingsPatch.status, 200);

    // Security Audit Tests: NoSQL Injection stripping & Strict CSRF Origin Rejection
    const nosqlLogin = await apiCall(baseUrl, null, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: { $ne: '' }, password: { $ne: '' } }),
    });
    assert.equal(nosqlLogin.status, 400, 'NoSQL $ne operator should be stripped & rejected by Zod');

    const csrfOriginFail = await apiCall(baseUrl, adminJar, '/projects', {
      method: 'POST',
      headers: { Origin: 'https://evil-attacker.example.com' },
      body: JSON.stringify({ name: 'CSRF' }),
    });
    assert.equal(csrfOriginFail.status, 403, 'Disallowed Origin header on POST should return 403');

    // Clean up test user id var check
    assert.ok(outsiderId);

    console.log('ALL PHASE 5 E2E & SECURITY TESTS PASSED!');
  } finally {
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

runPhase5Tests().catch((err) => {
  console.error('Phase 5 E2E test failed:', err);
  process.exit(1);
});
