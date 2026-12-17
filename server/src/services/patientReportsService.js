import { queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';

export async function getDoctorsSeen(patientId, { page = 1, limit = 20 } = {}) {
  const result = await queryPostgres(`
    WITH doctors AS (
      SELECT s.doctor_id AS id, coalesce(d.professional_name, u.full_name) AS "professionalName", d.specialty,
        (count(*) FILTER (WHERE s.service_type IN ('online','in-person')))::int AS consultations,
        (count(*) FILTER (WHERE s.service_type = 'home-visit'))::int AS "homeVisits",
        max(s.service_at) AS "lastServiceAt"
      FROM vph.completed_services s JOIN vph.users u ON u.id = s.doctor_id
      LEFT JOIN vph.doctor_profiles d ON d.user_id = s.doctor_id
      WHERE s.patient_id = $1
      GROUP BY s.doctor_id, d.professional_name, d.specialty, u.full_name
    ), paged AS (
      SELECT * FROM doctors ORDER BY "lastServiceAt" DESC, id LIMIT $2 OFFSET $3
    )
    SELECT ARRAY(SELECT to_jsonb(p) FROM paged p ORDER BY p."lastServiceAt" DESC, p.id) AS records,
      (SELECT count(*)::int FROM doctors) AS total
  `, [String(patientId), limit, (page - 1) * limit]);
  if (!result) throw new AppError('PostgreSQL reports are unavailable.', 503);
  const { records, total } = result.rows[0];
  return { records, pagination: { page, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}
