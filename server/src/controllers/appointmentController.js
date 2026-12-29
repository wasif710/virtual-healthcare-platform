import * as appointmentService from '../services/appointmentService.js';
import { createZoomMeeting } from '../services/zoomMeetingService.js';
import { DOCTOR_SPECIALTY_VALUES } from '../constants/doctorSpecialties.js';
import { AppError } from '../utils/AppError.js';
import { z } from 'zod';
import { parseHistoryRange } from '../validators/historyRange.js';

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
  const name = optionalText(req.query.name, 100);

  if (specialty && !DOCTOR_SPECIALTY_VALUES.includes(specialty)) {
    throw new AppError('Choose a supported specialty.', 400);
  }

  const data = await appointmentService.searchDoctors({
    specialty,
    city,
    name,
    ...pagination(req.query),
  });

  return res.json({ success: true, data });
}

export async function getDoctorSlots(req, res) {
  const parsed = z.iso.datetime({ offset: true }).optional().safeParse(req.query.startsBefore);
  if (!parsed.success) throw new AppError('Choose a valid slot cutoff.', 400);
  const data = await appointmentService.getAvailableSlots(
    req.params.profileId,
    { ...pagination(req.query), before: parsed.data ? new Date(parsed.data) : null },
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
    { provisionMeeting: createZoomMeeting },
  );

  return res.status(201).json({
    success: true,
    message: data.appointment.bookingStatus === 'held' ? 'Your slot is held while you complete payment.' : 'Your appointment is confirmed.',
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
  const status = req.query.status ?? 'all';
  if (!['all', 'scheduled', 'in-progress', 'completed', 'no-show', 'cancelled', 'held', 'expired'].includes(status)) {
    throw new AppError('Choose a valid appointment status.', 400);
  }
  const data = await appointmentService.getMyAppointments(
    req.user._id,
    { ...pagination(req.query), ...parseHistoryRange(req.query), status },
  );

  return res.json({ success: true, data: { ...data, serverNow: new Date().toISOString() } });
}
export async function reopenMySlot(req, res) {
  const data = await appointmentService.reopenSlot(
    req.user._id,
    req.params.slotId,
  );

  return res.json({
    success: true,
    message: 'Slot reopened and available for booking.',
    data,
  });
}
