import { Router } from 'express';
import { getDiseaseMap } from '../services/diseaseMapService.js';
import { z } from 'zod';

import { createDiseaseReport, findDiseaseReport, updateDiseaseReport } from '../services/diseaseReportStore.js';
import { findHealthCase } from '../services/healthStore.js';

import {
  requireAuth,
  requireRoles,
} from '../middleware/authMiddleware.js';

import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { AppError } from '../utils/AppError.js';

import {
  getConsultation,
  listConsultations,
} from '../services/consultationService.js';

import {
  CITIES,
  DISEASES,
  MINIMUM_PUBLIC_COUNT,
  pakistanMonth,
} from '../constants/diseaseMapCatalog.js';

const router = Router();

router.use(requireAuth);
router.use(csrfProtection);

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const reportSchema = z.object({
  version: z.number().int().min(0),
  disease: z.enum(DISEASES.map((item) => item.code)),
  city: z.enum(CITIES.map((item) => item.code)),
  status: z.enum(['active', 'withdrawn']),
  confirmed: z.literal(true),
}).strict();

function success(res, data, status = 200) {
  return res.status(status).json({ success: true, data });
}

function reportView(report, user) {
  if (!report) return null;

  return {
    disease: report.disease,
    city: report.city,
    status: report.status,
    version: report.version,
    reportingMonth: report.reportingMonth,
    canEdit: String(report.doctor) === String(user._id),
  };
}

async function verifiedConsultation(req) {
  const { record } = await getConsultation(
    req.user,
    req.params.slotId,
    req.params.bookingId,
  );

  if (
    record.doctorId !== String(req.user._id) ||
    record.patientId === String(req.user._id)
  ) {
    throw new AppError('Only the assigned doctor can report this case.', 403);
  }

  if (record.status !== 'completed' || !record.sharedCase?.caseId) {
    throw new AppError(
      'A completed consultation with a shared health case is required.',
      409,
    );
  }

  const exists = await findHealthCase(record.patientId, record.sharedCase.caseId);

  if (!exists) {
    throw new AppError('The linked patient case is unavailable.', 404);
  }

  return record;
}

router.get('/', async (req, res) => {
  const parsed = monthSchema.safeParse(req.query.month ?? pakistanMonth());

  if (!parsed.success) {
    throw new AppError('Choose a valid reporting month.', 400);
  }

  if (parsed.data < '2000-01' || parsed.data > pakistanMonth()) throw new AppError('Choose a reporting month from 2000 through the current month.', 400);
  const { rows, previousMonth, history } = await getDiseaseMap(parsed.data, {
    includeHistory: req.query.history === '12',
  });

  return success(res, {
    month: parsed.data,
    previousMonth,
    cities: CITIES,
    diseases: DISEASES,
    minimumCount: MINIMUM_PUBLIC_COUNT,
    rows,
    ...(history && { history }),
  });
});

router.get('/eligible', requireRoles('doctor'), async (req, res) => {
  const parsed = z.coerce.number().int().min(1).max(10000)
    .safeParse(req.query.page ?? 1);

  if (!parsed.success) {
    throw new AppError('Invalid page.', 400);
  }

  const data = await listConsultations(req.user, {
    perspective: 'doctor',
    status: 'completed',
    page: parsed.data,
    limit: 12,
  });

  // No patient IDs or clinical summaries are needed for this picker.
  return success(res, {
    records: data.records.map((record) => ({
      slotId: record.slotId,
      bookingId: record.bookingId,
      startsAt: record.startsAt,
      hasSharedCase: record.hasSharedCase,
    })),
    pagination: data.pagination,
  });
});

router.get(
  '/report/:slotId/:bookingId',
  requireRoles('doctor'),
  async (req, res) => {
    const record = await verifiedConsultation(req);

    const report = await findDiseaseReport(record.sharedCase.caseId);

    return success(res, {
      caseTitle: record.sharedCase.title,
      reportingMonth: report?.reportingMonth
        ?? pakistanMonth(new Date(record.consultation.completedAt)),
      report: reportView(report, req.user),
    });
  },
);

router.put(
  '/report/:slotId/:bookingId',
  requireRoles('doctor'),
  validateRequest(reportSchema),
  async (req, res) => {
    const record = await verifiedConsultation(req);
    const input = req.validatedBody;

    const healthCase = record.sharedCase.caseId;
    let current = await findDiseaseReport(healthCase);

    const matchesInput = (report) => (
      report &&
      String(report.doctor) === String(req.user._id) &&
      report.disease === input.disease &&
      report.city === input.city &&
      report.status === input.status
    );

    const revision = {
      actor: req.user._id,
      disease: input.disease,
      city: input.city,
      status: input.status,
      version: input.version + 1,
      recordedAt: new Date(),
    };

    if (!current) {
      if (input.version !== 0 || input.status !== 'active') {
        throw new AppError('Refresh before creating this report.', 409);
      }

      const created = await createDiseaseReport({
        healthCase,
        patient: record.patientId,
        doctor: req.user._id,
        slot: record.slotId,
        bookingId: record.bookingId,
        disease: input.disease,
        city: input.city,
        reportingMonth: pakistanMonth(new Date(record.consultation.completedAt)),
        status: 'active',
        version: 1,
        revisions: [revision],
      });
      if (created) return success(res, { report: reportView(created, req.user) }, 201);

      // A competing request may already have created this case report.
      current = await findDiseaseReport(healthCase);
    }

    if (!current || String(current.doctor) !== String(req.user._id)) {
      throw new AppError(
        'This case already has a report from another doctor.',
        409,
      );
    }

    // A retry after a lost response must not add another revision.
    if (
      matchesInput(current) &&
      (
        current.version === input.version ||
        current.version === input.version + 1
      )
    ) {
      return success(res, { report: reportView(current, req.user) });
    }

    if (current.version !== input.version) {
      throw new AppError('The report changed. Reload it before saving.', 409);
    }

    const updated = await updateDiseaseReport(current._id, req.user._id, input, revision);

    if (!updated) {
      throw new AppError('Another update occurred. Reload this report.', 409);
    }

    return success(res, { report: reportView(updated, req.user) });
  },
);

export default router;
