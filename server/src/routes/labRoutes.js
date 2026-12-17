import { Router, raw } from 'express';
import { z } from 'zod';
import { requireAuth, requireRoles } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { AppError } from '../utils/AppError.js';
import { changeLabCollection, changeLabOrder, createLabOrder, getLabOrder, getLabReport, listLabOrders, recentLabReleases, setLabReport } from '../services/labService.js';

const id = z.string().regex(/^[a-f0-9]{24}$/i).transform((value) => value.toLowerCase());
const perspective = z.enum(['doctor', 'patient']).default('patient');
const listQuery = z.object({ perspective, bookingId: id.optional(), page: z.string().regex(/^[1-9]\d{0,4}$/).default('1').transform(Number) }).strict();
const detailQuery = z.object({ perspective }).strict();
const create = z.object({
  slotId: id, bookingId: id, creationKey: z.uuid(), testName: z.string().trim().min(2).max(140),
  instructions: z.string().trim().max(1000).default(''),
}).strict();
const version = z.number().int().min(1);
const change = z.discriminatedUnion('action', [
  z.object({ action: z.literal('record'), version, result: z.string().trim().min(1).max(4000) }).strict(),
  z.object({ action: z.literal('release'), version }).strict(),
]);
const collection = z.union([
  z.object({ action: z.literal('request'), version, at: z.string().datetime({ offset: true }) }).strict(),
  z.object({ action: z.enum(['cancel', 'confirm', 'decline']), version }).strict(),
]);
const reportUpload = z.object({ version: z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(version.max(2147483647)) }).strict();
const readPdf = raw({ type: 'application/pdf', limit: '5mb', inflate: false });
const router = Router();

function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError('Choose valid lab order details.', 400);
  return result.data;
}

router.use(requireAuth, csrfProtection);
router.get('/', async (req, res) => {
  res.json({ success: true, data: await listLabOrders(req.user, parse(listQuery, req.query)) });
});
router.get('/recent-releases', async (req, res) => {
  res.json({ success: true, data: await recentLabReleases(req.user) });
});
router.get('/:id', async (req, res) => {
  const query = parse(detailQuery, req.query);
  const record = await getLabOrder(req.user, parse(id, req.params.id), query.perspective);
  res.json({ success: true, data: { record } });
});
router.get('/:id/report', async (req, res) => {
  const orderId = parse(id, req.params.id);
  const query = parse(detailQuery, req.query);
  const pdf = await getLabReport(req.user, orderId, query.perspective);
  res.attachment(`vhp-lab-report-${orderId}.pdf`);
  res.set('Content-Security-Policy', "default-src 'none'; sandbox");
  res.set('Content-Length', String(pdf.length));
  res.end(pdf);
});
router.put('/:id/report', requireRoles('doctor'), readPdf, async (req, res) => {
  if (!req.is('application/pdf')) throw new AppError('Upload a PDF report.', 415);
  const orderId = parse(id, req.params.id);
  const { version: expectedVersion } = parse(reportUpload, req.query);
  const pdf = req.body;
  if (!Buffer.isBuffer(pdf) || !/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(pdf.subarray(0, 12).toString('latin1')) ||
      !/%%EOF[\r\n\t ]*$/.test(pdf.subarray(-1024).toString('latin1'))) {
    throw new AppError('Choose a PDF with a valid header and end marker.', 400);
  }
  const record = await setLabReport(req.user, orderId, expectedVersion, pdf);
  res.json({ success: true, data: { record } });
});
router.post('/', requireRoles('doctor'), validateRequest(create), async (req, res) => {
  const { created, record } = await createLabOrder(req.user, req.validatedBody);
  res.status(created ? 201 : 200).json({ success: true, data: { record } });
});
router.patch('/:id', requireRoles('doctor'), validateRequest(change), async (req, res) => {
  const record = await changeLabOrder(req.user, parse(id, req.params.id), req.validatedBody);
  res.json({ success: true, data: { record } });
});
router.patch('/:id/collection', validateRequest(collection), async (req, res) => {
  const record = await changeLabCollection(req.user, parse(id, req.params.id), req.validatedBody);
  res.json({ success: true, data: { record } });
});
export default router;
