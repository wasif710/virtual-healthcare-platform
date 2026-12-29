import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import session from 'express-session';
import { trustedProxy } from '../src/config/http.js';
import { allowedClientOrigins, isAllowedClientOrigin } from '../src/config/clientOrigins.js';
import { getSessionCookieOptions, SESSION_COOKIE_NAME } from '../src/config/session.js';
import { visitExpired } from '../src/services/homeVisitLifecycleService.js';
import { addCareReservations } from '../src/services/careScheduleStore.js';
import { comparePublishedRows, previousMonth } from '../src/services/diseaseMapService.js';
import { publishedChartData } from '../../client/src/pages/disease-map/publishedChartData.js';
import { specialtyOptions } from '../src/services/symptomDoctorService.js';
import { retryAt } from '../src/services/zoomCleanupService.js';
import { validateDemoDatabase } from './postgres-demo-target.js';
const now = new Date('2030-02-01T12:00:00Z');
const past = new Date('2030-02-01T11:00:00Z'), future = new Date('2030-02-01T13:00:00Z');
test('Heatmap charts preserve gaps, city boundaries and comparable published cohorts', () => {
  const diseases = [{ code: 'dengue', name: 'Dengue' }, { code: 'malaria', name: 'Malaria' }];
  const history = [
    { month: '2026-09', rows: [{ city: 'lahore', disease: 'dengue', count: 8 }] },
    { month: '2026-10', rows: [] },
    { month: '2026-11', rows: [{ city: 'lahore', disease: 'dengue', count: 4 }, { city: 'karachi', disease: 'dengue', count: 9 }] },
    { month: '2026-12', rows: [{ city: 'lahore', disease: 'dengue', count: 7 }, { city: 'lahore', disease: 'malaria', count: 6 }] },
  ];
  const city = publishedChartData(history, diseases, 'lahore', 'all');
  assert.equal(city.total, 13);
  assert.equal(city.change, null);
  assert.equal(city.comparison[1].previous, null);
  assert.equal(city.trend[1].dengue, null);
  assert.equal(city.leaders[0].name, 'Dengue');
  const selected = publishedChartData(history, diseases, 'lahore', 'dengue');
  assert.equal(selected.change, 3);
  assert.equal(selected.distribution.length, 1);
  const all = publishedChartData(history, diseases, 'all', 'dengue');
  assert.equal(all.comparison[0].previous, 13);
  assert.equal(all.change, null);
  const empty = publishedChartData(history, diseases, 'islamabad', 'all');
  assert.equal(empty.total, null);
  assert.deepEqual(empty.trend, []);
});
test('Development origins are exact and production remains single-origin with host-only secure cookies', () => {
  const expected = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://vhp.localhost:5173'];
  assert.deepEqual(allowedClientOrigins({ nodeEnv: 'development' }), expected);
  for (const origin of expected) assert.equal(isAllowedClientOrigin(origin, { nodeEnv: 'development' }), true);
  assert.equal(isAllowedClientOrigin('http://attacker.localhost:5173', { nodeEnv: 'development' }), false);
  assert.deepEqual(allowedClientOrigins({ nodeEnv: 'production', configuredOrigin: 'https://vph.example' }), ['https://vph.example']);
  assert.equal(SESSION_COOKIE_NAME, 'vh.sid');
  assert.deepEqual(getSessionCookieOptions(), { httpOnly: true, secure: false, sameSite: 'lax', path: '/' });
});
test('Home visits expire only once all relevant unstarted times have passed', () => {
  assert.equal(visitExpired({ status: 'requested', preferredTimes: [{ endsAt: past }, { endsAt: future }] }, now), false);
  assert.equal(visitExpired({ status: 'requested', preferredTimes: [{ endsAt: past }] }, now), true);
  assert.equal(visitExpired({ status: 'time_proposed', proposedEndsAt: past }, now), true);
  assert.equal(visitExpired({ status: 'scheduled', scheduledEndsAt: past, proposedEndsAt: future }, now), false);
  assert.equal(visitExpired({ status: 'scheduled', scheduledEndsAt: past }, now), true);
  assert.equal(visitExpired({ status: 'in_progress', scheduledEndsAt: past }, now), false);
});
test('PostgreSQL reservations deduplicate participants and preserve exact cross-midnight endpoints', async () => {
  const start = new Date('2030-02-01T23:45:00Z');
  const end = new Date('2030-02-02T00:15:00Z');
  await addCareReservations(async (sql, params) => {
    assert.match(sql, /INSERT INTO vph\.care_reservations/);
    assert.deepEqual(params, [['doctor', 'patient'], 'booking', null, start, end]);
  }, ['doctor', 'patient', 'doctor'], start, end, { bookingId: 'booking' });
});
test('Hidden previous month counts cannot be inferred as zero or exposed in differences', () => {
  const current = [{ city: 'abbottabad', disease: 'influenza', count: 3 }];
  for (const previous of [[], [{ ...current[0], count: 2 }]]) {
    const [row] = comparePublishedRows(current, previous); assert.equal(row.previousCount, null); assert.equal(row.changeCount, null); assert.equal(row.trend, 'unavailable');
  }
  const [row] = comparePublishedRows(current, [{ ...current[0], count: 4, synthetic: true }]);
  assert.equal(row.previousCount, 4); assert.equal(row.changeCount, -1); assert.equal(row.trend, 'decreased'); assert.equal(row.synthetic, true);
  assert.equal(previousMonth('2030-01'), '2029-12');
});
test('Recommendations prioritize matching specialists while preserving child and general-care options', () => {
  assert.equal(specialtyOptions({ age: 30, symptoms: ['cough'] })[0], 'pulmonology');
  assert.equal(specialtyOptions({ age: 30, symptoms: ['vomiting'] })[0], 'gastroenterology');
  assert.equal(specialtyOptions({ age: 12, symptoms: ['cough'] })[0], 'pediatrics');
  assert.ok(specialtyOptions({ age: 30, symptoms: ['other'] }).includes('general-medicine'));
});
test('Production proxy configuration rejects broad trust and accepts explicit proxy addresses', () => {
  assert.equal(trustedProxy('false'), false); assert.deepEqual(trustedProxy('loopback'), ['loopback']);
  assert.deepEqual(trustedProxy('127.0.0.1,10.0.0.0/24'), ['127.0.0.1', '10.0.0.0/24']);
  for (const value of ['true', '1', '0.0.0.0/0', 'bad', '127.0.0.1/99']) assert.throws(() => trustedProxy(value));
});
test('Trusted HTTPS proxy issues a secure session cookie; untrusted forwarding does not', async () => {
  for (const [trust, expected] of [['loopback', true], ['false', false]]) {
    const app = express(); app.set('trust proxy', trustedProxy(trust));
    app.use(session({ secret: 'synthetic-http-proxy-regression-secret', resave: false, saveUninitialized: false, cookie: { secure: true, httpOnly: true } }));
    app.get('/', (req, res) => { req.session.qa = true; res.json({ secure: req.secure }); });
    const server = app.listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r));
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/`, { headers: { 'X-Forwarded-Proto': 'https' } });
      assert.equal(Boolean(response.headers.get('set-cookie')), expected); assert.equal((await response.json()).secure, expected);
      if (expected) assert.match(response.headers.get('set-cookie'), /Secure/);
    } finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
  }
});
test('Demo seeding cannot target ordinary databases or production; cleanup retries are bounded', () => {
  assert.equal(validateDemoDatabase('postgresql://127.0.0.1/vhp_demo_sample', 'development'), 'vhp_demo_sample');
  for (const database of ['vph_dev', 'vph_committee_demo', 'postgres']) {
    assert.throws(() => validateDemoDatabase('postgresql://localhost/' + database, 'development'));
  }
  assert.throws(() => validateDemoDatabase('postgresql://example.test/vhp_demo_sample', 'development'));
  assert.throws(() => validateDemoDatabase('postgresql://localhost/vhp_demo_sample', 'production'));
  assert.equal(retryAt(100, now).getTime() - now.getTime(), 900000);
});
