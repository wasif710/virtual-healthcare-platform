import { Router } from 'express';

import {
  getSpecialties,
  getMyApplication,
  submitMyApplication,
} from '../controllers/doctorController.js';

import { getDoctorOverview } from '../services/doctorOverviewService.js';

import { getDoctorReports } from '../services/doctorReportsService.js';

import { requireAuth, requireRoles } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { doctorApplicationSchema, editProfessionalProfileSchema } from '../validators/doctorSchemas.js';
import { editProfessionalProfile } from '../services/doctorService.js';
import { parseReportQuery } from '../validators/reportQueries.js';

const router = Router();

router.get('/specialties', getSpecialties);

// A personal account is enough to apply; doctor access is not required.
router.use(requireAuth);
router.use(csrfProtection);

router.get('/overview', async (req, res) => {
  const data = await getDoctorOverview(req.user);
  return res.json({ success: true, data });
});

router.get('/reports', requireRoles('doctor'), async (req, res) => {
  const data = await getDoctorReports(req.user._id, parseReportQuery(req.query, 'doctor'));
  return res.json({ success: true, data });
});

router.get('/application', getMyApplication);

router.patch('/profile', requireRoles('doctor'), validateRequest(editProfessionalProfileSchema), async (req, res) => {
  const application = await editProfessionalProfile(req.user, req.validatedBody);
  res.json({ success: true, data: { application } });
});

router.post(
  '/application',
  validateRequest(doctorApplicationSchema),
  submitMyApplication,
);

export default router;
