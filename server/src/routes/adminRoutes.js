import { z } from 'zod';
import { AppError } from '../utils/AppError.js';
import { auditAdministratorAction } from '../middleware/auditAdministratorAction.js';
import * as workspace from '../services/adminWorkspaceService.js';
import { Router } from 'express';
import { decidePaymentReview, listPaymentReviews } from '../services/paidAppointments.js';
import { changePharmacyFulfillment, listPharmacyQueue } from '../services/pharmacyService.js';
import { simulatedUnitAvailability } from '../services/emergencyStore.js';
import { getOperationalAnalytics } from '../services/operationalAnalytics.js';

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
router.use(auditAdministratorAction('administrator.management'));

router.get('/overview', getAdminOverview);
router.get('/emergency-units', async (_req, res) => {
  res.json({ success: true, data: { units: await simulatedUnitAvailability() } });
});

router.get('/doctor-applications', getDoctorApplications);

router.post(
  '/doctor-applications/:applicationId/review',
  validateRequest(doctorReviewSchema),
  reviewDoctorApplication,
);

export const userAccessSchema = z.object({ version: z.number().int().min(0), status: z.enum(['active', 'suspended']), reason: z.string().trim().min(10).max(1000) }).strict();
export const escalationSchema = z.object({ version: z.number().int().min(1), status: z.enum(['open', 'resolved']), note: z.string().trim().min(10).max(1000) }).strict();
function query(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError('Please check the management filters.', 400);
  return { ...result.data, page: Number(result.data.page) };
}
const page = z.string().regex(/^[1-9]\d{0,4}$/).default('1');
router.get('/pharmacy-requests', async (req, res) => {
  const input = query(z.object({ page, reference: z.string().trim().max(24).regex(/^[a-f0-9]*$/i).default('') }).strict(), req.query);
  res.json({ success: true, data: await listPharmacyQueue(input.page, input.reference.toLowerCase()) });
});
const pharmacyAction = z.object({
  status: z.enum(['preparing', 'fulfilled', 'rejected']),
  reason: z.string().trim().min(3).max(300).optional(),
  version: z.number().int().min(1),
}).strict();
router.patch('/pharmacy-requests/:id', validateRequest(pharmacyAction), async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw new AppError('Choose a valid pharmacy request.', 400);
  const record = await changePharmacyFulfillment(req.user._id, req.params.id.toLowerCase(), req.validatedBody);
  res.json({ success: true, data: { record } });
});
router.get('/payment-reviews', async (req, res) => {
  const input = query(z.object({ page }).strict(), req.query);
  res.json({ success: true, data: await listPaymentReviews(input.page) });
});
const paymentReviewSchema = z.object({ status: z.enum(['approved', 'rejected']), note: z.string().trim().min(10).max(1000) }).strict();
router.patch('/payment-reviews/:bookingId/:kind', validateRequest(paymentReviewSchema), async (req, res) => {
  const { bookingId, kind } = req.params;
  if (!/^[a-f0-9]{24}$/i.test(bookingId) || !['late-payment','refund','dispute'].includes(kind)) {
    throw new AppError('Choose a valid payment review.', 400);
  }
  res.json({ success: true, data: await decidePaymentReview(req.user._id, bookingId.toLowerCase(), kind, req.validatedBody) });
});
router.get('/users', async (req, res) => {
  const input = query(z.object({ page, status: z.enum(['all', 'active', 'suspended', 'unclassified']).default('all'), search: z.string().trim().max(100).default(''),
    role: z.enum(['all', 'patient', 'doctor', 'admin']).default('all'),
    sort: z.enum(['registered', 'last-sign-in']).default('registered'),
  }).strict(), req.query);
  res.json({ success: true, data: await workspace.listManagedUsers(req.user, input) });
});
router.patch('/users/:id/access', validateRequest(userAccessSchema), async (req, res) => {
  res.json({ success: true, data: { record: await workspace.updateUserAccess(req.user, req.params.id, req.validatedBody) } });
});
router.get('/reports', async (req, res) => res.json({ success: true, data: await workspace.getSystemReport(req.user) }));
router.get('/analytics', async (req, res) => res.json({ success: true, data: await getOperationalAnalytics(req.user) }));
router.get('/audit', async (req, res) => {
  const input = query(z.object({ page, outcome: z.enum(['all', 'succeeded', 'failed', 'unconfirmed']).default('all'),
    action: z.enum(['administrator.management', 'wellness.editorial', 'emergency.simulation']).optional(),
    date: z.string().date().optional(),
  }).strict(), req.query);
  res.json({ success: true, data: await workspace.listAudit(req.user, input) });
});
router.patch('/home-visits/:id/escalation', validateRequest(escalationSchema), async (req, res) => {
  res.json({ success: true, data: { record: await workspace.setVisitEscalation(req.user, req.params.id, req.validatedBody) } });
});
export default router;
