import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { AppError } from '../utils/AppError.js';
import { listEligibleInsuranceAppointments, listInsurance, reviewInsurance, submitInsurance } from '../services/insuranceService.js';

const id = z.string().regex(/^[a-f0-9]{24}$/i).transform((value) => value.toLowerCase());
const query = z.object({
  page: z.string().regex(/^[1-9]\d{0,4}$/).default('1').transform(Number),
  status: z.enum(['all','submitted','approved','rejected']).default('all'),
}).strict();
const application = z.object({
  bookingId: id, planName: z.string().trim().min(2).max(120), reference: z.string().trim().min(2).max(80),
  requestNote: z.string().trim().max(500).default(''),
}).strict();
const decision = z.object({
  version: z.number().int().min(1), status: z.enum(['approved','rejected']),
  reviewNote: z.string().trim().min(10).max(500),
}).strict();

function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError('Choose valid insurance review details.', 400);
  return result.data;
}

export const patientInsuranceRoutes = Router();
patientInsuranceRoutes.use(requireAuth, csrfProtection);
patientInsuranceRoutes.get('/eligible-appointments', async (req, res) => {
  const { page } = parse(query.pick({ page: true }), req.query);
  res.json({ success: true, data: await listEligibleInsuranceAppointments(req.user._id, page) });
});
patientInsuranceRoutes.get('/', async (req, res) => {
  res.json({ success: true, data: await listInsurance({ ...parse(query, req.query), patient: req.user._id }) });
});
patientInsuranceRoutes.post('/', validateRequest(application), async (req, res) => {
  const { record, created } = await submitInsurance(req.user._id, req.validatedBody);
  res.status(created ? 201 : 200).json({ success: true, data: { record } });
});

// Mounted under the existing admin router's role, CSRF and audit middleware.
export const adminInsuranceRoutes = Router();
adminInsuranceRoutes.get('/', async (req, res) => {
  res.json({ success: true, data: await listInsurance(parse(query, req.query)) });
});
adminInsuranceRoutes.patch('/:id', validateRequest(decision), async (req, res) => {
  const record = await reviewInsurance(req.user._id, parse(id, req.params.id), req.validatedBody);
  res.json({ success: true, data: { record } });
});
