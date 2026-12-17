import { findDoctorProfile } from './doctorProfileStore.js';
import { consultationSlots, doctorScheduleOverview } from './appointmentStore.js';
import { homeVisitOverview } from './homeVisitStore.js';
import { listConsultations } from './consultationService.js';
import { BOOKING_NOTICE_MS, CONSULTATION_GRACE_PERIOD_MS } from '../constants/appointmentRules.js';
import { AppError } from '../utils/AppError.js';

export async function getDoctorOverview(user, now = new Date()) {
  if (!user.roles.includes('doctor')) throw new AppError('Approved doctor access is required.', 403);
  const profile = await findDoctorProfile({ userId: user._id, approved: true });
  if (!profile) throw new AppError('Approved doctor access is required.', 403);
  const after = new Date(now.getTime() - CONSULTATION_GRACE_PERIOD_MS);
  const [queue, schedule, visits, next] = await Promise.all([
    listConsultations(user, { perspective: 'doctor', status: 'scheduled', page: 1, limit: 3 }),
    doctorScheduleOverview(user._id, profile._id, new Date(now.getTime() + BOOKING_NOTICE_MS)),
    homeVisitOverview({ doctor: user._id, scheduledAfter: now }),
    consultationSlots({ user: user._id, perspective: 'doctor', status: 'scheduled', oldestFirst: true, after, limit: 1 })
      .then(({ slots }) => slots[0]),
  ]);
  return {
    serverNow: now.toISOString(),
    profile: { professionalName: profile.professionalName, specialty: profile.specialty, qualification: profile.qualification, experienceYears: profile.experienceYears, city: profile.city, workplace: profile.workplace },
    scheduled: queue.queueSummary.total, ...schedule, pendingVisits: visits.pending, scheduledVisits: visits.scheduled,
    priority: queue.queueSummary,
    queue: queue.records.map((record) => ({ bookingId: record.bookingId, startsAt: record.startsAt, mode: record.mode, priority: record.priority, hasSharedCase: record.hasSharedCase })),
    nextConsultation: next ? { startsAt: next.startsAt, endsAt: next.endsAt, mode: next.mode } : null,
  };
}
