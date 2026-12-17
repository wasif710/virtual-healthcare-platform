import { careQuery } from './careScheduleStore.js';
import { postgresTransaction } from '../config/postgres.js';
import { deleteZoomMeeting } from './zoomMeetingService.js';

export async function queueZoomCleanup(slotId, meetingId, reason, query, now = new Date(), next = now, attempts = 0) {
  if (!meetingId) return;
  await careQuery(`INSERT INTO vph.zoom_cleanup (slot_id, meeting_id, reason, queued_at, next_attempt_at, attempts)
    VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (slot_id, meeting_id) DO NOTHING`,
  [String(slotId), String(meetingId), reason, now, next, attempts], query);
}

export function retryAt(attempts, now) {
  return new Date(now.getTime() + Math.min(900000, 5000 * 2 ** Math.min(attempts, 8)));
}

export async function drainZoomCleanup(now = new Date()) {
  const { rows: jobs } = await careQuery(`
    WITH due AS (
      SELECT job.slot_id, job.meeting_id FROM vph.zoom_cleanup job
      WHERE job.next_attempt_at <= $1 AND NOT EXISTS (
        SELECT 1 FROM vph.appointments a JOIN vph.consultations c ON c.appointment_id = a.id
        WHERE c.status = 'in-progress' AND c.zoom_meeting->>'meetingId' = job.meeting_id
      )
      ORDER BY job.next_attempt_at, job.slot_id, job.meeting_id LIMIT 20 FOR UPDATE OF job SKIP LOCKED
    )
    UPDATE vph.zoom_cleanup job SET next_attempt_at = $1::timestamptz + interval '2 minutes'
      FROM due WHERE (job.slot_id, job.meeting_id) = (due.slot_id, due.meeting_id)
      RETURNING job.slot_id, job.meeting_id, job.attempts
  `, [now]);

  let cleaned = 0;
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(5, jobs.length) }, async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      try {
        await deleteZoomMeeting(job.meeting_id);
      } catch {
        await careQuery(`UPDATE vph.zoom_cleanup SET attempts = attempts + 1, next_attempt_at = $3
          WHERE slot_id = $1 AND meeting_id = $2`,
        [job.slot_id, job.meeting_id, retryAt(job.attempts + 1, now)]);
        continue;
      }
      await careQuery('DELETE FROM vph.zoom_cleanup WHERE slot_id = $1 AND meeting_id = $2',
        [job.slot_id, job.meeting_id]);
      cleaned++;
    }
  }));
  return { examined: jobs.length, cleaned };
}

export async function cleanupNoShowMeetings(now = new Date()) {
  // Import-compatible cleanup for no-show records finalized by the former backend.
  await postgresTransaction(async (query) => {
    const { rows } = await query(`SELECT a.id, a.slot_id, c.zoom_meeting FROM vph.appointments a
      JOIN vph.consultations c ON c.appointment_id = a.id
      WHERE c.status = 'no-show' AND c.zoom_meeting ? 'meetingId'
      ORDER BY a.slot_id LIMIT 100 FOR UPDATE OF c SKIP LOCKED`);
    for (const { id, slot_id: slot, zoom_meeting: meeting } of rows) {
      await queueZoomCleanup(slot, meeting.meetingId, 'no-show', query, now,
        meeting.cleanupNextAttemptAt ? new Date(meeting.cleanupNextAttemptAt) : now, meeting.cleanupAttempts ?? 0);
      await query('UPDATE vph.consultations SET zoom_meeting = NULL WHERE appointment_id = $1', [id]);
    }
  });
  return (await drainZoomCleanup(now)).cleaned;
}
