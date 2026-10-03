import session from 'express-session';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';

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

  // Create session middleware only after the database connects.
  if (mongoose.connection.readyState !== 1) {
    throw new Error(
      'MongoDB must connect before session middleware is created.',
    );
  }

  const store = MongoStore.create({
    client: mongoose.connection.getClient(),
    dbName: mongoose.connection.name,
    collectionName: 'sessions',
    ttl: SESSION_DURATION_MS / 1000,
    autoRemove: 'native',
  });

  store.on('error', () => {
    console.error('Session storage encountered a database error.');
  });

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