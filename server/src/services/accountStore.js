import { randomBytes } from 'node:crypto';
import { queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';

const fields = `id AS "_id", full_name AS "fullName", email, roles,
  account_status AS "accountStatus", session_version AS "sessionVersion",
  access_version AS "accessVersion", created_at AS "createdAt", last_login_at AS "lastLoginAt"`;

async function sql(statement, values) {
  const result = await queryPostgres(statement, values);
  if (!result) throw new Error('Account storage requires PostgreSQL.');
  return result;
}

function account(row) {
  if (!row) return null;
  return row;
}

export async function verifyAccountStorage() {
  await sql(`SELECT ${fields}, password_hash, access_history FROM vph.users LIMIT 0`);
}

export async function findAccountById(id) {
  const { rows } = await sql(`SELECT ${fields} FROM vph.users WHERE id = $1`, [String(id)]);
  return account(rows[0]);
}

export async function findAccountByEmail(email, { credentials = false } = {}) {
  const columns = credentials ? `${fields}, password_hash AS "passwordHash"` : fields;
  const { rows } = await sql(`SELECT ${columns} FROM vph.users WHERE email = $1`, [email]);
  return account(rows[0]);
}

export async function findAccountsByIds(ids) {
  if (!ids.length) return new Map();
  const { rows } = await sql(`SELECT ${fields} FROM vph.users WHERE id = ANY($1::text[])`, [ids.map(String)]);
  return new Map(rows.map((row) => [row._id, account(row)]));
}

export async function isActiveAccount(id, { excludeAdmin = false } = {}) {
  const user = await findAccountById(id);
  return user?.accountStatus === 'active' && (!excludeAdmin || !user.roles.includes('admin'));
}

export async function createAccount({ fullName, email, passwordHash }) {
  const id = randomBytes(12).toString('hex');
  const { rows } = await sql(`INSERT INTO vph.users (id, full_name, email, password_hash)
    VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING ${fields}`,
  [id, fullName, email, passwordHash]);
  return account(rows[0]);
}

export async function updateLastLogin(user, lastLoginAt) {
  const { rowCount } = await sql(`UPDATE vph.users
    SET last_login_at = GREATEST(last_login_at, $3), updated_at = now()
    WHERE id = $1 AND session_version = $2 AND account_status = 'active'`,
  [String(user._id), user.sessionVersion, lastLoginAt]);
  return rowCount === 1;
}

export async function updatePersonalProfile(user, fullName) {
  const { rows: [record] } = await sql(`UPDATE vph.users SET full_name=$3, updated_at=now()
    WHERE id=$1 AND session_version=$2 AND account_status='active' RETURNING ${fields}`,
  [user._id, user.sessionVersion, fullName]);
  if (!record) throw new AppError('Your account access changed. Sign in again.', 401);
  return { ...record, roles: user.roles };
}

export async function listAccounts({ status, search, page }) {
  const { rows: [result] } = await sql(`
    WITH filtered AS (
      SELECT ${fields} FROM vph.users
      WHERE ($1 = 'all' OR account_status = $1)
        AND ($2 = '' OR strpos(lower(full_name), lower($2)) > 0 OR strpos(lower(email), lower($2)) > 0)
    ), paged AS (
      SELECT * FROM filtered ORDER BY "createdAt" DESC, "_id" DESC OFFSET $3 LIMIT 12
    )
    SELECT (SELECT count(*)::int FROM filtered) AS total,
      COALESCE(jsonb_agg(paged ORDER BY "createdAt" DESC, "_id" DESC), '[]') AS records FROM paged
  `, [status, search ?? '', (page - 1) * 12]);
  return { total: result.total, records: result.records.map((row) => account({
    ...row, createdAt: new Date(row.createdAt), lastLoginAt: row.lastLoginAt && new Date(row.lastLoginAt),
  })) };
}

export async function accountCounts() {
  const { rows } = await sql(`SELECT account_status AS status, count(*)::int AS count,
    (count(*) FILTER (WHERE 'admin' = ANY(roles)))::int AS admins FROM vph.users GROUP BY account_status`);
  return rows;
}

export async function changeAccountStatus(id, actorId, { status, version, reason }) {
  const existing = await findAccountById(id);
  if (!existing || existing.roles.includes('admin')) {
    throw new AppError('Account unavailable or protected administrator account.', 404);
  }
  if (existing.accessVersion !== version || existing.accountStatus === status) {
    throw new AppError('Account access changed. Refresh before another update.', 409);
  }
  const event = JSON.stringify([{ actor: String(actorId), status, reason, at: new Date() }]);
  const { rows } = await sql(`UPDATE vph.users SET account_status = $2,
    access_version = access_version + 1, session_version = session_version + 1,
    access_history = access_history || $4::jsonb, updated_at = now()
    WHERE id = $1 AND access_version = $3 AND account_status IS DISTINCT FROM $2
      AND NOT ('admin' = ANY(roles)) RETURNING ${fields}`, [String(id), status, version, event]);
  if (!rows.length) throw new AppError('Account access changed. Refresh before another update.', 409);
  return account(rows[0]);
}

export async function grantAdministrator(user) {
  const { rowCount } = await sql(`UPDATE vph.users SET roles = array_append(roles, 'admin'),
    session_version = session_version + 1, access_version = access_version + 1, updated_at = now()
    WHERE id = $1 AND email = $2 AND session_version = $3 AND account_status = 'active'
      AND NOT ('admin' = ANY(roles))`, [String(user._id), user.email, user.sessionVersion]);
  return rowCount === 1;
}

export async function resetAccountPassword(user, passwordHash) {
  const { rowCount } = await sql(`UPDATE vph.users SET password_hash = $4,
    session_version = session_version + 1, updated_at = now()
    WHERE id = $1 AND email = $2 AND session_version = $3 AND account_status = 'active'`,
  [String(user._id), user.email, user.sessionVersion, passwordHash]);
  return rowCount === 1;
}
