import { changeVisit, expirableVisits, nearestHomeVisitDoctors } from './homeVisitStore.js';
export function visitExpired(record, now = new Date()) {
  const clock = now.getTime();
  if (record.status === 'requested') return Boolean(record.preferredTimes?.length && record.preferredTimes.every((time) => new Date(time.endsAt).getTime() < clock));
  if (record.status === 'time_proposed') return new Date(record.proposedEndsAt).getTime() < clock;
  if (record.status === 'scheduled') return Math.max(new Date(record.scheduledEndsAt).getTime(), record.proposedEndsAt ? new Date(record.proposedEndsAt).getTime() : 0) < clock;
  return false; // A visit already started is never force-completed/expired.
}
export function nextOfferDeadline(preferredTimes, now = new Date()) {
  const lastStart = Math.max(...preferredTimes.map((time) => new Date(time.startsAt).getTime()));
  return new Date(Math.min(lastStart, now.getTime() + 15 * 60 * 1000));
}

export async function offerNextHomeVisitDoctor(record, now = new Date()) {
  const location = record.events?.[0]?.matchLocation;
  if (!location) return undefined;
  const tried = new Set([String(record.doctor), ...record.events.map((event) => event.offeredTo)]);
  const preferredTimes = record.preferredTimes.filter((time) => new Date(time.startsAt) > now);
  const candidates = preferredTimes.length ? await nearestHomeVisitDoctors(record.patient, { city: record.city, location, preferredTimes }) : [];
  const next = candidates.find(({ id }) => !tried.has(id));
  return changeVisit(record, record.version, next ? 'requested' : 'rejected', next ? { doctorId: next.id, doctorName: next.name } : {}, {
    actor: null, action: next ? 'requested' : 'rejected',
    note: next ? 'Request offered to the next available doctor.' : 'No other eligible doctor is available for these times. Choose another time or doctor.',
    ...(next && { offeredTo: next.id, responseBy: nextOfferDeadline(preferredTimes, now) }), at: now,
  });
}

export async function expireHomeVisits(now = new Date(), scope = {}) {
  const records = await expirableVisits(now, scope);
  let expired = 0;
  for (const record of records) {
    if (record.status === 'requested' && record.events?.[0]?.matchLocation &&
        new Date(record.events.at(-1).responseBy) <= now) {
      if (await offerNextHomeVisitDoctor(record, now)) expired++;
      continue;
    }
    if (!visitExpired(record, now)) continue;
    const updated = await changeVisit(record, record.version, 'expired', {}, {
      actor: null, action: 'expired', note: 'The visit was not started before its available time ended. Request another visit if needed.', at: now,
    });
    if (updated) expired++;
  }
  return expired;
}
