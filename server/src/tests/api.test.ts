process.env.AUTH_BYPASS = 'false';

import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { ROLE_DEFINITIONS } from '../constants/permissions.js';
import { AuditLog } from '../models/AuditLog.js';
import { Department } from '../models/Department.js';
import { Project } from '../models/Project.js';
import { Role } from '../models/Role.js';
import { Team } from '../models/Team.js';
import { User } from '../models/User.js';

const TEST_MONGO_URI =
  process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/sentiment_ai_pms_test';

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

  has(name: string): boolean {
    return this.cookies.has(name);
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
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });
  if (jar) {
    jar.updateFromResponse(res);
  }
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    data?: Record<string, unknown>;
    devResetToken?: string;
  };
  return { status: res.status, res, json };
}

async function runTests() {
  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  // Seed system roles
  for (const def of ROLE_DEFINITIONS) {
    await Role.create({
      name: def.name,
      description: def.description,
      permissions: def.permissions,
      isSystemRole: true,
    });
  }

  const roles = await Role.find().lean();
  const roleByName = new Map(roles.map((r) => [r.name, r._id.toString()]));

  const adminPassword = 'Admin@Test123!';
  const adminUser = await User.create({
    employeeId: 'SAI-001',
    fullName: 'Test Admin',
    email: 'admin.test@sentiment.ai',
    passwordHash: await bcrypt.hash(adminPassword, 10),
    designation: 'System Admin',
    roleId: roleByName.get('ADMIN'),
    status: 'ACTIVE',
    joiningDate: new Date('2025-01-01'),
  });

  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    console.log('1. Testing unauthenticated access protection...');
    for (const ep of ['/auth/me', '/users', '/roles', '/departments', '/teams', '/audit-logs', '/projects']) {
      const r = await apiCall(baseUrl, null, ep);
      assert.equal(r.status, 401, `Expected 401 on ${ep}, got ${r.status}`);
    }

    console.log('2. Testing password hashing & invalid login...');
    const storedAdmin = await User.findById(adminUser._id).select('+passwordHash').lean();
    assert.ok(storedAdmin?.passwordHash?.startsWith('$2'), 'Password must be bcrypt hashed');
    assert.notEqual(storedAdmin?.passwordHash, adminPassword);

    const badLogin = await apiCall(baseUrl, null, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'SAI-001', password: 'WrongPassword!' }),
    });
    assert.equal(badLogin.status, 401);

    console.log('3. Testing valid Admin login with HTTP-only cookies & /auth/me...');
    const adminJar = new CookieJar();
    const goodLogin = await apiCall(baseUrl, adminJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'SAI-001', password: adminPassword, rememberMe: true }),
    });
    assert.equal(goodLogin.status, 200);
    assert.ok(adminJar.has('sai_access'), 'Access cookie must be set');
    assert.ok(adminJar.has('sai_refresh'), 'Refresh cookie must be set');

    const meRes = await apiCall(baseUrl, adminJar, '/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal((meRes.json.data?.user as { employeeId: string }).employeeId, 'SAI-001');

    console.log('4. Testing refresh token rotation...');
    const refreshRes = await apiCall(baseUrl, adminJar, '/auth/refresh', { method: 'POST' });
    assert.equal(refreshRes.status, 200);

    console.log('5. Testing Department CRUD & delete protection...');
    const deptCreate = await apiCall(baseUrl, adminJar, '/departments', {
      method: 'POST',
      body: JSON.stringify({
        name: 'AI Research Lab',
        description: 'NLP models',
        status: 'ACTIVE',
      }),
    });
    assert.equal(deptCreate.status, 201);
    const deptId = (deptCreate.json.data?.department as { _id: string })._id;

    console.log('6. Testing Employee CRUD, duplicate prevention & role assignment...');
    const internPassword = 'Intern@Pass1!';
    const createIntern = await apiCall(baseUrl, adminJar, '/users', {
      method: 'POST',
      body: JSON.stringify({
        employeeId: 'SAI-050',
        fullName: 'Sam Intern',
        email: 'sam.intern@sentiment.ai',
        phone: '+1 555 111 2222',
        departmentId: deptId,
        designation: 'ML Intern',
        roleId: roleByName.get('INTERN'),
        joiningDate: '2026-10-01',
        status: 'ACTIVE',
        temporaryPassword: internPassword,
      }),
    });
    assert.equal(createIntern.status, 201);
    const internId = (createIntern.json.data?.user as { id: string }).id;

    // Duplicate Employee ID
    const dupEmpId = await apiCall(baseUrl, adminJar, '/users', {
      method: 'POST',
      body: JSON.stringify({
        employeeId: 'SAI-050',
        fullName: 'Other User',
        email: 'other@sentiment.ai',
        designation: 'Engineer',
        roleId: roleByName.get('EMPLOYEE'),
        joiningDate: '2026-10-01',
      }),
    });
    assert.equal(dupEmpId.status, 409);

    // Duplicate Email
    const dupEmail = await apiCall(baseUrl, adminJar, '/users', {
      method: 'POST',
      body: JSON.stringify({
        employeeId: 'SAI-051',
        fullName: 'Other User',
        email: 'sam.intern@sentiment.ai',
        designation: 'Engineer',
        roleId: roleByName.get('EMPLOYEE'),
        joiningDate: '2026-10-01',
      }),
    });
    assert.equal(dupEmail.status, 409);

    // Department in use cannot be deleted, only deactivated safely
    const deptDelete = await apiCall(baseUrl, adminJar, `/departments/${deptId}`, {
      method: 'DELETE',
    });
    assert.equal(deptDelete.status, 409);

    const deptDeactivate = await apiCall(baseUrl, adminJar, `/departments/${deptId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'INACTIVE' }),
    });
    assert.equal(deptDeactivate.status, 200);

    console.log('7. Testing Team CRUD & member add/remove...');
    const teamCreate = await apiCall(baseUrl, adminJar, '/teams', {
      method: 'POST',
      body: JSON.stringify({
        name: 'NLP Core',
        description: 'Tokenizer squad',
        departmentId: deptId,
        teamLeadId: adminUser._id.toString(),
      }),
    });
    assert.equal(teamCreate.status, 201);
    const teamId = (teamCreate.json.data?.team as { id: string }).id;

    const addMember = await apiCall(baseUrl, adminJar, `/teams/${teamId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId: internId, setAsPrimaryTeam: true }),
    });
    assert.equal(addMember.status, 200);

    const removeMember = await apiCall(
      baseUrl,
      adminJar,
      `/teams/${teamId}/members/${internId}`,
      { method: 'DELETE' }
    );
    assert.equal(removeMember.status, 200);

    console.log('8. Testing RBAC enforcement & unauthorized project/API access...');
    const restrictedProject = await Project.create({
      projectCode: 'SAI-SEC-99',
      name: 'Confidential Billing Core',
      projectType: 'Web Application',
      projectManagerId: adminUser._id,
      memberIds: [adminUser._id],
      visibility: 'Private',
      status: 'Active',
      progress: 50,
      startDate: new Date('2026-10-01'),
      deadline: new Date('2026-12-30'),
      createdBy: adminUser._id,
    });

    const internJar = new CookieJar();
    const internLogin = await apiCall(baseUrl, internJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'sam.intern@sentiment.ai', password: internPassword }),
    });
    assert.equal(internLogin.status, 200);

    // Intern cannot list directory, create users, view audit logs, or access restricted project
    assert.equal((await apiCall(baseUrl, internJar, '/users')).status, 403);
    assert.equal((await apiCall(baseUrl, internJar, '/audit-logs')).status, 403);
    assert.equal(
      (await apiCall(baseUrl, internJar, `/users/${adminUser._id.toString()}`)).status,
      403
    );
    assert.equal(
      (await apiCall(baseUrl, internJar, `/projects/${restrictedProject._id.toString()}`)).status,
      403
    );
    // Intern cannot escalate own role
    const selfEscalate = await apiCall(baseUrl, internJar, `/users/${internId}`, {
      method: 'PATCH',
      body: JSON.stringify({ roleId: roleByName.get('ADMIN') }),
    });
    assert.equal(selfEscalate.status, 403);
    // Intern CAN read & update own permitted profile fields
    assert.equal((await apiCall(baseUrl, internJar, `/users/${internId}`)).status, 200);
    assert.equal(
      (
        await apiCall(baseUrl, internJar, `/users/${internId}`, {
          method: 'PATCH',
          body: JSON.stringify({ phone: '+1 555 999 0000' }),
        })
      ).status,
      200
    );

    console.log('9. Testing employee deactivation blocks login...');
    const deactivateIntern = await apiCall(baseUrl, adminJar, `/users/${internId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'INACTIVE' }),
    });
    assert.equal(deactivateIntern.status, 200);

    const blockedLogin = await apiCall(baseUrl, null, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'SAI-050', password: internPassword }),
    });
    assert.equal(blockedLogin.status, 403);

    // Reactivate for password reset test
    await apiCall(baseUrl, adminJar, `/users/${internId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'ACTIVE' }),
    });

    console.log('10. Testing single-use forgot & reset password flow...');
    const forgotRes = await apiCall(baseUrl, null, '/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: 'sam.intern@sentiment.ai' }),
    });
    assert.equal(forgotRes.status, 200);
    const resetToken = forgotRes.json.devResetToken;
    assert.ok(resetToken, 'Dev reset token should be returned in non-production test');

    const newPw = 'Intern@NewPass99!';
    const resetRes = await apiCall(baseUrl, null, '/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token: resetToken, password: newPw, confirmPassword: newPw }),
    });
    assert.equal(resetRes.status, 200);

    // Reusing token must fail
    const reuseRes = await apiCall(baseUrl, null, '/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token: resetToken, password: newPw, confirmPassword: newPw }),
    });
    assert.equal(reuseRes.status, 400);

    // Login with new password works
    const newLogin = await apiCall(baseUrl, null, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'SAI-050', password: newPw }),
    });
    assert.equal(newLogin.status, 200);

    console.log('11. Testing audit logs & secret redaction...');
    const auditRes = await apiCall(baseUrl, adminJar, '/audit-logs');
    assert.equal(auditRes.status, 200);
    const logs = await AuditLog.find().lean();
    assert.ok(logs.length >= 6, 'Expected multiple audit entries');
    for (const log of logs) {
      const serialized = JSON.stringify(log.metadata ?? {});
      assert.ok(!serialized.includes(adminPassword), 'Audit log must never contain passwords');
      assert.ok(!serialized.includes(internPassword), 'Audit log must never contain passwords');
    }

    console.log('12. Testing logout clears session & revokes refresh token...');
    const logoutRes = await apiCall(baseUrl, adminJar, '/auth/logout', { method: 'POST' });
    assert.equal(logoutRes.status, 200);
    assert.equal(adminJar.has('sai_access'), false);
    assert.equal((await apiCall(baseUrl, adminJar, '/auth/me')).status, 401);

    console.log('\nALL PHASE 2 API & RBAC TESTS PASSED SUCCESSFULLY!');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
