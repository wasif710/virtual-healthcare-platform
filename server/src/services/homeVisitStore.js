import { randomBytes } from 'node:crypto';
import { postgresTransaction } from '../config/postgres.js';
import { homeVisitFeeMinor } from '../constants/homeVisitRules.js';
import { addCareReservations, careConflictSql, careQuery, ensureCareAvailable, lockParticipants, releaseCareReservations } from './careScheduleStore.js';

const columns = `id AS "_id", patient_id AS patient, doctor_id AS doctor,
  patient_name AS "patientName", doctor_name AS "doctorName", city, address, fee_minor AS "feeMinor",
  contact_phone AS "contactPhone", reason, preferred_times AS "preferredTimes",
  proposed_starts_at AS "proposedStartsAt", proposed_ends_at AS "proposedEndsAt",
  scheduled_at AS "scheduledAt", scheduled_ends_at AS "scheduledEndsAt", status,
  admin_escalation AS "adminEscalation", completion_note AS "completionNote",
  completed_at AS "completedAt", version, events, created_at AS "createdAt"`;

const scopeSql = `($1::text IS NULL OR id = $1) AND ($2::text IS NULL OR patient_id = $2)
  AND ($3::text IS NULL OR doctor_id = $3) AND ($4::text IS NULL OR patient_id = $4 OR doctor_id = $4)`;

function scopeValues({ id, patient, doctor, participant }) {
  return [id, patient, doctor, participant].map((value) => value == null ? null : String(value));
}

function visit(row) {
  if (!row) return null;
  return { ...row, preferredTimes: row.preferredTimes.map(({ startsAt, endsAt }) => ({
    startsAt: new Date(startsAt), endsAt: new Date(endsAt),
  })) };
}

export async function findVisit(scope) {
  const { rows: [row] } = await careQuery(`SELECT ${columns} FROM vph.home_visits WHERE ${scopeSql}`, scopeValues(scope));
  return visit(row);
}

export async function listVisits(scope, { page, limit }) {
  const scoped = scopeValues(scope);
  const { rows: [count] } = await careQuery(`SELECT count(*)::int AS total FROM vph.home_visits WHERE ${scopeSql}`, scoped);
  const { rows } = await careQuery(`SELECT ${columns} FROM vph.home_visits WHERE ${scopeSql}
    ORDER BY created_at DESC, id DESC OFFSET $5 LIMIT $6`, [...scoped, (page - 1) * limit, limit]);
  return { records: rows.map(visit), total: count.total };
}

export async function nearestHomeVisitDoctors(patientId, { city, location, preferredTimes }) {
  const { rows } = await careQuery(`WITH preferred AS (
    SELECT * FROM jsonb_to_recordset($5::jsonb) AS t("startsAt" timestamptz, "endsAt" timestamptz)
  ), ranked AS (
    SELECT d.user_id AS id, d.professional_name AS name, d.city, d.specialty,
      6371 * acos(least(1.0, greatest(-1.0,
        sin(radians($3::float8)) * sin(practice.lat) +
        cos(radians($3::float8)) * cos(practice.lat) * cos(practice.lon - radians($4::float8))
      ))) AS distance
    FROM vph.doctor_profiles d JOIN vph.users u ON u.id = d.user_id
    CROSS JOIN LATERAL (SELECT radians((d.visit_practice_location->>'latitude')::float8) AS lat,
      radians((d.visit_practice_location->>'longitude')::float8) AS lon) AS practice
    WHERE d.status='approved' AND u.account_status='active' AND NOT ('admin'=ANY(u.roles))
      AND d.user_id<>$1 AND lower(trim(d.city))=lower($2) AND d.visit_practice_location IS NOT NULL
      AND EXISTS (SELECT 1 FROM preferred t WHERE NOT ${careConflictSql('ARRAY[d.user_id, $1::text]', 't."startsAt"', 't."endsAt"')})
  ) SELECT id, name, city, specialty, round(distance::numeric, 1)::float8 AS "distanceKm"
    FROM ranked ORDER BY distance, id LIMIT 20`,
  [String(patientId), city, location.latitude, location.longitude, JSON.stringify(preferredTimes)]);
  return rows;
}

export async function createVisit(patient, doctor, input, events) {
  const id = randomBytes(12).toString('hex');
  const { rows: [created] } = await careQuery(`INSERT INTO vph.home_visits
    (id, patient_id, doctor_id, patient_name, doctor_name, city, address, contact_phone, reason, preferred_times, creation_key, events, fee_minor)
    SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12::jsonb,$13::int
    WHERE $14::int IS NULL OR $13::int=$14::int
    ON CONFLICT (patient_id, creation_key) DO NOTHING RETURNING ${columns}`,
  [id, String(patient._id), input.doctorId, patient.fullName, doctor.professionalName, input.city,
    input.address, input.contactPhone, input.reason, JSON.stringify(input.preferredTimes), input.creationKey, JSON.stringify(events),
    homeVisitFeeMinor(), input.expectedFeeMinor ?? null]);
  if (created) return visit(created);
  return findVisitByCreationKey(patient._id, input.creationKey);
}

