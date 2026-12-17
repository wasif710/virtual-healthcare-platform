import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consultationTiming } from '../../client/src/utils/consultationTiming.js';
const start = Date.parse('2030-01-01T12:00:00Z');
const cutoff = Date.parse('2030-01-01T12:40:00Z');
const record = { status: 'scheduled', mode: 'online', startsAt: new Date(start).toISOString(), endsAt: '2030-01-01T12:30:00Z', startCutoffAt: new Date(cutoff).toISOString(), zoomJoinUrl: 'https://zoom.us/j/1234567890' };
test('Online appointments can start before the scheduled time, and only started visits can join Zoom', () => {
  assert.equal(consultationTiming(record, start - 1).canStart, true);
  assert.equal(consultationTiming({ ...record, mode: 'in-person' }, start - 1).canStart, false);
  assert.equal(consultationTiming(record, start - 1).canJoinZoom, false);
  assert.equal(consultationTiming(record, start).canStart, true);
  assert.equal(consultationTiming(record, cutoff).canJoinZoom, false);
  assert.equal(consultationTiming(record, cutoff + 1).canStart, false);
  assert.equal(consultationTiming(record, cutoff + 1).canJoinZoom, false);
  assert.equal(consultationTiming(record, cutoff + 1).canMarkAbsent, true);
});
test('UI keeps an in-progress call available after cutoff', () => {
  assert.equal(consultationTiming({ ...record, status: 'in-progress' }, cutoff + 3600000).canJoinZoom, true);
});
test('UI denies join for completed/no-show calls and missing Zoom links', () => {
  for (const status of ['completed', 'no-show']) assert.equal(consultationTiming({ ...record, status }, cutoff).canJoinZoom, false);
  assert.equal(consultationTiming({ ...record, zoomJoinUrl: null }, start).canJoinZoom, false);
});
