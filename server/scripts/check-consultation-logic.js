import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mockPostgres, slotRow } from './mock-postgres.js';
import * as service from '../src/services/consultationService.js';

// In-memory service checks using PostgreSQL row fixtures.
const doctorId = '111111111111111111111111';
const patientId = '222222222222222222222222';
const slotId = '333333333333333333333333';
const bookingId = '444444444444444444444444';
const doctor = { _id: doctorId, roles: ['user', 'doctor'] };
const patient = { _id: patientId, roles: ['user'] };

function fixture(status = 'scheduled', version = 1) {
  return {
    _id: slotId,
    doctor: doctorId,
    startsAt: new Date(Date.now() - 60000),
    endsAt: new Date(Date.now() + 29 * 60000),
    mode: 'online',
    status: 'booked',
    activeBooking: {
      _id: bookingId,
      user: patientId,
      reason: 'Fictional checkup for service verification.',
      consultation: { status, version },
      sharedCase: null,
    },
  };
}

async function withSlot(slot, callback, writeSucceeds = true) {
  let reads = 0;
  let locked = false;
  let checkedClock = false;
  const writes = [];
  const restore = await mockPostgres((sql, params) => {
    if (sql.includes('FOR UPDATE')) {
      assert.deepEqual(params, [slotId]);
      locked = true;
    } else if (sql.includes('SELECT clock_timestamp()')) {
      checkedClock = true;
      return { rows: [{ now: new Date() }] };
    } else if (sql.includes('FROM vph.consultation_slots s')) {
      assert.deepEqual(params, [slotId]);
      reads++;
      if (!slot) return { rows: [] };
      const row = slotRow(slot);
      if (!writeSucceeds && reads === 2) row.version++;
      if (writes.length) {
        const [, status, version, startedAt, completedAt, noShowAt, recordedBy, summary, noShowReason] = writes.at(-1);
        Object.assign(row, { consultationStatus: status, version, startedAt, completedAt, noShowAt, recordedBy, summary, noShowReason });
      }
      return { rows: [row] };
    } else if (sql.includes('INSERT INTO vph.consultations')) {
      assert.equal(locked, true);
      writes.push(params);
    }
    return { rows: [] };
  });

  try {
    await callback({ writes: () => writes.length, change: () => writes.at(-1), clockChecked: () => checkedClock });
  } finally {
    await restore();
  }
}

await test('The patient cannot start the doctor consultation', async () => {
  await withSlot(fixture(), async ({ writes }) => {
    await assert.rejects(
      service.startConsultation(patient, slotId, bookingId, { version: 1 }),
      (error) => error.status === 403,
    );
    assert.equal(writes(), 0);
  });
});

await test('Unavailable or unrelated booking returns 404', async () => {
  await withSlot(null, async () => {
    await assert.rejects(
      service.getConsultation(patient, slotId, bookingId),
      (error) => error.status === 404,
    );
  });
  await withSlot(fixture(), async () => {
    const stranger = { _id: '555555555555555555555555', roles: ['user'] };
    await assert.rejects(service.getConsultation(stranger, slotId, bookingId), (error) => error.status === 404);
  });
});

await test('The assigned doctor still needs approved doctor access', async () => {
  await withSlot(fixture(), async () => {
    await assert.rejects(
      service.getConsultation({ _id: doctorId, roles: ['user'] }, slotId, bookingId),
      (error) => error.status === 403,
    );
  });
});

await test('An in-person consultation cannot start before its scheduled time', async () => {
  const slot = fixture();
  slot.mode = 'in-person';
  slot.startsAt = new Date(Date.now() + 3600000);
  await withSlot(slot, async ({ writes }) => {
    await assert.rejects(
      service.startConsultation(doctor, slotId, bookingId, { version: 1 }),
      (error) => error.status === 409,
    );
    assert.equal(writes(), 0);
  });
});

await test('Starting uses the booking ID, current state and version', async () => {
  await withSlot(fixture(), async ({ change, clockChecked }) => {
    const data = await service.startConsultation(doctor, slotId, bookingId, { version: 1 });
    assert.equal(data.record.status, 'in-progress');
    assert.equal(data.record.version, 2);
    assert.deepEqual(change().slice(0, 3), [bookingId, 'in-progress', 2]);
    assert.equal(clockChecked(), true);
  });
});

await test('Legacy bookings can start without rewriting existing records', async () => {
  const slot = fixture();
  delete slot.activeBooking.consultation;
  await withSlot(slot, async ({ change }) => {
    const data = await service.startConsultation(doctor, slotId, bookingId, { version: 1 });
    assert.equal(data.record.status, 'in-progress');
    assert.deepEqual(change().slice(0, 3), [bookingId, 'in-progress', 2]);
  });
});

await test('A competing update results in a conflict', async () => {
  await withSlot(fixture(), async () => {
    await assert.rejects(
      service.startConsultation(doctor, slotId, bookingId, { version: 1 }),
      (error) => error.status === 409,
    );
  }, false);
});

await test('Retrying the successful start does not write again', async () => {
  await withSlot(fixture('in-progress', 2), async ({ writes }) => {
    const data = await service.startConsultation(doctor, slotId, bookingId, { version: 1 });
    assert.equal(data.record.version, 2);
    assert.equal(writes(), 0);
  });
});

const summary = {
  complaint: 'Fictional consultation complaint.',
  findings: 'Fictional findings for a software test.',
  assessment: 'Fictional assessment for a software test.',
  advice: 'Fictional advice for a software test.',
  followUp: 'Fictional follow-up for a software test.',
};

