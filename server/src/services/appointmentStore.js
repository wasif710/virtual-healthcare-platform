import { careQuery } from './careScheduleStore.js';
import { CONSULTATION_GRACE_PERIOD_MS, paidNoShowGraceMs } from '../constants/appointmentRules.js';

const slotColumns = `s.id AS "_id", s.doctor_id AS doctor, s.doctor_profile_id AS "doctorProfile",
  s.starts_at AS "startsAt", s.ends_at AS "endsAt", s.mode, s.fee_pkr AS "feePkr",
  s.clinic_address AS "clinicAddress", s.status`;

const paidBookingCondition = `(a.fee_at_booking_minor IS NOT NULL OR EXISTS (
  SELECT 1 FROM vph.appointment_payments p WHERE p.appointment_id=a.id AND p.paid_at IS NOT NULL))`;

const bookingColumns = `a.id AS "bookingId", a.patient_id AS patient, a.reason, a.shared_case AS "sharedCase",
  ${paidBookingCondition} AS "paidBooking",
  a.booked_at AS "bookedAt", c.status AS "consultationStatus", c.version,
  c.started_at AS "startedAt", c.completed_at AS "completedAt", c.no_show_at AS "noShowAt",
  c.recorded_by AS "recordedBy", c.summary, c.no_show_reason AS "noShowReason", c.zoom_meeting AS "zoomMeeting"`;

const activeJoins = `LEFT JOIN vph.appointments a ON a.slot_id = s.id AND a.cancelled_at IS NULL AND a.booking_state='confirmed'
  LEFT JOIN vph.consultations c ON c.appointment_id = a.id`;

const bookable = `s.status = 'available' AND NOT EXISTS (
  SELECT 1 FROM vph.care_reservations r WHERE r.participant_id = s.doctor_id
    AND r.starts_at < s.ends_at AND r.ends_at > s.starts_at
)
AND NOT EXISTS (
  SELECT 1 FROM vph.appointments a JOIN vph.consultation_slots other ON other.id = a.slot_id
  WHERE a.cancelled_at IS NULL AND other.id <> s.id
    AND (a.booking_state='confirmed' OR (a.booking_state='held' AND a.hold_expires_at > clock_timestamp()))
    AND (a.doctor_id = s.doctor_id OR a.patient_id = s.doctor_id)
    AND other.starts_at < s.ends_at AND other.ends_at > s.starts_at
) AND NOT EXISTS (SELECT 1 FROM vph.appointments h WHERE h.slot_id=s.id AND h.booking_state='held'
  AND h.cancelled_at IS NULL AND h.hold_expires_at > clock_timestamp())`;

function toSlot(row) {
  const { bookingId, patient, reason, sharedCase, bookedAt, paidBooking, consultationStatus,
    version, startedAt, completedAt, noShowAt, recordedBy, summary, noShowReason, zoomMeeting,
    total, ...slot } = row;
  return {
    ...slot,
    activeBooking: bookingId ? {
      _id: bookingId, user: patient, reason, sharedCase, bookedAt, zoomMeeting, paidBooking,
      consultation: { status: consultationStatus ?? 'scheduled', version: version ?? 1,
        startedAt, completedAt, noShowAt, recordedBy, summary, noShowReason },
    } : null,
  };
}

export async function readSlot(id, query, lock = false) {
  if (lock) await query('SELECT id FROM vph.consultation_slots WHERE id = $1 FOR UPDATE', [String(id)]);
  const { rows: [row] } = await careQuery(`SELECT ${slotColumns}, ${bookingColumns}
    FROM vph.consultation_slots s ${activeJoins} WHERE s.id = $1`,
  [String(id)], query);
  return row ? toSlot(row) : null;
}

