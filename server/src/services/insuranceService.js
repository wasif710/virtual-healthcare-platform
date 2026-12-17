import { randomBytes } from 'node:crypto';
import { queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';

const fields = `i.id, i.appointment_id AS "bookingId", i.plan_name AS "planName", i.reference,
  i.request_note AS "requestNote", i.status, i.review_note AS "reviewNote", i.reviewed_at AS "reviewedAt",
  i.version, i.created_at AS "createdAt", s.starts_at AS "appointmentAt", u.full_name AS "patientName"`;
const relations = `FROM vph.insurance_requests i JOIN vph.appointments a ON a.id = i.appointment_id
  JOIN vph.consultation_slots s ON s.id = a.slot_id JOIN vph.users u ON u.id = a.patient_id`;

async function rows(sql, params) {
  const result = await queryPostgres(sql, params);
  if (!result) throw new AppError('Insurance review is unavailable.', 503);
  return result.rows;
}

export async function listInsurance({ patient, status, page }) {
  const limit = 12;
  const where = "($1::text IS NULL OR a.patient_id = $1) AND ($2 = 'all' OR i.status = $2)";
  const params = [patient ? String(patient) : null, status];
  const [records, [{ total }]] = await Promise.all([
    rows(`SELECT ${fields} ${relations} WHERE ${where} ORDER BY i.created_at DESC, i.id LIMIT $3 OFFSET $4`,
      [...params, limit, (page - 1) * limit]),
    rows(`SELECT count(*)::int AS total ${relations} WHERE ${where}`, params),
  ]);
  return { records, pagination: { total, page, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

export async function listEligibleInsuranceAppointments(patient, page) {
  const limit = 12;
  const where = `FROM vph.appointments a JOIN vph.consultation_slots s ON s.id=a.slot_id
    JOIN vph.doctor_profiles d ON d.id=s.doctor_profile_id
    WHERE a.patient_id=$1 AND a.booking_state='confirmed' AND a.cancelled_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM vph.insurance_requests i WHERE i.appointment_id=a.id)`;
  const owner = String(patient);
  const [records, [{ total }]] = await Promise.all([
    rows(`SELECT a.id AS "bookingId", s.starts_at AS "appointmentAt", d.professional_name AS "doctorName"
      ${where} ORDER BY s.starts_at DESC, a.id LIMIT $2 OFFSET $3`, [owner, limit, (page - 1) * limit]),
    rows(`SELECT count(*)::int AS total ${where}`, [owner]),
  ]);
  return { records, pagination: { total, page, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

export async function submitInsurance(patient, input) {
  const owner = String(patient);
  const [created] = await rows(`INSERT INTO vph.insurance_requests (id,appointment_id,plan_name,reference,request_note)
    SELECT $3, a.id, $4, $5, $6 FROM vph.appointments a WHERE a.id=$1 AND a.patient_id=$2 AND a.cancelled_at IS NULL AND a.booking_state='confirmed'
    ON CONFLICT (appointment_id) DO NOTHING RETURNING id`,
  [input.bookingId, owner, randomBytes(12).toString('hex'), input.planName, input.reference, input.requestNote]);
  const [record] = await rows(`SELECT ${fields} ${relations} WHERE a.id=$1 AND a.patient_id=$2`, [input.bookingId, owner]);
  if (!record) throw new AppError('Choose an available appointment from your account.', 404);
  if (record.planName !== input.planName || record.reference !== input.reference || record.requestNote !== input.requestNote) {
    throw new AppError('This appointment already has an insurance request.', 409);
  }
  return { record, created: Boolean(created) };
}

export async function reviewInsurance(admin, id, { version, status, reviewNote }) {
  const [saved] = await rows(`UPDATE vph.insurance_requests SET status=$3, review_note=$4, reviewed_by=$5,
      reviewed_at=now(), version=version+1 WHERE id=$1 AND version=$2 AND status='submitted' RETURNING id`,
  [id, version, status, reviewNote, String(admin)]);
  const [record] = await rows(`SELECT ${fields} ${relations} WHERE i.id=$1`, [id]);
  if (!record) throw new AppError('Insurance request not found.', 404);
  if (!saved && !(record.version === version + 1 && record.status === status && record.reviewNote === reviewNote)) {
    throw new AppError('The request changed. Refresh before reviewing it.', 409);
  }
  return record;
}
