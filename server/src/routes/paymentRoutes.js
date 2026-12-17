import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { AppError } from '../utils/AppError.js';
import { listPaymentHistory, paymentDetails, reconcilePayment, recordSandboxEvent, startPayment } from '../services/paymentService.js';
import { sandboxWebhook } from '../services/safepaySandbox.js';
import { patientPaidCare, requestReschedule, submitPaymentReview } from '../services/paidAppointments.js';

const id = z.string().regex(/^[a-f0-9]{24}$/i).transform((value) => value.toLowerCase());
const router = Router();
router.use(requireAuth, csrfProtection);

function bookingId(req) {
  const parsed = id.safeParse(req.params.bookingId);
  if (!parsed.success) throw new AppError('Choose a valid appointment.', 400);
  return parsed.data;
}

const page = z.string().regex(/^[1-9][0-9]{0,3}$/).default('1').transform(Number);
router.get('/history', async (req, res) => {
  const filters = input(z.object({ page }).strict(), req.query);
  res.json({ success: true, data: await listPaymentHistory(req.user._id, filters.page) });
});
router.get('/home-visits/:bookingId', async (req, res) => {
  res.json({ success: true, data: await paymentDetails(req.user._id, bookingId(req), true) });
});
router.post('/home-visits/:bookingId/checkout', async (req, res) => {
  res.json({ success: true, data: await startPayment(req.user._id, bookingId(req), true) });
});
router.post('/home-visits/:bookingId/reconcile', async (req, res) => {
  res.json({ success: true, data: await reconcilePayment(req.user._id, bookingId(req), true) });
});

router.get('/:bookingId', async (req, res) => {
  res.json({ success: true, data: await paymentDetails(req.user._id, bookingId(req)) });
});
router.post('/:bookingId/checkout', async (req, res) => {
  res.json({ success: true, data: await startPayment(req.user._id, bookingId(req)) });
});
router.post('/:bookingId/reconcile', async (req, res) => {
  res.json({ success: true, data: await reconcilePayment(req.user._id, bookingId(req)) });
});

function input(schema, value) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError('Check the appointment request and try again.', 400);
  return parsed.data;
}

router.get('/:bookingId/care', async (req, res) => {
  res.json({ success: true, data: await patientPaidCare(req.user._id, bookingId(req), input(page, req.query.page)) });
});
router.post('/:bookingId/reschedule', async (req, res) => {
  const { slotId } = input(z.object({ slotId: id }).strict(), req.body);
  res.json({ success: true, data: await requestReschedule(req.user._id, bookingId(req), slotId) });
});
router.post('/:bookingId/reviews', async (req, res) => {
  const review = input(z.object({ kind: z.enum(['dispute', 'refund']), reason: z.string().trim().min(10).max(1000) }).strict(), req.body);
  res.json({ success: true, data: await submitPaymentReview(req.user._id, bookingId(req), review) });
});

export async function safepayWebhookHandler(req, res) {
  await recordSandboxEvent(sandboxWebhook(req.body, req.get('X-SFPY-SIGNATURE')));
  res.sendStatus(204);
}

export default router;
