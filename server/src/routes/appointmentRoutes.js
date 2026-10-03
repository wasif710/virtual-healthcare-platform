import { Router } from 'express';

import {
  findDoctors,
  getDoctorSlots,
  publishMySlots,
  getMySchedule,
  withdrawMySlot,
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

// Every appointment endpoint requires a signed-in, active account.
router.use(requireAuth);
router.use(csrfProtection);

router.get('/doctors', findDoctors);
router.get('/doctors/:profileId/slots', getDoctorSlots);

router.get('/mine', listMyAppointments);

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
  '/slots/:slotId/book',
  validateRequest(bookAppointmentSchema),
  createBooking,
);

// The service checks whether the requester owns the booking or the slot.
router.post(
  '/slots/:slotId/bookings/:bookingId/cancel',
  validateRequest(cancelAppointmentSchema),
  cancelMyBooking,
);

export default router;