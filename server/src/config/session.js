import session from 'express-session';
import { PostgresSessionStore, verifyPostgresSessionTable } from './postgresSessionStore.js';

export const SESSION_COOKIE_NAME = 'vh.sid';

const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;

// Reuse these options when clearing the cookie during logout.
export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  };
}

export function createSessionMiddleware() {
  const secret = process.env.SESSION_SECRET;

  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error(
      'SESSION_SECRET must contain 64 hexadecimal characters.',
    );
  }

  const store = new PostgresSessionStore(SESSION_DURATION_MS);

  return session({
    name: SESSION_COOKIE_NAME,
    secret,
    store,

    // Avoid unnecessary writes and empty visitor sessions.
    resave: false,
    saveUninitialized: false,

    // Renew the expiry while the signed-in user remains active.
    rolling: true,

    cookie: {
      ...getSessionCookieOptions(),
      maxAge: SESSION_DURATION_MS,
    },
  });
}

export async function verifySessionStorage() {
  await verifyPostgresSessionTable();
  console.log('PostgreSQL session storage is ready.');
}
