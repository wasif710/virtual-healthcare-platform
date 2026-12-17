import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../utils/AppError.js';
import { decideReschedule, doctorReschedules } from '../services/paidAppointments.js';
import consultationRoutes from './consultationRoutes.js';

import {
  findDoctors,
  getDoctorSlots,
  publishMySlots,
  getMySchedule,
  withdrawMySlot,
  reopenMySlot,
  createBooking,
  cancelMyBooking,
  listMyAppointments,
} from '../controllers/appointmentController.js';

import {
  requireAuth,
  requireRoles,
} from '../middleware/authMiddleware.js';

import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';

import {
  publishSlotsSchema,
  bookAppointmentSchema,
  cancelAppointmentSchema,
} from '../validators/appointmentSchemas.js';

const router = Router();

router.use('/consultations', consultationRoutes);

router.use(requireAuth);
router.use(csrfProtection);

router.get('/doctors', findDoctors);
router.get('/doctors/:profileId/slots', getDoctorSlots);
router.get('/mine', listMyAppointments);

router.get('/reschedules', requireRoles('doctor'), async (req, res) => {
  const page = z.string().regex(/^[1-9][0-9]{0,3}$/).default('1').safeParse(req.query.page);
  if (!page.success) throw new AppError('Choose a valid page.', 400);
  res.json({ success: true, data: await doctorReschedules(req.user._id, Number(page.data)) });
});
router.patch('/reschedules/:bookingId', requireRoles('doctor'), async (req, res) => {
  const id = z.string().regex(/^[a-f0-9]{24}$/i).safeParse(req.params.bookingId);
  const decision = z.object({ decision: z.enum(['approved', 'rejected']) }).strict().safeParse(req.body);
  if (!id.success || !decision.success) throw new AppError('Choose a booking and decision.', 400);
  res.json({ success: true, data: await decideReschedule(req.user._id, id.data.toLowerCase(), decision.data.decision) });
});

router.get(
  '/availability',
  requireRoles('doctor'),
  getMySchedule,
);

router.post(
  '/availability',
  requireRoles('doctor'),
  validateRequest(publishSlotsSchema),
  publishMySlots,
);

router.post(
  '/availability/:slotId/withdraw',
  requireRoles('doctor'),
  withdrawMySlot,
);

router.post(
  '/availability/:slotId/reopen',
  requireRoles('doctor'),
  reopenMySlot,
);

router.post(
  '/slots/:slotId/book',
  validateRequest(bookAppointmentSchema),
  createBooking,
);

router.post(
  '/slots/:slotId/bookings/:bookingId/cancel',
  validateRequest(cancelAppointmentSchema),
  cancelMyBooking,
);

export default router;
