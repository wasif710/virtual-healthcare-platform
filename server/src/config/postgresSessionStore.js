import session from 'express-session';
import { queryPostgres } from './postgres.js';

async function run(sql, params) {
  const result = await queryPostgres(sql, params);
  if (!result) throw new Error('PostgreSQL session storage requires DATABASE_URL.');
  return result;
}

export async function verifyPostgresSessionTable() {
  await run('SELECT sid, sess, expire FROM vph.sessions LIMIT 0');
}

export class PostgresSessionStore extends session.Store {
  constructor(ttlMs) {
    super();
    this.ttlMs = ttlMs;
    this.nextPrune = 0;
  }

  expiresAt(data) {
    return data.cookie?.expires ? new Date(data.cookie.expires) : new Date(Date.now() + this.ttlMs);
  }

  get(sid, callback) {
    run('SELECT sess FROM vph.sessions WHERE sid = $1 AND expire > now()', [sid])
      .then(result => callback(null, result.rows[0]?.sess ?? null), callback);
  }

  set(sid, data, callback = () => {}) {
    run(`
      INSERT INTO vph.sessions (sid, sess, expire) VALUES ($1, $2::jsonb, $3)
      ON CONFLICT (sid) DO UPDATE SET sess = EXCLUDED.sess, expire = EXCLUDED.expire
    `, [sid, JSON.stringify(data), this.expiresAt(data)])
      .then(() => {
        this.pruneExpired();
        callback();
      }, callback);
  }

  touch(sid, data, callback = () => {}) {
    run('UPDATE vph.sessions SET expire = $2 WHERE sid = $1 AND expire > now()', [sid, this.expiresAt(data)])
      .then(() => callback(), callback);
  }

  destroy(sid, callback = () => {}) {
    run('DELETE FROM vph.sessions WHERE sid = $1', [sid])
      .then(() => callback(), callback);
  }

  pruneExpired() {
    if (Date.now() < this.nextPrune) return;
    this.nextPrune = Date.now() + 15 * 60 * 1000;
    void run('DELETE FROM vph.sessions WHERE expire <= now()')
      .catch(() => console.error('Could not prune expired PostgreSQL sessions.'));
  }
}
