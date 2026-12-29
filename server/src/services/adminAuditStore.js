import { randomBytes } from 'node:crypto';
import { queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';

async function sql(text, params) {
  const result = await queryPostgres(text, params);
  if (!result) throw new AppError('PostgreSQL audit storage is unavailable.', 503);
  return result.rows;
}

export async function recordAdminAttempt({ actor, actorName, action, target, method }) {
  const id = randomBytes(12).toString('hex');
  await sql(`INSERT INTO vph.admin_audits (id, actor, actor_name, action, target, method)
             VALUES ($1,$2,$3,$4,$5,$6)`, [id, String(actor), actorName, action, target, method]);
  return id;
}

export async function finishAdminAttempt(id, responseStatus) {
  const outcome = responseStatus < 400 ? 'succeeded' : 'failed';
  await sql(`UPDATE vph.admin_audits
    SET outcome = $2, response_status = $3, finished_at = now(), updated_at = now()
    WHERE id = $1 AND outcome = 'unconfirmed'`, [id, outcome, responseStatus]);
}

export async function countUnconfirmedAudits() {
  const [{ total }] = await sql("SELECT count(*)::int AS total FROM vph.admin_audits WHERE outcome = 'unconfirmed'");
  return total;
}

export async function readAuditPage({ outcome, page, action, date }) {
  const limit = 20;
  const offset = (page - 1) * limit;
  const status = outcome === 'all' ? null : outcome;
  const filter = `WHERE ($1::text IS NULL OR outcome = $1) AND ($2::text IS NULL OR action = $2)
    AND ($3::date IS NULL OR (created_at AT TIME ZONE 'Asia/Karachi')::date = $3)`;
  const params = [status, action ?? null, date ?? null];
  const [records, [{ total }]] = await Promise.all([
      sql(`SELECT id, actor_name AS "actorName", action, target, method, outcome,
           response_status AS "responseStatus", created_at AS "createdAt", finished_at AS "finishedAt"
           FROM vph.admin_audits ${filter}
           ORDER BY created_at DESC, id DESC LIMIT $4 OFFSET $5`, [...params, limit, offset]),
      sql(`SELECT count(*)::int AS total FROM vph.admin_audits ${filter}`, params),
    ]);
  return { records, pagination: { total, page, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}
