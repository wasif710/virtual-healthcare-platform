import { randomBytes } from 'node:crypto';
import { postgresTransaction } from '../config/postgres.js';
import { addCareReservations, ensureCareAvailable, lockParticipants, releaseCareReservations } from './careScheduleStore.js';
import { insertBooking, insertSlot, listSlots, nextBookableSlots, patientBookingHistory, readSlot, updateSlotState } from './appointmentStore.js';
import { queueZoomCleanup } from './zoomCleanupService.js';
import { deleteZoomMeeting, zoomConfig } from './zoomMeetingService.js';
import { prepareSharedCase } from './sharedCaseService.js';
import { discoverDoctors, findDoctorProfile } from './doctorProfileStore.js';
import { findAccountsByIds, isActiveAccount } from './accountStore.js';
import { AppError } from '../utils/AppError.js';
import { sandboxConfigured } from './safepaySandbox.js';

import {
  BOOKING_NOTICE_MS,
  PUBLISH_WINDOW_MS,
  SLOT_DURATION_MS,
  paymentHoldMs,
  paidNoShowGraceMs,
} from '../constants/appointmentRules.js';

function objectId(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) {
    throw new AppError('Invalid record ID.', 400);
  }

  return value.toLowerCase();
}

function toSlot(slot) {
  return {
    id: slot._id.toString(),
    doctorId: slot.doctor.toString(),
    doctorProfileId: slot.doctorProfile.toString(),
    startsAt: slot.startsAt,
    endsAt: slot.endsAt,
    mode: slot.mode,
    feePkr: slot.feePkr,
    currency: 'PKR',
    clinicAddress: slot.clinicAddress,
    status: slot.status,
  };
}

async function approvedProfileForUser(userId) {
  const profile = await findDoctorProfile({ userId, approved: true });

  if (!profile) {
    throw new AppError('Approved doctor access is required.', 403);
  }

  const active = await isActiveAccount(userId, { excludeAdmin: true });

  if (!active) {
    throw new AppError('This doctor account is unavailable.', 409);
  }

  return profile;
}

async function availableDoctor(profileId) {
  const profile = await findDoctorProfile({ id: objectId(profileId), approved: true });

  if (!profile) {
    throw new AppError('Doctor not found.', 404);
  }

  const active = await isActiveAccount(profile.user, { excludeAdmin: true });

  if (!active) {
    throw new AppError('This doctor is currently unavailable.', 404);
  }

  return profile;
}