export async function findVisitByCreationKey(patientId, creationKey) {
  const { rows: [existing] } = await careQuery(`SELECT ${columns} FROM vph.home_visits WHERE patient_id = $1 AND creation_key = $2`,
    [String(patientId), creationKey]);
  return visit(existing);
}

const changeColumns = {
  proposedStartsAt: 'proposed_starts_at', proposedEndsAt: 'proposed_ends_at',
  scheduledAt: 'scheduled_at', scheduledEndsAt: 'scheduled_ends_at',
  completionNote: 'completion_note', completedAt: 'completed_at', doctorId: 'doctor_id', doctorName: 'doctor_name',
};

export async function changeVisit(record, expectedVersion, status, changes, event) {
  return postgresTransaction(async (query) => {
    const reschedule = status === 'scheduled' && changes.scheduledAt;
    if (reschedule) await lockParticipants(query, [record.doctor, record.patient]);
    const entries = Object.entries(changes);
    const assignments = entries.map(([key], index) => `${changeColumns[key]} = $${index + 6}`);
    const { rows: [updated] } = await query(`UPDATE vph.home_visits
      SET status = $4, version = version + 1, updated_at = now(), events = events || $5::jsonb
        ${assignments.length ? ', ' + assignments.join(', ') : ''}
      WHERE id = $1 AND status = $2 AND version = $3 RETURNING ${columns}`,
    [String(record._id), record.status, expectedVersion, status, JSON.stringify([event]), ...entries.map(([, value]) => value)]);
    if (!updated) return null;
    const visitId = String(record._id);
    if (reschedule || ['completed', 'cancelled', 'rejected', 'expired'].includes(status)) {
      await releaseCareReservations(query, { visitId });
    }
    if (reschedule) {
      await ensureCareAvailable([updated.doctor, updated.patient], updated.scheduledAt, updated.scheduledEndsAt, { visitId }, query);
      await addCareReservations(query, [updated.doctor, updated.patient], updated.scheduledAt, updated.scheduledEndsAt, { visitId });
    }
    return visit(updated);
  });
}

export async function expirableVisits(now, scope) {
  const { rows } = await careQuery(`SELECT ${columns} FROM vph.home_visits WHERE ${scopeSql} AND (
    (status = 'requested' AND jsonb_array_length(preferred_times) > 0 AND NOT EXISTS (
       SELECT 1 FROM jsonb_array_elements(preferred_times) AS time(value)
       WHERE (time.value->>'endsAt')::timestamptz >= $5
    )) OR (status='requested' AND events->0 ? 'matchLocation' AND (events->-1->>'responseBy')::timestamptz <= $5)
      OR (status = 'time_proposed' AND proposed_ends_at < $5)
      OR (status = 'scheduled' AND GREATEST(scheduled_ends_at, proposed_ends_at) < $5)
  ) ORDER BY created_at, id LIMIT 100`, [...scopeValues(scope), now]);
  return rows.map(visit);
}

export async function updateVisitEscalation(id, actor, { status, note, version }) {
  const at = new Date();
  const { rows: [record] } = await careQuery(`UPDATE vph.home_visits
    SET admin_escalation = $3::jsonb, admin_oversight = admin_oversight || $4::jsonb,
        version = version + 1, updated_at = now()
    WHERE id = $1 AND version = $2 RETURNING id, version, admin_escalation AS escalation, status`,
  [String(id), version, JSON.stringify({ status, note, actor: String(actor), updatedAt: at }),
    JSON.stringify([{ status, note, actor: String(actor), at }])]);
  return record;
}

export async function homeVisitOverview({ patient, doctor, scheduledAfter }) {
  const { rows: [counts] } = await careQuery(`SELECT
    (count(*) FILTER (WHERE status IN ('requested','time_proposed')))::int AS pending,
    (count(*) FILTER (WHERE status IN ('scheduled','accepted','assigned') AND scheduled_at >= $3))::int AS scheduled
    FROM vph.home_visits WHERE ($1::text IS NULL OR patient_id = $1) AND ($2::text IS NULL OR doctor_id = $2)`,
  [patient == null ? null : String(patient), doctor == null ? null : String(doctor), scheduledAfter ?? null]);
  return counts;
}

export async function homeVisitStateCounts() {
  const { rows } = await careQuery(`SELECT status, count(*)::int AS count,
    (count(*) FILTER (WHERE admin_escalation->>'status' = 'open'))::int AS escalations
    FROM vph.home_visits GROUP BY status`);
  return {
    visits: Object.fromEntries(rows.map(({ status, count }) => [status, count])),
    escalations: rows.reduce((sum, row) => sum + row.escalations, 0),
  };
}
