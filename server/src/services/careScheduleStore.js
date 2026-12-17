import { queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';

export async function careQuery(statement, parameters, query = queryPostgres) {
  const result = await query(statement, parameters);
  if (!result) throw new Error('Care storage requires PostgreSQL.');
  return result;
}

export async function verifyCareStorage() {
  const { rows: [check] } = await careQuery(`SELECT
    to_regclass('vph.consultation_slots') IS NOT NULL AND to_regclass('vph.appointments') IS NOT NULL
    AND to_regclass('vph.consultations') IS NOT NULL AND to_regclass('vph.home_visits') IS NOT NULL
    AND to_regclass('vph.care_reservations') IS NOT NULL AND to_regclass('vph.zoom_cleanup') IS NOT NULL AS ready`);
  if (!check.ready) throw new Error('PostgreSQL care schema is missing.');
}

export async function lockParticipants(query, participants) {
  const ids = [...new Set(participants.filter(Boolean).map(String))].sort();
  for (const id of ids) {
    await query("SELECT pg_advisory_xact_lock(hashtextextended('vph:care:' || $1, 0))", [id]);
  }
}

export function careConflictSql(people, start, end, { booking = 'NULL::text', visit = 'NULL::text' } = {}) {
  return `(EXISTS (
      SELECT 1 FROM vph.care_reservations
      WHERE participant_id = ANY(${people})
        AND starts_at < ${end} AND ends_at > ${start}
        AND (${booking} IS NULL OR appointment_id IS DISTINCT FROM ${booking})
        AND (${visit} IS NULL OR home_visit_id IS DISTINCT FROM ${visit})
    ) OR EXISTS (
      SELECT 1 FROM vph.appointments a JOIN vph.consultation_slots s ON s.id = a.slot_id
      WHERE a.cancelled_at IS NULL AND a.id IS DISTINCT FROM ${booking}
        AND (a.booking_state = 'confirmed' OR (a.booking_state = 'held' AND a.hold_expires_at > clock_timestamp()))
        AND (a.doctor_id = ANY(${people}) OR a.patient_id = ANY(${people}))
        AND s.starts_at < ${end} AND s.ends_at > ${start}
    ))`;
}

export async function ensureCareAvailable(participants, start, end, { bookingId, visitId } = {}, query) {
  const { rows: [row] } = await careQuery(`SELECT ${careConflictSql('$1::text[]', '$2::timestamptz', '$3::timestamptz',
    { booking: '$4::text', visit: '$5::text' })} AS conflict`,
  [participants.filter(Boolean).map(String), start, end, bookingId ?? null, visitId == null ? null : String(visitId)], query);
  if (row.conflict) {
    throw new AppError('The doctor or patient has another booking during this time. Choose another time.', 409);
  }
}

export async function addCareReservations(query, participants, start, end, { bookingId, visitId }) {
  const ids = [...new Set(participants.filter(Boolean).map(String))].sort();
  try {
    await query(`
      INSERT INTO vph.care_reservations (participant_id, appointment_id, home_visit_id, starts_at, ends_at)
      SELECT id, $2, $3, $4, $5 FROM unnest($1::text[]) AS participant(id)
    `, [ids, bookingId ?? null, visitId ?? null, start, end]);
  } catch (error) {
    if (error.code === '23P01') {
      throw new AppError('The doctor or patient already has a reservation during this time. Choose another time.', 409);
    }
    throw error;
  }
}

export async function releaseCareReservations(query, { bookingId, visitId }) {
  if (bookingId != null) {
    await query('DELETE FROM vph.care_reservations WHERE appointment_id = $1', [String(bookingId)]);
  } else {
    await query('DELETE FROM vph.care_reservations WHERE home_visit_id = $1', [String(visitId)]);
  }
}
