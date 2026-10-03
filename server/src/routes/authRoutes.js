import { Router } from 'express';

import {
  register,
  login,
  getCurrentUser,
  logout,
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
  loginSchema,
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

router.get(
  '/me',
  requireAuth,
  getCurrentUser,
);

// Logout also works without an authenticated user,
// provided the request has a valid session CSRF token.
router.post(
  '/logout',
  csrfProtection,
  logout,
);

export default router;