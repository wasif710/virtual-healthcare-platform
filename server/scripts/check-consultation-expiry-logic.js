import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mockPostgres } from './mock-postgres.js';
import { expireUnstartedConsultations } from '../src/services/consultationExpiryService.js';
import { resetZoomTokenForTests } from '../src/services/zoomMeetingService.js';

const now = new Date('2030-01-01T12:40:00Z');
const slotId = '333333333333333333333333';
const bookingId = '444444444444444444444444';
const candidate = { _id: slotId, bookingId, status: 'booked',
  endsAt: new Date('2030-01-01T12:29:00Z'), consultationStatus: 'scheduled', version: 3 };

async function withExpiry({ concurrentStart = false, legacyZoom = false }, callback) {
  let stored = legacyZoom ? null : { ...candidate };
  let queued = false;
  let removed = false;
  const changes = [];
  const restore = await mockPostgres((sql, values) => {
    if (sql.includes('count(*)')) return { rows: [{ total: legacyZoom ? 0 : 1 }] };
    if (sql.includes('FROM vph.consultation_slots s')) {
      if (sql.includes('s.id = $1')) return { rows: stored ? [stored] : [] };
      assert.equal(values[1], 'scheduled');
      assert.equal(values[3].toISOString(), '2030-01-01T12:30:00.000Z');
      return { rows: legacyZoom ? [] : [candidate] };
    }
    if (sql.includes('FOR UPDATE') && sql.includes('consultation_slots')) {
      if (concurrentStart) stored = { ...stored, consultationStatus: 'in-progress', version: 4 };
    } else if (sql.includes('INSERT INTO vph.consultations')) {
      changes.push(values);
      stored = { ...stored, consultationStatus: values[1], version: values[2] };
    } else if (sql.includes("WHERE c.status = 'no-show'")) {
      return { rows: legacyZoom ? [{ id: bookingId, slot_id: slotId, zoom_meeting: { meetingId: '1234567890' } }] : [] };
    } else if (sql.includes('INSERT INTO vph.zoom_cleanup')) {
      assert.deepEqual(values.slice(0, 3), [slotId, '1234567890', 'no-show']);
      queued = true;
    } else if (sql.includes('SET zoom_meeting = NULL')) {
      if (legacyZoom) assert.equal(queued, true);
    } else if (sql.includes('RETURNING job.slot_id')) {
      return { rows: queued ? [{ slot_id: slotId, meeting_id: '1234567890', attempts: 0 }] : [] };
    } else if (sql.includes('DELETE FROM vph.zoom_cleanup')) {
      removed = true;
    }
    return { rows: [] };
  });
  try { await callback(changes, () => removed); } finally { await restore(); }
}

await test('Expired, unstarted booking is atomically finalized as no-show', async () => {
  await withExpiry({}, async (changes) => {
    assert.deepEqual(await expireUnstartedConsultations(now), { examined: 1, finalized: 1, cleaned: 0 });
    assert.deepEqual(changes[0].slice(0, 3), [bookingId, 'no-show', 4]);
    assert.equal(changes[0][5], now);
  });
});

await test('A booking started concurrently is not marked no-show', async () => {
  await withExpiry({ concurrentStart: true }, async (changes) => {
    assert.equal((await expireUnstartedConsultations(now)).finalized, 0);
    assert.deepEqual(changes, []);
  });
});

await test('Imported no-show Zoom links are queued and the meeting is deleted', async () => {
  const originalFetch = globalThis.fetch;
  const keys = ['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET', 'ZOOM_HOST_USER_ID'];
  const originalEnv = keys.map((key) => process.env[key]);
  for (const key of keys) process.env[key] = 'synthetic-test-value';
  resetZoomTokenForTests();
  let deleted = false;
  globalThis.fetch = async (url, options) => {
    if (String(url).includes('/oauth/token')) return { ok: true, json: async () => ({ access_token: 'synthetic-token', expires_in: 3600 }) };
    assert.equal(options.method, 'DELETE');
    assert.ok(String(url).endsWith('/meetings/1234567890'));
    deleted = true;
    return { ok: true, status: 204, json: async () => null };
  };
  try {
    await withExpiry({ legacyZoom: true }, async (_, removed) => {
      assert.equal((await expireUnstartedConsultations(now)).cleaned, 1);
      assert.equal(deleted, true);
      assert.equal(removed(), true);
    });
  } finally {
    globalThis.fetch = originalFetch;
    keys.forEach((key, index) => {
      if (originalEnv[index] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[index];
    });
    resetZoomTokenForTests();
  }
});
