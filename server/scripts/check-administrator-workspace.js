import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { mockPostgres } from './mock-postgres.js';
import { administratorRequestAllowed } from '../src/services/administratorScope.js';
import { auditAdministratorAction } from '../src/middleware/auditAdministratorAction.js';
import { listManagedUsers, updateUserAccess, setVisitEscalation, getSystemReport, listAudit } from '../src/services/adminWorkspaceService.js';
import { userAccessSchema, escalationSchema } from '../src/routes/adminRoutes.js';
import { loginDestination } from '../../client/src/utils/accountDestination.js';
const id = (value) => value.repeat(24);
const admin = { _id: id('1'), roles: ['user', 'doctor', 'admin'], fullName: 'Demo Administrator' };
const regular = { _id: id('2'), roles: ['user'] };
const chain = (value) => ({ select() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, lean: async () => value });
await test('Administrator scope blocks personal and clinical APIs even for a dual-role account', () => {
  for (const path of ['/api/account/overview', '/api/appointments/consultations/mine', '/api/my-health', '/api/follow-ups', '/api/doctors/overview', `/api/care/clinical/${id('3')}/${id('4')}`, '/api/care/home-visits/doctors', '/api/disease-map/eligible']) {
    assert.equal(administratorRequestAllowed(admin, 'GET', path, {}), false, path);
    assert.equal(administratorRequestAllowed(regular, 'GET', path, {}), true);
  }
  assert.equal(administratorRequestAllowed(admin, 'POST', '/api/emergencies', {}), false);
  assert.equal(administratorRequestAllowed(admin, 'POST', '/api/care/home-visits', {}), false);
});
await test('Administrator scope permits management, simulated dispatch, aggregate heatmap and session operations', () => {
  for (const path of ['/api/admin/users', '/api/admin/audit', '/api/admin/reports', '/api/auth/me', '/api/disease-map']) assert.equal(administratorRequestAllowed(admin, 'GET', path), true);
  assert.equal(administratorRequestAllowed(admin, 'GET', '/api/care/home-visits?scope=admin', { scope: 'admin' }), true);
  assert.equal(administratorRequestAllowed(admin, 'GET', '/api/care/home-visits', { scope: 'patient' }), false);
  assert.equal(administratorRequestAllowed(admin, 'GET', '/api/emergencies', { scope: 'admin' }), true);
  assert.equal(administratorRequestAllowed(admin, 'POST', `/api/emergencies/${id('3')}/action`), true);
  assert.equal(administratorRequestAllowed(admin, 'GET', '/api/wellness', { scope: 'reader' }), false);
  assert.equal(administratorRequestAllowed(admin, 'GET', '/api/wellness', { scope: 'admin' }), true);
  assert.equal(administratorRequestAllowed(admin, 'PUT', `/api/wellness/${id('3')}`), true);
});
await test('Administrator login redirects personal return paths to the dashboard but keeps management paths', () => {
  assert.equal(loginDestination(admin, '/my-health'), '/admin');
  assert.equal(loginDestination(admin, '/doctor/dashboard'), '/admin');
  assert.equal(loginDestination(admin, '/admin/users?status=suspended'), '/admin/users?status=suspended');
  assert.equal(loginDestination(admin, '/admin/account'), '/admin/account');
});
await test('Management services deny ordinary users', async () => {
  for (const promise of [listManagedUsers(regular, {}), updateUserAccess(regular, id('3').toString(), {}), setVisitEscalation(regular, id('3').toString(), {}), getSystemReport(regular), listAudit(regular, {})]) await assert.rejects(promise, (error) => error.status === 403);
});
await test('User list exposes only account management data, resolves approved profiles and escapes literal search', async () => {
  const row = { _id: String(regular._id), fullName: 'Demo User', email: 'demo@example.test',
    accountStatus: 'active', roles: ['user'], sessionVersion: 99, createdAt: new Date(), lastLoginAt: null,
    seededTestAccount: true };
  const restore = await mockPostgres((sql, values) => {
    if (sql.includes('SELECT user_id AS key')) {
      assert.deepEqual(values, [[String(regular._id)], true]);
      return { rows: [{ key: String(regular._id) }] };
    }
    assert.deepEqual(values, ['all', 'a.*', 0, 'doctor']);
    assert.match(sql, /"lastLoginAt" DESC NULLS LAST/);
    assert.match(sql, /strpos/);
    assert.doesNotMatch(sql, /password_hash|access_history/);
    return { rows: [{ records: [row], total: 1 }] };
  });
  try {
    const result = await listManagedUsers(admin, { status: 'all', search: 'a.*', page: 1, role: 'doctor', sort: 'last-sign-in' });
    assert.equal(result.records[0].approvedDoctor, true);
    assert.equal(result.records[0].seededTestAccount, true);
    for (const field of ['passwordHash', 'sessionVersion', 'accessHistory']) assert.equal(field in result.records[0], false);
  } finally { await restore(); }
});
async function accessMock(row, writeResult, callback) {
  const calls = [];
  const toRows = (record) => record ? [{ accessVersion: 0, ...record, _id: String(record._id) }] : [];
  const restore = await mockPostgres((sql, values) => {
    if (sql.includes('UPDATE')) {
      calls.push({ sql, values });
      return { rows: toRows(writeResult) };
    }
    return { rows: toRows(row) };
  });
  try { await callback(calls); } finally { await restore(); }
}
const access = { version: 0, status: 'suspended', reason: 'Access suspended for an operational policy review.' };
await test('Suspension checks the version, protects administrator accounts and invalidates existing sessions atomically', async () => {
  const row = { ...regular, accountStatus: 'active' };
  await accessMock(row, { ...row, accountStatus: 'suspended', accessVersion: 1 }, async (calls) => {
    const result = await updateUserAccess(admin, regular._id.toString(), access);
    assert.equal(result.accountStatus, 'suspended');
    assert.match(calls[0].sql, /NOT \('admin' = ANY\(roles\)\)/);
    assert.match(calls[0].sql, /session_version = session_version \+ 1/);
    assert.match(calls[0].sql, /access_version = access_version \+ 1/);
    assert.deepEqual(calls[0].values.slice(0, 3), [String(regular._id), access.status, access.version]);
    assert.equal(JSON.parse(calls[0].values[3])[0].reason, access.reason);
  });
});
await test('Self access, protected accounts and stale access versions cannot be changed', async () => {
  await assert.rejects(updateUserAccess(admin, admin._id.toString(), access), (error) => error.status === 403);
  await accessMock(null, null, async (calls) => { await assert.rejects(updateUserAccess(admin, regular._id.toString(), access), (error) => error.status === 404); assert.equal(calls.length, 0); });
  await accessMock({ ...regular, accountStatus: 'active', accessVersion: 2 }, null, async (calls) => { await assert.rejects(updateUserAccess(admin, regular._id.toString(), access), (error) => error.status === 409); assert.equal(calls.length, 0); });
  await accessMock({ ...regular, accountStatus: 'active' }, null, async () => { await assert.rejects(updateUserAccess(admin, regular._id.toString(), access), (error) => error.status === 409); });
});
await test('Unclassified null access can be restored without treating it as a missing field', async () => {
  const row = { ...regular, accountStatus: null };
  await accessMock(row, { ...row, accountStatus: 'active', accessVersion: 1 }, async (calls) => {
    await updateUserAccess(admin, regular._id.toString(), { ...access, status: 'active' });
    assert.match(calls[0].sql, /account_status IS DISTINCT FROM/);
  });
});
await test('Visit escalation records oversight and checks version without changing status, schedule or clinical fields', async () => {
  const restore = await mockPostgres((sql, values) => {
    assert.match(sql, /admin_oversight/);
    assert.match(sql, /WHERE id = \$1 AND version = \$2/);
    assert.doesNotMatch(sql, /completion_note|scheduled_at/);
    assert.equal(values[1], 4);
    const escalation = JSON.parse(values[2]);
    assert.equal(JSON.parse(values[3])[0].status, 'open');
    return { rows: [{ id: String(id('3')), status: 'requested', version: 5, escalation }] };
  });
  try {
    const record = await setVisitEscalation(admin, String(id('3')), { version: 4, status: 'open', note: 'Scheduling contact requires an operational follow-up.' });
    assert.equal(record.status, 'requested');
  } finally { await restore(); }
});
await test('System reports return aggregate workflow counts and classify scheduled bookings', async () => {
  const restore = await mockPostgres((sql) => {
    if (sql.includes('FROM vph.appointments')) {
      assert.match(sql, /coalesce\(c.status, 'scheduled'\)/);
      assert.match(sql, /cancelled_at IS NULL/);
      return { rows: [{ status: 'scheduled', count: 2 }, { status: 'completed', count: 1 }] };
    }
    if (sql.includes('FROM vph.emergency_requests')) assert.match(sql, /WHERE simulation/);
    if (sql.includes('FROM vph.admin_audits')) return { rows: [{ total: 0 }] };
    return { rows: [] };
  });
  try {
    const data = await getSystemReport(admin);
    assert.deepEqual(data.accounts, {});
    assert.deepEqual(data.consultations, { completed: 1, scheduled: 2 });
    assert.equal('records' in data, false);
  } finally { await restore(); }
});
await test('Audit attempts are durable before next is called and record response outcome without request content', async () => {
  let saved, outcome;
  const restore = await mockPostgres((sql, values) => {
    if (sql.includes('INSERT')) saved = values;
    if (sql.includes('UPDATE')) outcome = values;
    return { rows: [] };
  });
  const res = new EventEmitter();
  res.statusCode = 200;
  try {
    await auditAdministratorAction('administrator.management')({ user: admin, method: 'PATCH',
      originalUrl: '/api/admin/users/' + regular._id + '/access', body: { privateMedicalText: 'not copied' } }, res,
    (error) => {
      assert.equal(error, undefined);
      assert.deepEqual(saved.slice(1), [String(admin._id), admin.fullName, 'administrator.management',
        '/api/admin/users/' + regular._id + '/access', 'PATCH']);
    });
    res.emit('finish');
    assert.deepEqual(outcome, [saved[0], 'succeeded', 200]);
  } finally { await restore(); }
});
await test('Failed audit persistence blocks the action and failed responses are recorded truthfully', async () => {
  let offline = true;
  let outcome;
  const restore = await mockPostgres((sql, values) => {
    if (offline) throw Error('Offline');
    if (sql.includes('UPDATE')) outcome = values.slice(1);
    return { rows: [] };
  });
  try {
    const request = { user: admin, method: 'PATCH', originalUrl: '/api/admin/users/id/access' };
    const audit = auditAdministratorAction('administrator.management');
    await audit(request, new EventEmitter(), (error) => { assert.equal(error.status, 503); });
    offline = false;
    const res = new EventEmitter();
    res.statusCode = 409;
    await audit(request, res, (error) => { assert.equal(error, undefined); });
    res.emit('finish');
    assert.deepEqual(outcome, ['failed', 409]);
  } finally { await restore(); }
});
await test('Access and escalation validators reject role grants, clinical status writes and missing reasons', () => {
  assert.equal(userAccessSchema.safeParse(access).success, true);
  assert.equal(userAccessSchema.safeParse({ ...access, roles: ['admin'] }).success, false);
  assert.equal(userAccessSchema.safeParse({ ...access, reason: '' }).success, false);
  assert.equal(escalationSchema.safeParse({ version: 1, status: 'open', note: 'A valid operational escalation note.' }).success, true);
  assert.equal(escalationSchema.safeParse({ version: 1, status: 'completed', note: 'This must not complete the visit.' }).success, false);
  assert.equal(escalationSchema.safeParse({ version: 1, status: 'open', note: 'A valid operational escalation note.', clinicalStatus: 'resolved' }).success, false);
});
await test('Admin home-visit responses contain logistics and escalation details but omit clinical text', async () => {
  const { publicVisit } = await import('../src/routes/careRoutes.js');
  const record = { _id: id('3'), patientName: 'Demo Patient', doctorName: 'Demo Doctor', address: 'Synthetic address', contactPhone: '+920000000000', status: 'completed', version: 2, reason: 'Private medical concern', completionNote: 'Private clinical record', events: [{ action: 'complete', note: 'Private clinical note' }] };
  const result = publicVisit(record, 'admin');
  assert.equal(result.address, record.address); assert.equal('reason' in result, false); assert.equal('completionNote' in result, false); assert.equal(result.lastAction, null);
  const participant = publicVisit(record, 'doctor'); assert.equal(participant.reason, record.reason); assert.equal(participant.completionNote, record.completionNote);
});
await test('Real auth middleware enforces Administrator scope on HTTP requests and ordinary users cannot enter admin routes', async () => {
  const { default: express } = await import('express');
  const { requireAuth, requireRoles } = await import('../src/middleware/authMiddleware.js');
  let adminSession = true;
  const restore = await mockPostgres((sql) => ({ rows: sql.includes('doctor_profiles') ? [] : [{
    _id: String(id('1')), fullName: 'Demo Administrator',
    roles: adminSession ? ['user', 'admin'] : ['user'], accountStatus: 'active', sessionVersion: 1,
  }] }));
  const app = express();
  app.use((req, res, next) => { req.session = { userId: id('1').toString(), sessionVersion: 1 }; next(); });
  app.use('/api/admin', requireAuth, requireRoles('admin'), (req, res) => res.json({ success: true }));
  app.use('/api', requireAuth, (req, res) => res.json({ success: true }));
  const server = await new Promise((resolve) => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/api/admin/reports`)).status, 200);
    assert.equal((await fetch(`${base}/api/account/overview`)).status, 403);
    assert.equal((await fetch(`${base}/api/care/home-visits?scope=admin`)).status, 200);
    assert.equal((await fetch(`${base}/api/care/home-visits?scope=patient`)).status, 403);
    assert.equal((await fetch(`${base}/api/follow-ups?perspective=doctor`)).status, 403);
    adminSession = false;
    assert.equal((await fetch(`${base}/api/admin/reports`)).status, 403);
    assert.equal((await fetch(`${base}/api/account/overview`)).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await restore();
  }
});
