import 'dotenv/config';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { hash } from 'argon2';
import createApp from '../src/app.js';
import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { closePostgres, connectPostgres, postgresTransaction, queryPostgres } from '../src/config/postgres.js';
import { createAccount, findAccountById, grantAdministrator } from '../src/services/accountStore.js';
import { publishSlots, bookSlot } from '../src/services/appointmentService.js';
import { addCareReservations, releaseCareReservations } from '../src/services/careScheduleStore.js';
import { findVisit } from '../src/services/homeVisitStore.js';
import { insertBooking, insertSlot, readSlot } from '../src/services/appointmentStore.js';
import { expireHomeVisits } from '../src/services/homeVisitLifecycleService.js';
import { expireUnstartedConsultations } from '../src/services/consultationExpiryService.js';
import { drainZoomCleanup } from '../src/services/zoomCleanupService.js';
import { EMERGENCY, activeQuestions } from '../src/services/symptomEngine.js';
import { pakistanMonth } from '../src/constants/diseaseMapCatalog.js';
import { previousMonth } from '../src/services/diseaseMapService.js';
import { getOperationalAnalytics } from '../src/services/operationalAnalytics.js';

const reporterFixture = JSON.parse(await readFile(new URL('./fixtures/safepay-reporter.json', import.meta.url), 'utf8'));
const postgresUri = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!postgresUri) throw new Error('TEST_DATABASE_URL or DATABASE_URL must be configured.');
const databaseName = 'vph_account_' + randomBytes(8).toString('hex') + '_test';
const testPostgresUrl = new URL(postgresUri);
testPostgresUrl.pathname = '/' + databaseName;
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = randomBytes(32).toString('hex');
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.TRUST_PROXY = 'false';
process.env.SERVE_CLIENT = 'false';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/unavailable';
process.env.SAFEPAY_SANDBOX_API_KEY = 'synthetic-sandbox-api';
process.env.SAFEPAY_SANDBOX_SECRET_KEY = 'synthetic-sandbox-secret';
process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET = 'synthetic-webhook-signature-key';
for (const key of ['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET', 'ZOOM_HOST_USER_ID']) process.env[key] = 'synthetic-integration-only';

async function smokeServer(databaseUrl) {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/server.js', import.meta.url))], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATABASE_URL: databaseUrl },
    windowsHide: true, stdio: 'ignore',
  });
  const exited = once(child, 'exit');
  try {
    for (let attempt = 0; attempt < 50 && child.exitCode === null; attempt++) {
      const response = await fetch('http://127.0.0.1:' + port + '/api/health', {
        signal: AbortSignal.timeout(1000),
      }).catch(() => null);
      if (response?.ok) {
        assert.equal((await response.json()).database, 'connected');
        const postgresHealth = await fetch('http://127.0.0.1:' + port + '/api/health/postgres');
        assert.equal(postgresHealth.status, 200);
        return;
      }
      await delay(100);
    }
    assert.fail('The isolated PostgreSQL-only server did not become healthy.');
  } finally {
    if (child.exitCode === null) child.kill();
    await exited;
  }
}

