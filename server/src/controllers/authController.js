import {
  registerUser,
  verifyCredentials,
  createLoginSession,
  destroyLoginSession,
  toPublicUser,
} from '../services/authService.js';
import { updatePersonalProfile } from '../services/accountStore.js';
import { disableMfa, enableMfa, getMfaStatus, startMfaEnrollment, verifyLoginMfa } from '../services/accountMfa.js';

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
  if (!await verifyLoginMfa(user, req.validatedBody.code)) {
    return res.status(401).json({ success: false, code: 'MFA_REQUIRED', message: 'Enter your authenticator or recovery code.' });
  }
  const sessionData = await createLoginSession(req, user);

  return res.status(200).json({
    success: true,
    message: 'You are now logged in.',
    data: sessionData,
  });
}

export async function editProfile(req, res) {
  const user = await updatePersonalProfile(req.user, req.validatedBody.fullName);
  return res.json({ success: true, data: { user: toPublicUser(user) } });
}

export async function mfaStatus(req, res) {
  return res.json({ success: true, data: await getMfaStatus(req.user._id) });
}

export async function beginMfa(req, res) {
  const user = await verifyCredentials({ email: req.user.email, password: req.validatedBody.password });
  return res.json({ success: true, data: await startMfaEnrollment(req, user) });
}

export async function confirmMfa(req, res) {
  const { version, recoveryCodes } = await enableMfa(req, req.user, req.validatedBody.code);
  const session = await createLoginSession(req, { ...req.user, sessionVersion: version });
  return res.json({ success: true, data: { ...session, recoveryCodes } });
}

export async function removeMfa(req, res) {
  const user = await verifyCredentials({ email: req.user.email, password: req.validatedBody.password });
  const version = await disableMfa(user, req.validatedBody.code);
  const session = await createLoginSession(req, { ...user, sessionVersion: version });
  return res.json({ success: true, data: session });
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
