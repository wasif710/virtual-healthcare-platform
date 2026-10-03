import { Router } from 'express';

import {
  getSpecialties,
  getMyApplication,
  submitMyApplication,
} from '../controllers/doctorController.js';

import { requireAuth } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { doctorApplicationSchema } from '../validators/doctorSchemas.js';

const router = Router();

router.get('/specialties', getSpecialties);

// A personal account is enough to apply; doctor access is not required.
router.use(requireAuth);
router.use(csrfProtection);

router.get('/application', getMyApplication);

router.post(
  '/application',
  validateRequest(doctorApplicationSchema),
  submitMyApplication,
);

export default router;