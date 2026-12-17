import { Router } from 'express';

import {
  getMyHealthProfile,
  saveMyHealthProfile,
  createMyHealthCase,
  listMyHealthCases,
  getMyHealthCase,
  closeMyHealthCase,
} from '../controllers/healthController.js';

import { requireAuth } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';

import {
  saveHealthProfileSchema,
  createHealthCaseSchema,
  closeHealthCaseSchema,
} from '../validators/healthSchemas.js';

const router = Router();

router.use(requireAuth);
router.use(csrfProtection);

router.get('/profile', getMyHealthProfile);

router.put(
  '/profile',
  validateRequest(saveHealthProfileSchema),
  saveMyHealthProfile,
);

router.get('/cases', listMyHealthCases);

router.post(
  '/cases',
  validateRequest(createHealthCaseSchema),
  createMyHealthCase,
);

router.get('/cases/:caseId', getMyHealthCase);

router.post(
  '/cases/:caseId/close',
  validateRequest(closeHealthCaseSchema),
  closeMyHealthCase,
);

export default router;