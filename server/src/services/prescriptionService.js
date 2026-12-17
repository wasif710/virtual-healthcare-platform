import { randomBytes } from 'node:crypto';
import { postgresTransaction, queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';
import { requireCompletedCare } from './clinicalDocumentAccess.js';
import { cancelFulfillmentOnRevocation, pharmacyPrescriptionSummary } from './pharmacyService.js';

const details = `p.id, p.appointment_id AS "bookingId", a.slot_id AS "slotId",
  d.professional_name AS "doctorName", u.full_name AS "patientName", p.medications, p.notes, p.status, p.version,
  p.issued_at AS "issuedAt", p.revoked_at AS "revokedAt", p.revocation_reason AS "revocationReason",
  p.created_at AS "createdAt", p.updated_at AS "updatedAt", ${pharmacyPrescriptionSummary}`;
const joins = `FROM vph.prescriptions p JOIN vph.appointments a ON a.id = p.appointment_id
  JOIN vph.consultation_slots s ON s.id = a.slot_id JOIN vph.doctor_profiles d ON d.id = s.doctor_profile_id
  JOIN vph.users u ON u.id = a.patient_id LEFT JOIN vph.pharmacy_requests f ON f.prescription_id=p.id`;

async function rows(sql, values, query = queryPostgres) {
  const result = await query(sql, values);
  if (!result) throw new AppError('Prescription storage is unavailable.', 503);
  return result.rows;
}

function scope(user, perspective) {
  if (perspective === 'doctor' && !user.roles.includes('doctor')) {
    throw new AppError('Approved doctor access is required.', 403);
  }
  return perspective === 'doctor'
    ? 'a.doctor_id = $1'
    : "a.patient_id = $1 AND p.status IN ('issued','revoked')";
}

export async function listPrescriptions(user, { perspective, page, bookingId = null }) {
  const limit = 12;
  const where = scope(user, perspective);
  const [{ total, records }] = await rows(`WITH matching AS (
      SELECT ${details} ${joins} WHERE ${where} AND ($4::text IS NULL OR p.appointment_id=$4)
    ), paged AS (
      SELECT * FROM matching ORDER BY "createdAt" DESC, id DESC LIMIT $2 OFFSET $3
    )
    SELECT ARRAY(SELECT to_jsonb(r) FROM paged r ORDER BY r."createdAt" DESC, r.id DESC) AS records,
      (SELECT count(*)::int FROM matching) AS total`, [String(user._id), limit, (page - 1) * limit, bookingId]);
  return { records, pagination: { total, page, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

export async function getPrescription(user, id, perspective, query) {
  const [record] = await rows(`SELECT ${details} ${joins} WHERE ${scope(user, perspective)} AND p.id = $2${query ? ' FOR UPDATE OF p' : ''}`,
    [String(user._id), id], query);
  if (!record) throw new AppError('Prescription not found.', 404);
  return record;
}

export async function createPrescription(user, input) {
  await requireCompletedCare(user, input.slotId, input.bookingId);
  const id = randomBytes(12).toString('hex');
  const [created] = await rows(`INSERT INTO vph.prescriptions (id, appointment_id, creation_key, medications, notes)
    SELECT $1, a.id, $2, $3::jsonb, $4
    FROM vph.appointments a JOIN vph.consultations c ON c.appointment_id = a.id
    WHERE a.id = $5 AND a.slot_id = $6 AND a.doctor_id = $7 AND a.cancelled_at IS NULL AND c.status = 'completed'
    ON CONFLICT (appointment_id, creation_key) DO NOTHING RETURNING id`,
  [id, input.creationKey, JSON.stringify(input.medications), input.notes, input.bookingId, input.slotId, String(user._id)]);
  if (created) return { created: true, record: await getPrescription(user, id, 'doctor') };
  const [previous] = await rows(`SELECT p.id, p.medications = $4::jsonb AND p.notes = $5 AS matches
    FROM vph.prescriptions p JOIN vph.appointments a ON a.id = p.appointment_id
    WHERE p.appointment_id = $1 AND p.creation_key = $2 AND a.doctor_id = $3`,
  [input.bookingId, input.creationKey, String(user._id), JSON.stringify(input.medications), input.notes]);
  if (!previous?.matches) throw new AppError('The prescription changed. Refresh before continuing.', 409);
  return { created: false, record: await getPrescription(user, previous.id, 'doctor') };
}

export async function changePrescription(user, id, input) {
  return postgresTransaction(async (query) => {
    const current = await getPrescription(user, id, 'doctor', query);
    const target = { save: 'draft', issue: 'issued', revoke: 'revoked' }[input.action];
    const previous = input.action === 'revoke' ? 'issued' : 'draft';
    if (input.action !== 'save' && current.status === target && current.version === input.version + 1 &&
        (input.action !== 'revoke' || current.revocationReason === input.reason)) return current;
    if (current.status !== previous || current.version !== input.version) {
      throw new AppError('The prescription changed. Refresh before continuing.', 409);
    }
    const [updated] = await rows(`UPDATE vph.prescriptions p SET status = $4, version = version + 1, updated_at = now(),
      medications = coalesce($5::jsonb, medications), notes = coalesce($6, notes),
      issued_at = CASE WHEN $4 = 'issued' THEN now() ELSE issued_at END,
      revoked_at = CASE WHEN $4 = 'revoked' THEN now() ELSE revoked_at END,
      revocation_reason = $7
    WHERE p.id = $1 AND p.version = $2 AND p.status = $3
      AND EXISTS (SELECT 1 FROM vph.appointments a WHERE a.id = p.appointment_id AND a.doctor_id = $8)
    RETURNING p.id`,
    [id, input.version, previous, target, input.medications ? JSON.stringify(input.medications) : null,
      input.notes ?? null, input.reason ?? null, String(user._id)], query);
    if (!updated) throw new AppError('The prescription changed. Refresh before continuing.', 409);
    if (target === 'revoked') await cancelFulfillmentOnRevocation(query, id, user._id);
    return getPrescription(user, id, 'doctor', query);
  });
}
