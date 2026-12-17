import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import { getPersonalOverview } from '../services/accountOverviewService.js';
import { getDoctorsSeen } from '../services/patientReportsService.js';
import { parseReportQuery } from '../validators/reportQueries.js';
import { AppError } from '../utils/AppError.js';

const router = Router();
router.use(requireAuth);
router.get('/overview', async (req, res) => {
  if (req.user.roles.includes('admin')) {
    throw new AppError('Use the administrator workspace for platform oversight.', 403);
  }
  const data = await getPersonalOverview(req.user._id);
  return res.json({ success: true, data });
});
router.get('/doctors-seen', async (req, res) => {
  const data = await getDoctorsSeen(req.user._id, parseReportQuery(req.query, 'patient'));
  return res.json({ success: true, data });
});
export default router;