await test('Completion stores the summary with a new version', async () => {
  await withSlot(fixture('in-progress', 2), async () => {
    const data = await service.completeConsultation(doctor, slotId, bookingId, {
      version: 2,
      summary,
    });
    assert.equal(data.record.status, 'completed');
    assert.equal(data.record.version, 3);
    assert.deepEqual(data.record.consultation.summary, summary);
  });
});

await test('Finalized summaries cannot be silently overwritten', async () => {
  const slot = fixture('completed', 3);
  slot.activeBooking.consultation.summary = summary;
  await withSlot(slot, async ({ writes }) => {
    await assert.rejects(
      service.completeConsultation(doctor, slotId, bookingId, {
        version: 2,
        summary: { ...summary, advice: 'Different advice must not overwrite the final note.' },
      }),
      (error) => error.status === 409,
    );
    assert.equal(writes(), 0);
  });
});

await test('No-show is blocked before the 10-minute grace period ends', async () => {
  await withSlot(fixture(), async ({ writes }) => {
    await assert.rejects(
      service.markNoShow(doctor, slotId, bookingId, {
        version: 1,
        reason: 'Fictional absence for testing.',
      }),
      (error) => error.status === 409,
    );
    assert.equal(writes(), 0);
  });
});

await test('An ended, unstarted appointment can be marked no-show', async () => {
  const slot = fixture();
  slot.endsAt = new Date(Date.now() - 11 * 60000);
  await withSlot(slot, async () => {
    const data = await service.markNoShow(doctor, slotId, bookingId, {
      version: 1,
      reason: 'Fictional absence for testing.',
    });
    assert.equal(data.record.status, 'no-show');
    assert.equal(data.record.version, 2);
  });
});

await test('A doctor can start within the 10-minute grace period', async () => {
  const slot = fixture();
  slot.startsAt = new Date(Date.now() - 40 * 60000);
  slot.endsAt = new Date(Date.now() - 9 * 60000);
  await withSlot(slot, async () => {
    const data = await service.startConsultation(doctor, slotId, bookingId, {
      version: 1,
    });
    assert.equal(data.record.status, 'in-progress');
  });
});

await test('A doctor cannot start after the 10-minute grace period', async () => {
  const slot = fixture();
  slot.startsAt = new Date(Date.now() - 41 * 60000);
  slot.endsAt = new Date(Date.now() - 10 * 60000 - 1000);
  await withSlot(slot, async ({ writes }) => {
    await assert.rejects(
      service.startConsultation(doctor, slotId, bookingId, { version: 1 }),
      (error) => error.status === 409 && /10 minutes/.test(error.message),
    );
    assert.equal(writes(), 0);
  });
});

await test('A scheduled Zoom URL is hidden after the start cutoff', async () => {
  const slot = fixture();
  slot.startsAt = new Date(Date.now() - 41 * 60000);
  slot.endsAt = new Date(Date.now() - 10 * 60000 - 1000);
  slot.activeBooking.zoomMeeting = {
    meetingId: '1234567890',
    joinUrl: 'https://zoom.us/j/1234567890',
  };

  await withSlot(slot, async () => {
    const data = await service.getConsultation(patient, slotId, bookingId);
    assert.equal(data.record.zoomJoinUrl, null);
  });
});

await test('An in-progress consultation keeps its Zoom URL after the cutoff', async () => {
  const slot = fixture('in-progress', 2);
  slot.startsAt = new Date(Date.now() - 41 * 60000);
  slot.endsAt = new Date(Date.now() - 10 * 60000 - 1000);
  slot.activeBooking.zoomMeeting = {
    meetingId: '1234567890',
    joinUrl: 'https://zoom.us/j/1234567890',
  };

  await withSlot(slot, async () => {
    const data = await service.getConsultation(doctor, slotId, bookingId);
    assert.equal(data.record.zoomJoinUrl, 'https://zoom.us/j/1234567890');
  });
});

await test('Reading an expired booking persists no-show and hides its Zoom URL', async () => {
  const slot = fixture();
  slot.endsAt = new Date(Date.now() - 11 * 60000);
  slot.activeBooking.zoomMeeting = { meetingId: '1234567890', joinUrl: 'https://zoom.us/j/1234567890' };
  await withSlot(slot, async ({ writes, change }) => {
    const { record } = await service.getConsultation(patient, slotId, bookingId);
    assert.equal(record.status, 'no-show');
    assert.equal(record.zoomJoinUrl, null);
    assert.equal(record.version, 2);
    assert.equal(writes(), 1);
    assert.deepEqual(change().slice(0, 3), [bookingId, 'no-show', 2]);
    assert.ok(Number.isFinite(Date.parse(record.serverNow)));
  });
});

await test('Reading a started call after cutoff does not finalize or delete it', async () => {
  const slot = fixture('in-progress', 2);
  slot.endsAt = new Date(Date.now() - 11 * 60000);
  slot.activeBooking.zoomMeeting = { meetingId: '1234567890', joinUrl: 'https://zoom.us/j/1234567890' };
  await withSlot(slot, async ({ writes }) => {
    const { record } = await service.getConsultation(doctor, slotId, bookingId);
    assert.equal(record.status, 'in-progress');
    assert.equal(record.zoomJoinUrl, 'https://zoom.us/j/1234567890');
    assert.equal(writes(), 0);
  });
});
