import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mockPostgres, slotRow } from './mock-postgres.js';
import { getDoctorOverview } from '../src/services/doctorOverviewService.js';
const owner = '222222222222222222222222';
const profileId = '333333333333333333333333';
const now = new Date('2030-01-01T12:00:00Z');
const user = { _id: owner, roles: ['user', 'doctor'] };
async function run(populated, callback) {
  const originalNow = Date.now;
  const slot = { _id: '444444444444444444444444', doctor: owner, startsAt: new Date(now.getTime() + 600000), endsAt: new Date(now.getTime() + 2400000), mode: 'online', activeBooking: { _id: '555555555555555555555555', user: '666666666666666666666666', bookedAt: now, reason: 'Private medical details', consultation: { status: 'scheduled', version: 1 } } };
  Date.now = () => now.getTime();
  const restore = await mockPostgres((sql, values) => {
    if (sql.includes('FROM vph.home_visits')) {
      assert.deepEqual(values, [null, owner, now]);
      return { rows: [{ pending: Number(populated), scheduled: Number(populated) }] };
    }
    assert.equal(values[0], owner);
    if (sql.includes('AS "availableSlots"')) {
      assert.equal(values[1], profileId);
      assert.equal(values[2].toISOString(), '2030-01-01T12:05:00.000Z');
      return { rows: [{ inProgress: 0, completed: 0, reviewable: 0, availableSlots: Number(populated) }] };
    }
    if (sql.includes('FROM vph.consultation_slots')) {
      assert.equal(values[1], 'scheduled');
      assert.equal(values[2].toISOString(), '2030-01-01T11:50:00.000Z');
      return { rows: sql.includes('count(*)') ? [{ total: Number(populated) }] : populated ? [slotRow(slot)] : [] };
    }
    assert.deepEqual(values, [owner, true]);
    return { rows: [{ _id: profileId, user: owner, professionalName: 'Demo Doctor', specialty: 'general-medicine',
      city: 'Lahore', qualification: 'Demo qualification', experienceYears: 4 }] };
  });
  try { await callback(await getDoctorOverview(user, now)); }
  finally { Date.now = originalNow; await restore(); }
}
await test('Professional overview scopes counts and queue to the approved doctor and omits private details', async () => {
  await run(true, (data) => {
    assert.equal(data.scheduled, 1); assert.equal(data.availableSlots, 1); assert.equal(data.pendingVisits, 1);
    assert.equal(data.priority.standard, 1); assert.equal(data.nextConsultation.startsAt.toISOString(), '2030-01-01T12:10:00.000Z');
    assert.equal('reason' in data.queue[0], false); assert.equal('patientId' in data.queue[0], false); assert.equal('triage' in data.queue[0], false);
    assert.equal('activeBooking' in data.nextConsultation, false);
  });
});
await test('New doctor overview shows truthful zero counts and empty queue', async () => {
  await run(false, (data) => { assert.equal(data.scheduled, 0); assert.equal(data.completed, 0); assert.equal(data.nextConsultation, null); assert.deepEqual(data.queue, []); });
});
await test('Personal accounts cannot read a professional overview', async () => {
  await assert.rejects(getDoctorOverview({ _id: owner, roles: ['user'] }, now), (error) => error.status === 403);
});
await test('Doctor role without an approved profile cannot read the overview', async () => {
  const restore = await mockPostgres(() => ({ rows: [] }));
  try { await assert.rejects(getDoctorOverview(user, now), (error) => error.status === 403); }
  finally { await restore(); }
});
