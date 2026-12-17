import * as healthService from '../services/healthService.js';
import { AppError } from '../utils/AppError.js';

function positiveInteger(value, fallback, maximum) {
  if (value === undefined) return fallback;

  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    throw new AppError('Invalid pagination value.', 400);
  }

  const number = Number(value);

  if (!Number.isSafeInteger(number) || number > maximum) {
    throw new AppError('Pagination value is too large.', 400);
  }

  return number;
}

export async function getMyHealthProfile(req, res) {
  const data = await healthService.getOwnProfile(req.user._id);

  return res.json({ success: true, data });
}

export async function saveMyHealthProfile(req, res) {
  const result = await healthService.saveOwnProfile(
    req.user._id,
    req.validatedBody,
  );

  return res.status(result.created ? 201 : 200).json({
    success: true,
    message: 'Your health profile has been saved.',
    data: { profile: result.profile },
  });
}

export async function createMyHealthCase(req, res) {
  const result = await healthService.createOwnCase(
    req.user._id,
    req.validatedBody,
  );

  return res.status(result.created ? 201 : 200).json({
    success: true,
    message: result.created
      ? 'Your health case has been created.'
      : 'This health case was already saved.',
    data: { healthCase: result.healthCase },
  });
}

export async function listMyHealthCases(req, res) {
  const status = req.query.status ?? 'all';

  if (
    typeof status !== 'string' ||
    !['all', 'open', 'closed'].includes(status)
  ) {
    throw new AppError('Choose a valid case status.', 400);
  }

  const data = await healthService.listOwnCases(req.user._id, {
    status,
    page: positiveInteger(req.query.page, 1, 100000),
    limit: positiveInteger(req.query.limit, 20, 50),
  });

  return res.json({ success: true, data });
}

export async function getMyHealthCase(req, res) {
  const data = await healthService.getOwnCase(
    req.user._id,
    req.params.caseId,
  );

  return res.json({ success: true, data });
}

export async function closeMyHealthCase(req, res) {
  const data = await healthService.closeOwnCase(
    req.user._id,
    req.params.caseId,
    req.validatedBody,
  );

  return res.json({
    success: true,
    message: 'Case closed. Your history has been preserved.',
    data,
  });
}