import * as consultationService from '../services/consultationService.js';
import { addConsultationIdentities } from '../services/consultationIdentityService.js';
import { AppError } from '../utils/AppError.js';
import { parseHistoryRange } from '../validators/historyRange.js';

function positiveInteger(value, fallback, maximum) {
  if (value === undefined) return fallback;

  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value)
  ) {
    throw new AppError('Invalid pagination value.', 400);
  }

  const number = Number(value);

  if (!Number.isSafeInteger(number) || number > maximum) {
    throw new AppError('Pagination value is too large.', 400);
  }

  return number;
}

export async function listMyConsultations(req, res) {
  const perspective = req.query.perspective ?? 'patient';
  const status = req.query.status ?? 'all';

  if (!['patient', 'doctor'].includes(perspective)) {
    throw new AppError('Choose patient or doctor perspective.', 400);
  }

  if (
    !['all', 'scheduled', 'in-progress', 'completed', 'no-show']
      .includes(status)
  ) {
    throw new AppError('Invalid consultation status.', 400);
  }

  // The service restricts records to the authenticated participant.
  const data = await consultationService.listConsultations(req.user, {
    perspective,
    status,
    page: positiveInteger(req.query.page, 1, 100000),
    limit: positiveInteger(req.query.limit, 20, 50),
    ...parseHistoryRange(req.query),
  });

  const records = await addConsultationIdentities(data.records);

  return res.json({
    success: true,
    data: {
      ...data,
      records,
    },
  });
}

export async function getConsultationDetails(req, res) {
  // Authorization happens before identity lookup.
  const data = await consultationService.getConsultation(
    req.user,
    req.params.slotId,
    req.params.bookingId,
  );

  const [record] = await addConsultationIdentities([data.record]);

  return res.json({
    success: true,
    data: {
      ...data,
      record,
    },
  });
}

export async function startAssignedConsultation(req, res) {
  const data = await consultationService.startConsultation(
    req.user,
    req.params.slotId,
    req.params.bookingId,
    req.validatedBody,
  );

  return res.json({
    success: true,
    message: 'Consultation started.',
    data,
  });
}

export async function completeAssignedConsultation(req, res) {
  const data = await consultationService.completeConsultation(
    req.user,
    req.params.slotId,
    req.params.bookingId,
    req.validatedBody,
  );

  return res.json({
    success: true,
    message: 'Consultation summary saved.',
    data,
  });
}

export async function markAssignedNoShow(req, res) {
  const data = await consultationService.markNoShow(
    req.user,
    req.params.slotId,
    req.params.bookingId,
    req.validatedBody,
  );

  return res.json({
    success: true,
    message: 'Consultation recorded as not started.',
    data,
  });
}

export async function listMessages(req, res) {
  const { before } = req.query;
  if (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d{0,18}$/.test(before) || BigInt(before) > 9223372036854775807n)) {
    throw new AppError('Invalid chat history cursor.', 400);
  }
  const data = await consultationService.listConsultationMessages(req.user, req.params.slotId, req.params.bookingId, before ?? null);
  return res.json({ success: true, data });
}

export async function sendMessage(req, res) {
  const data = await consultationService.sendConsultationMessage(req.user, req.params.slotId, req.params.bookingId, req.validatedBody);
  return res.json({ success: true, data });
}
