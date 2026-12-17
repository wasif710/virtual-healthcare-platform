import { randomBytes } from 'node:crypto';
import { queryPostgres } from '../config/postgres.js';

const columns = `id AS "_id", user_id AS "user", professional_name AS "professionalName",
  registration_number AS "registrationNumber", specialty, qualification,
  experience_years AS "experienceYears", phone, city, workplace, biography, status,
  application_version AS "applicationVersion", profile_edit_version AS "profileEditVersion",
  visit_practice_location AS "visitPracticeLocation",
  submitted_at AS "submittedAt", review_history AS "reviewHistory"`;

const publicColumns = `d.id, d.user_id AS "userId", d.professional_name AS "professionalName",
  d.specialty, d.qualification, d.experience_years AS "experienceYears", d.city, d.workplace, d.biography`;

async function rows(sql, params) {
  const result = await queryPostgres(sql, params);
  if (!result) throw new Error('Doctor profile storage requires PostgreSQL.');
  return result.rows;
}

function profile(row) {
  if (!row) return null;
  return row;
}

export async function verifyDoctorProfileStorage() {
  await rows(`SELECT ${columns} FROM vph.doctor_profiles LIMIT 0`);
}

export async function findDoctorProfile({ id, userId, approved = false }) {
  const field = id != null ? 'id' : 'user_id';
  const [record] = await rows(`SELECT ${columns} FROM vph.doctor_profiles
    WHERE ${field} = $1 AND (NOT $2::boolean OR status = 'approved')`, [String(id ?? userId), approved]);
  return profile(record);
}

export async function doctorIdentities(ids, { byUser = false, approved = false } = {}) {
  if (!ids.length) return new Map();
  const field = byUser ? 'user_id' : 'id';
  const records = await rows(`SELECT ${field} AS key, professional_name AS "professionalName", specialty
    FROM vph.doctor_profiles WHERE ${field} = ANY($1::text[]) AND (NOT $2::boolean OR status = 'approved')`,
  [ids.map(String), approved]);
  return new Map(records.map((record) => [record.key, record]));
}

export async function doctorStatusCounts() {
  const records = await rows('SELECT status, count(*)::int AS count FROM vph.doctor_profiles GROUP BY status');
  return Object.fromEntries(records.map(({ status, count }) => [status, count]));
}

export async function saveDoctorApplication(userId, input, previous) {
  const values = [input.professionalName, input.registrationNumber, input.specialty,
    input.qualification, input.experienceYears, input.phone, input.city, input.workplace ?? '', input.biography];
  if (previous) {
    const [record] = await rows(`UPDATE vph.doctor_profiles
      SET (professional_name, registration_number, specialty, qualification, experience_years, phone, city, workplace, biography)
        = ($1,$2,$3,$4,$5,$6,$7,$8,$9),
        status = 'pending', application_version = application_version + 1, submitted_at = now(), updated_at = now()
      WHERE id = $10 AND application_version = $11 AND status = 'rejected' RETURNING ${columns}`,
    [...values, String(previous._id), previous.applicationVersion]);
    return profile(record);
  }

  const [record] = await rows(`INSERT INTO vph.doctor_profiles
    (professional_name, registration_number, specialty, qualification, experience_years, phone, city, workplace, biography, user_id, id, status)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'pending')
    ON CONFLICT (user_id) DO NOTHING RETURNING ${columns}`,
  [...values, String(userId), randomBytes(12).toString('hex')]);
  return profile(record);
}

export async function reviewDoctorProfile(application, review) {
  const [record] = await rows(`WITH active_applicant AS (
    SELECT id FROM vph.users WHERE id = $5 AND account_status = 'active' FOR UPDATE
  )
  UPDATE vph.doctor_profiles SET status = $3, review_history = review_history || $4::jsonb, updated_at = now()
    WHERE id = $1 AND application_version = $2 AND status = 'pending'
      AND user_id = (SELECT id FROM active_applicant)
    RETURNING ${columns}`,
  [String(application._id), review.applicationVersion, review.decision, JSON.stringify([review]), String(application.user)]);
  return profile(record);
}

// Preserve reviewed credentials and reject updates from a stale form.
export async function updateApprovedProfile(user, input) {
  const [record] = await rows(`WITH active_owner AS (
    SELECT id FROM vph.users WHERE id=$1 AND account_status='active' AND session_version=$2 FOR UPDATE
  )
  UPDATE vph.doctor_profiles SET phone=$4, city=$5, workplace=$6, biography=$7,
    visit_practice_location=CASE WHEN $8::boolean THEN $9::jsonb
      WHEN city<>$5 OR workplace<>$6 THEN NULL ELSE visit_practice_location END,
    profile_edit_version=profile_edit_version+1, updated_at=now()
  WHERE user_id=(SELECT id FROM active_owner) AND status='approved' AND profile_edit_version=$3
  RETURNING ${columns}`, [user._id, user.sessionVersion, input.version, input.phone, input.city, input.workplace, input.biography,
    input.visitPracticeLocation !== undefined, input.visitPracticeLocation ?? null]);
  return profile(record);
}

export async function doctorApplications({ status, page, limit }) {
  const [result] = await rows(`WITH filtered AS (
    SELECT ${columns} FROM vph.doctor_profiles WHERE ($1 = 'all' OR status = $1)
  ), paged AS (
    SELECT f.*, u.full_name AS "applicantName", u.email AS "applicantEmail", u.account_status AS "applicantStatus"
      FROM filtered f JOIN vph.users u ON u.id = f."user"
      ORDER BY "submittedAt", "_id" OFFSET $2 LIMIT $3
  )
  SELECT (SELECT count(*)::int FROM filtered) AS total,
    COALESCE(jsonb_agg(paged ORDER BY "submittedAt", "_id"), '[]') AS records FROM paged`,
  [status, (page - 1) * limit, limit]);
  return result;
}

export async function discoverDoctors({ specialties, city = '', name = '', excludeUser, page = 1, limit }) {
  const [result] = await rows(`WITH filtered AS (
    SELECT ${publicColumns} FROM vph.doctor_profiles d JOIN vph.users u ON u.id = d.user_id
    WHERE d.status = 'approved' AND u.account_status = 'active' AND NOT ('admin' = ANY(u.roles))
      AND ($1::text[] IS NULL OR d.specialty = ANY($1))
      AND strpos(lower(d.city), lower($2)) > 0
      AND strpos(lower(d.professional_name), lower($3)) > 0
      AND ($4::text IS NULL OR d.user_id <> $4)
  ), paged AS (
    SELECT * FROM filtered ORDER BY "professionalName" COLLATE "C", id OFFSET $5 LIMIT $6
  )
  SELECT (SELECT count(*)::int FROM filtered) AS total,
    COALESCE(jsonb_agg(paged ORDER BY "professionalName" COLLATE "C", id), '[]') AS records FROM paged`,
  [specialties ?? null, city, name, excludeUser == null ? null : String(excludeUser), limit ? (page - 1) * limit : 0, limit ?? null]);
  return result;
}
