import { mockPostgres } from './mock-postgres.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getPersonalOverview } from '../src/services/accountOverviewService.js';

async function withModels(populated, callback) {
  const owner = '222222222222222222222222';
  const now = new Date('2030-01-01T12:00:00Z');
  const restore = await mockPostgres((sql, values) => {
    assert.equal(values[0], owner);
    if (sql.includes('FROM vph.health_cases')) {
      assert.match(sql, /user_id=\$1/);
      assert.match(sql, /clinical_status <> 'resolved'/);
      if (sql.includes('EXISTS (SELECT 1 FROM vph.health_profiles')) {
        return { rows: [{ activeCaseCount: populated ? 2 : 0, profile: populated }] };
      }
      return { rows: populated ? [{ _id: 'case-id', title: 'Synthetic concern', clinicalStatus: 'active', concernType: 'symptoms' }] : [] };
    }
    if (sql.includes('FROM vph.home_visits')) {
      assert.match(sql, /patient_id = \$1/);
      return { rows: [{ pending: Number(populated) }] };
    }
    assert.match(sql, /a.patient_id = \$1/);
    assert.equal(values[1].toISOString(), '2030-01-01T11:50:00.000Z');
    if (sql.includes('AS upcoming')) return { rows: [{ upcoming: Number(populated), completed: Number(populated) }] };
    return { rows: populated ? [{ startsAt: now, endsAt: new Date(now.getTime() + 1800000),
      mode: 'online', doctorName: 'Synthetic Doctor', specialty: 'general-medicine' }] : [] };
  });
  try { await callback(await getPersonalOverview(owner, now)); }
  finally { await restore(); }
}

await test('Dashboard scopes all care queries to the signed-in owner and omits private detail', async () => {
  await withModels(true, (data) => {
    assert.equal(data.careStatus, 'active');
    assert.equal(data.activeCaseCount, 2);
    assert.equal(data.upcomingCount, 1);
    assert.equal(data.pendingHomeVisits, 1);
    assert.equal(data.completedConsultations, 1);
    assert.equal(data.nextAppointment.doctorName, 'Synthetic Doctor');
    assert.equal(data.hasHealthProfile, true);
    assert.equal('description' in data.recentCases[0], false);
    assert.equal('clinicalReviews' in data.recentCases[0], false);
    assert.equal('activeBooking' in data.nextAppointment, false);
  });
});

await test('A new account returns truthful empty dashboard values', async () => {
  await withModels(false, (data) => {
    assert.equal(data.careStatus, 'inactive');
    assert.equal(data.activeCaseCount, 0);
    assert.equal(data.nextAppointment, null);
    assert.equal(data.hasHealthProfile, false);
    assert.deepEqual(data.recentCases, []);
  });
});
