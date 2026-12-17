import { postgresTransaction, queryPostgres } from '../config/postgres.js';
import { BOOKING_NOTICE_MS, rescheduleCutoffMs } from '../constants/appointmentRules.js';
import { AppError } from '../utils/AppError.js';
import { listSlots, readSlot, updateSlotState } from './appointmentStore.js';
import { addCareReservations, ensureCareAvailable, lockParticipants, releaseCareReservations } from './careScheduleStore.js';
import { queueZoomCleanup } from './zoomCleanupService.js';
import { createZoomMeeting, deleteZoomMeeting } from './zoomMeetingService.js';

const rescheduleFields = `r.appointment_id AS "bookingId", r.original_slot_id AS "originalSlotId",
  r.requested_slot_id AS "requestedSlotId", r.status, s.starts_at AS "startsAt", s.mode`;
const reviewFields = `appointment_id AS "bookingId", kind, reason, status, review_note AS "reviewNote",
  created_at AS "createdAt", reviewed_at AS "reviewedAt"`;

async function context(bookingId, owner, doctor, query = queryPostgres) {
  const { rows: [record] } = await query(`SELECT a.*, s.starts_at, s.doctor_profile_id, c.status AS consultation_status,
    p.status AS payment_status, clock_timestamp() AS current_time
    FROM vph.appointments a JOIN vph.consultation_slots s ON s.id=a.slot_id
    LEFT JOIN vph.consultations c ON c.appointment_id=a.id
    LEFT JOIN vph.appointment_payments p ON p.appointment_id=a.id
    WHERE a.id=$1 AND ${doctor ? 'a.doctor_id' : 'a.patient_id'}=$2`, [bookingId, String(owner)]);
  if (!record) throw new AppError('Appointment not found.', 404);
  return record;
}

function canRequest(record) {
  return record.booking_state === 'confirmed' && !record.cancelled_at && record.payment_status === 'paid' &&
    record.consultation_status === 'scheduled' && record.starts_at - record.current_time >= rescheduleCutoffMs();
}

async function readReschedule(bookingId, query = queryPostgres) {
  const { rows: [record] } = await query(`SELECT ${rescheduleFields}
    FROM vph.appointment_reschedules r JOIN vph.consultation_slots s ON s.id=r.requested_slot_id
    WHERE r.appointment_id=$1`, [bookingId]);
  return record ?? null;
}

export async function patientPaidCare(owner, bookingId, page = 1) {
  const record = await context(bookingId, owner, false);
  const reschedule = await readReschedule(bookingId);
  const eligible = !reschedule && canRequest(record);
  const options = eligible ? await listSlots({ scope: 'available', id: record.doctor_profile_id,
    cutoff: new Date(Date.now() + BOOKING_NOTICE_MS), page, limit: 10 }) : { slots: [], total: 0 };
  const { rows: reviews } = await queryPostgres(`SELECT ${reviewFields} FROM vph.payment_reviews
    WHERE appointment_id=$1 ORDER BY created_at`, [bookingId]);
  return { canReschedule: eligible, currentStartsAt: record.starts_at, reschedule, slots: options.slots.map((slot) => ({ id: slot._id, startsAt: slot.startsAt, mode: slot.mode })),
    slotPages: Math.max(1, Math.ceil(options.total / 10)), reviews, canRequestReview: record.payment_status === 'paid' };
}

export async function requestReschedule(owner, bookingId, slotId) {
  const record = await context(bookingId, owner, false);
  return postgresTransaction(async (query) => {
    await lockParticipants(query, [record.doctor_id, record.patient_id]);
    await readSlot(record.slot_id, query, true);
    const latest = await context(bookingId, owner, false, query);
    const existing = await readReschedule(bookingId, query);
    if (existing?.requestedSlotId === slotId) return existing;
    if (existing || !canRequest(latest)) throw new AppError('This appointment cannot request another reschedule or is past its cutoff.', 409);
    const slot = await readSlot(slotId, query);
    if (!slot || slot.doctor !== latest.doctor_id || slot.status !== 'available' || slot.startsAt - latest.current_time < BOOKING_NOTICE_MS) {
      throw new AppError('Choose an available slot with the same doctor.', 409);
    }
    await ensureCareAvailable([latest.doctor_id, latest.patient_id], slot.startsAt, slot.endsAt, { bookingId }, query);
    await query(`INSERT INTO vph.appointment_reschedules (appointment_id,original_slot_id,requested_slot_id)
      VALUES ($1,$2,$3)`, [bookingId, latest.slot_id, slotId]);
    return readReschedule(bookingId, query);
  });
}

export async function doctorReschedules(doctor, page = 1) {
  const { rows: records } = await queryPostgres(`SELECT ${rescheduleFields}, old.starts_at AS "originalStartsAt",
      u.full_name AS "patientName" FROM vph.appointment_reschedules r JOIN vph.appointments a ON a.id=r.appointment_id
      JOIN vph.consultation_slots s ON s.id=r.requested_slot_id JOIN vph.consultation_slots old ON old.id=r.original_slot_id
      JOIN vph.users u ON u.id=a.patient_id WHERE a.doctor_id=$1 AND r.status='pending'
      AND a.cancelled_at IS NULL AND old.starts_at > clock_timestamp()
      ORDER BY r.requested_at, r.appointment_id LIMIT 21 OFFSET $2`, [String(doctor), (page-1)*20]);
  return { records: records.slice(0,20), hasNext: records.length > 20 };
}