await test('Real PostgreSQL-only HTTP workflow regression checks (Zoom transport simulated)', { timeout: 90000 }, async (t) => {
  let server;
  let createdPostgres = false;
  const postgresAdmin = new pg.Client({ connectionString: postgresUri, connectionTimeoutMillis: 5000 });
  const originalFetch = globalThis.fetch;
  const tag = randomBytes(5).toString('hex');
  let providerId = 9100000000, failCreate = false, failDelete = false;
  const deleted = [];
  const payments = new Map();
  let reporterOverride;
  globalThis.fetch = async (input, options = {}) => {
    const address = String(input);
    if (address.startsWith('https://sandbox.api.getsafepay.com/')) {
      const { pathname } = new URL(address);
      if (pathname === '/order/payments/v3/') {
        const order = JSON.parse(options.body);
        assert.equal(order.currency, 'PKR');
        assert.equal(order.amount, 50000);
        assert.deepEqual(Object.keys(order.metadata).sort(), ['order_id','source']);
        const tracker = { token: 'track_' + randomUUID(), environment: 'sandbox', client: process.env.SAFEPAY_SANDBOX_API_KEY,
          state: 'TRACKER_STARTED', purchase_totals: { quote_amount: { currency: 'PKR', amount: order.amount } } };
        payments.set(tracker.token, tracker);
        return Response.json({ data: { tracker } }, { status: 201 });
      }
      if (pathname === '/client/passport/v1/token') return Response.json({ data: 'synthetic-passport' });
      if (pathname.startsWith('/reporter/api/v1/payments/')) {
        assert.equal(options.headers['X-SFPY-MERCHANT-SECRET'], process.env.SAFEPAY_SANDBOX_SECRET_KEY);
        const tracker = payments.get(pathname.split('/').at(-1));
        const response = structuredClone(reporterFixture);
        response.data.token = tracker.token;
        response.data.state = tracker.state;
        reporterOverride?.(response.data);
        return Response.json(response);
      }
      throw new Error('Unexpected Safepay request.');
    }
    if (address.startsWith('https://zoom.us/oauth/token')) return new Response(JSON.stringify({ access_token: 'synthetic-token', expires_in: 3600 }), { status: 200 });
    if (address.startsWith('https://api.zoom.us/v2/')) {
      if (options.method === 'DELETE') { if (failDelete) return new Response('{}', { status: 503 }); deleted.push(address); return new Response(null, { status: 204 }); }
      if (failCreate) return new Response('{}', { status: 503 });
      const id = ++providerId;
      return new Response(JSON.stringify({ id, join_url: `https://zoom.us/j/${id}?pwd=synthetic`, password: 'synthetic' }), { status: 201 });
    }
    return originalFetch(input, options);
  };
  try {
    await postgresAdmin.connect();
    await postgresAdmin.query('CREATE DATABASE ' + databaseName);
    createdPostgres = true;
    const setup = new pg.Client({ connectionString: testPostgresUrl.href, connectionTimeoutMillis: 5000 });
    try {
      await setup.connect();
      const { rows: [target] } = await setup.query('SELECT current_database() AS name');
      assert.equal(target.name, databaseName);
      for (const migration of ['001-core.sql', '003-operational.sql', '004-consultation-reports.sql',
        '005-clinical-documents.sql', '006-billing.sql', '007-advance-booking.sql', '008-account-security.sql',
        '009-consultation-chat.sql', '010-home-visit-matching.sql', '011-pharmacy-fulfillment.sql',
        '012-lab-collection-reports.sql', '013-home-visit-billing.sql', '016-wellness-edition-dates.sql']) {
        await setup.query(await readFile(new URL('../postgresql/' + migration, import.meta.url), 'utf8'));
      }
    } finally { await setup.end(); }
    await connectPostgres(testPostgresUrl.href);
    await t.test('Actual server startup and health pass with an unreachable MongoDB URI', async () => {
      await smokeServer(testPostgresUrl.href);
    });
    const app = createApp();
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const password = `QA1-${randomBytes(6).toString('hex')}`;
    const passwordHash = await hash(password);
    const client = () => {
      const state = { cookie: '', token: '' };
      return { state, async request(path, method = 'GET', body, expected = 200) {
        const response = await fetch(`${base}${path}`, { method,
          headers: { Origin: process.env.CLIENT_ORIGIN, ...(state.cookie ? { Cookie: state.cookie } : {}), ...(state.token ? { 'X-CSRF-Token': state.token } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
          body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000),
        });
        for (const cookie of response.headers.getSetCookie()) if (cookie.startsWith('vh.sid=')) state.cookie = cookie.split(';')[0];
        const result = await response.json();
        const details = path.startsWith('/auth/mfa/') ? '' : JSON.stringify(result);
        assert.equal(response.status, expected, `${method} ${path}: ${details}`);
        if (result.data?.csrfToken) state.token = result.data.csrfToken;
        return result.data;
      } };
    };
    async function login(email) { const c = client(); await c.request('/auth/csrf-token'); await c.request('/auth/login', 'POST', { email, password }); return c; }
    async function fixture(email, roles = ['user']) {
      const user = await createAccount({ fullName: `Synthetic QA ${email.split('@')[0]}`, email, passwordHash });
      if (roles.includes('admin')) assert.equal(await grantAdministrator(user), true);
      return user;
    }
    const adminUser = await fixture(`admin-${tag}@example.test`, ['user', 'admin']);
    const doctorUser = await fixture(`doctor-${tag}@example.test`);
    const secondDoctor = await fixture(`second-doctor-${tag}@example.test`);
    const secondPatient = await fixture(`second-patient-${tag}@example.test`);
    const admin = await login(adminUser.email), doctor = await login(doctorUser.email), patient = client();
    let patientId, profileId, secondProfileId, assessmentId, caseId, firstSlot, firstBooking;
    const future = Math.ceil((Date.now() + 7200000) / 300000) * 300000;
    async function moveSlot(id, offset) {
      const start = new Date(Math.floor((Date.now() + offset) / 300000) * 300000);
      await queryPostgres("UPDATE vph.consultation_slots SET starts_at = $2::timestamptz, ends_at = $2::timestamptz + interval '30 minutes' WHERE id = $1", [id, start]);
    }
    async function cleanupJobs(id) {
      return (await queryPostgres('SELECT attempts, next_attempt_at FROM vph.zoom_cleanup WHERE slot_id = $1', [id])).rows;
    }
    const iso = (minutes = 0) => new Date(future + minutes * 60000).toISOString();
    const slotInput = (minutes, mode = 'in-person', feePkr = 0) => ({ startsAt: iso(minutes), mode, feePkr, clinicAddress: mode === 'online' ? '' : 'Synthetic QA Clinic, Abbottabad' });
    await t.test('Registration, login rotation and CSRF rejection use real session storage', async () => {
      await patient.request('/auth/me', 'GET', undefined, 401);
      await patient.request('/auth/csrf-token');
      const registered = await patient.request('/auth/register', 'POST', { fullName: 'Synthetic QA Patient', email: `patient-${tag}@example.test`, password, confirmPassword: password }, 201);
      patientId = registered.user.id;
      await patient.request('/auth/register', 'POST', { fullName: 'Synthetic QA Patient', email: registered.user.email, password, confirmPassword: password }, 409);
      const cookie = patient.state.cookie, token = patient.state.token;
      const loggedIn = await patient.request('/auth/login', 'POST', { email: `patient-${tag}@example.test`, password });
      assert.equal(loggedIn.user.id, patientId);
      assert.ok((await findAccountById(patientId)).lastLoginAt instanceof Date);
      assert.notEqual(patient.state.cookie, cookie); assert.notEqual(patient.state.token, token); assert.equal('passwordHash' in loggedIn.user, false);
      patient.state.token = '0'.repeat(64); await patient.request('/auth/logout', 'POST', undefined, 403); patient.state.token = loggedIn.csrfToken;
    });
    await t.test('Personal profile changes preserve identity and MFA protects subsequent sessions', async () => {
      const owner = await fixture(`mfa-${tag}@example.test`);
      const enrolled = await login(owner.email);
      const oldSession = await login(owner.email);
      assert.equal((await enrolled.request('/auth/mfa')).enabled, false);
      await enrolled.request('/auth/profile', 'PATCH', { fullName: 'Synthetic Renamed Account', roles: ['admin'] }, 400);
      const { user } = await enrolled.request('/auth/profile', 'PATCH', { fullName: 'Synthetic Renamed Account' });
      assert.equal(user.id, owner._id);
      assert.equal(user.email, owner.email);
      assert.equal((await oldSession.request('/auth/me')).user.fullName, 'Synthetic Renamed Account');
      await enrolled.request('/auth/mfa/setup', 'POST', { password: 'incorrect-password' }, 401);
      const { setupKey } = await enrolled.request('/auth/mfa/setup', 'POST', { password });
      const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
      const encoded = [...setupKey].map((character) => alphabet.indexOf(character).toString(2).padStart(5, '0')).join('');
      const secret = Buffer.from(encoded.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
      function otp(offset) {
        const counter = Buffer.alloc(8);
        counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
        const digest = createHmac('sha1', secret).update(counter).digest();
        return String((digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
      }
      if (Date.now() % 30000 > 27000) await new Promise((resolve) => setTimeout(resolve, 3250));
      await oldSession.request('/auth/mfa/confirm', 'POST', { code: otp(-1) }, 409);
      const { recoveryCodes } = await enrolled.request('/auth/mfa/confirm', 'POST', { code: otp(-1) });
      assert.ok(recoveryCodes.length === 8);
      const stored = (await queryPostgres('SELECT secret_ciphertext,recovery_hashes FROM vph.account_mfa WHERE user_id=$1', [owner._id])).rows[0];
      assert.ok(!stored.secret_ciphertext.includes(setupKey));
      assert.ok(!stored.recovery_hashes.includes(recoveryCodes[0]));
      await oldSession.request('/auth/me', 'GET', undefined, 401);
      const guest = client();
      await guest.request('/auth/csrf-token');
      await guest.request('/auth/login', 'POST', { email: owner.email, password }, 401);
      await guest.request('/auth/me', 'GET', undefined, 401);
      const replay = client();
      await replay.request('/auth/csrf-token');
      const validCode = otp(0);
      await guest.request('/auth/login', 'POST', { email: owner.email, password, code: validCode });
      await replay.request('/auth/login', 'POST', { email: owner.email, password, code: validCode }, 401);
      await replay.request('/auth/login', 'POST', { email: owner.email, password, code: recoveryCodes[0] });
      await guest.request('/auth/login', 'POST', { email: owner.email, password, code: recoveryCodes[0] }, 401);
      assert.equal((await enrolled.request('/auth/mfa')).recoveryCodesRemaining, 7);
      const recoveredPassword = 'RecoveredPass12';
      await guest.request('/auth/recover-password', 'POST', { email: owner.email, password: recoveredPassword, code: recoveryCodes[1] });
      await enrolled.request('/auth/me', 'GET', undefined, 401);
      await guest.request('/auth/recover-password', 'POST', { email: owner.email, password, code: recoveryCodes[1] }, 401);
      await enrolled.request('/auth/csrf-token');
      await enrolled.request('/auth/login', 'POST', { email: owner.email, password: recoveredPassword, code: recoveryCodes[2] });
      await enrolled.request('/auth/mfa/disable', 'POST', { password: recoveredPassword, code: recoveryCodes[3] });
      await replay.request('/auth/me', 'GET', undefined, 401);
      assert.equal((await enrolled.request('/auth/mfa')).enabled, false);
      await guest.request('/auth/csrf-token');
      await guest.request('/auth/login', 'POST', { email: owner.email, password }, 401);
      await guest.request('/auth/login', 'POST', { email: owner.email, password: recoveredPassword });
    });
    await t.test('Patient health profiles and cases preserve ownership, versions and retry behavior', async () => {
      assert.equal((await patient.request('/my-health/profile')).profile, null);
      const profile = { version: 0, dateOfBirth: '', bloodGroup: 'unknown', allergyStatus: 'unknown',
        allergies: [], currentMedications: [], existingConditions: [], emergencyContact: { name: '', relationship: '', phone: '' } };
      const saved = await patient.request('/my-health/profile', 'PUT', profile, 201);
      await patient.request('/my-health/profile', 'PUT', profile, 409);
      const edited = await patient.request('/my-health/profile', 'PUT',
        { ...profile, version: saved.profile.version, bloodGroup: 'A+' });
      assert.equal(edited.profile.id, saved.profile.id);
      assert.equal((await patient.request('/my-health/profile')).profile.bloodGroup, 'A+');
      const another = await login(secondPatient.email);
      assert.equal((await another.request('/my-health/profile')).profile, null);
      const input = { creationKey: randomUUID(), title: 'Isolated health case', description: 'Fictional case for storage checks.',
        concernType: 'other', symptomsStartedOn: '' };
      const created = await patient.request('/my-health/cases', 'POST', input, 201);
      const duplicate = await patient.request('/my-health/cases', 'POST', input);
      assert.equal(duplicate.healthCase.id, created.healthCase.id);
      const url = '/my-health/cases/' + created.healthCase.id;
      await another.request(url, 'GET', undefined, 404);
      const close = { version: created.healthCase.version, closureReason: 'Synthetic case can be closed.' };
      assert.equal((await patient.request(url + '/close', 'POST', close)).healthCase.status, 'closed');
      assert.equal((await patient.request(url + '/close', 'POST', close)).healthCase.status, 'closed');
    });
    await t.test('PostgreSQL applications enter the review queue and only approved doctors become searchable', async () => {
      const application = { professionalName: 'Synthetic Respiratory QA Doctor', registrationNumber: 'QA-' + tag,
        specialty: 'pulmonology', qualification: 'Synthetic QA Qualification', experienceYears: 5, phone: '+920000000000',
        city: 'Abbottabad', workplace: 'Synthetic QA Clinic',
        biography: 'This is a fictional professional profile for automated integration checks.', declarationAccepted: true };
      const submitted = await doctor.request('/doctors/application', 'POST', application, 201);
      profileId = submitted.application.id;
      assert.ok((await admin.request('/admin/doctor-applications?status=pending')).applications.some((item) => item.id === profileId));
      const find = async () => (await patient.request('/appointments/doctors?specialty=pulmonology')).doctors;
      assert.equal((await find()).some((item) => item.id === profileId), false);
      const review = { applicationVersion: 1, decision: 'approved', feedback: 'Synthetic approval for integration checks.',
        credentialsChecked: true, verificationNotes: 'Fictional test credentials checked for the isolated test workflow.' };
      const reviewPath = '/admin/doctor-applications/' + profileId + '/review';
      await admin.request(reviewPath, 'POST', { ...review, decision: 'rejected' });
      assert.equal((await find()).some((item) => item.id === profileId), false);
      const resubmitted = await doctor.request('/doctors/application', 'POST', application);
      assert.equal(resubmitted.application.id, profileId);
      assert.equal(resubmitted.application.applicationVersion, 2);
      assert.equal('verificationNotes' in resubmitted.application.reviewHistory[0], false);
      await admin.request(reviewPath, 'POST', review, 409);
      await admin.request(reviewPath, 'POST', { ...review, applicationVersion: 2 });
      assert.equal((await find()).some((item) => item.id === profileId), true);
      const matching = await patient.request('/appointments/doctors?' + new URLSearchParams({
        name: application.professionalName.toLowerCase(), specialty: 'pulmonology', city: 'Abbottabad',
      }));
      assert.ok(matching.doctors.some(({ id }) => id === profileId));
      assert.equal((await patient.request('/appointments/doctors?name=NoMatchingNameForIntegration')).doctors.length, 0);
      const secondClient = await login(secondDoctor.email);
      const secondApplication = await secondClient.request('/doctors/application', 'POST', {
        ...application, professionalName: 'Synthetic General QA Doctor', specialty: 'general-medicine',
      }, 201);
      secondProfileId = secondApplication.application.id;
      const secondReview = '/admin/doctor-applications/' + secondProfileId + '/review';
      await admin.request(secondReview, 'POST', review, 409);
      await admin.request(secondReview, 'POST', { ...review, decision: 'rejected' });
      await secondClient.request('/doctors/application', 'POST', { ...application, professionalName: 'Synthetic General QA Doctor',
        specialty: 'general-medicine', registrationNumber: 'QA-SECOND-' + tag });
      await admin.request(secondReview, 'POST', { ...review, applicationVersion: 2 });
      assert.ok((await doctor.request('/auth/me')).user.roles.includes('doctor'));
      const edit = { version: 1, phone: application.phone, city: application.city,
        workplace: 'Updated Fictional Clinic', biography: application.biography };
      await patient.request('/doctors/profile', 'PATCH', edit, 403);
      await doctor.request('/doctors/profile', 'PATCH', { ...edit, specialty: 'cardiology' }, 400);
      const changed = (await doctor.request('/doctors/profile', 'PATCH', edit)).application;
      assert.equal(changed.id, profileId);
      assert.equal(changed.specialty, application.specialty);
      assert.equal(changed.registrationNumber, resubmitted.application.registrationNumber);
      assert.equal(changed.profileEditVersion, 2);
      assert.equal((await find()).find((item) => item.id === profileId).workplace, edit.workplace);
      await doctor.request('/doctors/profile', 'PATCH', edit, 409);
      const managed = await admin.request('/admin/users?search=Synthetic');
      assert.ok(managed.records.some((record) => record.id === String(doctorUser._id) && record.approvedDoctor));
      assert.ok((await admin.request('/admin/overview')).accounts.administrators >= 1);
      assert.deepEqual((await findAccountById(doctorUser._id)).roles, ['user']);
    });
    await t.test('Reports return empty results and enforce authenticated role boundaries', async () => {
      await client().request('/doctors/reports', 'GET', undefined, 401);
      await client().request('/account/doctors-seen', 'GET', undefined, 401);
      await patient.request('/doctors/reports', 'GET', undefined, 403);
      await admin.request('/doctors/reports', 'GET', undefined, 403);
      await admin.request('/account/doctors-seen', 'GET', undefined, 403);
      await patient.request('/account/doctors-seen?patientId=' + secondPatient._id, 'GET', undefined, 400);
      await doctor.request('/doctors/reports?doctorId=' + secondDoctor._id, 'GET', undefined, 400);
      await doctor.request('/doctors/reports?historyPage=0', 'GET', undefined, 400);
      const empty = await doctor.request('/doctors/reports');
      assert.deepEqual(empty.summary, { completedConsultations: 0, patientsTreated: 0, repeatPatients: 0 });
      assert.deepEqual(empty.appointment_history, []);
      assert.deepEqual(empty.weekly_completed_consultations, []);
      assert.deepEqual(empty.monthly_completed_consultations, []);
      assert.deepEqual((await patient.request('/account/doctors-seen')).records, []);
    });
    await t.test('Publishing rejects overlapping slots in one request', async () => {
      const result = await doctor.request('/appointments/availability', 'POST', { slots: [slotInput(0, 'online'), slotInput(5)] });
      assert.equal(result.results[0].outcome, 'published'); assert.equal(result.results[1].outcome, 'not-published');
      firstSlot = result.results[0].slot.id;
    });
    await t.test('Concurrent overlapping availability publications cannot both succeed', async () => {
      const results = await Promise.all([publishSlots(doctorUser._id, { slots: [slotInput(480)] }), publishSlots(doctorUser._id, { slots: [slotInput(485)] })]);
      const published = results.flatMap((r) => r.results).filter((r) => r.outcome === 'published');
      assert.equal(published.length, 1);
    });
    await t.test('Grouped symptom details persist and transfer to a patient-confirmed health case', async () => {
      const catalog = await patient.request('/symptoms/catalog');
      assert.ok(catalog.categories.some(({ symptoms }) => symptoms.some(({ code }) => code === 'rash')));
      assert.ok(catalog.topics.some(({ label, symptoms }) => label === 'Asthma' && symptoms.includes('wheezing')));
      assert.ok(catalog.symptomDetails.some(({ symptom, key }) => symptom === 'wheezing' && key === 'wheezingTiming'));
      const payload = {
        creationKey: randomUUID(), consent: true, age: 30, days: 2, severity: 'mild', symptoms: ['rash', 'cough'],
        details: { onset: 'gradual', coughKind: 'dry', breathing: 'normal', progress: 'same', risk: 'none' },
        symptomDetails: { rashArea: 'Arms or legs' },
        flags: Object.fromEntries(EMERGENCY.map(({ code }) => [code, 'no'])), answers: {},
      };
      const { assessment } = await patient.request('/symptoms', 'POST', payload);
      assert.equal(assessment.result.level, 'guidance');
      const { assessments } = await patient.request('/symptoms');
      assert.deepEqual(assessments.find(({ id }) => id === assessment.id).input.symptomDetails, payload.symptomDetails);
      const saved = await patient.request(`/symptoms/${assessment.id}/health-case`, 'POST', { confirmed: true });
      assert.match(saved.healthCase.description, /Where is the rash\? Arms or legs/);
    });
    await t.test('Adaptive assessment recommends approved available specialists before general doctors', async () => {
      await publishSlots(secondDoctor._id, { slots: [slotInput(5)] });
      const symptoms = ['fever', 'cough', 'aches'];
      const data = await patient.request('/symptoms', 'POST', { creationKey: randomUUID(), consent: true, age: 30, days: 2, severity: 'mild', symptoms,
        flags: Object.fromEntries(EMERGENCY.map((f) => [f.code, 'no'])), answers: Object.fromEntries(activeQuestions(symptoms).map((q) => [q.code, 'no'])) });
      assert.equal(data.assessment.result.presentation.category, 'routine');
      assessmentId = data.assessment.id;
      const recommended = await patient.request(`/symptoms/${assessmentId}/doctors`);
      assert.equal(recommended.doctors[0].specialty, 'pulmonology'); assert.ok(recommended.doctors.some((d) => d.specialty === 'general-medicine'));
      assert.equal(recommended.doctors[0].matchReason, 'Cough selected');
      const slotsUrl = '/appointments/doctors/' + profileId + '/slots';
      assert.ok((await patient.request(slotsUrl)).slots.some((slot) => slot.id === firstSlot));
      assert.equal((await patient.request(`${slotsUrl}?startsBefore=${encodeURIComponent(iso())}`)).slots.length, 0);
      await patient.request(`${slotsUrl}?startsBefore=invalid`, 'GET', undefined, 400);
      const saved = await patient.request(`/symptoms/${assessmentId}/health-case`, 'POST', { confirmed: true }); caseId = saved.healthCase.id;
    });
    await t.test('Reported cancer context persists in history and consented case without an invented diagnosis', async () => {
      const symptoms=['cough'];
      const data=await patient.request('/symptoms','POST',{creationKey:randomUUID(),consent:true,age:30,days:2,severity:'mild',symptoms,careContext:'cancer-concern',details:{onset:'gradual',coughKind:'dry',breathing:'normal',progress:'same',risk:'none'},
        flags:Object.fromEntries(EMERGENCY.map(f=>[f.code,'no'])),answers:Object.fromEntries(activeQuestions(symptoms).map(q=>[q.code,'no']))});
      assert.equal(data.assessment.result.level,'guidance');assert.equal(data.assessment.result.presentation.category,'review');assert.equal(data.assessment.input.careContext,'cancer-concern');
      const history=await patient.request('/symptoms');assert.equal(history.assessments.find(a=>a.id===data.assessment.id).result.presentation.focus,'Cancer-related concern');
      const doctors=await patient.request(`/symptoms/${data.assessment.id}/doctors`);assert.ok(doctors.specialties.some(s=>s.value==='oncology'));
      const saved=await patient.request(`/symptoms/${data.assessment.id}/health-case`,'POST',{confirmed:true});caseId=saved.healthCase.id;
    });
    await t.test('Consent-based booking, patient overlap and unrelated case access are enforced', async () => {
      const booked = await patient.request(`/appointments/slots/${firstSlot}/book`, 'POST', { reason: 'Synthetic fever and cough case.', caseId, shareCase: true }, 201);
      firstBooking = booked.appointment.bookingId;
      const history = await patient.request('/appointments/mine');
      const historyRecord = history.appointments.find((entry) => entry.bookingId === firstBooking);
      assert.equal(historyRecord.doctorProfileId, profileId);
      assert.equal(historyRecord.professionalName, 'Synthetic Respiratory QA Doctor');
      const { rows: [secondSlot] } = await queryPostgres('SELECT id AS _id FROM vph.consultation_slots WHERE doctor_id = $1 AND starts_at = $2', [String(secondDoctor._id), iso(5)]);
      await patient.request(`/appointments/slots/${secondSlot._id}/book`, 'POST', { reason: 'Synthetic overlapping request.' }, 409);
      const other = await login(secondPatient.email); await other.request(`/my-health/cases/${caseId}`, 'GET', undefined, 404);
      const record = await patient.request(`/appointments/consultations/${firstSlot}/${firstBooking}`);
      assert.equal(record.record.sharedCase.caseId, caseId); assert.equal(record.record.zoomJoinUrl, null);
    });
    const second = await login(secondPatient.email);
    await t.test('Same-slot concurrent bookings produce one winner', async () => {
      const published = await publishSlots(secondDoctor._id, { slots: [slotInput(90)] }); const id = published.results[0].slot.id;
      const results = await Promise.allSettled([bookSlot(patientId, id, { reason: 'Synthetic patient request.' }), bookSlot(secondPatient._id, id, { reason: 'Another synthetic request.' })]);
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1); assert.equal(results.filter((r) => r.status === 'rejected').length, 1);
    });
    const makeVisit = async (c, minutes) => { const data = await c.request('/care/home-visits', 'POST', { creationKey: randomUUID(), doctorId: String(doctorUser._id), city: 'Abbottabad', address: 'Synthetic QA address in Abbottabad', contactPhone: '+920000000000', reason: 'Synthetic home care visit request.', preferredTimes: [{ startsAt: iso(minutes), endsAt: iso(minutes + 60) }] }, 201); return data.record; };
    let agreedVisit;
    await t.test('Concurrent home-visit confirmations cannot double-book the doctor', async () => {
      const v1 = await makeVisit(patient, 180), v2 = await makeVisit(second, 185);
      const results = await Promise.all([v1, v2].map(async (v) => {
        try { return await doctor.request(`/care/home-visits/${v.id}/action`, 'POST', { version: v.version, action: 'accept_time', preferredTimeIndex: 0 }); }
        catch (error) { assert.match(error.message, /409/); return null; }
      }));
      assert.equal(results.filter(Boolean).length, 1); agreedVisit = results.find(Boolean).record;
    });
    await t.test('Home-visit matching ranks approved clinic locations and skips a booked clinician', async () => {
      const nearer = { latitude: 34.169, longitude: 73.221 };
      const farther = { latitude: 34.196, longitude: 73.221 };
      async function setPracticeLocation(account, location, expected = 200) {
        const { application } = await account.request('/doctors/application');
        const { phone, city, workplace, biography, profileEditVersion } = application;
        return account.request('/doctors/profile', 'PATCH', { phone, city, workplace, biography,
          version: profileEditVersion, visitPracticeLocation: location }, expected);
      }
      const secondClinician = await login(secondDoctor.email);
      await setPracticeLocation(doctor, { latitude: 91, longitude: 73 }, 400);
      assert.deepEqual((await setPracticeLocation(doctor, nearer)).application.visitPracticeLocation, nearer);
      const search = '/care/home-visits/nearest-doctors';
      const input = { city: 'Abbottabad', location: nearer, preferredTimes: [{ startsAt: iso(480), endsAt: iso(540) }] };
      const visitor = (await findVisit({ id: agreedVisit.id })).patient === patientId ? second : patient;
      assert.deepEqual((await visitor.request(search, 'POST', input)).doctors.map((row) => row.id), [doctorUser._id]);
      await setPracticeLocation(secondClinician, farther);
      const matched = (await visitor.request(search, 'POST', input)).doctors;
      assert.deepEqual(matched.map((row) => row.id), [doctorUser._id, secondDoctor._id]);
      assert.equal(matched[0].distanceKm, 0);
      assert.ok(matched[1].distanceKm > matched[0].distanceKm);
      assert.equal('visitPracticeLocation' in matched[0], false);
      const busy = { startsAt: agreedVisit.scheduledAt, endsAt: agreedVisit.scheduledEndsAt };
      const available = await visitor.request(search, 'POST', { ...input, preferredTimes: [busy] });
      assert.deepEqual(available.doctors.map((row) => row.id), [secondDoctor._id]);
      const alternative = await visitor.request(search, 'POST', { ...input, preferredTimes: [busy, ...input.preferredTimes] });
      assert.equal(alternative.doctors[0].id, doctorUser._id);
      assert.deepEqual((await visitor.request(search, 'POST', { ...input, city: 'Rawalpindi' })).doctors, []);
      await visitor.request(search, 'POST', { ...input, location: { latitude: 100, longitude: 73 } }, 400);
      const automaticRequest = { creationKey: randomUUID(), city: input.city, matchLocation: nearer, preferredTimes: input.preferredTimes,
        address: 'Synthetic home visit address', contactPhone: '+920000000000', reason: 'Synthetic matching acceptance test.' };
      const firstOffer = (await visitor.request('/care/home-visits', 'POST', automaticRequest, 201)).record;
      assert.equal((await findVisit({ id: firstOffer.id })).doctor, doctorUser._id);
      await doctor.request('/care/home-visits/' + firstOffer.id + '/action', 'POST',
        { action: 'reject', note: 'Synthetic doctor unavailable.', version: firstOffer.version });
      const nextOffer = await findVisit({ id: firstOffer.id });
      assert.equal(nextOffer.status, 'requested');
      assert.equal(nextOffer.doctor, secondDoctor._id);
      assert.equal((await visitor.request('/care/home-visits', 'POST', automaticRequest, 201)).record.id, firstOffer.id);
      const timeoutOffer = (await visitor.request('/care/home-visits', 'POST', { ...automaticRequest, creationKey: randomUUID() }, 201)).record;
      await queryPostgres("UPDATE vph.home_visits SET events=jsonb_set(events,'{0,responseBy}',to_jsonb((now() - interval '1 minute')::text)) WHERE id=$1", [timeoutOffer.id]);
      await expireHomeVisits(new Date(), { id: timeoutOffer.id });
      assert.equal((await findVisit({ id: timeoutOffer.id })).doctor, secondDoctor._id);
      await setPracticeLocation(secondClinician, null);
      assert.ok((await visitor.request('/care/home-visits/doctors?city=Abbottabad')).doctors.some((row) => row.id === secondDoctor._id));
      await setPracticeLocation(secondClinician, farther);
    });
    await t.test('A legacy available consultation cannot be booked over an agreed home visit', async () => {
      const id = randomBytes(12).toString('hex');
      await postgresTransaction((query) => insertSlot(query, { id: String(id), doctor: doctorUser._id, profileId, startsAt: new Date(agreedVisit.scheduledAt), endsAt: new Date(new Date(agreedVisit.scheduledAt).getTime() + 1800000), mode: 'in-person', feePkr: 500, clinicAddress: 'Synthetic QA Clinic' }));
      await assert.rejects(bookSlot(secondPatient._id, String(id), { reason: 'Synthetic conflict request.' }), (error) => error.status === 409);
      const listing = await patient.request(`/appointments/doctors/${profileId}/slots`); assert.ok(!listing.slots.some((s) => s.id === String(id)));
    });
    await t.test('Reschedule keeps the agreed time until consent; doctor cancellation is audited in visit history', async () => {
      const proposed = await doctor.request(`/care/home-visits/${agreedVisit.id}/action`, 'POST', { version: agreedVisit.version, action: 'propose_time', startsAt: iso(360) });
      assert.equal(proposed.record.status, 'scheduled'); assert.equal(proposed.record.scheduledAt, agreedVisit.scheduledAt);
      const owner = String((await findVisit({ id: agreedVisit.id })).patient) === patientId ? patient : second;
      const confirmed = await owner.request(`/care/home-visits/${agreedVisit.id}/action`, 'POST', { version: proposed.record.version, action: 'confirm_time' });
      assert.equal(confirmed.record.scheduledAt, iso(360));
      const { rows: reserved } = await queryPostgres('SELECT starts_at FROM vph.care_reservations WHERE home_visit_id = $1', [agreedVisit.id]);
      assert.equal(reserved.length, 2);
      assert.ok(reserved.every((row) => row.starts_at.toISOString() === iso(360)));
      const cancelled = await doctor.request(`/care/home-visits/${agreedVisit.id}/action`, 'POST', { version: confirmed.record.version, action: 'cancel', note: 'Synthetic change in clinician availability.' });
      assert.equal(cancelled.record.status, 'cancelled');
      const stored = await findVisit({ id: agreedVisit.id }); assert.equal(stored.events.at(-1).action, 'cancel');
      assert.equal((await queryPostgres('SELECT 1 FROM vph.care_reservations WHERE home_visit_id = $1', [agreedVisit.id])).rowCount, 0);
    });
    await t.test('Expired requested/scheduled visits change status; started visits remain in progress', async () => {
      const v = await makeVisit(second, 600);
      await queryPostgres('UPDATE vph.home_visits SET preferred_times = $2::jsonb WHERE id = $1', [v.id, JSON.stringify([{ startsAt: new Date(Date.now() - 7200000), endsAt: new Date(Date.now() - 3600000) }])]);
      await expireHomeVisits(); assert.equal((await findVisit({ id: v.id })).status, 'expired');
      await queryPostgres("UPDATE vph.home_visits SET status = 'in_progress', scheduled_at = now() - interval '2 hours', scheduled_ends_at = now() - interval '1 hour' WHERE id = $1", [v.id]);
      await expireHomeVisits(); assert.equal((await findVisit({ id: v.id })).status, 'in_progress');
    });
    await t.test('Consultation start, clinical completion and follow-up use participant permissions', async () => {
      await moveSlot(firstSlot, 120000);
      const path = `/appointments/consultations/${firstSlot}/${firstBooking}`;
      const chat = `${path}/messages`;
      const patientMessage = { body: 'Synthetic patient chat message.', clientMessageId: randomUUID() };
      assert.equal((await patient.request(chat)).canSend, false);
      await patient.request(chat, 'POST', patientMessage, 409);
      await second.request(chat, 'GET', undefined, 404);
      await second.request(chat, 'POST', patientMessage, 404);
      await patient.request(`${path}/start`, 'POST', { version: 1 }, 403);
      const doctorView=(await doctor.request(path)).record;
      assert.equal(doctorView.zoomJoinUrl,null);assert.equal(doctorView.triage.input.careContext,'cancer-concern');assert.equal(doctorView.triage.presentation.focus,'Cancer-related concern');assert.equal(doctorView.triage.selectedOptions.find(o=>o.code==='coughKind').answer,'Dry cough');
      assert.equal((await patient.request(path)).record.zoomJoinUrl, null);
      const started = await doctor.request(`${path}/start`, 'POST', { version: 1 }); assert.equal(started.record.status, 'in-progress');
      assert.ok((await patient.request(path)).record.zoomJoinUrl);
      const [sent, retry] = await Promise.all([patient.request(chat, 'POST', patientMessage), patient.request(chat, 'POST', patientMessage)]);
      assert.equal(sent.message.id, retry.message.id);
      await patient.request(chat, 'POST', { ...patientMessage, body: 'Different synthetic text.' }, 409);
      const reply = { body: 'Synthetic doctor chat reply.', clientMessageId: randomUUID() };
      const replyId = (await doctor.request(chat, 'POST', reply)).message.id;
      const conversation = await patient.request(chat);
      assert.equal(conversation.canSend, true);
      assert.deepEqual(conversation.messages.map((message) => message.body), [patientMessage.body, reply.body]);
      assert.deepEqual((await patient.request(`${chat}?before=${replyId}`)).messages.map((message) => message.id), [sent.message.id]);
      assert.deepEqual((await doctor.request(chat)).messages.map((message) => message.id), [sent.message.id, replyId]);
      await patient.request(`${chat}?before=9999999999999999999`, 'GET', undefined, 400);
      await doctor.request(`${path}/complete`, 'POST', { version: 2, summary: { complaint: 'Synthetic patient concern.', findings: 'Synthetic clinical findings.', assessment: 'Synthetic clinical assessment.', advice: 'Synthetic saved care advice.', followUp: 'Synthetic review instructions.', allergyReview: 'Synthetic allergy review for acceptance testing.' } });
      assert.equal((await patient.request(path)).record.consultation.summary.allergyReview, 'Synthetic allergy review for acceptance testing.');
      assert.equal((await patient.request(chat)).canSend, false);
      assert.equal((await patient.request(chat)).messages.length, 2);
      await doctor.request(chat, 'POST', { ...reply, clientMessageId: randomUUID() }, 409);
      assert.equal((await doctor.request(chat, 'POST', reply)).message.id, replyId);
      assert.equal((await cleanupJobs(firstSlot)).length, 1);
      assert.equal((await readSlot(firstSlot)).activeBooking.zoomMeeting, null);
      const report = await doctor.request('/doctors/reports');
      assert.ok(report.appointment_history.some((item) => item.id === firstBooking && item.status === 'completed'));
      assert.ok(report.patient_service_counts.some((item) => item.patient_id === patientId && item.completed_visits === 1));
      assert.ok(report.weekly_completed_services.length && report.monthly_completed_services.length);
      const plan = await doctor.request('/follow-ups', 'POST', { slotId: firstSlot, bookingId: firstBooking, reviewAt: new Date(Date.now() + 86400000).toISOString(), instructions: 'Synthetic follow-up care plan.' }, 201); assert.ok(plan.record.id);
      const planPath = '/follow-ups/' + plan.record.id;
      const finalization = { version: plan.record.version, status: 'completed', note: 'Fictional follow-up completed during verification.' };
      await patient.request(planPath, 'PATCH', finalization, 403);
      await doctor.request(planPath, 'PATCH', finalization);
      const history = await patient.request('/follow-ups?status=completed');
      assert.ok(history.records.some((entry) => entry.id === plan.record.id));

      const reportPath = '/disease-map/report/' + firstSlot + '/' + firstBooking;
      const classification = { city: 'gujrat', disease: 'influenza', version: 0, status: 'active', confirmed: true };
      await patient.request(reportPath, 'PUT', classification, 403);
      const reported = await doctor.request(reportPath, 'PUT', classification, 201);
      assert.equal(reported.report.status, 'active');
      assert.equal((await doctor.request(reportPath)).report.version, 1);
      const withdrawn = await doctor.request(reportPath, 'PUT', { ...classification, status: 'withdrawn', version: 1 });
      assert.equal(withdrawn.report.status, 'withdrawn');

      await doctor.request(`/care/clinical/${firstSlot}/${firstBooking}`, 'POST', { version: 1, clinicalStatus: 'active', note: 'Synthetic clinical status review.' });
      const { rows: [healthCase] } = await queryPostgres('SELECT clinical_status, clinical_reviews FROM vph.health_cases WHERE id=$1', [caseId]);
      assert.equal(healthCase.clinical_status, 'active');
      assert.equal(healthCase.clinical_reviews.at(-1).bookingId, firstBooking);
      await drainZoomCleanup(); assert.equal((await cleanupJobs(firstSlot)).length, 0);
    });
    await t.test('Cancelled Zoom cleanup is durable, retries failure and succeeds later', async () => {
      const result = await publishSlots(doctorUser._id, { slots: [slotInput(720, 'online')] }); const id = result.results[0].slot.id;
      const booked = await second.request(`/appointments/slots/${id}/book`, 'POST', { reason: 'Synthetic cancellation test.' }, 201);
      await second.request(`/appointments/slots/${id}/bookings/${booked.appointment.bookingId}/cancel`, 'POST', { cancellationReason: 'Synthetic appointment no longer required.' });
      failDelete = true; await drainZoomCleanup();
      const jobs = await cleanupJobs(id);
      assert.equal(jobs.length, 1); assert.equal(jobs[0].attempts, 1); assert.ok(jobs[0].next_attempt_at > new Date());
      assert.equal((await readSlot(id)).status, 'available');
      assert.equal((await queryPostgres('SELECT 1 FROM vph.care_reservations WHERE appointment_id = $1', [booked.appointment.bookingId])).rowCount, 0);
      failDelete = false; await drainZoomCleanup(new Date(Date.now() + 60000)); assert.equal((await cleanupJobs(id)).length, 0);
    });
    await t.test('Provider setup failure rolls back the online booking and both reservations', async () => {
      const published = await publishSlots(doctorUser._id, { slots: [slotInput(750, 'online')] });
      const { id } = published.results[0].slot;
      failCreate = true;
      try {
        await second.request('/appointments/slots/' + id + '/book', 'POST', { reason: 'Synthetic Zoom setup failure.' }, 503);
      } finally { failCreate = false; }
      assert.equal((await readSlot(id)).status, 'available');
      assert.equal((await queryPostgres('SELECT 1 FROM vph.appointments WHERE slot_id = $1', [id])).rowCount, 0);
      const { appointment } = await second.request('/appointments/slots/' + id + '/book', 'POST',
        { reason: 'Synthetic retry after provider outage.' }, 201);
      const report = await doctor.request('/doctors/reports');
      assert.ok(report.appointment_history.some((row) => row.id === appointment.bookingId && row.status === 'scheduled'));
      const cancellation = await doctor.request('/appointments/slots/' + id + '/bookings/' + appointment.bookingId + '/cancel',
        'POST', { cancellationReason: 'Synthetic doctor cancellation after provider test.' });
      assert.equal(cancellation.slot.status, 'withdrawn');
      await doctor.request('/appointments/availability/' + id + '/reopen', 'POST');
      assert.equal((await readSlot(id)).status, 'available');
    });
    await t.test('Only the treating doctor can issue a prescription or release a lab result', async () => {
      const linked = { slotId: firstSlot, bookingId: firstBooking };
      const medication = { name: 'Fictional treatment record', dose: 'QA text', frequency: 'QA schedule', duration: 'QA duration', instructions: '' };
      const prescription = { ...linked, creationKey: randomUUID(), medications: [medication], notes: 'Isolated verification only.' };
      await patient.request('/prescriptions', 'POST', prescription, 403);
      await admin.request('/prescriptions', 'GET', undefined, 403);
      const draft = await doctor.request('/prescriptions', 'POST', prescription, 201);
      assert.equal((await doctor.request('/prescriptions', 'POST', prescription)).record.id, draft.record.id);
      assert.equal((await patient.request('/prescriptions')).records.length, 0);
      const prescriptionPath = '/prescriptions/' + draft.record.id;
      await patient.request(prescriptionPath, 'GET', undefined, 404);
      const edited = await doctor.request(prescriptionPath, 'PATCH',
        { action: 'save', version: 1, medications: [medication], notes: 'Fictional edited instructions.' });
      await doctor.request(prescriptionPath, 'PATCH', { action: 'issue', version: 1 }, 409);
      await doctor.request(prescriptionPath, 'PATCH', { action: 'issue', version: edited.record.version });
      const issued = await patient.request(prescriptionPath);
      assert.equal(issued.record.notes, 'Fictional edited instructions.');
      assert.deepEqual((await patient.request('/prescriptions?bookingId=' + firstBooking)).records.map(({ id }) => id), [issued.record.id]);
      assert.equal((await second.request('/prescriptions?bookingId=' + firstBooking)).records.length, 0);
      await second.request(prescriptionPath, 'GET', undefined, 404);
      await doctor.request(prescriptionPath, 'PATCH', { action: 'revoke', version: issued.record.version, reason: 'Fictional revocation for testing.' });
      assert.equal((await patient.request(prescriptionPath)).record.status, 'revoked');

      const order = { ...linked, creationKey: randomUUID(), testName: 'Fictional lab test', instructions: 'Synthetic sample instructions.' };
      await patient.request('/lab-orders', 'POST', order, 403);
      const ordered = await doctor.request('/lab-orders', 'POST', order, 201);
      const orderPath = '/lab-orders/' + ordered.record.id;
      assert.deepEqual((await patient.request('/lab-orders?bookingId=' + firstBooking)).records.map(({ id }) => id), [ordered.record.id]);
      assert.equal((await second.request('/lab-orders?bookingId=' + firstBooking)).records.length, 0);
      await doctor.request(orderPath, 'PATCH', { action: 'release', version: 1 }, 409);
      const results = await doctor.request(orderPath, 'PATCH', { action: 'record', version: 1, result: 'Fictional result text.' });
      assert.equal((await patient.request(orderPath)).record.result, null);
      assert.equal((await patient.request('/lab-orders')).records[0].status, 'ordered');
      await patient.request(orderPath, 'PATCH', { action: 'release', version: 2 }, 403);
      await doctor.request(orderPath, 'PATCH', { action: 'release', version: results.record.version });
      assert.equal((await patient.request(orderPath)).record.result, 'Fictional result text.');
      await second.request(orderPath, 'GET', undefined, 404);
      await doctor.request(orderPath, 'PATCH', { action: 'record', version: 3, result: 'Overwrite attempt.' }, 409);
    });
    await t.test('Lab collection and PDF reports stay under ordering-doctor and patient access', async () => {
      const { record: order } = await doctor.request('/lab-orders', 'POST', { slotId: firstSlot, bookingId: firstBooking,
        creationKey: randomUUID(), testName: 'Synthetic PDF laboratory order' }, 201);
      const path = `/lab-orders/${order.id}`;
      const collection = `${path}/collection`;
      const time = new Date(Date.now() + 7200000).toISOString();
      const request = { action: 'request', version: order.version, at: time };
      await second.request(collection, 'PATCH', request, 404);
      await patient.request(collection, 'PATCH', { ...request, at: new Date(0).toISOString() }, 400);
      const booked = (await patient.request(collection, 'PATCH', request)).record;
      assert.equal(booked.collectionStatus, 'requested');
      assert.equal(booked.collectionAt, time);
      assert.equal((await patient.request(collection, 'PATCH', request)).record.version, booked.version);
      const review = { action: 'confirm', version: booked.version };
      await patient.request(collection, 'PATCH', review, 403);
      const cancelled = (await patient.request(collection, 'PATCH', { action: 'cancel', version: booked.version })).record;
      assert.equal(cancelled.collectionStatus, 'cancelled');
      await doctor.request(collection, 'PATCH', review, 409);
      const renewed = (await patient.request(collection, 'PATCH', { ...request, version: cancelled.version })).record;
      const confirmed = (await doctor.request(collection, 'PATCH', { ...review, version: renewed.version })).record;
      assert.equal(confirmed.collectionStatus, 'confirmed');

      const pdf = Buffer.from('%PDF-1.4\n% Synthetic report fixture\n%%EOF\n');
      const replacement = Buffer.from('%PDF-1.4\n% Synthetic updated report fixture\n%%EOF\n');
      const reportPath = `${path}/report`;
      const transfer = (owner, { method = 'GET', query = '', body, type = 'application/pdf', csrf = true } = {}) => fetch(`${base}${reportPath}${query}`, {
        method, headers: { Cookie: owner.state.cookie, Origin: process.env.CLIENT_ORIGIN,
          ...(body && { 'Content-Type': type }), ...(csrf && { 'X-CSRF-Token': owner.state.token }) }, body,
      });
      const upload = (body, version, options) => transfer(doctor, { method: 'PUT', query: `?version=${version}`, body, ...options });
      assert.equal((await upload(pdf, confirmed.version)).status, 409);
      const draft = (await doctor.request(path, 'PATCH', { action: 'record', version: confirmed.version, result: 'Synthetic lab result text.' })).record;
      assert.equal((await upload(pdf, draft.version, { csrf: false })).status, 403);
      assert.equal((await upload(pdf, draft.version, { type: 'text/plain' })).status, 415);
      assert.equal((await upload(Buffer.from('Synthetic non-PDF content.'), draft.version)).status, 400);
      assert.equal((await upload(Buffer.alloc(5 * 1024 * 1024 + 1), draft.version)).status, 413);
      const otherDoctor = await login(secondDoctor.email);
      assert.equal((await transfer(otherDoctor, { method: 'PUT', query: `?version=${draft.version}`, body: pdf })).status, 404);
      const created = await upload(pdf, draft.version);
      assert.equal(created.status, 200);
      const attached = (await created.json()).data.record;
      assert.equal(attached.hasReport, true);
      assert.equal(((await (await upload(pdf, draft.version)).json()).data.record).version, attached.version);
      assert.equal((await upload(replacement, draft.version)).status, 409);
      const replaced = (await (await upload(replacement, attached.version)).json()).data.record;
      assert.equal((await patient.request(path)).record.hasReport, false);
      assert.equal((await transfer(patient)).status, 404);
      assert.equal((await transfer(admin)).status, 403);
      assert.equal((await transfer(otherDoctor, { query: '?perspective=doctor' })).status, 404);
      const doctorDownload = await transfer(doctor, { query: '?perspective=doctor' });
      assert.equal(doctorDownload.status, 200);
      assert.deepEqual(Buffer.from(await doctorDownload.arrayBuffer()), replacement);
      const { record: released } = await doctor.request(path, 'PATCH', { action: 'release', version: replaced.version });
      assert.equal((await patient.request(path)).record.hasReport, true);
      const download = await transfer(patient);
      assert.equal(download.status, 200);
      assert.match(download.headers.get('content-type'), /^application\/pdf/);
      assert.match(download.headers.get('content-disposition'), /^attachment;/);
      assert.equal(download.headers.get('cache-control'), 'no-store');
      assert.deepEqual(Buffer.from(await download.arrayBuffer()), replacement);
      assert.equal((await transfer(second)).status, 404);
      assert.ok((await patient.request('/lab-orders/recent-releases')).records.some(({ id }) => id === released.id));
      assert.ok(!(await second.request('/lab-orders/recent-releases')).records.some(({ id }) => id === released.id));
      assert.equal((await upload(pdf, released.version)).status, 409);
      await patient.request(collection, 'PATCH', { action: 'cancel', version: released.version }, 409);
    });
    await t.test('Pharmacy simulation protects clinical data and keeps fulfillment and revocation consistent', async () => {
      const patientPath = (id) => `/prescriptions/${id}/pharmacy`;
      const adminPath = (id) => `/admin/pharmacy-requests/${id}`;
      async function issuePrescription() {
        const { record: draft } = await doctor.request('/prescriptions', 'POST', { slotId: firstSlot, bookingId: firstBooking,
          creationKey: randomUUID(), medications: [{ name: 'Fictional pharmacy fixture', dose: 'Synthetic dose', frequency: 'Synthetic frequency', duration: 'Synthetic duration' }] }, 201);
        await patient.request(patientPath(draft.id), 'POST', {}, 404);
        const { record } = await doctor.request(`/prescriptions/${draft.id}`, 'PATCH', { action: 'issue', version: draft.version });
        return record;
      }
      const revoke = (record) => doctor.request(`/prescriptions/${record.id}`, 'PATCH',
        { action: 'revoke', version: record.version, reason: 'Fictional prescription revoked during testing.' });
      const issued = await issuePrescription();
      await second.request(patientPath(issued.id), 'POST', {}, 404);
      await doctor.request(patientPath(issued.id), 'POST', {}, 404);
      await patient.request('/admin/pharmacy-requests', 'GET', undefined, 403);
      await admin.request(`/prescriptions/${issued.id}`, 'GET', undefined, 403);
      const submit = () => patient.request(patientPath(issued.id), 'POST', {});
      const [request, replay] = await Promise.all([submit(), submit()]);
      assert.deepEqual(request.record, replay.record);
      assert.equal(request.record.version, 1);
      const adminRecord = (await admin.request('/admin/pharmacy-requests')).records.find((row) => row.prescriptionId === issued.id);
      const filtered = await admin.request('/admin/pharmacy-requests?reference=' + issued.id);
      assert.deepEqual(filtered.records.map(({ prescriptionId }) => prescriptionId), [issued.id]);
      assert.deepEqual(Object.keys(adminRecord).sort(), ['prescriptionId', 'requestedAt', 'status', 'updatedAt', 'version']);
      await admin.request(adminPath(issued.id), 'PATCH', { status: 'fulfilled', version: 1 }, 409);
      const preparing = await admin.request(adminPath(issued.id), 'PATCH', { status: 'preparing', version: 1 });
      assert.deepEqual((await admin.request(adminPath(issued.id), 'PATCH', { status: 'preparing', version: 1 })).record, preparing.record);
      const final = await admin.request(adminPath(issued.id), 'PATCH', { status: 'fulfilled', version: 2 });
      assert.equal(final.record.status, 'fulfilled');
      await patient.request(patientPath(issued.id), 'PATCH', { version: 3 }, 409);
      assert.equal((await revoke(issued)).record.pharmacy.status, 'fulfilled');

      const cancelled = await issuePrescription();
      await patient.request(patientPath(cancelled.id), 'POST', {});
      const cancellation = await patient.request(patientPath(cancelled.id), 'PATCH', { version: 1 });
      assert.equal(cancellation.record.status, 'cancelled');
      await admin.request(adminPath(cancelled.id), 'PATCH', { status: 'preparing', version: 2 }, 409);

      const rejected = await issuePrescription();
      await patient.request(patientPath(rejected.id), 'POST', {});
      assert.equal((await admin.request(adminPath(rejected.id), 'PATCH', { status: 'rejected', version: 1 })).record.status, 'rejected');

      const withdrawn = await issuePrescription();
      await patient.request(patientPath(withdrawn.id), 'POST', {});
      await admin.request(adminPath(withdrawn.id), 'PATCH', { status: 'preparing', version: 1 });
      assert.equal((await revoke(withdrawn)).record.pharmacy.status, 'cancelled');
      await admin.request(adminPath(withdrawn.id), 'PATCH', { status: 'fulfilled', version: 2 }, 409);
      const { rows: [stored] } = await queryPostgres('SELECT events FROM vph.pharmacy_requests WHERE prescription_id=$1', [withdrawn.id]);
      assert.deepEqual(stored.events.map((item) => item.action), ['requested', 'preparing', 'prescription-revoked']);
      const history = (await patient.request('/prescriptions')).records;
      assert.equal(history.find((row) => row.id === withdrawn.id).pharmacy.status, 'cancelled');
    });
    await t.test('Billing protects appointment ownership and verifies sandbox outcomes', async () => {
      async function newBooking(offset, owner = patient, fee = 500) {
        const { results: [published] } = await publishSlots(doctorUser._id, { slots: [slotInput(offset, 'in-person', fee)] });
        const { appointment } = await owner.request('/appointments/slots/' + published.slot.id + '/book', 'POST',
          { reason: 'Fictional appointment for billing verification.' }, 201);
        return appointment.bookingId;
      }
      const bookingId = await newBooking(1000);
      const url = '/payments/' + bookingId;
      await second.request(url, 'GET', undefined, 404);
      await second.request(url + '/checkout', 'POST', undefined, 404);
      const concurrent = await Promise.all([patient.request(url + '/checkout', 'POST'), patient.request(url + '/checkout', 'POST')]);
      const tracker = new URL(concurrent[0].checkoutUrl).searchParams.get('tracker');
      assert.equal(new URL(concurrent[1].checkoutUrl).searchParams.get('tracker'), tracker);
      assert.equal(payments.size, 1);
      assert.equal(new URL(concurrent[0].checkoutUrl).origin, 'https://sandbox.api.getsafepay.com');
      assert.equal((await patient.request(url + '/reconcile?status=paid&tracker=track_untrusted', 'POST')).payment.status, 'pending');
      assert.equal((await patient.request(url + '/reconcile?checkout=cancelled', 'POST')).payment.status, 'pending');
      const retried = await patient.request(url + '/checkout', 'POST');
      assert.equal(new URL(retried.checkoutUrl).searchParams.get('tracker'), tracker);
      assert.equal(payments.size, 1);

      for (const mismatch of [
        (data) => { data.token = 'track_other-fixture'; },
        (data) => { data.client.api_key = 'different-merchant'; },
        (data) => { data.purchase_totals.quote_amount.amount = 49999; },
        (data) => { data.purchase_totals.quote_amount.currency = 'USD'; },
      ]) {
        reporterOverride = (data) => { data.state = 'TRACKER_ENDED'; mismatch(data); };
        try {
          await patient.request(url + '/reconcile', 'POST', undefined, 502);
          assert.equal((await patient.request(url)).payment.status, 'pending');
        } finally { reporterOverride = undefined; }
      }

      async function deliver(body, authentic = true) {
        const raw = JSON.stringify(body);
        const signature = createHmac('sha512', process.env.SAFEPAY_SANDBOX_WEBHOOK_SECRET).update(raw).digest('hex');
        return fetch(base + '/payments/safepay/webhook', { method: 'POST', body: raw,
          headers: { 'Content-Type': 'application/json', 'X-SFPY-SIGNATURE': authentic ? signature : '0'.repeat(128) } });
      }
      const failure = { type: 'payment.failed', token: 'evt_' + randomUUID(), merchant_api_key: process.env.SAFEPAY_SANDBOX_API_KEY,
        data: { tracker, state: 'TRACKER_ENROLLED' } };
      assert.equal((await deliver(failure, false)).status, 400);
      assert.equal((await deliver(failure)).status, 204);
      assert.equal((await deliver(failure)).status, 204);
      assert.equal((await patient.request(url)).payment.status, 'failed');
      const success = { ...failure, type: 'payment.succeeded', token: 'evt_' + randomUUID(),
        data: { tracker, state: 'TRACKER_ENDED', currency: 'PKR', amount: 1 } };
      assert.equal((await deliver(success)).status, 400);
      assert.equal((await deliver({ ...success, data: { ...success.data, amount: 50000 } })).status, 503);
      assert.equal((await patient.request(url)).payment.status, 'failed');
      payments.get(tracker).state = 'TRACKER_ENDED';
      const paid = (await patient.request(url + '/reconcile', 'POST')).payment;
      assert.equal(paid.status, 'paid');
      assert.ok(paid.paidAt);
      const repeated = await Promise.all([patient.request(url + '/reconcile', 'POST'), patient.request(url + '/reconcile', 'POST')]);
      for (const result of repeated) assert.deepEqual(result.payment, paid);
      const confirmedEvent = { ...success, data: { ...success.data, amount: 50000 } };
      assert.equal((await deliver(confirmedEvent)).status, 204);
      assert.equal((await deliver(confirmedEvent)).status, 204);
      assert.deepEqual((await patient.request(url)).payment, paid);
      const { rows: [paymentCount] } = await queryPostgres('SELECT count(*)::int AS total FROM vph.appointment_payments WHERE appointment_id=$1', [bookingId]);
      assert.equal(paymentCount.total, 1);
      assert.equal((await deliver({ ...failure, token: 'evt_' + randomUUID() })).status, 204);
      assert.equal((await patient.request(url + '/checkout', 'POST')).checkoutUrl, undefined);
      assert.equal((await patient.request(url)).payment.status, 'paid');
      const { rows: [eventCount] } = await queryPostgres('SELECT count(*)::int AS total FROM vph.payment_events');
      assert.equal(eventCount.total, 3);

      const otherBooking = await newBooking(1040, second);
      const otherUrl = '/payments/' + otherBooking;
      const started = await second.request(otherUrl + '/checkout', 'POST');
      payments.get(new URL(started.checkoutUrl).searchParams.get('tracker')).state = 'TRACKER_CANCELLED';
      assert.equal((await second.request(otherUrl + '/reconcile', 'POST')).payment.status, 'cancelled');
      assert.equal((await second.request(otherUrl + '/checkout', 'POST')).checkoutUrl, undefined);

    });
    await t.test('Retired insurance routes are unavailable to all roles', async () => {
      for (const account of [patient, doctor, admin]) {
        await account.request('/insurance', 'GET', undefined, 404);
      }
      await admin.request('/admin/insurance', 'GET', undefined, 404);
    });
    await t.test('Advance payment holds, stale callbacks, paid reschedules and payment review', async () => {
      const contenders = await Promise.all(['a', 'b'].map(async (label) =>
        login((await fixture(`payment-${label}-${tag}@example.test`)).email)));
      const { results } = await publishSlots(doctorUser._id, {
        slots: [1170, 1210, 1250, 1290, 1330, 1370].map((offset) => slotInput(offset, 'in-person', 500)),
      });
      const [one, two, replacement, rejected, spare, confirmRace] = results.map((entry) => entry.slot.id);
      const book = async (owner, slot, expected = 201) => (await owner.request('/appointments/slots/' + slot + '/book',
        'POST', { reason: 'Synthetic advance checkout test.' }, expected))?.appointment;
      const checkout = (owner, id) => owner.request('/payments/' + id + '/checkout', 'POST');
      const reconcile = (owner, id) => owner.request('/payments/' + id + '/reconcile', 'POST');
      const trackerOf = (checkout) => new URL(checkout.checkoutUrl).searchParams.get('tracker');
      const rows = async (id) => (await queryPostgres(`SELECT a.booking_state,a.slot_id,p.id,p.tracker,p.status,p.paid_at
        FROM vph.appointments a LEFT JOIN vph.appointment_payments p ON p.appointment_id=a.id WHERE a.id=$1`, [id])).rows;
      const race = await Promise.allSettled(contenders.map((account) => book(account, one)));
      const winner = race.findIndex((result) => result.status === 'fulfilled');
      assert.ok(winner >= 0);
      const loser = race[1 - winner];
      assert.equal(loser.status, 'rejected');
      assert.equal(loser.reason.actual, 409);
      const a = contenders[winner], b = contenders[1 - winner];
      const old = race[winner].value;
      const oldId = old.bookingId;
      assert.equal(old.bookingStatus, 'held');
      assert.equal(Date.parse(old.holdExpiresAt) - Date.parse(old.bookedAt), 10 * 60000);
      await book(b, one, 409);
      await book(a, two, 409);
      const abandoned = await book(b, two);
      await book(b, spare, 409);
      assert.equal((await queryPostgres('SELECT count(*)::int AS total FROM vph.consultations WHERE appointment_id=ANY($1)', [[oldId, abandoned.bookingId]])).rows[0].total, 0);
      assert.equal((await queryPostgres('SELECT count(*)::int AS total FROM vph.care_reservations WHERE appointment_id=ANY($1)', [[oldId, abandoned.bookingId]])).rows[0].total, 0);
      assert.ok(!(await a.request('/appointments/doctors/' + profileId + '/slots?limit=50')).slots.some((s) => s.id === one));
      const oldTracker = trackerOf(await checkout(a, oldId));
      await queryPostgres("UPDATE vph.appointments SET hold_expires_at=clock_timestamp()-interval '1 second' WHERE id=ANY($1)", [[oldId, abandoned.bookingId]]);
      assert.equal((await a.request('/payments/' + oldId)).bookingStatus, 'expired');
      await b.request('/payments/' + abandoned.bookingId + '/checkout', 'POST', undefined, 409);
      const reassigned = await book(b, one);
      const bId = reassigned.bookingId;
      payments.get(oldTracker).state = 'TRACKER_ENDED';
      const late = await Promise.all([reconcile(a, oldId), reconcile(a, oldId)]);
      assert.ok(late.every((r) => r.bookingStatus === 'expired' && r.payment.status === 'paid'));
      assert.equal((await rows(bId))[0].booking_state, 'held');
      assert.equal((await a.request('/payments/' + oldId + '/care')).reviews.filter((r) => r.kind === 'late-payment').length, 1);
      assert.equal((await checkout(a, oldId)).checkoutUrl, undefined);

      const bTracker = trackerOf(await checkout(b, bId));
      payments.get(bTracker).state = 'TRACKER_ENDED';
      const confirmed = await Promise.all([reconcile(b, bId), reconcile(b, bId)]);
      assert.ok(confirmed.every((r) => r.bookingStatus === 'confirmed' && r.payment.status === 'paid'));
      await book(b, spare, 409);
      const [receipt] = await rows(bId);
      const request = '/payments/' + bId + '/reschedule';
      assert.equal((await b.request(request, 'POST', { slotId: replacement })).status, 'pending');
      assert.equal((await doctor.request('/appointments/reschedules')).records.some((r) => r.bookingId === bId), true);
      assert.equal((await rows(bId))[0].slot_id, one);
      assert.equal((await b.request('/appointments/consultations/' + one + '/' + bId)).record.status, 'scheduled');
      await b.request(request, 'POST', { slotId: spare }, 409);
      await b.request('/appointments/reschedules/' + bId, 'PATCH', { decision: 'approved' }, 403);
      const providerTracks = payments.size;
      const approve = () => doctor.request('/appointments/reschedules/' + bId, 'PATCH', { decision: 'approved' });
      assert.equal((await approve()).status, 'approved');
      assert.equal((await approve()).status, 'approved');
      assert.deepEqual(await rows(bId), [{ ...receipt, slot_id: replacement }]);
      assert.equal(payments.size, providerTracks);
      assert.equal((await readSlot(one)).status, 'available');
      assert.equal((await queryPostgres('SELECT count(*)::int AS total FROM vph.care_reservations WHERE appointment_id=$1', [bId])).rows[0].total, 2);

      const candidate = await book(a, rejected);
      const aId = candidate.bookingId;
      const aTracker = trackerOf(await checkout(a, aId));
      payments.get(aTracker).state = 'TRACKER_ENDED';
      assert.equal((await reconcile(a, aId)).bookingStatus, 'confirmed');
      process.env.APPOINTMENT_RESCHEDULE_CUTOFF_MINUTES = '1440';
      try { await a.request('/payments/' + aId + '/reschedule', 'POST', { slotId: spare }, 409); }
      finally { delete process.env.APPOINTMENT_RESCHEDULE_CUTOFF_MINUTES; }
      await a.request('/payments/' + aId + '/reschedule', 'POST', { slotId: spare });
      const third = await login((await fixture(`payment-c-${tag}@example.test`)).email);
      await book(third, spare);
      await doctor.request('/appointments/reschedules/' + aId, 'PATCH', { decision: 'approved' }, 409);
      assert.equal((await rows(aId))[0].slot_id, rejected);
      assert.equal((await doctor.request('/appointments/reschedules/' + aId, 'PATCH', { decision: 'rejected' })).status, 'rejected');
      assert.equal((await rows(aId))[0].slot_id, rejected);
      await a.request('/payments/' + aId + '/reschedule', 'POST', { slotId: confirmRace }, 409);

      process.env.APPOINTMENT_NO_SHOW_GRACE_MINUTES = '17';
      try {
        const noShowPath = `/appointments/consultations/${rejected}/${aId}/no-show`;
        const absence = { version: 1, reason: 'Fictional patient did not attend.' };
        await moveSlot(rejected, -40 * 60000);
        await doctor.request(noShowPath, 'POST', absence, 409);
        await moveSlot(rejected, -60 * 60000);
        await expireUnstartedConsultations();
        assert.equal((await a.request(`/appointments/consultations/${rejected}/${aId}`)).record.status, 'scheduled');
        await a.request(noShowPath, 'POST', absence, 403);
        const queue = '/appointments/consultations/mine?perspective=doctor&status=scheduled';
        assert.ok((await doctor.request(queue)).records.some((record) => record.bookingId === aId));
        assert.equal((await doctor.request(noShowPath, 'POST', absence)).record.status, 'no-show');
        assert.equal((await doctor.request(queue)).records.some((record) => record.bookingId === aId), false);
      } finally { delete process.env.APPOINTMENT_NO_SHOW_GRACE_MINUTES; }
      const refund = { kind: 'refund', reason: 'Please review this fictional sandbox payment.' };
      await b.request('/payments/' + aId + '/reviews', 'POST', refund, 404);
      await a.request('/payments/' + aId + '/reviews', 'POST', refund);
      await a.request('/payments/' + aId + '/reviews', 'POST', { ...refund, kind: 'dispute' });
      await a.request('/admin/payment-reviews', 'GET', undefined, 403);
      assert.ok((await admin.request('/admin/payment-reviews')).records.some((row) => row.bookingId === oldId && row.kind === 'late-payment'));
      await admin.request('/admin/payment-reviews/' + aId + '/refund', 'PATCH', { status: 'approved', note: 'Synthetic VHP refund review decision.' });
      assert.equal((await a.request('/payments/' + aId + '/care')).reviews.find((r) => r.kind === 'refund').status, 'approved');
      assert.equal((await rows(aId))[0].status, 'paid');
    });
    await t.test('Admin oversight and operational counts use PostgreSQL care records', async () => {
      const item = await makeVisit(second, 900);
      const data = await admin.request('/admin/home-visits/' + item.id + '/escalation', 'PATCH',
        { version: item.version, status: 'open', note: 'Synthetic scheduling follow-up for the admin workspace.' });
      assert.equal(data.record.version, item.version + 1);
      const { records } = await admin.request('/care/home-visits?scope=admin');
      const entry = records.find((record) => record.id === item.id);
      assert.equal(entry.escalation.status, 'open');
      assert.equal('reason' in entry, false);
      const oversight = '/care/home-visits?scope=admin&view=oversight';
      const dashboard = await admin.request(oversight + '&queue=issues&search=' + encodeURIComponent(entry.patientName) + '&city=' + encodeURIComponent(entry.city));
      assert.equal(dashboard.counts.issues, 1);
      assert.equal(dashboard.pagination.total, 1);
      assert.equal(dashboard.records[0].id, item.id);
      assert.ok(dashboard.records[0].timeline.some((event) => event.action === 'requested'));
      assert.ok(dashboard.records[0].timeline.every((event) => Object.keys(event).sort().join(',') === 'action,at'));
      assert.equal(dashboard.records[0].reason, undefined);
      assert.equal(dashboard.records[0].completionNote, undefined);
      await patient.request(oversight, 'GET', undefined, 403);
      await patient.request('/care/home-visits?scope=patient&view=oversight', 'GET', undefined, 403);
      const report = await admin.request('/admin/reports');
      assert.equal(report.escalations, 1);
      assert.ok(report.visits.requested >= 1 && report.consultations.completed >= 1);
    });
    await t.test('No-show hides links, survives provider outage, and does not expire a started call', async () => {
      const result = await publishSlots(doctorUser._id, { slots: [slotInput(780, 'online'), slotInput(840, 'online')] });
      const records = [];
      const participants = [];
      for (const [index, published] of result.results.entries()) {
        const id = published.slot.id;
        const attendee = await login((await fixture(`expiry-${index}-${tag}@example.test`)).email);
        participants.push(attendee);
        const booked = await attendee.request(`/appointments/slots/${id}/book`, 'POST', { reason: 'Synthetic expiry test.' }, 201);
        records.push(booked.appointment);
        await moveSlot(id, -(index + 1) * 7200000);
      }
      await queryPostgres("UPDATE vph.consultations SET status = 'in-progress', started_at = $2 WHERE appointment_id = $1", [records[1].bookingId, new Date(Date.now() - 7000000)]);
      failDelete = true; await expireUnstartedConsultations(); failDelete = false;
      const absent = await participants[0].request(`/appointments/consultations/${records[0].id}/${records[0].bookingId}`); assert.equal(absent.record.status, 'no-show'); assert.equal(absent.record.zoomJoinUrl, null);
      const ongoing = await doctor.request(`/appointments/consultations/${records[1].id}/${records[1].bookingId}`); assert.equal(ongoing.record.status, 'in-progress'); assert.ok(ongoing.record.zoomJoinUrl);
    });
    await t.test('Heatmap deduplicates patients, suppresses small groups and compares only public months', async () => {
      const month = pakistanMonth(), previous = previousMonth(month), city = 'gujrat';
      async function fixture(owner, reportingMonth, disease, synthetic = true) {
        const ids = Array.from({ length: 4 }, () => randomBytes(12).toString('hex'));
        await queryPostgres(`INSERT INTO vph.disease_reports
          (id,health_case,patient,doctor,slot,booking_id,reporting_month,disease,city,synthetic)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [ids[0], ids[1], owner, doctorUser._id, ids[2], ids[3], reportingMonth, disease, city, synthetic]);
      }
      for (const owner of [patientId, secondPatient._id, doctorUser._id]) {
        for (const reportingMonth of [month, previous]) await fixture(owner, reportingMonth, 'influenza');
      }
      await fixture(patientId, month, 'influenza');
      await fixture(secondPatient._id, month, 'malaria');
      await fixture(secondPatient._id, month, 'dengue', false);
      const result = await patient.request(`/disease-map?month=${month}`);
      const row = result.rows.find((r) => r.city === city && r.disease === 'influenza'); assert.equal(row.count, 3); assert.equal(row.previousCount, 3); assert.equal(row.changeCount, 0); assert.equal(row.synthetic, true);
      assert.equal(result.rows.find((r) => r.city === city && r.disease === 'malaria').count, 1);
      assert.ok(!result.rows.some((r) => r.city === city && r.disease === 'dengue'));
      for (const aggregate of result.rows) {
        assert.deepEqual(Object.keys(aggregate).sort(), ['changeCount','city','count','disease','previousCount','synthetic','trend']);
      }
      const chart = await patient.request(`/disease-map?month=${month}&history=12`);
      assert.equal(chart.history.length, 12);
      assert.deepEqual(chart.rows, result.rows);
      assert.equal(chart.history.at(-2).month, previous);
      assert.equal(chart.history.at(-2).rows.find((r) => r.city === city && r.disease === 'influenza').count, 3);
      assert.ok(chart.history.at(-1).rows.every((r) => r.city !== city || r.disease !== 'dengue'));
      assert.deepEqual(Object.keys(chart.history.at(-1).rows[0]).sort(), ['city','count','disease','synthetic']);
      await client().request(`/disease-map?month=${month}&history=12`, 'GET', undefined, 401);
    });
    await t.test('Emergency simulation enforces unit uniqueness and Administrator audit recording', async () => {
      const input = { creationKey: randomUUID(), contactPhone: '+920000000000', city: 'Abbottabad', address: 'Synthetic simulated emergency address', description: 'Synthetic assistance simulation, no real emergency.' };
      const units = '/admin/emergency-units';
      await patient.request(units, 'GET', undefined, 403);
      await client().request('/emergencies', 'GET', undefined, 401);
      assert.deepEqual((await admin.request(units)).units[0], { reference: 'DEMO-01', available: true });
      const one = (await patient.request('/emergencies', 'POST', input)).record;
      assert.equal((await patient.request('/emergencies', 'POST', input)).record.id, one.id);
      const two = (await second.request('/emergencies', 'POST', { ...input, creationKey: randomUUID() })).record;
      assert.equal((await second.request('/emergencies')).records.some((record) => record.id === one.id), false);
      await patient.request('/emergencies?scope=admin&group=new', 'GET', undefined, 403);
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', dateStyle: 'short' }).format(new Date(one.createdAt));
      const queue = await admin.request(`/emergencies?scope=admin&group=new&city=abbott&search=${one.id}&from=${day}&to=${day}`);
      assert.deepEqual(queue.records.map(({ id }) => id), [one.id]);
      assert.ok(queue.counts.new >= 2);
      await admin.request('/emergencies?scope=admin&from=2026-01-02&to=2026-01-01', 'GET', undefined, 400);
      const action = { action: 'dispatch', version: 1, unitReference: 'DEMO-01', note: 'Synthetic ambulance dispatch simulation.' };
      const dispatch = (id) => admin.request(`/emergencies/${id}/action`, 'POST', action);
      const attempts = await Promise.allSettled([dispatch(one.id), dispatch(two.id)]);
      assert.equal(attempts.filter((result) => result.status === 'fulfilled').length, 1);
      assert.match(attempts.find((result) => result.status === 'rejected').reason.message, /SIMULATION_UNIT_BUSY/);
      assert.equal((await admin.request(units)).units[0].available, false);
      const dispatched = attempts.find((result) => result.status === 'fulfilled').value.record;
      const other = dispatched.id === one.id ? two : one;
      const path = `/emergencies/${dispatched.id}/action`;
      const arrived = (await admin.request(path, 'POST', { action: 'arrive', version: dispatched.version, note: 'Synthetic simulated ambulance arrived.' })).record;
      const completed = (await admin.request(path, 'POST', { action: 'complete', version: arrived.version, note: 'Synthetic simulation completed.' })).record;
      assert.equal(completed.status, 'completed');
      const archive = await admin.request(`/emergencies?scope=admin&group=closed&search=${completed.id}`);
      assert.deepEqual(archive.records.map(({ id, status }) => [id, status]), [[completed.id, 'completed']]);
      assert.ok(archive.counts.closed > queue.counts.closed);
      const completedOwner = dispatched.id === one.id ? patient : second;
      assert.deepEqual((await completedOwner.request('/emergencies?status=completed')).records.find(({ id }) => id === completed.id).events.map(({ status }) => status), ['requested', 'dispatched', 'arrived', 'completed']);
      assert.equal((await admin.request(units)).units[0].available, true);
      assert.equal((await dispatch(other.id)).record.status, 'dispatched');
      const { rowCount } = await queryPostgres("SELECT 1 FROM vph.admin_audits WHERE actor=$1 AND action='emergency.simulation'", [adminUser._id]);
      assert.ok(rowCount >= 4);
      await admin.request('/my-health/cases', 'GET', undefined, 403);
      await patient.request('/admin/reports', 'GET', undefined, 403);
    });
    await t.test('Wellness drafts stay private until reviewed and audit activity is visible to administrators', async () => {
      const content = { title: 'Fictional QA wellness article', summary: 'Fictional review workflow test summary.',
        body: 'This fictional article exists only to exercise the isolated editorial workflow and publication permissions.',
        category: 'general', sourceTitle: 'Synthetic source', sourceUrl: 'https://example.test/reference' };
      const { article } = await admin.request('/wellness', 'POST', { ...content, creationKey: randomUUID() });
      const url = '/wellness/' + article.id;
      const drafts = await admin.request('/wellness?scope=admin&status=draft');
      assert.ok(drafts.counts.draft >= 1);
      assert.ok(drafts.articles.some(({ id }) => id === article.id));
      await patient.request('/wellness?scope=admin', 'GET', undefined, 403);
      await patient.request(url, 'GET', undefined, 404);
      await patient.request(url, 'PUT', { ...content, status: 'published', reviewConfirmed: true, version: 1 }, 403);
      const published = await admin.request(url, 'PUT', { ...content, status: 'published', reviewConfirmed: true, version: article.version });
      await queryPostgres("UPDATE vph.wellness_articles SET edition_date = DATE '2025-11-14' WHERE id = $1", [article.id]);
      const readerArticle = (await patient.request(url)).article;
      assert.equal(readerArticle.status, 'published');
      assert.equal(readerArticle.editionDate, '2025-11-14');
      assert.equal(readerArticle.publishedAt, published.article.publishedAt);
      const library = await patient.request('/wellness?scope=reader&category=general&q=Fictional%20QA');
      assert.equal(library.articles[0].id, article.id);
      assert.equal(library.articles[0].editionDate, '2025-11-14');
      assert.equal(library.counts, undefined);
      await admin.request(url, 'PUT', { ...content, status: 'draft', reviewConfirmed: false, version: published.article.version });
      await patient.request(url, 'GET', undefined, 404);
      assert.ok((await admin.request('/admin/audit')).records.some((entry) => entry.action === 'wellness.editorial'));
      const editorial = await admin.request('/admin/audit?action=wellness.editorial');
      assert.ok(editorial.records.length > 0);
      assert.ok(editorial.records.every(({ action }) => action === 'wellness.editorial'));
    });
    await t.test('Exact cross-midnight reservations block overlap and permit adjacent times', async () => {
      const account = String(secondPatient._id), day = new Date(future + 4 * 86400000).toISOString().slice(0, 10), midnight = Date.parse(`${day}T00:00:00Z`);
      const visits = await Promise.all([makeVisit(second, 600), makeVisit(second, 700), makeVisit(second, 800)]);
      const reserve = (visitId, start, end) => postgresTransaction((query) =>
        addCareReservations(query, [account], new Date(start), new Date(end), { visitId }));
      await reserve(visits[0].id, midnight - 600000, midnight + 600000);
      await assert.rejects(reserve(visits[1].id, midnight, midnight + 1200000), (e) => e.status === 409);
      await reserve(visits[2].id, midnight + 600000, midnight + 1200000);
      await postgresTransaction(async (query) => {
        await releaseCareReservations(query, { visitId: visits[0].id });
        await releaseCareReservations(query, { visitId: visits[2].id });
      });
    });
    await t.test('Committee reports separate five and six consultations and use Karachi calendar boundaries', async () => {
      let nextStart = Date.parse('2020-01-01T10:00:00Z');
      async function historicalBooking(owner, { completedAt = '2020-02-07T05:30:00Z', status = 'completed',
        clinician = doctorUser._id, profile = profileId, startsAt = new Date(nextStart) } = {}) {
        const id = randomBytes(12).toString('hex');
        const bookingId = randomBytes(12).toString('hex');
        nextStart += 3_600_000;
        await postgresTransaction(async (query) => {
          const slot = await insertSlot(query, { id, doctor: clinician, profileId: profile, startsAt,
            endsAt: new Date(startsAt.getTime() + 1_800_000), mode: 'in-person', feePkr: 500, clinicAddress: 'Fictional clinic' });
          await insertBooking(query, slot, { bookingId, patient: owner, reason: 'Fictional report verification.', bookedAt: startsAt });
          const consultation = status === 'cancelled' ? 'completed' : status;
          await query(`UPDATE vph.consultations SET status=$2, version=$3, completed_at=$4 WHERE appointment_id=$1`,
            [bookingId, consultation, consultation === 'in-progress' ? 2 : 1, consultation === 'completed' ? completedAt : null]);
          if (status === 'cancelled') {
            await query(`UPDATE vph.appointments SET cancelled_at=$2, cancelled_by=$3, cancellation_reason='Fictional cancellation' WHERE id=$1`,
              [bookingId, startsAt, owner]);
            await query("UPDATE vph.consultation_slots SET status='available' WHERE id=$1", [id]);
          }
        });
        return { id, bookingId };
      }

      for (let index = 0; index < 4; index++) await historicalBooking(patientId);
      for (const completedAt of ['2020-05-31T18:59:59.999Z', '2020-05-31T19:00:00.000Z',
        '2020-03-01T15:00:00Z', '2020-03-02T12:00:00Z', '2020-04-03T12:00:00Z']) {
        await historicalBooking(secondPatient._id, { completedAt });
      }
      for (const status of ['scheduled', 'no-show', 'cancelled']) await historicalBooking(secondPatient._id, { status });
      await historicalBooking(patientId, { clinician: secondDoctor._id, profile: secondProfileId });
      await queryPostgres(`INSERT INTO vph.home_visits (id,patient_id,doctor_id,patient_name,doctor_name,city,address,
        contact_phone,reason,creation_key,status,completed_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'completed',$11)`,
      [randomBytes(12).toString('hex'), patientId, doctorUser._id, 'Synthetic QA Patient', 'Synthetic QA Doctor',
        'Abbottabad', 'Fictional report fixture location', '+920000000000', 'Fictional report verification.', randomUUID(), '2020-05-31T19:00:00.000Z']);

      const sixth = await historicalBooking(secondPatient._id, { status: 'in-progress' });
      const before = await doctor.request('/doctors/reports');
      const periods = (items) => Object.fromEntries(items.map((item) => [item.period, item.completed]));
      assert.deepEqual(before.summary, { completedConsultations: 10, patientsTreated: 2, repeatPatients: 0 });
      assert.deepEqual(before.repeat_patients, []);
      assert.deepEqual(before.patient_consultation_counts.map((row) => row.completed_consultations), [5, 5]);
      assert.equal(periods(before.weekly_completed_consultations)['2020-05-25'], 1);
      assert.equal(periods(before.weekly_completed_consultations)['2020-06-01'], 1);
      assert.equal(periods(before.monthly_completed_consultations)['2020-05-01'], 1);
      assert.equal(periods(before.monthly_completed_consultations)['2020-06-01'], 1);
      assert.equal((await doctor.request('/doctors/reports?repeatOnly=true')).patient_consultation_counts.length, 0);
      const cancelled = await doctor.request('/doctors/reports?status=cancelled&limit=1');
      assert.equal(cancelled.appointment_history[0].status, 'cancelled');
      const pageTwo = await doctor.request('/doctors/reports?limit=1&historyPage=2');
      const pageOne = await doctor.request('/doctors/reports?limit=1');
      assert.notEqual(pageOne.appointment_history[0].id, pageTwo.appointment_history[0].id);

      const completion = await doctor.request('/appointments/consultations/' + sixth.id + '/' + sixth.bookingId + '/complete',
        'POST', { version: 2, summary: { complaint: 'Fictional complaint', findings: 'Fictional findings', assessment: 'Fictional assessment',
          advice: 'Fictional advice', followUp: 'Fictional follow-up' } });
      assert.equal(completion.record.status, 'completed');
      const after = await doctor.request('/doctors/reports?repeatOnly=true');
      assert.deepEqual(after.summary, { completedConsultations: 11, patientsTreated: 2, repeatPatients: 1 });
      assert.deepEqual(after.repeat_patients.map((row) => [row.patient_id, row.completed_visits]), [[secondPatient._id, 6]]);
      assert.deepEqual(after.patient_consultation_counts.map((row) => [row.patient_id, row.completed_consultations]), [[secondPatient._id, 6]]);
      assert.ok(after.appointment_history.some((row) => row.id === sixth.bookingId && row.status === 'completed'));
      assert.equal(after.monthly_completed_consultations.reduce((sum, row) => sum + row.completed, 0), 11);

      const mine = await patient.request('/account/doctors-seen');
      assert.equal(mine.pagination.total, 2);
      assert.deepEqual(mine.records.map((row) => [row.id, row.consultations, row.homeVisits]).sort(),
        [[doctorUser._id, 5, 1], [secondDoctor._id, 1, 0]].sort());
      assert.ok(mine.records.every((row) => !('patient_id' in row)));
      const anotherPatient = await second.request('/account/doctors-seen');
      assert.deepEqual(anotherPatient.records.map((row) => [row.id, row.consultations, row.homeVisits]), [[doctorUser._id, 6, 0]]);
      const otherDoctor = await login(secondDoctor.email);
      const scoped = await otherDoctor.request('/doctors/reports');
      assert.equal(scoped.summary.completedConsultations, 1);
      assert.ok(scoped.appointment_history.every((row) => row.doctor_id === secondDoctor._id));

      const boundaryDoctor = { clinician: secondDoctor._id, profile: secondProfileId };
      const beforeMidnight = await historicalBooking(patientId, { ...boundaryDoctor, startsAt: new Date('2020-07-14T18:30:00Z'), completedAt: '2020-07-14T19:00:00Z' });
      const atMidnight = await historicalBooking(patientId, { ...boundaryDoctor, startsAt: new Date('2020-07-14T19:00:00Z'), completedAt: '2020-07-14T19:30:00Z' });
      const july14 = '?status=completed&from=2020-07-14&through=2020-07-14';
      const july15 = '?status=completed&from=2020-07-15&through=2020-07-15';
      const history = '/appointments/mine';
      assert.deepEqual((await patient.request(history + july14)).appointments.map((row) => row.bookingId), [beforeMidnight.bookingId]);
      assert.deepEqual((await patient.request(history + july15)).appointments.map((row) => row.bookingId), [atMidnight.bookingId]);
      assert.equal((await patient.request(history + july15.replace('completed', 'cancelled'))).pagination.total, 0);
      assert.equal((await second.request(history + july15)).pagination.total, 0);
      assert.equal((await patient.request(history + july15 + '&page=2')).pagination.total, 1);
      await patient.request(history + '?from=2020-07-15&through=2020-07-14', 'GET', undefined, 400);
      await patient.request(history + '?from=2020-02-30', 'GET', undefined, 400);
      const list = '/appointments/consultations/mine';
      assert.deepEqual((await patient.request(list + july15)).records.map((row) => row.bookingId), [atMidnight.bookingId]);
      await second.request(`/appointments/consultations/${atMidnight.id}/${atMidnight.bookingId}`, 'GET', undefined, 404);
      const trends = (await doctor.request('/doctors/reports')).chartTrends;
      assert.equal(trends.weekly.length, 12);
      assert.equal(trends.monthly.length, 12);
    });
    await t.test('Operational analytics include empty periods and separate completed services at Karachi boundaries', async () => {
      await patient.request('/admin/analytics', 'GET', undefined, 403);
      const current = await admin.request('/admin/analytics');
      assert.equal(current.timezone, 'Asia/Karachi');
      assert.ok(Object.values(current.symptomActivity.weekly).some((period) => period.total > 0 && period.booked > 0));
      assert.ok(current.symptomActivity.specialties.pulmonology > 0);
      assert.equal(current.weekly.length, 12);
      assert.equal(current.monthly.length, 12);
      assert.equal(current.weekly.filter((row) => row.partial).length, 1);
      assert.ok(current.weekly.every((row) => Object.keys(row).sort().join(',') === 'homeVisits,inPerson,online,partial,period'));
      const { rows: [expected] } = await queryPostgres(`SELECT
        count(*) FILTER (WHERE status='pending' AND kind='late-payment')::int AS "latePayments",
        count(*) FILTER (WHERE status='pending' AND kind='refund')::int AS "refundRequests",
        count(*) FILTER (WHERE status='pending' AND kind='dispute')::int AS disputes
        FROM vph.payment_reviews`);
      assert.deepEqual(current.pendingPaymentReviews, expected);

      const historical = await getOperationalAnalytics({ roles: ['admin'] }, new Date('2020-06-15T12:00:00Z'));
      const week = (value) => historical.weekly.find((row) => row.period === value);
      const month = (value) => historical.monthly.find((row) => row.period === value);
      assert.deepEqual(week('2020-05-25'), { period: '2020-05-25', partial: false, online: 0, inPerson: 1, homeVisits: 0 });
      assert.deepEqual(week('2020-06-01'), { period: '2020-06-01', partial: false, online: 0, inPerson: 1, homeVisits: 1 });
      assert.equal(week('2020-06-08').inPerson, 0);
      assert.equal(month('2020-05-01').homeVisits, 0);
      assert.equal(month('2020-06-01').homeVisits, 1);
    });
    await t.test('Completed home visits use a locked PKR quote and appear in private payment history', async () => {
      const priorFee = process.env.HOME_VISIT_FEE_PKR;
      let visit;
      try {
        process.env.HOME_VISIT_FEE_PKR = '500';
        assert.equal((await patient.request('/care/home-visits/fee')).amountMinor, 50000);
        const input = { creationKey: randomUUID(), doctorId: doctorUser._id, city: 'Abbottabad', expectedFeeMinor: 50000,
          address: 'Fictional billing address for isolated tests', contactPhone: '+920000000000', reason: 'Fictional home visit billing check.',
          preferredTimes: [{ startsAt: iso(1440), endsAt: iso(1500) }] };
        await patient.request('/care/home-visits', 'POST', { ...input, expectedFeeMinor: 100 }, 409);
        ({ record: visit } = await patient.request('/care/home-visits', 'POST', input, 201));
        assert.equal(visit.feeMinor, 50000);
        process.env.HOME_VISIT_FEE_PKR = '700';
        const retry = await patient.request('/care/home-visits', 'POST', input, 201);
        assert.equal(retry.record.id, visit.id);
        assert.equal(retry.record.feeMinor, 50000);
      } finally {
        if (priorFee === undefined) delete process.env.HOME_VISIT_FEE_PKR;
        else process.env.HOME_VISIT_FEE_PKR = priorFee;
      }
      const checkout = `/payments/home-visits/${visit.id}`;
      await second.request(checkout, 'GET', undefined, 404);
      await patient.request(checkout + '/checkout', 'POST', {}, 409);
      const action = `/care/home-visits/${visit.id}/action`;
      const scheduled = await doctor.request(action, 'POST', { action: 'accept_time', version: visit.version, preferredTimeIndex: 0 });
      await queryPostgres("UPDATE vph.home_visits SET scheduled_at=now()-interval '1 minute', scheduled_ends_at=now()+interval '59 minutes' WHERE id=$1", [visit.id]);
      const started = await doctor.request(action, 'POST', { action: 'start', version: scheduled.record.version });
      const completed = await doctor.request(action, 'POST', { action: 'complete', version: started.record.version, note: 'Fictional completion for payment testing.' });
      assert.equal(completed.record.status, 'completed');
      await second.request(checkout + '/checkout', 'POST', {}, 404);
      const begin = () => patient.request(checkout + '/checkout', 'POST', {});
      const [first, repeat] = await Promise.all([begin(), begin()]);
      const redirect = new URL(first.checkoutUrl);
      const tracker = redirect.searchParams.get('tracker');
      assert.equal(new URL(repeat.checkoutUrl).searchParams.get('tracker'), tracker);
      assert.equal(new URL(redirect.searchParams.get('redirect_url')).searchParams.get('visitId'), visit.id);
      assert.equal(new URL(redirect.searchParams.get('cancel_url')).searchParams.get('checkout'), 'cancelled');
      assert.equal((await patient.request(checkout + '/reconcile', 'POST', {})).payment.status, 'pending');
      payments.get(tracker).state = 'TRACKER_ENDED';
      reporterOverride = (state) => { state.purchase_totals.quote_amount.currency = 'USD'; };
      try { await patient.request(checkout + '/reconcile', 'POST', {}, 502); }
      finally { reporterOverride = undefined; }
      assert.equal((await patient.request(checkout)).payment.status, 'pending');
      const results = await Promise.all(Array.from({ length: 2 }, () => patient.request(checkout + '/reconcile', 'POST', {})));
      assert.deepEqual(results[0].payment, results[1].payment);
      assert.equal(results[0].payment.status, 'paid');
      assert.equal((await patient.request(checkout)).payment.status, 'paid');
      const history = await patient.request('/payments/history');
      assert.ok(history.records.some((row) => row.kind === 'appointment'));
      assert.ok(history.records.some((row) => row.kind === 'home-visit' && row.serviceId === visit.id && row.amountMinor === 50000 && row.status === 'paid'));
      assert.ok(history.records.every((row) => !('tracker' in row) && !('providerState' in row)));
      assert.equal((await second.request('/payments/history')).records.some((row) => row.serviceId === visit.id), false);
      const { rowCount } = await queryPostgres('SELECT 1 FROM vph.appointment_payments WHERE home_visit_id=$1 AND appointment_id IS NULL', [visit.id]);
      assert.equal(rowCount, 1);
    });
    await t.test('Suspension and role grants invalidate existing PostgreSQL-backed sessions', async () => {
      const existing = await login(secondPatient.email);
      const editor = await login(secondDoctor.email);
      const previous = await findAccountById(secondPatient._id);
      const response = await admin.request('/admin/users/' + secondPatient._id + '/access', 'PATCH',
        { version: previous.accessVersion, status: 'suspended', reason: 'Isolated access change verification.' });
      assert.equal(response.record.accountStatus, 'suspended');
      await existing.request('/auth/me', 'GET', undefined, 403);
      const updated = await findAccountById(secondPatient._id);
      assert.equal(updated.sessionVersion, previous.sessionVersion + 1);
      assert.equal(updated.accessVersion, previous.accessVersion + 1);
      const locked = client();
      await locked.request('/auth/csrf-token');
      await locked.request('/auth/login', 'POST', { email: secondPatient.email, password }, 403);
      await admin.request('/admin/users/' + secondPatient._id + '/access', 'PATCH',
        { version: previous.accessVersion, status: 'active', reason: 'Isolated stale access version verification.' }, 409);
      const priorEditor = await findAccountById(secondDoctor._id);
      assert.equal(await grantAdministrator(priorEditor), true);
      await editor.request('/auth/me', 'GET', undefined, 401);
      const { rows: [stored] } = await queryPostgres('SELECT password_hash FROM vph.users WHERE id = $1', [String(adminUser._id)]);
      assert.equal(stored.password_hash === passwordHash, true);
    });
    console.log('Zoom HTTP responses were simulated. PostgreSQL-only persistence, sessions and API authorization were exercised.');
  } finally {
    if (server) { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
    globalThis.fetch = originalFetch;
    await closePostgres();
    try {
      if (createdPostgres) await postgresAdmin.query('DROP DATABASE ' + databaseName);
    } finally { await postgresAdmin.end(); }
  }
});
