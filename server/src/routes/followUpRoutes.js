import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRoles } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { AppError } from '../utils/AppError.js';
import { createFollowUp, listFollowUps, finalizeFollowUp } from '../services/followUpService.js';
const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
export const createSchema = z.object({
  slotId: objectId, bookingId: objectId, reviewAt: z.iso.datetime({ offset: true }),
  instructions: z.string().trim().min(10).max(2000),
}).strict();
export const finalizeSchema = z.discriminatedUnion('status', [
  z.object({ version: z.number().int().min(1), status: z.enum(['completed', 'cancelled']), note: z.string().trim().min(10).max(2000) }).strict(),
  z.object({ version: z.number().int().min(1), status: z.literal('planned'), reviewAt: z.iso.datetime({ offset: true }), instructions: z.string().trim().min(10).max(2000) }).strict(),
]);
const router = Router();
router.use(requireAuth, csrfProtection);
router.get('/', async (req, res) => {
  const perspective = req.query.perspective ?? 'patient';
  const status = req.query.status ?? 'planned';
  const page = req.query.page ?? '1';
  if (!['doctor', 'patient'].includes(perspective) || !['all', 'planned', 'due', 'completed', 'cancelled'].includes(status)
    || typeof page !== 'string' || !/^[1-9]\d*$/.test(page) || Number(page) > 100000) throw new AppError('Invalid follow-up filter.', 400);
  res.json({ success: true, data: await listFollowUps(req.user, { perspective, status, page: Number(page) }) });
});
router.post('/', requireRoles('doctor'), validateRequest(createSchema), async (req, res) => {
  res.status(201).json({ success: true, data: { record: await createFollowUp(req.user, req.validatedBody) } });
});
router.patch('/:id', requireRoles('doctor'), validateRequest(finalizeSchema), async (req, res) => {
  res.json({ success: true, data: { record: await finalizeFollowUp(req.user, req.params.id, req.validatedBody) } });
});
export default router;