export async function decideReschedule(doctor, bookingId, decision) {
  const initial = await context(bookingId, doctor, true);
  let meeting, meetingSlot;
  try {
    return await postgresTransaction(async (query) => {
      const people = [initial.doctor_id, initial.patient_id];
      await lockParticipants(query, people);
      const request = await readReschedule(bookingId, query);
      if (request?.status === decision) return request;
      if (request?.status !== 'pending') throw new AppError('This reschedule request is no longer pending.', 409);
      if (decision === 'approved') {
        const slots = new Map();
        for (const id of [request.originalSlotId, request.requestedSlotId].sort()) slots.set(id, await readSlot(id, query, true));
        const original = slots.get(request.originalSlotId);
        const replacement = slots.get(request.requestedSlotId);
        const latest = await context(bookingId, doctor, true, query);
        if (latest.slot_id !== request.originalSlotId || latest.booking_state !== 'confirmed' || latest.cancelled_at ||
            latest.payment_status !== 'paid' || latest.consultation_status !== 'scheduled' ||
            original?.activeBooking?._id !== bookingId || original.startsAt <= latest.current_time ||
            replacement?.doctor !== latest.doctor_id || replacement.status !== 'available' ||
            replacement.startsAt - latest.current_time < BOOKING_NOTICE_MS) {
          throw new AppError('One of the slots changed. The original booking is still in place.', 409);
        }
        await ensureCareAvailable(people, replacement.startsAt, replacement.endsAt, { bookingId }, query);
        if (replacement.mode === 'online') {
          meetingSlot = replacement._id;
          meeting = await createZoomMeeting({ startsAt: replacement.startsAt });
        }
        await releaseCareReservations(query, { bookingId });
        await addCareReservations(query, people, replacement.startsAt, replacement.endsAt, { bookingId });
        await query('UPDATE vph.appointments SET slot_id=$2 WHERE id=$1', [bookingId, replacement._id]);
        await query('UPDATE vph.consultations SET zoom_meeting=$2, version=version+1 WHERE appointment_id=$1', [bookingId, meeting ?? null]);
        await queueZoomCleanup(original._id, original.activeBooking.zoomMeeting?.meetingId, 'rescheduled', query);
        await updateSlotState(query, original._id, 'available');
        await updateSlotState(query, replacement._id, 'booked');
      }
      await query('UPDATE vph.appointment_reschedules SET status=$2,reviewed_at=now() WHERE appointment_id=$1', [bookingId, decision]);
      return readReschedule(bookingId, query);
    });
  } catch (error) {
    if (meeting?.meetingId) {
      const slot = await readSlot(meetingSlot).catch(() => undefined);
      if (slot === null || (slot && slot.activeBooking?.zoomMeeting?.meetingId !== meeting.meetingId)) {
        await queueZoomCleanup(meetingSlot, meeting.meetingId, 'reschedule-setup-failed')
          .catch(() => deleteZoomMeeting(meeting.meetingId).catch(() => console.error('Reschedule Zoom cleanup needs review.')));
      }
    }
    throw error;
  }
}

export async function submitPaymentReview(owner, bookingId, { kind, reason }) {
  const record = await context(bookingId, owner, false);
  if (record.payment_status !== 'paid') throw new AppError('A verified payment is required to open a review.', 409);
  await queryPostgres(`INSERT INTO vph.payment_reviews (appointment_id,kind,reason) VALUES ($1,$2,$3)
    ON CONFLICT DO NOTHING`, [bookingId, kind, reason]);
  const { rows: [review] } = await queryPostgres(`SELECT ${reviewFields} FROM vph.payment_reviews
    WHERE appointment_id=$1 AND kind=$2`, [bookingId, kind]);
  return review;
}

export async function listPaymentReviews(page = 1) {
  const { rows: records } = await queryPostgres(`SELECT r.appointment_id AS "bookingId", r.kind, r.reason, r.status,
    r.review_note AS "reviewNote", p.amount_minor AS "amountMinor", p.status AS "paymentStatus",
    coalesce(c.status,a.booking_state) AS "appointmentStatus"
    FROM vph.payment_reviews r JOIN vph.appointment_payments p ON p.appointment_id=r.appointment_id
    JOIN vph.appointments a ON a.id=r.appointment_id LEFT JOIN vph.consultations c ON c.appointment_id=a.id
    ORDER BY (r.status='pending') DESC,r.created_at DESC,r.appointment_id,r.kind LIMIT 21 OFFSET $1`, [(page-1)*20]);
  return { records: records.slice(0,20), hasNext: records.length > 20 };
}

export async function decidePaymentReview(admin, bookingId, kind, { status, note }) {
  const { rows: [record] } = await queryPostgres(`UPDATE vph.payment_reviews SET status=$3,review_note=$4,reviewed_by=$5,reviewed_at=now()
    WHERE appointment_id=$1 AND kind=$2 AND status='pending' RETURNING ${reviewFields}`, [bookingId, kind, status, note, String(admin)]);
  if (!record) throw new AppError('This payment review is no longer pending.', 409);
  return record;
}
