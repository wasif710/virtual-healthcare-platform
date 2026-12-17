import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mockPostgres, slotRow } from './mock-postgres.js';
import { createFollowUp, listFollowUps, finalizeFollowUp } from '../src/services/followUpService.js';
import { createSchema, finalizeSchema } from '../src/routes/followUpRoutes.js';
const objectId = (value) => value.repeat(24);
const doctor = { _id: objectId('1'), roles: ['user', 'doctor'] };
const patient = { _id: objectId('2'), roles: ['user'] };
const input = { slotId: objectId('3').toString(), bookingId: objectId('4').toString(), reviewAt: new Date(Date.now() + 86400000).toISOString(), instructions: 'Return for review and follow the care advice discussed.' };
const slot = { _id: objectId('3'), doctor: doctor._id, status: 'booked', startsAt: new Date(Date.now() - 3600000), endsAt: new Date(Date.now() - 1800000), mode: 'online', activeBooking: { _id: objectId('4'), user: patient._id, bookedAt: new Date(), reason: 'Demo patient concern', consultation: { status: 'completed', version: 3 }, sharedCase: null } };
function plan() { return { _id: objectId('5'), doctor: doctor._id, patient: patient._id, slot: slot._id, bookingId: slot.activeBooking._id, consultationAt: slot.startsAt, caseTitle: '', reviewAt: new Date(input.reviewAt), instructions: input.instructions, status: 'planned', version: 1, events: [] }; }
async function mocked(callback, { approved = true, booking = slot, existing = null, conflict = false } = {}) {
  const calls = { writes: [], reads: [] };
  const restore = await mockPostgres((sql, values) => {
    if (sql.includes('FROM vph.consultation_slots')) {
      calls.reads.push(values);
      return { rows: booking ? [slotRow(booking)] : [] };
    }
    if (sql.includes('AS key')) return { rows: [{ key: String(doctor._id), professionalName: 'Demo Doctor' }] };
    if (sql.includes('doctor_profiles')) {
      assert.ok([String(doctor._id), String(patient._id)].includes(values[0]));
      assert.equal(values[1], true);
      return { rows: approved ? [{ _id: values[0], user: values[0] }] : [] };
    }
    if (sql.includes('INSERT INTO vph.follow_up_plans')) {
      const [, doctor, patient, slot, bookingId, consultationAt, caseTitle, reviewAt, instructions, events] = values;
      const write = { doctor, patient, slot, bookingId, consultationAt, caseTitle, reviewAt, instructions, events: JSON.parse(events) };
      calls.writes.push(write);
      return { rows: [{ ...plan(), ...write }] };
    }
    if (sql.includes('UPDATE vph.follow_up_plans')) {
      const [id, doctor, version, reviewAt, instructions, status, completionNote, finalizedAt, events] = values;
      assert.match(sql, /status = 'planned'/);
      assert.doesNotMatch(sql, /clinical_status/);
      calls.writes.push({ id, doctor, version, finalizedAt, events: JSON.parse(events) });
      return { rows: conflict ? [] : [{ ...existing, version: existing.version + 1,
        reviewAt: reviewAt ?? existing.reviewAt, instructions: instructions ?? existing.instructions,
        status: status ?? existing.status, completionNote, finalizedAt }] };
    }
    if (sql.includes('FROM vph.follow_up_plans')) {
      calls.reads.push({ sql, values });
      if (sql.includes('count(*)')) {
        return { rows: [{ total: Number(Boolean(existing)), planned: Number(Boolean(existing)), due: 0, completed: 0 }] };
      }
      return { rows: existing ? [existing] : [] };
    }
    return { rows: [{ _id: String(patient._id), fullName: 'Demo Patient' }] };
  });
  try { await callback(calls); }
  finally { await restore(); }
}
await test('Follow-up creation binds doctor and patient to the completed consultation, without needing a shared case', async () => {
  await mocked(async ({ writes }) => {
    const result = await createFollowUp(doctor, input);
    assert.equal(result.patientId, patient._id.toString()); assert.equal(result.doctorId, doctor._id.toString());
    assert.equal(result.status, 'planned'); assert.equal(writes[0].events[0].action, 'created');
    assert.equal(writes[0].patient.toString(), patient._id.toString()); assert.equal('clinicalStatus' in writes[0], false);
  });
});
await test('Patients and doctors without approval cannot create follow-up plans', async () => {
  await assert.rejects(createFollowUp(patient, input), (error) => error.status === 403);
  await mocked(async ({ writes }) => { await assert.rejects(createFollowUp(doctor, input), (error) => error.status === 403); assert.equal(writes.length, 0); }, { approved: false });
});
await test('Unrelated or missing consultation cannot produce a follow-up plan', async () => {
  await mocked(async ({ writes, reads }) => {
    await assert.rejects(createFollowUp(doctor, input), (error) => error.status === 404);
    assert.deepEqual(reads[0], [input.slotId]); assert.equal(writes.length, 0);
  }, { booking: null });
});
await test('A doctor acting as a patient cannot create a plan for the treating doctor', async () => {
  await mocked(async ({ writes }) => {
    await assert.rejects(createFollowUp({ ...patient, roles: ['doctor'] }, input), (error) => error.status === 403);
    assert.equal(writes.length, 0);
  });
});
await test('In-progress consultations and past review dates cannot create follow-up plans', async () => {
  await mocked(async ({ writes }) => { await assert.rejects(createFollowUp(doctor, input), (error) => error.status === 409); assert.equal(writes.length, 0); }, { booking: { ...slot, activeBooking: { ...slot.activeBooking, consultation: { status: 'in-progress', version: 2 } } } });
  await mocked(async ({ writes }) => { await assert.rejects(createFollowUp(doctor, { ...input, reviewAt: '2000-01-01T00:00:00Z' }), (error) => error.status === 400); assert.equal(writes.length, 0); });
});
await test('Retrying a created plan does not duplicate it, and different contents cannot overwrite it', async () => {
  await mocked(async ({ writes }) => {
    assert.equal((await createFollowUp(doctor, input)).id, objectId('5').toString());
    await assert.rejects(createFollowUp(doctor, { ...input, instructions: 'Different advice that must not overwrite existing advice.' }), (error) => error.status === 409);
    assert.equal(writes.length, 0);
  }, { existing: plan() });
});
await test('Patient list and all summary counts are owner-scoped and return professional display names', async () => {
  await mocked(async ({ reads }) => {
    const data = await listFollowUps(patient, { perspective: 'patient', status: 'due', page: 1 });
    for (const { sql, values } of reads) {
      assert.match(sql, /WHERE patient = \$1/);
      assert.deepEqual(values.slice(0, 2), [patient._id, 'due']);
      assert.match(sql, /review_at <= \$3/);
    }
    assert.equal(data.records[0].patient.fullName, 'Demo Patient'); assert.equal(data.records[0].doctor.professionalName, 'Demo Doctor');
    assert.equal('events' in data.records[0], false);
  }, { existing: plan() });
});
await test('Doctor lists are scoped to assigned plans; new accounts receive truthful empty values', async () => {
  await mocked(async ({ reads }) => {
    const data = await listFollowUps(doctor, { perspective: 'doctor', status: 'planned', page: 1 });
    for (const { sql, values } of reads) {
      assert.match(sql, /WHERE doctor = \$1/);
      assert.equal(values[0], doctor._id);
    }
    assert.deepEqual(data.records, []); assert.deepEqual(data.summary, { planned: 0, due: 0, completed: 0 });
  });
});
await test('Completion is version-checked, audited and does not mutate the clinical case or consultation', async () => {
  await mocked(async ({ writes }) => {
    const result = await finalizeFollowUp(doctor, objectId('5').toString(), { version: 1, status: 'completed', note: 'Patient reviewed; progress and next steps discussed.' });
    assert.equal(result.status, 'completed'); assert.equal(result.version, 2);
    assert.equal(writes[0].doctor, doctor._id); assert.equal(writes[0].version, 1);
    assert.equal(writes[0].events[0].action, 'completed'); assert.equal(writes[0].events[0].actor, doctor._id);
    assert.ok(writes[0].finalizedAt instanceof Date);
  }, { existing: plan() });
});
await test('Conflicting or finalized follow-up updates cannot silently overwrite a record', async () => {
  const action = { version: 1, status: 'cancelled', note: 'Review plan cancelled after discussing with the patient.' };
  await mocked(async () => { await assert.rejects(finalizeFollowUp(doctor, objectId('5').toString(), action), (error) => error.status === 409); }, { existing: plan(), conflict: true });
  await mocked(async ({ writes }) => { await assert.rejects(finalizeFollowUp(doctor, objectId('5').toString(), action), (error) => error.status === 409); assert.equal(writes.length, 0); }, { existing: { ...plan(), status: 'completed' } });
});
await test('An unavailable assigned plan returns 404 and a patient cannot finalize it', async () => {
  await assert.rejects(finalizeFollowUp(patient, objectId('5').toString(), {}), (error) => error.status === 403);
  await mocked(async ({ reads }) => { await assert.rejects(finalizeFollowUp(doctor, objectId('5').toString(), {}), (error) => error.status === 404); assert.equal(reads[0].values[1], doctor._id); });
});
await test('Follow-up validators reject owner spoofing, invalid dates and unsupported finalization', () => {
  assert.equal(createSchema.safeParse(input).success, true);
  assert.equal(createSchema.safeParse({ ...input, patientId: patient._id.toString() }).success, false);
  assert.equal(createSchema.safeParse({ ...input, reviewAt: 'invalid' }).success, false);
  assert.equal(finalizeSchema.safeParse({ version: 1, status: 'completed', note: 'Adequate review outcome text.' }).success, true);
  assert.equal(finalizeSchema.safeParse({ version: 0, status: 'planned', note: 'short' }).success, false);
});
await test('Editing an open plan updates its future date and instructions with version and audit checks', async () => {
  const changes = { version: 1, status: 'planned', reviewAt: input.reviewAt, instructions: 'Revised care instructions and review purpose for this patient.' };
  assert.equal(finalizeSchema.safeParse(changes).success, true);
  await mocked(async ({ writes }) => {
    const result = await finalizeFollowUp(doctor, objectId('5').toString(), changes);
    assert.equal(result.status, 'planned'); assert.equal(result.instructions, changes.instructions); assert.equal(result.version, 2);
    assert.equal(writes[0].events[0].action, 'updated'); assert.equal(writes[0].version, 1);
    assert.equal(writes[0].finalizedAt, null);
  }, { existing: plan() });
  await mocked(async ({ writes }) => {
    await assert.rejects(finalizeFollowUp(doctor, objectId('5').toString(), { ...changes, reviewAt: '2000-01-01T00:00:00Z' }), (error) => error.status === 400);
    assert.equal(writes.length, 0);
  }, { existing: plan() });
});