export async function searchDoctors({ specialty, city, name, page, limit }) {
  const { records, total } = await discoverDoctors({
    specialties: specialty ? [specialty] : undefined, city, name, page, limit,
  });

  const nextSlots = await nextBookableSlots(records.map(({ id }) => id), new Date(Date.now() + BOOKING_NOTICE_MS));
  return {
    doctors: records.map((doctor) => ({ ...doctor, nextSlot: nextSlots.get(doctor.id) ?? null })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getAvailableSlots(profileId, { page, limit, before }) {
  const profile = await availableDoctor(profileId);

  const { slots, total } = await listSlots({
    scope: 'available', id: profile._id, cutoff: new Date(Date.now() + BOOKING_NOTICE_MS), page, limit, before,
  });

  return {
    doctor: {
      id: profile._id.toString(),
      userId: profile.user.toString(),
      professionalName: profile.professionalName,
      specialty: profile.specialty,
    },
    slots: slots.map(toSlot),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function publishSlots(userId, input) {
  const profile = await approvedProfileForUser(userId);
  const results = [];

  // Each slot is independent. Return an explicit result for every time.
  for (const requested of input.slots) {
    const startsAt = new Date(requested.startsAt);
    const now = Date.now();

    if (
      startsAt.getTime() < now + BOOKING_NOTICE_MS ||
      startsAt.getTime() > now + PUBLISH_WINDOW_MS
    ) {
      results.push({
        startsAt: startsAt.toISOString(),
        outcome: 'not-published',
        message: 'This time is outside the publishing window.',
      });
      continue;
    }

    try {
      const slot = await postgresTransaction(async (query) => {
        const endsAt = new Date(startsAt.getTime() + SLOT_DURATION_MS);
        await lockParticipants(query, [userId]);
        await ensureCareAvailable([userId], startsAt, endsAt, {}, query);
        return insertSlot(query, {
          id: randomBytes(12).toString('hex'), doctor: userId, profileId: profile._id,
          startsAt, endsAt, mode: requested.mode, feePkr: requested.feePkr, clinicAddress: requested.clinicAddress ?? '',
        });
      });

      results.push({
        startsAt: startsAt.toISOString(),
        outcome: 'published',
        slot: toSlot(slot),
      });
    } catch (error) {
      if (error.status === 409 || error.code === '23P01') {
        results.push({ startsAt: startsAt.toISOString(), outcome: 'not-published', message: error.status === 409 ? error.message : 'This slot overlaps an existing consultation time.' });
        continue;
      }
      if (error.code === '23505') {
        results.push({
          startsAt: startsAt.toISOString(),
          outcome: 'already-exists',
          message: 'A slot already exists for this time. Check your schedule.',
        });
        continue;
      }

      throw new AppError(
        'Publishing was interrupted. Some slots may have saved. Refresh your schedule before trying again.',
        500,
      );
    }
  }

  return { results };
}

export async function getDoctorSchedule(userId, { page, limit }) {
  await approvedProfileForUser(userId);

  const { slots, total } = await listSlots({ scope: 'doctor', id: userId, cutoff: new Date(), page, limit });

  const patients = await findAccountsByIds(
    slots.flatMap((slot) => slot.activeBooking?.user ? [slot.activeBooking.user] : []),
  );

  return {
    slots: slots.map((slot) => ({
      ...toSlot(slot),
      booking: slot.activeBooking
        ? {
            id: slot.activeBooking._id.toString(),
            userId: patients.get(String(slot.activeBooking.user))?._id.toString() || null,
            fullName:
              patients.get(String(slot.activeBooking.user))?.fullName || 'Account unavailable',
            reason: slot.activeBooking.reason,
            bookedAt: slot.activeBooking.bookedAt,
            consultationStatus: slot.activeBooking.consultation?.status || 'scheduled',
            sharedCaseId: slot.activeBooking.sharedCase?.caseId.toString() || null,
          }
        : null,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function withdrawSlot(userId, slotId) {
  return postgresTransaction(async (query) => {
    const slot = await readSlot(objectId(slotId), query, true);
    if (!slot || slot.doctor !== String(userId) || slot.status !== 'available' ||
        slot.activeBooking || slot.startsAt <= new Date()) {
      throw new AppError('Only your future, unbooked slots can be withdrawn. Refresh your schedule.', 409);
    }
    await ensureCareAvailable([userId], slot.startsAt, slot.endsAt, {}, query);
    await updateSlotState(query, slot._id, 'withdrawn');
    return { slot: toSlot({ ...slot, status: 'withdrawn' }) };
  });
}

export async function bookSlot(userId, slotId, input, { provisionMeeting } = {}) {
  const id = objectId(slotId);
  const original = await readSlot(id);
  if (!original) throw new AppError('Slot not found.', 404);
  if (original.doctor === String(userId)) throw new AppError('You cannot book your own consultation slot.', 403);
  await approvedProfileForUser(original.doctor);
  const sharedCase = await prepareSharedCase(userId, input.caseId);
  const bookingId = randomBytes(12).toString('hex');
  let meeting;
  try {
    return await postgresTransaction(async (query) => {
      await lockParticipants(query, [original.doctor, userId]);
      const slot = await readSlot(id, query, true);
      if (!slot || slot.status !== 'available' || slot.activeBooking ||
          slot.startsAt.getTime() < Date.now() + BOOKING_NOTICE_MS) {
        throw new AppError('This slot is no longer bookable. Refresh and choose another time.', 409);
      }
      const bookedAt = new Date();
      await ensureCareAvailable([slot.doctor, userId], slot.startsAt, slot.endsAt, {}, query);
      const active = await query(`SELECT 1 FROM vph.appointments a JOIN vph.consultation_slots s ON s.id=a.slot_id
        LEFT JOIN vph.consultations c ON c.appointment_id=a.id
        WHERE a.patient_id=$1 AND a.doctor_id=$2 AND a.cancelled_at IS NULL AND (
          (a.booking_state='held' AND a.hold_expires_at > clock_timestamp()) OR
          (a.booking_state='confirmed' AND (c.status='in-progress' OR
            (coalesce(c.status,'scheduled')='scheduled' AND s.ends_at > clock_timestamp() - ($3 * interval '1 millisecond')))))
        LIMIT 1`, [String(userId), slot.doctor, Math.max(paidNoShowGraceMs(), 10 * 60000)]);
      if (active.rowCount) throw new AppError('You already have an active booking or payment hold with this doctor.', 409);
      if (slot.feePkr > 0) {
        if (!sandboxConfigured()) throw new AppError('Advance payment is currently unavailable.', 503);
        if (slot.mode === 'online') zoomConfig();
        const holdExpiresAt = new Date(Math.min(bookedAt.getTime() + paymentHoldMs(), slot.startsAt.getTime()));
        await query(`INSERT INTO vph.appointments (id,slot_id,doctor_id,patient_id,reason,shared_case,booked_at,
          booking_state,hold_expires_at,fee_at_booking_minor) VALUES ($1,$2,$3,$4,$5,$6,$7,'held',$8,$9)`,
        [bookingId, id, slot.doctor, String(userId), input.reason, sharedCase, bookedAt, holdExpiresAt, slot.feePkr * 100]);
        return { appointment: { ...toSlot(slot), bookingId, reason: input.reason, bookedAt, holdExpiresAt, bookingStatus: 'held' } };
      }
      await insertBooking(query, slot, { bookingId, patient: userId, reason: input.reason, sharedCase, bookedAt });
      await addCareReservations(query, [slot.doctor, userId], slot.startsAt, slot.endsAt, { bookingId });

      if (slot.mode === 'online' && provisionMeeting) {
        try {
          meeting = await provisionMeeting({ startsAt: slot.startsAt });
          await query('UPDATE vph.consultations SET zoom_meeting = $2 WHERE appointment_id = $1', [bookingId, meeting]);
        } catch (error) {
          if (error instanceof AppError && error.status === 400) throw error;
          throw new AppError('The online appointment was not confirmed because Zoom could not create its meeting. Please retry.', 503);
        }
      }
      return {
        appointment: {
          ...toSlot({ ...slot, status: 'booked' }), bookingId, reason: input.reason, bookedAt,
          bookingStatus: 'confirmed', consultationStatus: 'scheduled', sharedCaseId: sharedCase?.caseId.toString() || null,
        },
      };
    });
  } catch (error) {
    if (meeting?.meetingId) {
      // Check the saved booking before compensating for a connection error during commit.
      const saved = await readSlot(id).catch(() => undefined);
      if (saved === null || (saved && saved.activeBooking?._id !== bookingId)) {
        await queueZoomCleanup(slotId, meeting.meetingId, 'booking-setup-failed').catch(async () => {
          await deleteZoomMeeting(meeting.meetingId).catch(() => console.error('Zoom cleanup needs operational review after a database failure.'));
        });
      } else if (!saved) {
        console.error('Zoom booking state needs operational review after a database failure.');
      }
    }
    throw error;
  }
}

export async function cancelBooking(userId, slotId, bookingId, input) {
  const id = objectId(slotId);
  const appointmentId = String(objectId(bookingId));
  return postgresTransaction(async (query) => {
    const slot = await readSlot(id, query, true);
    const booking = slot?.activeBooking;
    const doctor = slot?.doctor === String(userId);
    if (!booking || booking._id !== appointmentId || (!doctor && booking.user !== String(userId))) {
      throw new AppError('This booking is unavailable or you do not have access to it.', 404);
    }
    if (slot.startsAt <= new Date() || booking.consultation.status !== 'scheduled') {
      throw new AppError('The booking changed or its start time has passed. Refresh your appointments.', 409);
    }
    await query(`UPDATE vph.appointments SET cancelled_at = now(), cancelled_by = $2, cancellation_reason = $3
      WHERE id = $1`, [appointmentId, String(userId), input.cancellationReason]);
    await query("UPDATE vph.appointment_reschedules SET status='rejected', reviewed_at=now() WHERE appointment_id=$1 AND status='pending'", [appointmentId]);
    await queueZoomCleanup(slotId, booking.zoomMeeting?.meetingId, 'cancelled', query);
    if (booking.zoomMeeting) await query('UPDATE vph.consultations SET zoom_meeting = NULL WHERE appointment_id = $1', [appointmentId]);
    await releaseCareReservations(query, { bookingId: appointmentId });
    const status = doctor ? 'withdrawn' : 'available';
    await updateSlotState(query, id, status);
    return { bookingId, bookingStatus: 'cancelled', slot: toSlot({ ...slot, status }) };
  });
}

export async function getMyAppointments(userId, { page, limit, status, startsFrom, startsBefore }) {
  const { appointments, total } = await patientBookingHistory(userId, { page, limit, status, startsFrom, startsBefore });
  return { appointments, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function reopenSlot(userId, slotId) {
  await approvedProfileForUser(userId);
  try {
    return await postgresTransaction(async (query) => {
      await lockParticipants(query, [userId]);
      const slot = await readSlot(objectId(slotId), query, true);
      if (!slot || slot.doctor !== String(userId) || slot.status !== 'withdrawn' || slot.activeBooking) {
        throw new AppError('Only your withdrawn, unbooked slots can be reopened.', 409);
      }
      const now = Date.now();
      if (slot.startsAt.getTime() < now + BOOKING_NOTICE_MS || slot.startsAt.getTime() > now + PUBLISH_WINDOW_MS) {
        throw new AppError('This time is outside the publishing window.', 409);
      }
      await ensureCareAvailable([userId], slot.startsAt, slot.endsAt, {}, query);
      await updateSlotState(query, slot._id, 'available');
      return { slot: toSlot({ ...slot, status: 'available' }) };
    });
  } catch (error) {
    if (error.code === '23P01') throw new AppError('This slot overlaps an existing consultation time.', 409);
    throw error;
  }
}
