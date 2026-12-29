import { postgresTransaction, queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';

const summary = `prescription_id AS "prescriptionId", status, version,
  requested_at AS "requestedAt", updated_at AS "updatedAt"`;

export const pharmacyPrescriptionSummary = `CASE WHEN f.prescription_id IS NOT NULL THEN jsonb_build_object(
  'status', f.status, 'version', f.version, 'requestedAt', f.requested_at, 'updatedAt', f.updated_at, 'history', COALESCE((SELECT jsonb_agg(e.value - 'actor' ORDER BY e.ordinality)
    FROM jsonb_array_elements(f.events) WITH ORDINALITY AS e(value, ordinality)), '[]'::jsonb)) END AS pharmacy`;

function event(actor, action, reason) {
  return JSON.stringify([{ actor: String(actor), action, at: new Date(), ...(reason && { reason }) }]);
}

// Lock the prescription first so dispensing, cancellation and revocation have one order.
async function withPrescription(id, patientId, run) {
  return postgresTransaction(async (query) => {
    const { rows: [prescription] } = await query(`SELECT p.status FROM vph.prescriptions p
      JOIN vph.appointments a ON a.id=p.appointment_id
      WHERE p.id=$1 AND ($2::text IS NULL OR a.patient_id=$2) FOR UPDATE OF p`, [id, patientId]);
    if (!prescription || (patientId && prescription.status === 'draft')) throw new AppError('Prescription not found.', 404);
    const { rows: [request] } = await query(`SELECT ${summary} FROM vph.pharmacy_requests WHERE prescription_id=$1`, [id]);
    return run(query, prescription, request);
  });
}

export async function requestPharmacyFulfillment(patientId, id) {
  return withPrescription(id, String(patientId), async (query, prescription, request) => {
    if (request) return request;
    if (prescription.status !== 'issued') throw new AppError('An active issued prescription is required.', 409);
    const { rows: [created] } = await query(`INSERT INTO vph.pharmacy_requests (prescription_id, events)
      VALUES ($1, $2::jsonb) RETURNING ${summary}`, [id, event(patientId, 'requested')]);
    return created;
  });
}

const prior = {
  preparing: ['requested'], fulfilled: ['preparing'], rejected: ['requested', 'preparing'], cancelled: ['requested', 'preparing'],
};

async function updateFulfillment(query, id, target, actor, action = target, reason) {
  const { rows: [record] } = await query(`UPDATE vph.pharmacy_requests
    SET status=$2, version=version+1, updated_at=now(), events=events || $3::jsonb
    WHERE prescription_id=$1 AND status=ANY($4::text[]) RETURNING ${summary}`,
  [id, target, event(actor, action, reason), prior[target]]);
  return record;
}

export function cancelFulfillmentOnRevocation(query, id, doctorId) {
  return updateFulfillment(query, id, 'cancelled', doctorId, 'prescription-revoked');
}

export function changePharmacyFulfillment(actorId, id, { status, version, reason }, patientId = null) {
  return withPrescription(id, patientId, async (query, prescription, request) => {
    if (!request) throw new AppError('Pharmacy request not found.', 404);
    if (request.status === status && request.version === version + 1) return request;
    if (prescription.status !== 'issued' || request.version !== version || !prior[status].includes(request.status)) {
      throw new AppError('The pharmacy request changed or this action is unavailable. Refresh and try again.', 409);
    }
    return updateFulfillment(query, id, status, actorId, status, reason);
  });
}

export async function listPharmacyQueue(page, reference = '') {
  const limit = 20;
  const { rows } = await queryPostgres(`SELECT ${summary} FROM vph.pharmacy_requests
    WHERE strpos(prescription_id, $3) > 0
    ORDER BY (status IN ('requested','preparing')) DESC, requested_at DESC, prescription_id
    LIMIT $1 OFFSET $2`, [limit + 1, (page - 1) * limit, reference]);
  return { records: rows.slice(0, limit), hasNext: rows.length > limit };
}
