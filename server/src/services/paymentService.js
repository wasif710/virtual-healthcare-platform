import { randomBytes } from 'node:crypto';
import { postgresTransaction, queryPostgres } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';
import { createSandboxTracker, readSandboxTracker, sandboxCheckoutUrl, sandboxConfigured } from './safepaySandbox.js';
import { addCareReservations, ensureCareAvailable, lockParticipants } from './careScheduleStore.js';
import { readSlot, updateSlotState } from './appointmentStore.js';
import { createZoomMeeting, deleteZoomMeeting } from './zoomMeetingService.js';
import { queueZoomCleanup } from './zoomCleanupService.js';

const fields = `id, appointment_id AS "bookingId", home_visit_id AS "visitId", amount_minor AS "amountMinor", currency, tracker,
  status, provider_state AS "providerState", paid_at AS "paidAt", updated_at AS "updatedAt"`;
const states = new Map([
  ['TRACKER_ENDED', 'paid'], ['TRACKER_CANCELLED', 'cancelled'], ['TRACKER_EXPIRED', 'expired'],
  ['TRACKER_REFUNDED', 'reversed'], ['TRACKER_REVERSED', 'reversed'], ['TRACKER_VOIDED', 'reversed'],
  ['TRACKER_FAILED', 'failed'],
]);

function serviceColumn(homeVisit) {
  return homeVisit ? 'home_visit_id' : 'appointment_id';
}

async function findPayment(id, query = queryPostgres, homeVisit = false) {
  const result = await query(`SELECT ${fields} FROM vph.appointment_payments WHERE ${serviceColumn(homeVisit)}=$1`, [id]);
  if (!result) throw new AppError('Payment storage is unavailable.', 503);
  return result.rows[0];
}

async function ownedHomeVisit(owner, visitId, query = queryPostgres, lock = false) {
  const { rows: [visit] } = await query(`SELECT fee_minor AS "amountMinor", status AS "bookingStatus",
      coalesce(scheduled_at, completed_at, created_at) AS "startsAt", doctor_name AS "doctorName"
    FROM vph.home_visits WHERE id=$1 AND patient_id=$2 ${lock ? 'FOR UPDATE' : ''}`, [visitId, String(owner)]);
  if (!visit) throw new AppError('Home visit not found.', 404);
  return visit;
}

async function ownedAppointment(owner, bookingId, query = queryPostgres, lock = false) {
  const result = await query(`SELECT coalesce(a.fee_at_booking_minor,s.fee_pkr * 100) AS "amountMinor", a.cancelled_at AS "cancelledAt",
      s.starts_at AS "startsAt", d.professional_name AS "doctorName", a.hold_expires_at AS "holdExpiresAt",
      CASE WHEN a.cancelled_at IS NOT NULL THEN 'cancelled'
        WHEN a.booking_state='held' AND a.hold_expires_at <= clock_timestamp() THEN 'expired'
        ELSE a.booking_state END AS "bookingStatus",
      c.status AS "consultationStatus"
    FROM vph.appointments a JOIN vph.consultation_slots s ON s.id=a.slot_id
    JOIN vph.doctor_profiles d ON d.id=s.doctor_profile_id
    LEFT JOIN vph.consultations c ON c.appointment_id=a.id
    WHERE a.id=$1 AND a.patient_id=$2 ${lock ? 'FOR UPDATE OF a' : ''}`, [bookingId, String(owner)]);
  if (!result?.rows[0]) throw new AppError('Appointment not found.', 404);
  return result.rows[0];
}

function view(payment, service, homeVisit) {
  const eligible = homeVisit ? service.bookingStatus === 'completed' : ['held', 'confirmed'].includes(service.bookingStatus) &&
    service.startsAt > new Date() && !['in-progress', 'completed', 'no-show'].includes(service.consultationStatus);
  return {
    amountMinor: payment?.amountMinor ?? service.amountMinor, doctorName: service.doctorName, startsAt: service.startsAt,
    configured: sandboxConfigured(),
    bookingStatus: service.bookingStatus, holdExpiresAt: service.holdExpiresAt,
    canPay: eligible && service.amountMinor > 0 && (!payment || ['pending','failed'].includes(payment.status)),
    payment: payment ? { status: payment.status, paidAt: payment.paidAt, updatedAt: payment.updatedAt } : null,
  };
}

export async function paymentDetails(owner, id, homeVisit = false) {
  const own = homeVisit ? ownedHomeVisit : ownedAppointment;
  const service = await own(owner, id);
  return view(await findPayment(id, queryPostgres, homeVisit), service, homeVisit);
}

