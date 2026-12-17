import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { postgresTransaction, queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// Encode the authenticator secret in the standard manual-entry format.
function base32(bytes) {
  let bits = 0, value = 0, encoded = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      encoded += alphabet[(value >>> bits) & 31];
    }
  }
  if (bits) encoded += alphabet[(value << (5 - bits)) & 31];
  return encoded;
}

function key() {
  const password = process.env.MFA_ENCRYPTION_KEY || process.env.SESSION_SECRET;
  if (!/^[a-f0-9]{64}$/i.test(password ?? '')) throw new AppError('Authenticator settings are unavailable.', 503);
  return createHmac('sha256', Buffer.from(password, 'hex')).update('vph/totp-at-rest/v1').digest();
}

function encrypt(secret, userId) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), nonce);
  cipher.setAAD(Buffer.from(userId));
  const value = Buffer.concat([cipher.update(secret), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), value]).toString('base64');
}

function decrypt(ciphertext, userId) {
  const blob = Buffer.from(ciphertext, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', key(), blob.subarray(0, 12));
  cipher.setAAD(Buffer.from(userId));
  cipher.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([cipher.update(blob.subarray(28)), cipher.final()]);
}

// Check the current time step and one adjacent step for clock skew.
function verifyCounter(ciphertext, userId, input, now = Date.now()) {
  if (!/^\d{6}$/.test(input ?? '')) return null;
  const secret = decrypt(ciphertext, userId);
  const step = Math.floor(now / 30000);
  for (const counter of [step, step - 1, step + 1]) {
    const buffer = Buffer.alloc(8);
    buffer.writeBigUInt64BE(BigInt(counter));
    const digest = createHmac('sha1', secret).update(buffer).digest();
    const offset = digest.at(-1) & 15;
    const code = String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
    if (timingSafeEqual(Buffer.from(code), Buffer.from(input))) return counter;
  }
  return null;
}

const recoveryHash = (code) => createHash('sha256').update(code).digest('hex');
const invalidCode = () => new AppError('Enter a valid unused authenticator or recovery code.', 401);

export async function getMfaStatus(userId) {
  const { rows: [record] } = await queryPostgres('SELECT cardinality(recovery_hashes) AS "recoveryCodesRemaining" FROM vph.account_mfa WHERE user_id=$1', [userId]);
  return record ? { enabled: true, ...record } : { enabled: false };
}

export async function startMfaEnrollment(req, user) {
  if ((await getMfaStatus(user._id)).enabled) throw new AppError('Two-step verification is already enabled.', 409);
  const secret = randomBytes(20);
  req.session.mfaEnrollment = { ciphertext: encrypt(secret, user._id), expiresAt: Date.now() + 5 * 60000 };
  return { setupKey: base32(secret) };
}

// Lock the account first so changes cannot race login or session invalidation.
async function lockActiveAccount(query, user) {
  const result = await query(`SELECT 1 FROM vph.users WHERE id=$1 AND account_status='active'
    AND session_version=$2 FOR UPDATE`, [user._id, user.sessionVersion]);
  if (!result.rowCount) throw new AppError('Your account access changed. Sign in again.', 401);
}

async function bumpVersion(query, user) {
  const { rows: [record] } = await query(`UPDATE vph.users SET session_version=session_version+1, updated_at=now()
    WHERE id=$1 RETURNING session_version AS version`, [user._id]);
  return record.version;
}

export async function enableMfa(req, user, code) {
  const pending = req.session.mfaEnrollment;
  if (!pending || pending.expiresAt <= Date.now()) throw new AppError('Setup expired. Start authenticator setup again.', 409);
  const counter = verifyCounter(pending.ciphertext, user._id, code);
  if (counter === null) throw invalidCode();
  const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(10).toString('hex'));
  const version = await postgresTransaction(async (query) => {
    await lockActiveAccount(query, user);
    const added = await query(`INSERT INTO vph.account_mfa (user_id,secret_ciphertext,last_counter,recovery_hashes)
      VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [user._id, pending.ciphertext, counter, recoveryCodes.map(recoveryHash)]);
    if (!added.rowCount) throw new AppError('Two-step verification is already enabled.', 409);
    return bumpVersion(query, user);
  });
  return { version, recoveryCodes };
}

// Consume authenticator and recovery codes under the same transaction lock.
async function consumeCode(query, user, record, input) {
  const code = input?.trim().toLowerCase();
  if (/^[a-f0-9]{20}$/.test(code ?? '')) {
    const hash = recoveryHash(code);
    if (!record.recovery_hashes.includes(hash)) throw invalidCode();
    await query('UPDATE vph.account_mfa SET recovery_hashes=array_remove(recovery_hashes,$2) WHERE user_id=$1', [user._id, hash]);
    return;
  }
  const counter = verifyCounter(record.secret_ciphertext, user._id, code);
  if (counter === null || counter <= Number(record.last_counter)) throw invalidCode();
  await query('UPDATE vph.account_mfa SET last_counter=$2 WHERE user_id=$1', [user._id, counter]);
}

export async function verifyLoginMfa(user, code) {
  return postgresTransaction(async (query) => {
    await lockActiveAccount(query, user);
    const { rows: [record] } = await query('SELECT * FROM vph.account_mfa WHERE user_id=$1', [user._id]);
    if (!record) return true;
    if (!code) return false;
    await consumeCode(query, user, record, code);
    return true;
  });
}

export async function recoverPasswordWithCode({ email, code, passwordHash }) {
  await postgresTransaction(async (query) => {
    const { rows: [user] } = await query(
      "SELECT id AS _id FROM vph.users WHERE email=$1 AND account_status='active' FOR UPDATE", [email]);
    if (!user) throw invalidCode();
    const { rows: [record] } = await query('SELECT recovery_hashes FROM vph.account_mfa WHERE user_id=$1', [user._id]);
    if (!record) throw invalidCode();
    await consumeCode(query, user, record, code);
    await query(`UPDATE vph.users SET password_hash=$2, session_version=session_version+1,
      updated_at=now() WHERE id=$1`, [user._id, passwordHash]);
  });
}

export async function disableMfa(user, code) {
  return postgresTransaction(async (query) => {
    await lockActiveAccount(query, user);
    const { rows: [record] } = await query('SELECT * FROM vph.account_mfa WHERE user_id=$1', [user._id]);
    if (!record) throw new AppError('Two-step verification is already disabled.', 409);
    await consumeCode(query, user, record, code);
    await query('DELETE FROM vph.account_mfa WHERE user_id=$1', [user._id]);
    return bumpVersion(query, user);
  });
}
