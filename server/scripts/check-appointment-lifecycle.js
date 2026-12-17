import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appointmentDisplay } from '../../client/src/utils/appointmentLifecycle.js';
const start = Date.parse('2030-01-01T12:00:00Z');
const cutoff = start + 40 * 60000;
const appointment = { bookingStatus: 'confirmed', consultationStatus: 'scheduled', startsAt: new Date(start).toISOString(), endsAt: new Date(start + 30 * 60000).toISOString() };
test('Appointment label and cancellation change at start and grace cutoff', () => {
  assert.equal(appointmentDisplay(appointment, start - 1).canCancel, true);
  assert.equal(appointmentDisplay(appointment, start).canCancel, false);
  assert.equal(appointmentDisplay(appointment, cutoff).label, 'Awaiting consultation');
  assert.equal(appointmentDisplay(appointment, cutoff + 1).label, 'Start window closed');
});
test('Clinical and cancellation statuses take precedence over elapsed slot time', () => {
  for (const [status, label] of [['in-progress', 'In progress'], ['completed', 'Completed'], ['no-show', 'Consultation not started']]) {
    const display = appointmentDisplay({ ...appointment, consultationStatus: status }, cutoff + 3600000);
    assert.equal(display.label, label); assert.equal(display.canCancel, false);
  }
  assert.equal(appointmentDisplay({ ...appointment, bookingStatus: 'cancelled', consultationStatus: 'completed' }, start).label, 'Cancelled');
});
test('Missing dates fail closed for cancellation', () => assert.equal(appointmentDisplay({ bookingStatus: 'confirmed' }, start).canCancel, false));
