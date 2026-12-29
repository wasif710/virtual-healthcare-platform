import { randomBytes } from 'node:crypto';
import { queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';

const columns = `id AS "_id", patient, patient_name AS "patientName", contact_phone AS "contactPhone",
  city, address, description, status, unit_reference AS "unitReference", simulation,
  version, events, created_at AS "createdAt", updated_at AS "updatedAt"`;

async function sql(text, params) {
  const result = await queryPostgres(text, params);
  if (!result) throw new AppError('Dispatch request storage is unavailable.', 503);
  return result.rows;
}

const newStatuses = ['requested'];
const progressStatuses = ['dispatched', 'arrived'];
const closedStatuses = ['completed', 'cancelled', 'rejected'];
const groups = { new: newStatuses, progress: progressStatuses, closed: closedStatuses, active: [...newStatuses, ...progressStatuses] };

export async function listEmergencyRequests({ patient, status, page, limit, oversight, group, search, city, from, to }) {
  const offset = (page - 1) * limit;
  const filter = `WHERE ($1::text IS NULL OR patient = $1) AND ($2::text IS NULL OR status = $2)
    AND ($3::text[] IS NULL OR status = ANY($3))
    AND ($4::text IS NULL OR strpos(lower(patient_name), lower($4)) > 0 OR strpos(id, lower($4)) > 0)
    AND ($5::text IS NULL OR strpos(lower(city), lower($5)) > 0)
    AND ($6::date IS NULL OR (created_at AT TIME ZONE 'Asia/Karachi')::date >= $6)
    AND ($7::date IS NULL OR (created_at AT TIME ZONE 'Asia/Karachi')::date <= $7)`;
  const params = [patient ? String(patient) : null, status ?? null, groups[group] ?? null, search || null, city || null, from ?? null, to ?? null];
  const [records, [{ total }], [counts]] = await Promise.all([
    sql(`SELECT ${columns} FROM vph.emergency_requests ${filter}
      ORDER BY CASE WHEN $10::boolean AND status = 'requested' THEN 0 ELSE 1 END,
        created_at DESC, id DESC LIMIT $8 OFFSET $9`, [...params, limit, offset, Boolean(oversight)]),
    sql(`SELECT count(*)::int AS total FROM vph.emergency_requests ${filter}`, params),
    oversight ? sql(`SELECT
      count(*) FILTER (WHERE status = ANY($1::text[]))::int AS new,
      count(*) FILTER (WHERE status = ANY($2::text[]))::int AS progress,
      count(*) FILTER (WHERE status = ANY($3::text[]))::int AS closed
      FROM vph.emergency_requests`, [newStatuses, progressStatuses, closedStatuses]) : [],
  ]);
  return { records, total, counts };
}

export async function createEmergencyRequest(input, user) {
  const events = [{ actor: user._id, status: 'requested', note: 'Simulation request submitted.', at: new Date() }];
  const values = [randomBytes(12).toString('hex'), String(user._id), user.fullName, input.contactPhone,
    input.city, input.address, input.description, input.creationKey, JSON.stringify(events)];
  const [created] = await sql(`INSERT INTO vph.emergency_requests
    (id, patient, patient_name, contact_phone, city, address, description, creation_key, events)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
    ON CONFLICT (patient, creation_key) DO NOTHING RETURNING ${columns}`, values);
  if (created) return created;
  const [existing] = await sql(`SELECT ${columns} FROM vph.emergency_requests
    WHERE patient = $1 AND creation_key = $2`, [String(user._id), input.creationKey]);
  return existing;
}

export async function findEmergencyRequest(id, patient) {
  const [record] = await sql(`SELECT ${columns} FROM vph.emergency_requests
    WHERE id = $1 AND ($2::text IS NULL OR patient = $2)`, [id.toLowerCase(), patient ? String(patient) : null]);
  return record;
}

export async function transitionEmergencyRequest(record, changes, version, event) {
  const [updated] = await sql(`UPDATE vph.emergency_requests
    SET status = $4, unit_reference = COALESCE($5, unit_reference),
        unit_busy = COALESCE($6, unit_busy), version = version + 1, updated_at = now(),
        events = events || $7::jsonb
    WHERE id = $1 AND status = $2 AND version = $3
    RETURNING ${columns}`, [String(record._id), record.status, version, changes.status,
    changes.unitReference ?? null, changes.unitBusy ?? null, JSON.stringify([event])]);
  return updated;
}

export async function countSimulatedRequestsByStatus() {
  const rows = await sql('SELECT status AS _id, count(*)::int AS count FROM vph.emergency_requests WHERE simulation GROUP BY status');
  return Object.fromEntries(rows.map(row => [row._id || 'unclassified', row.count]));
}

export async function simulatedUnitAvailability() {
  const units = ['DEMO-01', 'DEMO-02', 'DEMO-03'];
  return sql(`SELECT unit.reference, NOT EXISTS (
      SELECT 1 FROM vph.emergency_requests e WHERE e.unit_reference=unit.reference AND e.unit_busy
    ) AS available
    FROM unnest($1::text[]) WITH ORDINALITY AS unit(reference, position)
    ORDER BY unit.position`, [units]);
}
