import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mockPostgres } from './mock-postgres.js';
import { getSymptomDoctors, specialtyOptions } from '../src/services/symptomDoctorService.js';
const owner = '222222222222222222222222', id = '333333333333333333333333';
const doctorId = '444444444444444444444444';
const now = new Date('2030-01-01T12:00:00Z');
async function mocked(record, callback, aggregate) {
  const restore = await mockPostgres(async (sql, values) => {
    if (sql.includes('FROM vph.symptom_assessments')) {
      assert.deepEqual(values, [owner, id]);
      return { rows: record ? [record] : [] };
    }
    if (sql.includes('FROM vph.consultation_slots')) {
      if (!aggregate) throw new Error('Unexpected slot query');
      return { rows: await aggregate(sql, values) };
    }
    assert.match(sql, /d.status = 'approved'/);
    assert.match(sql, /u.account_status = 'active'/);
    assert.match(sql, /NOT \('admin' = ANY\(u.roles\)\)/);
    assert.equal(values[3], owner);
    return { rows: [{ records: [{ id, userId: doctorId, professionalName: 'Demo doctor', specialty: 'gastroenterology' }] }] };
  });
  try { await callback(); }
  finally { await restore(); }
}
test('Specialty options follow selected symptom groups and age', () => {
  assert.deepEqual(specialtyOptions({ age: 12, symptoms: ['cough'] }), ['pediatrics', 'family-medicine', 'general-medicine']);
  const digestive = specialtyOptions({ age: 25, symptoms: ['vomiting', 'diarrhoea'] });
  assert.ok(digestive.includes('gastroenterology')); assert.ok(!digestive.includes('pulmonology'));
  assert.ok(specialtyOptions({ age: 25, symptoms: ['cough'] }).includes('pulmonology'));
});
test('Recommendations require approved active doctors, exclude self, and require available slots', async () => {
  await mocked({ input: { age: 25, symptoms: ['vomiting'] }, result: { level: 'guidance' } }, async () => {
    const data = await getSymptomDoctors(owner, id, { now }); assert.equal(data.doctors[0].professionalName, 'Demo doctor');
    assert.equal(data.specialties[0].value, 'gastroenterology');
  }, async (sql, values) => {
    assert.match(sql, /s.status = 'available'/);
    assert.match(sql, /NOT EXISTS[\s\S]+FROM vph.care_reservations/);
    assert.deepEqual(values[0], [id]);
    assert.equal(values[1].toISOString(), '2030-01-01T12:05:00.000Z');
    return [{ id, startsAt: now, mode: 'online', feePkr: 500 }];
  });
});
test('Emergency assessment never offers routine doctor booking', async () => {
  await mocked({ result: { level: 'emergency' } }, async () => assert.deepEqual(await getSymptomDoctors(owner, id), { doctors: [], specialties: [], emergency: true }));
});
test('Another owner or missing assessment is unavailable', async () => {
  await mocked(null, async () => assert.rejects(getSymptomDoctors(owner, id), (error) => error.status === 404));
});
test('Matching doctors with no available slots stay visible outside the bookable lists', async () => {
  await mocked({ input: { age: 25, symptoms: ['vomiting'] }, result: { level: 'urgent' } }, async () => {
    const data = await getSymptomDoctors(owner, id, { now });
    assert.deepEqual(data.doctors, []);
    assert.deepEqual(data.laterDoctors, []);
    assert.equal(data.withoutSlots[0].professionalName, 'Demo doctor');
    assert.equal(data.withoutSlots[0].nextSlot, null);
  }, async () => []);
});
test('The next Pakistan calendar day is offered separately from same-day slots', async () => {
  const assessment = { input: { age: 25, symptoms: ['cough'] }, result: { level: 'urgent' } };
  for (const [startsAt, expected] of [['2030-01-01T18:59:00Z', 1], ['2030-01-01T19:00:00Z', 0]]) {
    await mocked(assessment, async () => {
      const data = await getSymptomDoctors(owner, id, { now });
      assert.equal(data.bookingBefore.toISOString(), '2030-01-01T19:00:00.000Z');
      assert.equal(data.doctors.length, expected);
      assert.equal(data.laterDoctors.length, 1 - expected);
    }, async () => [{ id, startsAt: new Date(startsAt), mode: 'online', feePkr: 0 }]);
  }
});
