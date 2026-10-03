import * as appointmentService from '../services/appointmentService.js';
import { DOCTOR_SPECIALTY_VALUES } from '../constants/doctorSpecialties.js';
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

function pagination(query) {
  return {
    page: positiveInteger(query.page, 1, 100000),
    limit: positiveInteger(query.limit, 20, 50),
  };
}

function optionalText(value, maximum) {
  if (value === undefined) return '';

  if (typeof value !== 'string' || value.length > maximum) {
    throw new AppError('Invalid search filter.', 400);
  }

  return value.trim();
}

export async function findDoctors(req, res) {
  const specialty = optionalText(req.query.specialty, 80);
  const city = optionalText(req.query.city, 100);

  if (specialty && !DOCTOR_SPECIALTY_VALUES.includes(specialty)) {
    throw new AppError('Choose a supported specialty.', 400);
  }

  const data = await appointmentService.searchDoctors({
    specialty,
    city,
    ...pagination(req.query),
  });

  return res.json({ success: true, data });
}

export async function getDoctorSlots(req, res) {
  const data = await appointmentService.getAvailableSlots(
    req.params.profileId,
    pagination(req.query),
  );

  return res.json({ success: true, data });
}

export async function publishMySlots(req, res) {
  const data = await appointmentService.publishSlots(
    req.user._id,
    req.validatedBody,
  );

  return res.json({
    success: true,
    message: 'Publishing finished. Check the result for each slot.',
    data,
  });
}

export async function getMySchedule(req, res) {
  const data = await appointmentService.getDoctorSchedule(
    req.user._id,
    pagination(req.query),
  );

  return res.json({ success: true, data });
}

export async function withdrawMySlot(req, res) {
  const data = await appointmentService.withdrawSlot(
    req.user._id,
    req.params.slotId,
  );

  return res.json({
    success: true,
    message: 'Slot withdrawn.',
    data,
  });
}

export async function createBooking(req, res) {
  const data = await appointmentService.bookSlot(
    req.user._id,
    req.params.slotId,
    req.validatedBody,
  );

  return res.status(201).json({
    success: true,
    message: 'Your appointment is confirmed.',
    data,
  });
}

export async function cancelMyBooking(req, res) {
  const data = await appointmentService.cancelBooking(
    req.user._id,
    req.params.slotId,
    req.params.bookingId,
    req.validatedBody,
  );

  return res.json({
    success: true,
    message: 'Appointment cancelled.',
    data,
  });
}

export async function listMyAppointments(req, res) {
  const data = await appointmentService.getMyAppointments(
    req.user._id,
    pagination(req.query),
  );

  return res.json({ success: true, data });
}