import { queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';
import { getCompletedServiceTrends } from './operationalAnalytics.js';

export async function getDoctorReports(doctorId, {
  historyPage = 1, patientPage = 1, limit = 50, status = 'all', repeatOnly = false,
} = {}) {
  const result = await queryPostgres(`
    WITH history AS (
      SELECT h.*, u.full_name AS patient_name
      FROM vph.appointment_history h JOIN vph.users u ON u.id = h.patient_id
      WHERE h.doctor_id = $1 AND ($2 = 'all' OR h.status = $2)
    ), counts AS (
      SELECT c.patient_id, u.full_name AS patient_name, count(*)::int AS completed_consultations
      FROM vph.completed_consultations c JOIN vph.users u ON u.id = c.patient_id
      WHERE c.doctor_id = $1
      GROUP BY c.patient_id, u.full_name
    ), patients AS (
      SELECT * FROM counts WHERE NOT $3::boolean OR completed_consultations >= 6
    )
    SELECT
      ARRAY(
        SELECT to_jsonb(h)
        FROM history h
        ORDER BY h.starts_at DESC, h.id
        LIMIT $4 OFFSET $5
      ) AS appointment_history,
      ARRAY(
        SELECT to_jsonb(p) FROM patients p
        ORDER BY p.completed_consultations DESC, p.patient_id
        LIMIT $4 OFFSET $6
      ) AS patient_consultation_counts,
      ARRAY(
        SELECT jsonb_build_object(
          'patient_id', patient_id, 'completed_visits', count(*)
        )
        FROM vph.completed_services
        WHERE doctor_id = $1
        GROUP BY patient_id
        ORDER BY count(*) DESC, patient_id
        LIMIT 50
      ) AS patient_service_counts,
      ARRAY(
        SELECT jsonb_build_object(
          'patient_id', r.patient_id, 'completed_visits', r.completed_visits, 'patient_name', u.full_name
        )
        FROM vph.repeat_patients r JOIN vph.users u ON u.id = r.patient_id
        WHERE r.doctor_id = $1
        ORDER BY r.completed_visits DESC, r.patient_id
        LIMIT 50
      ) AS repeat_patients,
      ARRAY(
        SELECT to_jsonb(w)
        FROM vph.weekly_completed_services w
        WHERE w.doctor_id = $1
        ORDER BY w.week_start DESC, w.service_type
        LIMIT 36
      ) AS weekly_completed_services,
      ARRAY(
        SELECT to_jsonb(m)
        FROM vph.monthly_completed_services m
        WHERE m.doctor_id = $1
        ORDER BY m.month_start DESC, m.service_type
        LIMIT 36
      ) AS monthly_completed_services,
      ARRAY(
        SELECT jsonb_build_object('period', week_start, 'completed', sum(completed_visits)::int)
        FROM vph.weekly_completed_services
        WHERE doctor_id = $1 AND service_type IN ('online', 'in-person')
        GROUP BY week_start ORDER BY week_start DESC LIMIT 12
      ) AS weekly_completed_consultations,
      ARRAY(
        SELECT jsonb_build_object('period', month_start, 'completed', sum(completed_visits)::int)
        FROM vph.monthly_completed_services
        WHERE doctor_id = $1 AND service_type IN ('online', 'in-person')
        GROUP BY month_start ORDER BY month_start DESC LIMIT 12
      ) AS monthly_completed_consultations,
      (SELECT count(*)::int FROM history) AS history_total,
      (SELECT count(*)::int FROM patients) AS patients_total,
      (SELECT count(*)::int FROM counts) AS patients_treated,
      (SELECT count(*)::int FROM counts WHERE completed_consultations >= 6) AS repeat_total,
      (SELECT coalesce(sum(completed_consultations), 0)::int FROM counts) AS completed_total
  `, [String(doctorId), status, repeatOnly, limit, (historyPage - 1) * limit, (patientPage - 1) * limit]);
  if (!result) throw new AppError('PostgreSQL reports are unavailable.', 503);
  const { history_total, patients_total, patients_treated, repeat_total, completed_total, ...report } = result.rows[0];
  const chartTrends = await getCompletedServiceTrends(new Date(), String(doctorId));
  return {
    ...report,
    chartTrends,
    summary: { completedConsultations: completed_total, patientsTreated: patients_treated, repeatPatients: repeat_total },
    pagination: {
      history: { page: historyPage, total: history_total, totalPages: Math.max(1, Math.ceil(history_total / limit)) },
      patients: { page: patientPage, total: patients_total, totalPages: Math.max(1, Math.ceil(patients_total / limit)) },
    },
  };
}
