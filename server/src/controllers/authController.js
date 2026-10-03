import {
  registerUser,
  verifyCredentials,
  createLoginSession,
  destroyLoginSession,
  toPublicUser,
} from '../services/authService.js';

import {
  SESSION_COOKIE_NAME,
  getSessionCookieOptions,
} from '../config/session.js';

export async function register(req, res) {
  const user = await registerUser(req.validatedBody);

  return res.status(201).json({
    success: true,
    message: 'Account created successfully. Please log in.',
    data: {
      user: toPublicUser(user),
    },
  });
}

export async function login(req, res) {
  const user = await verifyCredentials(req.validatedBody);
  const sessionData = await createLoginSession(req, user);

  return res.status(200).json({
    success: true,
    message: 'You are now logged in.',
    data: sessionData,
  });
}

export function getCurrentUser(req, res) {
  return res.status(200).json({
    success: true,
    data: {
      user: toPublicUser(req.user),
    },
  });
}

export async function logout(req, res) {
  await destroyLoginSession(req);

  res.clearCookie(
    SESSION_COOKIE_NAME,
    getSessionCookieOptions(),
  );

  return res.status(200).json({
    success: true,
    message: 'You have been logged out.',
  });
}