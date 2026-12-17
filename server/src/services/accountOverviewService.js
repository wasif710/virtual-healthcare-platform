import { healthOverview } from './healthStore.js';
import { patientScheduleOverview } from './appointmentStore.js';
import { homeVisitOverview } from './homeVisitStore.js';
import { CONSULTATION_GRACE_PERIOD_MS } from '../constants/appointmentRules.js';

export async function getPersonalOverview(userId, now = new Date()) {
  const [{ activeCaseCount, profile, cases }, schedule, visits] = await Promise.all([
    healthOverview(userId),
    patientScheduleOverview(userId, new Date(now.getTime() - CONSULTATION_GRACE_PERIOD_MS)),
    homeVisitOverview({ patient: userId }),
  ]);
  return {
    activeCaseCount, upcomingCount: schedule.upcoming, pendingHomeVisits: visits.pending, completedConsultations: schedule.completed,
    hasHealthProfile: Boolean(profile),
    careStatus: activeCaseCount > 0 ? 'active' : 'inactive',
    updatedAt: now.toISOString(),
    recentCases: cases.map((item) => ({
      id: String(item._id), title: item.title, concernType: item.concernType,
      clinicalStatus: item.clinicalStatus || 'not-assessed', updatedAt: item.updatedAt,
    })),
    nextAppointment: schedule.next,
  };
}