export async function insertSlot(query, { id, doctor, profileId, startsAt, endsAt, mode, feePkr, clinicAddress }) {
  await query(`INSERT INTO vph.consultation_slots
    (id, doctor_id, doctor_profile_id, starts_at, ends_at, mode, fee_pkr, clinic_address)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [id, String(doctor), String(profileId), startsAt, endsAt, mode, feePkr, clinicAddress]);
  return readSlot(id, query);
}

export async function updateSlotState(query, id, state) {
  await careQuery('UPDATE vph.consultation_slots SET status = $2, updated_at = now() WHERE id = $1',
    [String(id), state], query);
}

export async function insertBooking(query, slot, { bookingId, patient, reason, sharedCase, bookedAt }) {
  await query(`INSERT INTO vph.appointments (id, slot_id, doctor_id, patient_id, reason, shared_case, booked_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [bookingId, slot._id, slot.doctor, String(patient), reason, sharedCase, bookedAt]);
  await query('INSERT INTO vph.consultations (appointment_id) VALUES ($1)', [bookingId]);
  await updateSlotState(query, slot._id, 'booked');
}

export async function listSlots({ scope, id, cutoff, page, limit, before = null }) {
  const where = scope === 'available'
    ? `s.doctor_profile_id = $1 AND s.starts_at >= $2 AND ($3::timestamptz IS NULL OR s.starts_at < $3) AND ${bookable}`
    : 's.doctor_id = $1 AND s.ends_at > $2 AND ($3::timestamptz IS NULL OR s.starts_at < $3)';
  const params = [String(id), cutoff, before];
  const { rows: [count] } = await careQuery(`SELECT count(*)::int AS total FROM vph.consultation_slots s WHERE ${where}`, params);
  const { rows } = await careQuery(`SELECT ${slotColumns}, ${bookingColumns},
      EXISTS (SELECT 1 FROM vph.appointments h WHERE h.slot_id=s.id AND h.booking_state='held'
        AND h.cancelled_at IS NULL AND h.hold_expires_at > clock_timestamp()) AS "paymentHeld"
    FROM vph.consultation_slots s ${activeJoins} WHERE ${where}
    ORDER BY s.starts_at, s.id OFFSET $4 LIMIT $5`, [...params, (page - 1) * limit, limit]);
  return { slots: rows.map(({ paymentHeld, ...slot }) => toSlot(paymentHeld ? { ...slot, status: 'held' } : slot)), total: count.total };
}

export async function nextBookableSlots(profileIds, cutoff) {
  if (!profileIds.length) return new Map();
  const { rows } = await careQuery(`SELECT DISTINCT ON (s.doctor_profile_id) s.doctor_profile_id AS id,
    s.starts_at AS "startsAt", s.mode, s.fee_pkr AS "feePkr" FROM vph.consultation_slots s
    WHERE s.doctor_profile_id = ANY($1::text[]) AND s.starts_at >= $2 AND ${bookable}
    ORDER BY s.doctor_profile_id, s.starts_at, s.id`, [profileIds, cutoff]);
  return new Map(rows.map(({ id, ...slot }) => [id, slot]));
}

export async function patientBookingHistory(patient, { page, limit, status = 'all', startsFrom = null, startsBefore = null }) {
  const { rows: [{ total, records }] } = await careQuery(`WITH history AS (
    SELECT s.id AS "slotId", a.id AS "bookingId", d.id AS "doctorProfileId",
    d.professional_name AS "professionalName", s.starts_at AS "startsAt", s.ends_at AS "endsAt",
    s.mode, coalesce(a.fee_at_booking_minor / 100,p.amount_minor / 100,s.fee_pkr) AS "feePkr",
    s.ends_at + (CASE WHEN a.fee_at_booking_minor IS NOT NULL OR p.paid_at IS NOT NULL THEN $4::int ELSE $5::int END)
      * interval '1 millisecond' AS "startCutoffAt", s.clinic_address AS "clinicAddress", 'PKR' AS currency,
    a.reason, a.booked_at AS "bookedAt", a.shared_case->>'caseId' AS "sharedCaseId",
    CASE WHEN a.cancelled_at IS NOT NULL THEN 'cancelled'
      WHEN a.booking_state='held' AND a.hold_expires_at <= statement_timestamp() THEN 'expired'
      ELSE a.booking_state END AS "bookingStatus", a.hold_expires_at AS "holdExpiresAt",
    CASE WHEN a.cancelled_at IS NULL AND a.booking_state='confirmed' THEN coalesce(c.status, 'scheduled') END AS "consultationStatus",
    a.cancelled_at AS "cancelledAt", a.cancellation_reason AS "cancellationReason"
    FROM vph.appointments a JOIN vph.consultation_slots s ON s.id = a.slot_id
    JOIN vph.doctor_profiles d ON d.id = s.doctor_profile_id
    LEFT JOIN vph.consultations c ON c.appointment_id = a.id
    LEFT JOIN vph.appointment_payments p ON p.appointment_id=a.id
    WHERE a.patient_id = $1 AND ($6::timestamptz IS NULL OR s.starts_at >= $6)
      AND ($7::timestamptz IS NULL OR s.starts_at < $7)
    ), matching AS (
      SELECT * FROM history WHERE $8='all' OR coalesce("consultationStatus", "bookingStatus")=$8
    ), paged AS (
      SELECT * FROM matching ORDER BY "startsAt" DESC, "bookingId" DESC OFFSET $2 LIMIT $3
    ) SELECT (SELECT count(*)::int FROM matching) AS total,
      ARRAY(SELECT to_jsonb(p) FROM paged p ORDER BY p."startsAt" DESC, p."bookingId" DESC) AS records`,
  [String(patient), (page - 1) * limit, limit, paidNoShowGraceMs(), CONSULTATION_GRACE_PERIOD_MS, startsFrom, startsBefore, status]);
  return { appointments: records.map((row) => {
    if (row.cancelledAt) return row;
    const { cancelledAt, cancellationReason, ...active } = row;
    return active;
  }), total };
}

export async function consultationSlots({ user, perspective, status, after, before, oldestFirst, manualNoShow = true,
  includePendingNoShows = false, page = 1, limit, startsFrom = null, startsBefore = null }) {
  const accountColumn = perspective === 'doctor' ? 's.doctor_id' : 'a.patient_id';
  const where = `a.id IS NOT NULL AND ($1::text IS NULL OR ${accountColumn} = $1)
    AND ($2::text IS NULL OR coalesce(c.status, 'scheduled') = $2)
    AND ($3::timestamptz IS NULL OR s.ends_at >= $3 OR ($6::boolean AND ${paidBookingCondition}))
    AND ($4::timestamptz IS NULL OR s.ends_at < $4)
    AND ($5::boolean OR NOT ${paidBookingCondition})
    AND ($7::timestamptz IS NULL OR s.starts_at >= $7) AND ($8::timestamptz IS NULL OR s.starts_at < $8)`;
  const params = [user == null ? null : String(user), status === 'all' ? null : status ?? null, after ?? null,
    before ?? null, manualNoShow, includePendingNoShows, startsFrom, startsBefore];
  const joins = `FROM vph.consultation_slots s ${activeJoins} WHERE ${where}`;
  const direction = oldestFirst ? 'ASC' : 'DESC';
  const { rows } = await careQuery(`SELECT ${slotColumns}, ${bookingColumns} ${joins}
    ORDER BY ${before ? 's.ends_at' : 's.starts_at'} ${direction}, s.id ${direction}
    OFFSET $9 LIMIT $10`, [...params, limit ? (page - 1) * limit : 0, limit ?? null]);
  let total = rows.length;
  if (limit) {
    const { rows: [count] } = await careQuery(`SELECT count(*)::int AS total ${joins}`, params);
    total = count.total;
  }
  return { slots: rows.map(toSlot), total };
}

export async function patientScheduleOverview(patient, cutoff) {
  const { rows: [counts] } = await careQuery(`
    SELECT (count(*) FILTER (WHERE coalesce(c.status, 'scheduled') = 'scheduled' AND s.ends_at >= $2))::int AS upcoming,
      (count(*) FILTER (WHERE c.status = 'completed'))::int AS completed
    FROM vph.appointments a JOIN vph.consultation_slots s ON s.id = a.slot_id
    LEFT JOIN vph.consultations c ON c.appointment_id = a.id
    WHERE a.patient_id = $1 AND a.cancelled_at IS NULL AND a.booking_state='confirmed'
  `, [String(patient), cutoff]);
  const { rows: [next] } = await careQuery(`
    SELECT s.starts_at AS "startsAt", s.ends_at AS "endsAt", s.mode,
      d.professional_name AS "doctorName", d.specialty
    FROM vph.appointments a JOIN vph.consultation_slots s ON s.id = a.slot_id
    JOIN vph.doctor_profiles d ON d.id = s.doctor_profile_id
    LEFT JOIN vph.consultations c ON c.appointment_id = a.id
    WHERE a.patient_id = $1 AND a.cancelled_at IS NULL AND a.booking_state='confirmed'
      AND coalesce(c.status, 'scheduled') = 'scheduled' AND s.ends_at >= $2
    ORDER BY s.starts_at, s.id LIMIT 1
  `, [String(patient), cutoff]);
  return { ...counts, next: next ?? null };
}

export async function doctorScheduleOverview(doctor, profileId, cutoff) {
  const { rows: [counts] } = await careQuery(`
    SELECT (count(*) FILTER (WHERE c.status = 'in-progress'))::int AS "inProgress",
      (count(*) FILTER (WHERE c.status = 'completed'))::int AS completed,
      (count(*) FILTER (WHERE c.status = 'completed' AND a.shared_case->>'caseId' IS NOT NULL))::int AS reviewable,
      (SELECT count(*)::int FROM vph.consultation_slots s
        WHERE s.doctor_id = $1 AND s.doctor_profile_id = $2 AND s.status = 'available' AND s.starts_at >= $3) AS "availableSlots"
    FROM vph.appointments a LEFT JOIN vph.consultations c ON c.appointment_id = a.id
    WHERE a.doctor_id = $1 AND a.cancelled_at IS NULL AND a.booking_state='confirmed'
  `, [String(doctor), String(profileId), cutoff]);
  return counts;
}

export async function consultationStateCounts() {
  const { rows } = await careQuery(`SELECT coalesce(c.status, 'scheduled') AS status, count(*)::int AS count
    FROM vph.appointments a LEFT JOIN vph.consultations c ON c.appointment_id = a.id
    WHERE a.cancelled_at IS NULL AND a.booking_state='confirmed' GROUP BY 1`);
  return Object.fromEntries(rows.map(({ status, count }) => [status, count]));
}