export async function startPayment(owner, serviceId, homeVisit = false) {
  if (!sandboxConfigured()) throw new AppError('Safepay Sandbox is not configured.', 503);
  const own = homeVisit ? ownedHomeVisit : ownedAppointment;
  const payment = await postgresTransaction(async (query) => {
    const service = await own(owner, serviceId, query, true);
    const existing = await findPayment(serviceId, query, homeVisit);
    if (existing) return existing;
    if (!view(null, service, homeVisit).canPay) throw new AppError('This service is not eligible for payment.', 409);

    const id = randomBytes(12).toString('hex');
    const tracker = await createSandboxTracker({ id, amountMinor: service.amountMinor });
    const { rows: [payment] } = await query(`INSERT INTO vph.appointment_payments
      (id,${serviceColumn(homeVisit)},amount_minor,tracker,provider_state) VALUES ($1,$2,$3,$4,$5) RETURNING ${fields}`,
    [id, serviceId, service.amountMinor, tracker.token, tracker.state]);
    return payment;
  });

  // Check the same durable tracker before offering another checkout link.
  const current = await refreshPayment(payment);
  const data = view(current, await own(owner, serviceId), homeVisit);
  if (!data.canPay) return data;
  return { ...data, checkoutUrl: await sandboxCheckoutUrl(current) };
}

async function applyStatus(query, paymentId, status, state) {
  await query(`UPDATE vph.appointment_payments SET status=$2, provider_state=$3, updated_at=now(),
      paid_at=CASE WHEN $2='paid' THEN coalesce(paid_at,now()) ELSE paid_at END
    WHERE id=$1 AND (status IN ('pending','failed') OR (status='paid' AND $2='reversed')
      OR ($2='paid' AND status IN ('cancelled','expired')))
      AND (status,provider_state) IS DISTINCT FROM ($2::text,$3::text)`, [paymentId, status, state]);
}

async function refreshPayment(payment) {
  const tracker = await readSandboxTracker(payment);
  const status = states.get(tracker.state);
  if (status) await settlePayment(payment, status, tracker.state);
  return findPayment(payment.visitId ?? payment.bookingId, queryPostgres, Boolean(payment.visitId));
}

export async function reconcilePayment(owner, id, homeVisit = false) {
  const own = homeVisit ? ownedHomeVisit : ownedAppointment;
  await own(owner, id);
  const payment = await findPayment(id, queryPostgres, homeVisit);
  const current = payment ? await refreshPayment(payment) : null;
  return view(current, await own(owner, id), homeVisit);
}

