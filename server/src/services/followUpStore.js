import { randomBytes } from 'node:crypto';
import { queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';

const columns = `id AS "_id", doctor, patient, slot, booking_id AS "bookingId", consultation_at AS "consultationAt",
  case_title AS "caseTitle", review_at AS "reviewAt", instructions, status, completion_note AS "completionNote",
  finalized_at AS "finalizedAt", version, created_at AS "createdAt"`;

async function sql(text, params) {
  const result = await queryPostgres(text, params);
  if (!result) throw new AppError('PostgreSQL follow-up storage is unavailable.', 503);
  return result.rows;
}

export async function findPlanForBooking(slot, bookingId) {
  const [plan] = await sql(`SELECT ${columns} FROM vph.follow_up_plans
    WHERE slot = $1 AND booking_id = $2`, [String(slot), String(bookingId)]);
  return plan;
}

export async function createPlan(plan) {
  const [created] = await sql(`INSERT INTO vph.follow_up_plans
    (id, doctor, patient, slot, booking_id, consultation_at, case_title, review_at, instructions, events)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${columns}`,
  [randomBytes(12).toString('hex'), String(plan.doctor), String(plan.patient), String(plan.slot),
    String(plan.bookingId), plan.consultationAt, plan.caseTitle, plan.reviewAt, plan.instructions, JSON.stringify(plan.events)]);
  return created;
}

export async function listPlans(user, { perspective, status, page }, now) {
  const owner = perspective === 'doctor' ? 'doctor' : 'patient';
  const offset = (page - 1) * 12;
  const scope = `WHERE ${owner} = $1`;
  const filter = `AND ($2 = 'all' OR ($2 = 'due' AND status = 'planned' AND review_at <= $3)
    OR status = $2)`;
  const params = [String(user), status, now];
  const [plans, [summary]] = await Promise.all([
    sql(`SELECT ${columns} FROM vph.follow_up_plans ${scope} ${filter}
      ORDER BY review_at, id LIMIT 12 OFFSET $4`, [...params, offset]),
    sql(`SELECT count(*) FILTER (WHERE $2 = 'all' OR ($2 = 'due' AND status = 'planned' AND review_at <= $3) OR status = $2)::int AS total,
      count(*) FILTER (WHERE status = 'planned')::int AS planned,
      count(*) FILTER (WHERE status = 'planned' AND review_at <= $3)::int AS due,
      count(*) FILTER (WHERE status = 'completed')::int AS completed
      FROM vph.follow_up_plans ${scope}`, params),
  ]);
  return { plans, ...summary };
}

export async function findDoctorPlan(id, doctor) {
  const [plan] = await sql(`SELECT ${columns} FROM vph.follow_up_plans WHERE id = $1 AND doctor = $2`, [String(id), String(doctor)]);
  return plan;
}

export async function updateDoctorPlan(id, doctor, version, changes, event) {
  const [updated] = await sql(`UPDATE vph.follow_up_plans SET
    review_at = COALESCE($4, review_at), instructions = COALESCE($5, instructions),
    status = COALESCE($6, status), completion_note = COALESCE($7, completion_note),
    finalized_at = COALESCE($8, finalized_at), version = version + 1, updated_at = now(),
    events = events || $9::jsonb
    WHERE id = $1 AND doctor = $2 AND version = $3 AND status = 'planned'
    RETURNING ${columns}`, [String(id), String(doctor), version, changes.reviewAt ?? null,
    changes.instructions ?? null, changes.status ?? null, changes.completionNote ?? null,
    changes.finalizedAt ?? null, JSON.stringify([event])]);
  return updated;
}
