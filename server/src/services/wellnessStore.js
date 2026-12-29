import { randomBytes } from 'node:crypto';
import { queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';

const columns = `id AS "_id", title, summary, body, category, status, version,
  source_title AS "sourceTitle", source_url AS "sourceUrl",
  reviewed_at AS "editorialReviewedAt", published_at AS "publishedAt",
  to_char(edition_date, 'YYYY-MM-DD') AS "editionDate", updated_at AS "updatedAt"`;

async function sql(text, values) {
  const result = await queryPostgres(text, values);
  if (!result) throw new AppError('PostgreSQL wellness storage is unavailable.', 503);
  return result.rows;
}

export async function listArticles({ status, category, search, page, limit, orderByPublication }) {
  const offset = (page - 1) * limit;
  const filter = `WHERE ($1::text IS NULL OR status = $1)
    AND ($2::text IS NULL OR category = $2)
    AND (strpos(lower(title), lower($3)) > 0 OR strpos(lower(summary), lower($3)) > 0)`;
  const params = [status ?? null, category ?? null, search];
  const order = orderByPublication
    ? "COALESCE(edition_date, (published_at AT TIME ZONE 'Asia/Karachi')::date) DESC NULLS LAST, published_at DESC NULLS LAST"
    : 'updated_at DESC';
  const [records, [{ total }]] = await Promise.all([
    sql(`SELECT ${columns} FROM vph.wellness_articles ${filter}
          ORDER BY ${order}, id DESC LIMIT $4 OFFSET $5`, [...params, limit, offset]),
    sql(`SELECT count(*)::int AS total FROM vph.wellness_articles ${filter}`, params),
  ]);
  return { records, total };
}

export async function findArticle(id, publishedOnly) {
  const [record] = await sql(`SELECT ${columns} FROM vph.wellness_articles
    WHERE id = $1 AND (NOT $2::boolean OR status = 'published')`, [id.toLowerCase(), publishedOnly]);
  return record;
}

export async function saveDraft(input, actor) {
  const { title, summary, body, category, sourceTitle, sourceUrl, creationKey } = input;
  const [created] = await sql(`INSERT INTO vph.wellness_articles
    (id, title, summary, body, category, source_title, source_url, created_by, updated_by, creation_key)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9)
    ON CONFLICT (created_by, creation_key) DO NOTHING RETURNING ${columns}`,
  [randomBytes(12).toString('hex'), title, summary, body, category, sourceTitle, sourceUrl, String(actor), creationKey]);
  if (created) return created;
  const [existing] = await sql(`SELECT ${columns} FROM vph.wellness_articles
    WHERE created_by = $1 AND creation_key = $2`, [String(actor), creationKey]);
  return existing;
}

export async function updateArticle(id, { version, status, ...content }, actor) {
  const [updated] = await sql(`UPDATE vph.wellness_articles SET
    title=$1, summary=$2, body=$3, category=$4, source_title=$5, source_url=$6,
    status=$7, updated_by=$8, updated_at=now(), version=version+1,
    reviewed_at=CASE WHEN $7='published' THEN now() END,
    reviewed_by=CASE WHEN $7='published' THEN $8 END,
    published_at=CASE WHEN $7='published' THEN COALESCE(published_at,now()) ELSE published_at END
    WHERE id=$9 AND version=$10 RETURNING ${columns}`,
  [content.title, content.summary, content.body, content.category, content.sourceTitle, content.sourceUrl,
    status, String(actor), id.toLowerCase(), version]);
  if (updated) return updated;
  if (!await findArticle(id, false)) throw new AppError('Article not found.', 404);
  return null;
}

export async function countArticlesByStatus() {
  const rows = await sql('SELECT status AS _id, count(*)::int AS count FROM vph.wellness_articles GROUP BY status');
  return Object.fromEntries(rows.map(row => [row._id || 'unclassified', row.count]));
}
