import 'dotenv/config';
import { closePostgres, connectPostgres, queryPostgres } from '../src/config/postgres.js';

try {
  if (!await connectPostgres()) throw new Error('Configure DATABASE_URL.');
  const { rows: [counts] } = await queryPostgres(`
    WITH expected AS (
      SELECT participant AS participant_id, a.id AS appointment_id, NULL::text AS home_visit_id,
        s.starts_at, s.ends_at
      FROM vph.appointments a JOIN vph.consultation_slots s ON s.id = a.slot_id
      LEFT JOIN vph.consultations c ON c.appointment_id = a.id
      CROSS JOIN LATERAL unnest(ARRAY[a.doctor_id, a.patient_id]) participants(participant)
      WHERE a.cancelled_at IS NULL AND a.booking_state='confirmed' AND coalesce(c.status,'scheduled') IN ('scheduled','in-progress')
        AND s.ends_at > now()
      UNION ALL
      SELECT participant, NULL::text, h.id, h.scheduled_at, h.scheduled_ends_at
      FROM vph.home_visits h
      CROSS JOIN LATERAL unnest(ARRAY[h.doctor_id,h.patient_id]) participants(participant)
      WHERE h.status IN ('scheduled','time_proposed','in_progress','assigned','accepted')
        AND h.doctor_id IS NOT NULL AND h.scheduled_ends_at > now()
    ), actual AS (
      SELECT participant_id, appointment_id, home_visit_id, starts_at, ends_at
      FROM vph.care_reservations WHERE ends_at > now()
    )
    SELECT (SELECT count(*)::int FROM (SELECT * FROM expected EXCEPT SELECT * FROM actual) missing) AS missing,
      (SELECT count(*)::int FROM (SELECT * FROM actual EXCEPT SELECT * FROM expected) extra) AS extra
  `);
  console.log(JSON.stringify(counts));
  if (counts.missing || counts.extra) process.exitCode = 1;
} catch (error) {
  console.error('Schedule verification failed', error.code || error.name);
  process.exitCode = 1;
} finally {
  await closePostgres();
}
