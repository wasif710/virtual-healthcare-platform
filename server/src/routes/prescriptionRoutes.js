import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRoles } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { AppError } from '../utils/AppError.js';
import { changePrescription, createPrescription, getPrescription, listPrescriptions } from '../services/prescriptionService.js';
import { changePharmacyFulfillment, requestPharmacyFulfillment } from '../services/pharmacyService.js';

const id = z.string().regex(/^[a-f0-9]{24}$/i).transform((value) => value.toLowerCase());
const short = z.string().trim().min(1).max(120);
const prescription = {
  medications: z.array(z.object({
    name: short, dose: short, frequency: short, duration: short,
    instructions: z.string().trim().max(500).default(''),
  }).strict()).min(1).max(12),
  notes: z.string().trim().max(2000).default(''),
};
const create = z.object({ slotId: id, bookingId: id, creationKey: z.uuid(), ...prescription }).strict();
const version = z.number().int().min(1);
const change = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), version, ...prescription }).strict(),
  z.object({ action: z.literal('issue'), version }).strict(),
  z.object({ action: z.literal('revoke'), version, reason: z.string().trim().min(10).max(500) }).strict(),
]);
const perspective = z.enum(['doctor', 'patient']).default('patient');
const listQuery = z.object({ perspective, bookingId: id.optional(), page: z.string().regex(/^[1-9]\d{0,4}$/).default('1').transform(Number) }).strict();
const detailQuery = z.object({ perspective }).strict();
const router = Router();

function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError('Choose valid prescription details.', 400);
  return result.data;
}

router.use(requireAuth, csrfProtection);
router.get('/', async (req, res) => {
  res.json({ success: true, data: await listPrescriptions(req.user, parse(listQuery, req.query)) });
});
router.get('/:id', async (req, res) => {
  const query = parse(detailQuery, req.query);
  const record = await getPrescription(req.user, parse(id, req.params.id), query.perspective);
  res.json({ success: true, data: { record } });
});
router.post('/', requireRoles('doctor'), validateRequest(create), async (req, res) => {
  const { created, record } = await createPrescription(req.user, req.validatedBody);
  res.status(created ? 201 : 200).json({ success: true, data: { record } });
});
router.post('/:id/pharmacy', validateRequest(z.object({}).strict()), async (req, res) => {
  const record = await requestPharmacyFulfillment(req.user._id, parse(id, req.params.id));
  res.json({ success: true, data: { record } });
});
router.patch('/:id/pharmacy', validateRequest(z.object({ version }).strict()), async (req, res) => {
  const record = await changePharmacyFulfillment(req.user._id, parse(id, req.params.id),
    { ...req.validatedBody, status: 'cancelled' }, String(req.user._id));
  res.json({ success: true, data: { record } });
});
router.patch('/:id', requireRoles('doctor'), validateRequest(change), async (req, res) => {
  const record = await changePrescription(req.user, parse(id, req.params.id), req.validatedBody);
  res.json({ success: true, data: { record } });
});
export default router;
