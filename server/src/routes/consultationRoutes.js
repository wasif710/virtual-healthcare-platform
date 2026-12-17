import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  listMyConsultations,
  getConsultationDetails,
  startAssignedConsultation,
  completeAssignedConsultation,
  markAssignedNoShow,
  listMessages,
  sendMessage,
} from '../controllers/consultationController.js';
import {
  startConsultationSchema,
  completeConsultationSchema,
  noShowSchema,
  consultationMessageSchema,
} from '../validators/consultationSchemas.js';

const router = Router();
router.use(requireAuth);
router.use(csrfProtection);

router.get('/mine', listMyConsultations);
router.get('/:slotId/:bookingId', getConsultationDetails);
router.get('/:slotId/:bookingId/messages', listMessages);
router.post('/:slotId/:bookingId/messages', validateRequest(consultationMessageSchema), sendMessage);
router.post(
  '/:slotId/:bookingId/start',
  requireRoles('doctor'),
  validateRequest(startConsultationSchema),
  startAssignedConsultation,
);
router.post(
  '/:slotId/:bookingId/complete',
  requireRoles('doctor'),
  validateRequest(completeConsultationSchema),
  completeAssignedConsultation,
);
router.post(
  '/:slotId/:bookingId/no-show',
  requireRoles('doctor'),
  validateRequest(noShowSchema),
  markAssignedNoShow,
);

export default router;
