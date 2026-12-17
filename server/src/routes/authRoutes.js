import { Router } from 'express';
import argon2 from 'argon2';
import { recoverPasswordWithCode } from '../services/accountMfa.js';

import {
  register,
  login,
  getCurrentUser,
  logout,
  editProfile,
  beginMfa,
  confirmMfa,
  mfaStatus,
  removeMfa,
} from '../controllers/authController.js';

import { requireAuth } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';

import {
  loginLimiter,
  registrationLimiter,
  csrfTokenLimiter,
} from '../middleware/authRateLimits.js';

import {
  getCsrfToken,
  csrfProtection,
} from '../middleware/csrfProtection.js';

import {
  registerSchema,
  recoverySchema,
  loginSchema,
  profileSchema,
  mfaStartSchema,
  mfaConfirmSchema,
  mfaDisableSchema,
} from '../validators/authSchemas.js';

const router = Router();

// Authentication responses must not be cached by browsers.
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get(
  '/csrf-token',
  csrfTokenLimiter,
  getCsrfToken,
);

router.post(
  '/register',
  registrationLimiter,
  csrfProtection,
  validateRequest(registerSchema),
  register,
);

router.post(
  '/login',
  loginLimiter,
  csrfProtection,
  validateRequest(loginSchema),
  login,
);

router.post('/recover-password', loginLimiter, csrfProtection, validateRequest(recoverySchema), async (req, res) => {
  const { email, code, password } = req.validatedBody;
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  await recoverPasswordWithCode({ email, code, passwordHash });
  res.json({ success: true, data: {} });
});

router.get(
  '/me',
  requireAuth,
  getCurrentUser,
);

router.patch('/profile', requireAuth, csrfProtection, validateRequest(profileSchema), editProfile);
router.get('/mfa', requireAuth, mfaStatus);
router.post('/mfa/setup', requireAuth, csrfProtection, loginLimiter, validateRequest(mfaStartSchema), beginMfa);
router.post('/mfa/confirm', requireAuth, csrfProtection, loginLimiter, validateRequest(mfaConfirmSchema), confirmMfa);
router.post('/mfa/disable', requireAuth, csrfProtection, loginLimiter, validateRequest(mfaDisableSchema), removeMfa);

// Logout also works without an authenticated user,
// provided the request has a valid session CSRF token.
router.post(
  '/logout',
  csrfProtection,
  logout,
);

export default router;
