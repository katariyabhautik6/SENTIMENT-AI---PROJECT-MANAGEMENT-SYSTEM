process.env.AUTH_BYPASS = 'false';

import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { ROLE_DEFINITIONS } from '../constants/permissions.js';
import { Department } from '../models/Department.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { seedSentimentAiDirectory } from '../scripts/seedCompanyDirectory.js';

const TEST_MONGO_URI =
  process.env.TEST_DIRECTORY_MONGODB_URI ??
  'mongodb://127.0.0.1:27017/sentiment_ai_pms_directory_test';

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
  const json = (await res.json()) as {
    success?: boolean;
    message?: string;
    data?: Record<string, unknown>;
  };
  return { status: res.status, json };
}

async function runDirectoryTests() {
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

  const adminRole = await Role.findOne({ name: 'ADMIN' });
  const empRole = await Role.findOne({ name: 'EMPLOYEE' });
  assert.ok(adminRole && empRole);

  const adminPassword = 'DirTest@Pass1!';
  await User.create({
    employeeId: 'SAI-001',
    fullName: 'System Root Admin',
    email: 'root@sentiment.ai',
    passwordHash: await bcrypt.hash(adminPassword, 10),
    designation: 'System Administrator',
    roleId: adminRole._id,
    status: 'ACTIVE',
    joiningDate: new Date('2025-01-01'),
  });

  // 1. Seed Company Leadership & Employees
  const seed1 = await seedSentimentAiDirectory();
  assert.equal(seed1.createdCount, 8);
  assert.equal(seed1.skippedCount, 0);

  // 2. Idempotent re-run must prevent duplicate employee records
  const seed2 = await seedSentimentAiDirectory();
  assert.equal(seed2.createdCount, 0);
  assert.equal(seed2.skippedCount, 8);

  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  try {
    const adminJar = new CookieJar();
    const loginAdmin = await apiCall(baseUrl, adminJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'root@sentiment.ai', password: adminPassword }),
    });
    assert.equal(loginAdmin.status, 200);

    // 3. Verify GET /users directory, summary KPIs & zero invented personal info
    const dirRes = await apiCall(baseUrl, adminJar, '/users?limit=20');
    assert.equal(dirRes.status, 200);
    const items = dirRes.json.data!.items as Array<Record<string, unknown>>;
    const summary = dirRes.json.data!.summary as {
      totalEmployees: number;
      activeEmployees: number;
      leadershipCount: number;
      departmentCounts: { departmentName: string; count: number }[];
      designations: string[];
    };

    assert.equal(summary.totalEmployees, 9);
    assert.equal(summary.activeEmployees, 9);
    assert.equal(summary.leadershipCount, 2);

    const dhrumil = items.find((u) => u.fullName === 'Dhrumil Patel');
    const kirtan = items.find((u) => u.fullName === 'Kirtan Ugreja');
    const bhautik = items.find((u) => u.fullName === 'Bhautik Katariya');
    const sneh = items.find((u) => u.fullName === 'Sneh Darji');

    assert.ok(dhrumil && kirtan && bhautik && sneh);
    assert.equal(dhrumil.isLeadership, true);
    assert.equal(kirtan.isLeadership, true);
    assert.equal(dhrumil.designation, 'Co-Founder & Director');
    assert.equal((dhrumil.department as { name: string }).name, 'Management');
    assert.equal((dhrumil.role as { name: string }).name, 'ADMIN');
    assert.equal(dhrumil.email, '');
    assert.equal(dhrumil.phone, '');
    assert.equal(dhrumil.joiningDate, null);
    assert.equal(dhrumil.accountActivated, false);
    assert.equal('passwordHash' in dhrumil, false);

    assert.equal(bhautik.employmentType, 'Intern');
    assert.equal((bhautik.role as { name: string }).name, 'EMPLOYEE');
    assert.equal((sneh.department as { name: string }).name, 'Sales');

    // 4. Filter by Designation, Department, Role, Leadership & Search by Name/ID
    const devDept = await Department.findOne({ name: 'Development' }).lean();
    assert.ok(devDept);

    const devFilter = await apiCall(baseUrl, adminJar, `/users?departmentId=${devDept._id.toString()}`);
    assert.equal(devFilter.status, 200);
    assert.equal((devFilter.json.data!.items as unknown[]).length, 5);

    const desigFilter = await apiCall(
      baseUrl,
      adminJar,
      `/users?designation=${encodeURIComponent('Full Stack Developer')}`
    );
    assert.equal(desigFilter.status, 200);
    assert.equal((desigFilter.json.data!.items as unknown[]).length, 2);

    const searchByName = await apiCall(baseUrl, adminJar, '/users?search=Dipak');
    assert.equal(searchByName.status, 200);
    assert.equal((searchByName.json.data!.items as unknown[]).length, 1);

    const searchById = await apiCall(
      baseUrl,
      adminJar,
      `/users?search=${encodeURIComponent(String(kirtan.employeeId))}`
    );
    assert.equal(searchById.status, 200);
    assert.equal((searchById.json.data!.items as unknown[]).length, 1);

    // 5. Unactivated user login rejected safely
    const unactivatedLogin = await apiCall(baseUrl, null, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: String(dhrumil.employeeId), password: 'AnyPassword@1!' }),
    });
    assert.equal(unactivatedLogin.status, 401);

    // 6. Auto-generated Employee ID creation without email/joiningDate/default password
    const autoCreate = await apiCall(baseUrl, adminJar, '/users', {
      method: 'POST',
      body: JSON.stringify({
        fullName: 'Test Auto Hire',
        designation: 'Software Engineer',
        departmentId: devDept._id.toString(),
        roleId: empRole._id.toString(),
      }),
    });
    assert.equal(autoCreate.status, 201);
    const autoUser = autoCreate.json.data!.user as {
      id: string;
      employeeId: string;
      accountActivated: boolean;
      email: string;
      joiningDate: null;
    };
    assert.equal(autoUser.employeeId, 'SAI-010');
    assert.equal(autoUser.accountActivated, false);
    assert.equal(autoUser.email, '');
    assert.equal(autoUser.joiningDate, null);
    assert.equal(autoCreate.json.data!.invitationSetupToken, undefined);

    // 7. Admin adds email, sends secure invite, and employee activates account
    const addEmail = await apiCall(baseUrl, adminJar, `/users/${autoUser.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ email: 'autohire@sentiment.ai' }),
    });
    assert.equal(addEmail.status, 200);

    const inviteRes = await apiCall(baseUrl, adminJar, `/users/${autoUser.id}/invite`, {
      method: 'POST',
    });
    assert.equal(inviteRes.status, 200);
    const token = String(inviteRes.json.data!.invitationSetupToken ?? '');
    assert.ok(token.length >= 20);

    const empSetPw = await apiCall(baseUrl, null, '/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        token,
        password: 'EmpActivated@1!',
        confirmPassword: 'EmpActivated@1!',
      }),
    });
    assert.equal(empSetPw.status, 200);

    const empJar = new CookieJar();
    const empLogin = await apiCall(baseUrl, empJar, '/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 'autohire@sentiment.ai', password: 'EmpActivated@1!' }),
    });
    assert.equal(empLogin.status, 200);

    // 8. Employee cannot change own role or leadership status
    const selfEscalate = await apiCall(baseUrl, empJar, `/users/${autoUser.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ roleId: adminRole._id.toString(), isLeadership: true }),
    });
    assert.equal(selfEscalate.status, 403);

    // 9. Admin deactivate/activate employee
    const deactivate = await apiCall(baseUrl, adminJar, `/users/${autoUser.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'INACTIVE' }),
    });
    assert.equal(deactivate.status, 200);

    const reactivate = await apiCall(baseUrl, adminJar, `/users/${autoUser.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'ACTIVE' }),
    });
    assert.equal(reactivate.status, 200);

    console.log('ALL COMPANY DIRECTORY & LEADERSHIP TESTS PASSED!');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

runDirectoryTests().catch((err) => {
  console.error('Directory tests failed:', err);
  process.exit(1);
});
