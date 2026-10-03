import { Router } from 'express';

import { getAdminOverview } from '../controllers/adminController.js';

import {
  getDoctorApplications,
  reviewDoctorApplication,
} from '../controllers/doctorController.js';

import {
  requireAuth,
  requireRoles,
} from '../middleware/authMiddleware.js';

import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { doctorReviewSchema } from '../validators/doctorSchemas.js';

const router = Router();

router.use(requireAuth);
router.use(requireRoles('admin'));
router.use(csrfProtection);

router.get('/overview', getAdminOverview);

router.get('/doctor-applications', getDoctorApplications);

router.post(
  '/doctor-applications/:applicationId/review',
  validateRequest(doctorReviewSchema),
  reviewDoctorApplication,
);

export default router;