async function acceptPaymentEvent(query, payment, event) {
  if (!event) return true;
  const { rowCount } = await query(`INSERT INTO vph.payment_events (event_id,payment_id,event_type)
    VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [event.token, payment.id, event.type]);
  return rowCount > 0;
}

async function settlePayment(payment, status, state, event) {
  if (payment.visitId) {
    return postgresTransaction(async (query) => {
      if (await acceptPaymentEvent(query, payment, event)) await applyStatus(query, payment.id, status, state);
    });
  }
  let meeting, meetingSlot;
  try {
    await postgresTransaction(async (query) => {
      const { rows: [owners] } = await query('SELECT patient_id,doctor_id FROM vph.appointments WHERE id=$1', [payment.bookingId]);
      const participants = [owners.patient_id, owners.doctor_id];
      await lockParticipants(query, participants);
      const { rows: [booking] } = await query('SELECT * FROM vph.appointments WHERE id=$1', [payment.bookingId]);
      const slot = booking.booking_state === 'held' && status === 'paid' ? await readSlot(booking.slot_id, query, true) : null;
      await query('SELECT 1 FROM vph.appointments WHERE id=$1 FOR UPDATE', [payment.bookingId]);
      if (!await acceptPaymentEvent(query, payment, event)) return;
      await applyStatus(query, payment.id, status, state);
      const current = await findPayment(payment.bookingId, query);
      if (current.status !== 'paid' || status !== 'paid' || booking.booking_state === 'confirmed') {
        if (booking.booking_state === 'held' && ['cancelled', 'expired'].includes(current.status)) {
          await query("UPDATE vph.appointments SET booking_state='expired' WHERE id=$1", [booking.id]);
        }
        return;
      }
      const { rows: [{ now }] } = await query('SELECT clock_timestamp() AS now');
      let problem = 'Payment cleared after the slot hold ended.';
      let valid = booking.booking_state === 'held' && !booking.cancelled_at && slot?.status === 'available' &&
        booking.hold_expires_at > now && slot.startsAt > now;
      if (valid) {
        try {
          await ensureCareAvailable(participants, slot.startsAt, slot.endsAt, { bookingId: booking.id }, query);
        } catch (error) {
          if (!(error instanceof AppError) || error.status !== 409) throw error;
          valid = false;
          problem = 'The verified payment could not be assigned to an available slot.';
        }
      }
      if (valid && slot.mode === 'online') {
        try {
          meetingSlot = slot._id;
          meeting = await createZoomMeeting({ startsAt: slot.startsAt });
        } catch {
          valid = false;
          problem = 'The verified payment could not be confirmed because the meeting could not be created.';
        }
      }
      if (!valid) {
        await query("UPDATE vph.appointments SET booking_state='expired' WHERE id=$1", [booking.id]);
        await query(`INSERT INTO vph.payment_reviews (appointment_id,kind,reason)
          VALUES ($1,'late-payment',$2) ON CONFLICT DO NOTHING`, [booking.id, problem]);
        return;
      }
      await addCareReservations(query, participants, slot.startsAt, slot.endsAt, { bookingId: booking.id });
      await query("UPDATE vph.appointments SET booking_state='confirmed' WHERE id=$1", [booking.id]);
      await query('INSERT INTO vph.consultations (appointment_id,zoom_meeting) VALUES ($1,$2)', [booking.id, meeting ?? null]);
      await updateSlotState(query, slot._id, 'booked');
    });
  } catch (error) {
    if (meeting?.meetingId) {
      const saved = await readSlot(meetingSlot).catch(() => undefined);
      if (saved === null || (saved && saved.activeBooking?.zoomMeeting?.meetingId !== meeting.meetingId)) {
        await queueZoomCleanup(meetingSlot, meeting.meetingId, 'payment-booking-setup-failed')
          .catch(() => deleteZoomMeeting(meeting.meetingId).catch(() => console.error('Paid booking Zoom cleanup needs review.')));
      }
    }
    throw error;
  }
}

export async function listPaymentHistory(owner, page) {
  const limit = 12;
  const { rows: [{ records, total }] } = await queryPostgres(`WITH services AS (
    SELECT p.id AS "paymentId", a.id AS "serviceId", 'appointment' AS kind, d.professional_name AS "doctorName",
      p.amount_minor AS "amountMinor", p.currency, p.status, p.created_at AS "createdAt", p.paid_at AS "paidAt"
    FROM vph.appointments a JOIN vph.appointment_payments p ON p.appointment_id=a.id
    JOIN vph.consultation_slots s ON s.id=a.slot_id JOIN vph.doctor_profiles d ON d.id=s.doctor_profile_id
    WHERE a.patient_id=$1
    UNION ALL
    SELECT p.id, h.id, 'home-visit', h.doctor_name, p.amount_minor, p.currency, p.status, p.created_at, p.paid_at
    FROM vph.home_visits h JOIN vph.appointment_payments p ON p.home_visit_id=h.id WHERE h.patient_id=$1
  ), paged AS (SELECT * FROM services ORDER BY "createdAt" DESC,"paymentId" DESC LIMIT $2 OFFSET $3)
    SELECT ARRAY(SELECT to_jsonb(r) FROM paged r ORDER BY r."createdAt" DESC,r."paymentId" DESC) AS records,
      (SELECT count(*)::int FROM services) AS total`, [String(owner), limit, (page - 1) * limit]);
  return { records, pagination: { page, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

export async function recordSandboxEvent(event) {
  if (!['payment.succeeded','payment.failed'].includes(event.type)) return;
  const { rows: [payment] } = await queryPostgres(`SELECT ${fields} FROM vph.appointment_payments WHERE tracker=$1`, [event.data.tracker]);
  if (!payment) return;
  if (event.type === 'payment.failed') return settlePayment(payment, 'failed', event.data.state || 'PAYMENT_FAILED', event);
  if (event.data.currency !== payment.currency || Number(event.data.amount) !== payment.amountMinor ||
      event.data.state !== 'TRACKER_ENDED') throw new AppError('Safepay payment details do not match.', 400);
  if ((await queryPostgres('SELECT 1 FROM vph.payment_events WHERE event_id=$1', [event.token])).rowCount) return;
  const tracker = await readSandboxTracker(payment);
  if (states.get(tracker.state) !== 'paid') throw new AppError('Safepay has not confirmed the payment yet.', 503);
  return settlePayment(payment, 'paid', tracker.state, event);
}
