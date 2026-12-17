import { consultationSlots } from './appointmentStore.js';
import { finalizeExpiredConsultation } from './consultationService.js';
import { CONSULTATION_GRACE_PERIOD_MS } from '../constants/appointmentRules.js';
import { cleanupNoShowMeetings } from './zoomCleanupService.js';
import { expireHomeVisits } from './homeVisitLifecycleService.js';

const POLL_INTERVAL_MS = 5 * 1000;
const BATCH_SIZE = 100;

let timer = null;
let isRunning = false;

/**
 * Finalize expired, unstarted consultations and retry Zoom meeting cleanup.
 * A conditional status/version update makes this safe against a doctor
 * starting the call at the same time. In-progress calls are never ended here.
 */
export async function expireUnstartedConsultations(now = new Date()) {
  const { slots } = await consultationSlots({
    before: new Date(now.getTime() - CONSULTATION_GRACE_PERIOD_MS),
    status: 'scheduled', oldestFirst: true, manualNoShow: false, limit: BATCH_SIZE,
  });
  let finalized = 0;
  for (const slot of slots) {
    if (await finalizeExpiredConsultation(slot, now)) finalized++;
  }
  const cleaned = await cleanupNoShowMeetings(now);
  return { examined: slots.length, finalized, cleaned };
}

async function runExpiryPass() {
  if (isRunning) return;
  isRunning = true;

  try {
    await expireUnstartedConsultations();
    await expireHomeVisits();
  } catch (error) {
    console.error(`Consultation expiry pass failed (${error.name || 'Error'}).`);
  } finally {
    isRunning = false;
  }
}

export function startConsultationExpiryWorker() {
  if (timer) return;
  void runExpiryPass();
  timer = setInterval(() => void runExpiryPass(), POLL_INTERVAL_MS);
  timer.unref?.();
}

export function stopConsultationExpiryWorker() {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}
