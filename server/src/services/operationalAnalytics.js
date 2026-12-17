import { queryPostgres } from '../config/postgres.js';
import { specialtyOptions } from './symptomDoctorService.js';
import { AppError } from '../utils/AppError.js';

export async function getCompletedServiceTrends(now = new Date(), doctorId = null) {
  const { rows: [data] } = await queryPostgres(`WITH windows AS (
    SELECT grain, step, date_trunc(grain, $1::timestamptz AT TIME ZONE 'Asia/Karachi') AS current_period
    FROM (VALUES ('week', interval '1 week'), ('month', interval '1 month')) AS ranges(grain, step)
  ), periods AS (
    SELECT w.grain, p.start_at, p.start_at = w.current_period AS partial
    FROM windows w CROSS JOIN LATERAL generate_series(w.current_period - 11*w.step, w.current_period, w.step) AS p(start_at)
  ), completed AS (
    SELECT w.grain, date_trunc(w.grain, s.service_at AT TIME ZONE 'Asia/Karachi') AS start_at,
      count(*) FILTER (WHERE s.service_type='online')::int AS online,
      count(*) FILTER (WHERE s.service_type='in-person')::int AS in_person,
      count(*) FILTER (WHERE s.service_type='home-visit')::int AS home_visits
    FROM windows w JOIN vph.completed_services s
      ON s.service_at >= ((w.current_period - 11*w.step) AT TIME ZONE 'Asia/Karachi') AND s.service_at < $1
        AND ($2::text IS NULL OR s.doctor_id=$2)
    GROUP BY w.grain, 2
  ), trends AS (
    SELECT p.grain, to_char(p.start_at, 'YYYY-MM-DD') AS period, p.partial,
      coalesce(c.online,0) AS online, coalesce(c.in_person,0) AS "inPerson", coalesce(c.home_visits,0) AS "homeVisits"
    FROM periods p LEFT JOIN completed c USING (grain, start_at)
  ) SELECT
    (SELECT jsonb_agg(to_jsonb(t)-'grain' ORDER BY t.period) FROM trends t WHERE t.grain='week') AS weekly,
    (SELECT jsonb_agg(to_jsonb(t)-'grain' ORDER BY t.period) FROM trends t WHERE t.grain='month') AS monthly`, [now, doctorId]);
  return data;
}

export async function getOperationalAnalytics(user, now = new Date()) {
  if (!user.roles?.includes('admin')) throw new AppError('Administrator access required.', 403);
  const [trends, review, assessments] = await Promise.all([
    getCompletedServiceTrends(now),
    queryPostgres(`SELECT jsonb_build_object(
      'latePayments', count(*) FILTER (WHERE kind='late-payment')::int,
      'refundRequests', count(*) FILTER (WHERE kind='refund')::int,
      'disputes', count(*) FILTER (WHERE kind='dispute')::int
    ) AS "pendingPaymentReviews" FROM vph.payment_reviews WHERE status='pending'`),
    queryPostgres(`WITH recent AS (
      SELECT sa.created_at, sa.result->>'level' AS level,
        (sa.input->>'age')::int < 18 AS pediatric, sa.input->>'careContext' AS context,
        sa.input->'symptoms' AS symptoms, EXISTS(
          SELECT 1 FROM vph.health_cases hc JOIN vph.appointments a
            ON a.patient_id=hc.user_id AND a.shared_case->>'caseId'=hc.id
          WHERE hc.user_id=sa.user_id AND hc.creation_key=sa.case_creation_key
            AND a.booking_state='confirmed'
        ) AS booked
      FROM vph.symptom_assessments sa
      WHERE sa.created_at >= $1::timestamptz - interval '1 year' AND sa.created_at < $1
    )
    SELECT grain, to_char(date_trunc(grain, created_at AT TIME ZONE 'Asia/Karachi'),'YYYY-MM-DD') AS period,
      level, pediatric, context, symptoms, count(*)::int AS total,
      count(*) FILTER (WHERE booked)::int AS booked
    FROM recent CROSS JOIN (VALUES ('week'), ('month')) periods(grain)
    GROUP BY 1,2,3,4,5,6 ORDER BY 2`, [now]),
  ]);
  const symptomActivity = { weekly: {}, monthly: {}, specialties: {} };
  for (const row of assessments.rows) {
    const periods = row.grain === 'week' ? symptomActivity.weekly : symptomActivity.monthly;
    const period = periods[row.period] ??= { total: 0, booked: 0 };
    period.total += row.total;
    period.booked += row.booked;
    if (row.grain === 'month' && row.level !== 'emergency') {
      for (const specialty of specialtyOptions({ age: row.pediatric ? 0 : 18, careContext: row.context, symptoms: row.symptoms ?? [] })) {
        symptomActivity.specialties[specialty] = (symptomActivity.specialties[specialty] ?? 0) + row.total;
      }
    }
  }
  return { symptomActivity, generatedAt: now, timezone: 'Asia/Karachi', ...trends, ...review.rows[0] };
}
