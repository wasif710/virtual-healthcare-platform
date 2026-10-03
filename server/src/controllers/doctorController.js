import { DOCTOR_SPECIALTIES } from '../constants/doctorSpecialties.js';
import { AppError } from '../utils/AppError.js';

import {
  getOwnApplication,
  submitApplication,
  listApplications,
  reviewApplication,
} from '../services/doctorService.js';

export function getSpecialties(req, res) {
  return res.status(200).json({
    success: true,
    data: {
      specialties: DOCTOR_SPECIALTIES,
    },
  });
}

export async function getMyApplication(req, res) {
  const application = await getOwnApplication(req.user._id);

  return res.status(200).json({
    success: true,
    data: { application },
  });
}

export async function submitMyApplication(req, res) {
  const result = await submitApplication(
    req.user._id,
    req.validatedBody,
  );

  return res.status(result.created ? 201 : 200).json({
    success: true,
    message: 'Your application has been submitted for review.',
    data: {
      application: result.application,
    },
  });
}

function parsePositiveInteger(value, fallback, maximum) {
  if (value === undefined) return fallback;

  if (
    typeof value !== 'string' ||
    !/^[1-9][0-9]*$/.test(value)
  ) {
    throw new AppError('Invalid pagination value.', 400);
  }

  const number = Number(value);

  if (!Number.isSafeInteger(number) || number > maximum) {
    throw new AppError('Pagination value is out of range.', 400);
  }

  return number;
}

export async function getDoctorApplications(req, res) {
  const status = req.query.status ?? 'pending';

  if (!['pending', 'approved', 'rejected', 'all'].includes(status)) {
    throw new AppError('Invalid application status.', 400);
  }

  const page = parsePositiveInteger(req.query.page, 1, 100000);
  const limit = parsePositiveInteger(req.query.limit, 20, 50);

  const data = await listApplications({ status, page, limit });

  return res.status(200).json({
    success: true,
    data,
  });
}

export async function reviewDoctorApplication(req, res) {
  const application = await reviewApplication(
    req.params.applicationId,
    req.user._id,
    req.validatedBody,
  );

  return res.status(200).json({
    success: true,
    message:
      application.status === 'approved'
        ? 'Doctor application approved.'
        : 'Doctor application rejected with feedback.',
    data: { application },
  });
}