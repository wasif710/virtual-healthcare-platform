import { randomBytes } from 'node:crypto';
import { queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';
import { MINIMUM_PUBLIC_COUNT } from '../constants/diseaseMapCatalog.js';

const fields = 'id AS "_id", doctor, disease, city, status, version, reporting_month AS "reportingMonth"';

async function sql(text, params) {
  const result = await queryPostgres(text, params);
  if (!result) throw new AppError('PostgreSQL disease reporting is unavailable.', 503);
  return result.rows;
}

const publicationThreshold = 'HAVING count(DISTINCT patient) >= $2 OR bool_and(synthetic)';

export async function getPublishedDiseaseRows(month) {
  return sql(`SELECT city, disease, count(DISTINCT patient)::int AS count,
      bool_or(synthetic) AS synthetic
    FROM vph.disease_reports
    WHERE reporting_month = $1 AND status = 'active'
    GROUP BY city, disease
    ${publicationThreshold}
    ORDER BY count DESC, city, disease`, [month, MINIMUM_PUBLIC_COUNT]);
}

export async function getPublishedDiseaseHistory(from, through) {
  return sql(`SELECT reporting_month AS month, city, disease,
      count(DISTINCT patient)::int AS count, bool_or(synthetic) AS synthetic
    FROM vph.disease_reports
    WHERE reporting_month BETWEEN $1 AND $3 AND status = 'active'
    GROUP BY reporting_month, city, disease
    ${publicationThreshold}
    ORDER BY month, count DESC, city, disease`, [from, MINIMUM_PUBLIC_COUNT, through]);
}

export async function findDiseaseReport(healthCase) {
  const [record] = await sql(`SELECT ${fields} FROM vph.disease_reports WHERE health_case = $1`, [String(healthCase)]);
  return record;
}

export async function createDiseaseReport(record) {
  const [created] = await sql(`INSERT INTO vph.disease_reports
    (id, health_case, patient, doctor, slot, booking_id, disease, city, reporting_month, status, version, revisions)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    ON CONFLICT (health_case) DO NOTHING RETURNING ${fields}`,
  [randomBytes(12).toString('hex'), String(record.healthCase), String(record.patient), String(record.doctor),
    String(record.slot), String(record.bookingId), record.disease, record.city, record.reportingMonth,
    record.status, record.version, JSON.stringify(record.revisions)]);
  return created;
}

export async function updateDiseaseReport(id, doctor, { version, disease, city, status }, revision) {
  const [updated] = await sql(`UPDATE vph.disease_reports SET
    disease = $4, city = $5, status = $6, version = version + 1, updated_at = now(), revisions = revisions || $7::jsonb
    WHERE id = $1 AND doctor = $2 AND version = $3
    RETURNING ${fields}`, [String(id), String(doctor), version, disease, city, status, JSON.stringify([revision])]);
  return updated;
}
