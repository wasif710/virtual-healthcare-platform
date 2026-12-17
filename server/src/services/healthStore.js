import { randomBytes } from 'node:crypto';
import { queryPostgres } from '../config/postgres.js';

const profileFields = `id AS "_id", date_of_birth AS "dateOfBirth", blood_group AS "bloodGroup",
  allergy_status AS "allergyStatus", allergies, current_medications AS "currentMedications",
  existing_conditions AS "existingConditions", emergency_contact AS "emergencyContact",
  information_source AS "informationSource", version, created_at AS "createdAt", updated_at AS "updatedAt"`;

const caseFields = `id AS "_id", user_id AS "user", title, description, concern_type AS "concernType",
  symptoms_started_on AS "symptomsStartedOn", status, clinical_status AS "clinicalStatus",
  information_source AS "informationSource", closed_at AS "closedAt", closure_reason AS "closureReason",
  creation_key AS "creationKey", version, created_at AS "createdAt", updated_at AS "updatedAt"`;

const active = "status = 'open' AND clinical_status <> 'resolved'";

async function rows(sql, values) {
  const response = await queryPostgres(sql, values);
  if (!response) throw new Error('PostgreSQL health storage is unavailable.');
  return response.rows;
}

export async function findHealthProfile(user) {
  const [profile] = await rows(`SELECT ${profileFields} FROM vph.health_profiles WHERE user_id = $1`, [String(user)]);
  return profile;
}

export async function writeHealthProfile(user, details, version) {
  const values = [String(user), details.dateOfBirth, details.bloodGroup, details.allergyStatus,
    details.allergies, details.currentMedications, details.existingConditions, details.emergencyContact];
  if (version === 0) {
    const [created] = await rows(`INSERT INTO vph.health_profiles
      (user_id,date_of_birth,blood_group,allergy_status,allergies,current_medications,existing_conditions,emergency_contact,id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (user_id) DO NOTHING RETURNING ${profileFields}`,
    [...values, randomBytes(12).toString('hex')]);
    return created;
  }
  const [updated] = await rows(`UPDATE vph.health_profiles SET
    (date_of_birth,blood_group,allergy_status,allergies,current_medications,existing_conditions,emergency_contact)
    = ($2,$3,$4,$5,$6,$7,$8), version=version+1, updated_at=now()
    WHERE user_id=$1 AND version=$9 RETURNING ${profileFields}`, [...values, version]);
  return updated;
}

export async function findHealthCase(user, id, { open = false } = {}) {
  const [record] = await rows(`SELECT ${caseFields} FROM vph.health_cases
    WHERE user_id=$1 AND id=$2 AND (NOT $3::boolean OR status='open')`,
  [String(user), id.toLowerCase(), open]);
  return record;
}

export async function createHealthCase(user, input) {
  const [record] = await rows(`INSERT INTO vph.health_cases (id,user_id,creation_key,title,description,concern_type,symptoms_started_on)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (user_id,creation_key) DO NOTHING RETURNING ${caseFields}`,
  [randomBytes(12).toString('hex'), String(user), input.creationKey, input.title, input.description,
    input.concernType, input.symptomsStartedOn]);
  if (record) return { record, created: true };
  const [existing] = await rows(`SELECT ${caseFields} FROM vph.health_cases WHERE user_id=$1 AND creation_key=$2`,
    [String(user), input.creationKey]);
  return { record: existing, created: false };
}

export async function listHealthCases(user, { status, page, limit }) {
  const filter = "user_id=$1 AND ($2='all' OR status=$2)";
  const params = [String(user), status];
  const [records, [counts]] = await Promise.all([
    rows(`SELECT ${caseFields} FROM vph.health_cases WHERE ${filter}
      ORDER BY created_at DESC,id DESC LIMIT $3 OFFSET $4`, [...params, limit, (page - 1) * limit]),
    rows(`SELECT (count(*) FILTER (WHERE $2='all' OR status=$2))::int AS total,
      (count(*) FILTER (WHERE ${active}))::int AS "activeCaseCount" FROM vph.health_cases WHERE user_id=$1`, params),
  ]);
  return { records, ...counts };
}

export async function closeHealthCase(user, id, { version, closureReason }) {
  const [record] = await rows(`UPDATE vph.health_cases SET status='closed', closed_at=now(), closure_reason=$4,
    version=version+1, updated_at=now()
    WHERE user_id=$1 AND id=$2 AND version=$3 AND status='open' AND clinical_status IN ('not-assessed','resolved')
    RETURNING ${caseFields}`, [String(user), id.toLowerCase(), version, closureReason]);
  return record;
}

export async function reviewHealthCase(user, id, version, review) {
  const [record] = await rows(`UPDATE vph.health_cases SET clinical_status=$4, clinical_reviews=clinical_reviews || $6::jsonb,
    version=version+1, updated_at=now()
    WHERE user_id=$1 AND id=$2 AND version=$3 AND status='open' AND clinical_status=$5 RETURNING ${caseFields}`,
  [String(user), id, version, review.toStatus, review.fromStatus, JSON.stringify([review])]);
  return record;
}

export async function healthOverview(user) {
  const [cases, [state]] = await Promise.all([
    rows(`SELECT id AS "_id", title, concern_type AS "concernType", clinical_status AS "clinicalStatus", updated_at AS "updatedAt"
      FROM vph.health_cases WHERE user_id=$1 AND ${active} ORDER BY updated_at DESC,id DESC LIMIT 3`, [String(user)]),
    rows(`SELECT (SELECT count(*)::int FROM vph.health_cases WHERE user_id=$1 AND ${active}) AS "activeCaseCount",
      EXISTS (SELECT 1 FROM vph.health_profiles WHERE user_id=$1) AS profile`, [String(user)]),
  ]);
  return { cases, ...state };
}

export async function findSharedCaseKeys(links) {
  return rows(`SELECT h.id AS "_id", h.user_id AS "user", h.creation_key AS "creationKey"
    FROM vph.health_cases h JOIN unnest($1::text[], $2::text[]) AS shared(id, owner)
      ON (h.id,h.user_id)=(shared.id,shared.owner)`,
  [links.map((item) => String(item.caseId)), links.map((item) => String(item.patientId))]);
}
