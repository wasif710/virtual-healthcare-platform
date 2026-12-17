import { randomBytes } from 'node:crypto';
import { queryPostgres } from '../config/postgres.js';

const fields = `id AS "_id", user_id AS "user", fingerprint, input, result,
  case_creation_key AS "caseCreationKey", created_at AS "createdAt"`;

async function rows(sql, values) {
  const response = await queryPostgres(sql, values);
  if (!response) throw new Error('PostgreSQL assessment storage is unavailable.');
  return response.rows;
}

export async function storeAssessment(user, { creationKey, input, fingerprint, result, caseCreationKey }) {
  const [created] = await rows(`INSERT INTO vph.symptom_assessments (id,user_id,creation_key,fingerprint,input,result,case_creation_key)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (user_id,creation_key) DO NOTHING RETURNING ${fields}`,
  [randomBytes(12).toString('hex'), String(user), creationKey, fingerprint, input, result, caseCreationKey]);
  if (created) return created;
  const [existing] = await rows(`SELECT ${fields} FROM vph.symptom_assessments WHERE user_id=$1 AND creation_key=$2`,
    [String(user), creationKey]);
  return existing;
}

export async function findAssessment(user, id) {
  const [assessment] = await rows(`SELECT ${fields} FROM vph.symptom_assessments WHERE user_id=$1 AND id=$2`,
    [String(user), id.toLowerCase()]);
  return assessment;
}

export async function listAssessments(user, page) {
  const params = [String(user)];
  const [records, [{ total }]] = await Promise.all([
    rows(`SELECT ${fields} FROM vph.symptom_assessments WHERE user_id=$1
      ORDER BY created_at DESC,id DESC LIMIT 10 OFFSET $2`, [...params, (page - 1) * 10]),
    rows('SELECT count(*)::int AS total FROM vph.symptom_assessments WHERE user_id=$1', params),
  ]);
  return { records, total };
}

export async function findAssessmentsForCases(cases) {
  return rows(`SELECT ${fields} FROM vph.symptom_assessments
    JOIN unnest($1::text[], $2::text[]) AS shared(owner, key)
      ON (user_id,case_creation_key)=(shared.owner,shared.key)`,
  [cases.map((item) => String(item.user)), cases.map((item) => item.creationKey)]);
}
