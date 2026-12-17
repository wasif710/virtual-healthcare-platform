// Scheduled consultations use fixed 30-minute slots.
export const SLOT_DURATION_MINUTES = 30;
export const SLOT_DURATION_MS = SLOT_DURATION_MINUTES * 60 * 1000;

// Slot start times use 5-minute increments.
export const SLOT_START_INCREMENT_MINUTES = 5;
export const SLOT_START_INCREMENT_MS =
  SLOT_START_INCREMENT_MINUTES * 60 * 1000;

// A slot must be at least 5 minutes in the future and within 60 days.
export const BOOKING_NOTICE_MS = 5 * 60 * 1000;
export const PUBLISH_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;

// A doctor may start up to 10 minutes after a slot ends. After that,
// an unstarted consultation is finalized as no-show.
export const CONSULTATION_GRACE_PERIOD_MS = 10 * 60 * 1000;

function minutes(key, fallback) {
  const value = process.env[key] === undefined ? fallback : Number(process.env[key]);
  if (!Number.isSafeInteger(value) || value < 1 || value > 1440) throw new Error(`${key} must be between 1 and 1440 minutes.`);
  return value * 60000;
}

export const paymentHoldMs = () => minutes('APPOINTMENT_PAYMENT_HOLD_MINUTES', 10);
export const rescheduleCutoffMs = () => minutes('APPOINTMENT_RESCHEDULE_CUTOFF_MINUTES', 120);
export const paidNoShowGraceMs = () => minutes('APPOINTMENT_NO_SHOW_GRACE_MINUTES', 10);

export const MAX_SLOTS_PER_REQUEST = 20;
export const MAX_CONSULTATION_FEE_PKR = 100000;

export const CONSULTATION_MODES = ['online', 'in-person'];
export const SLOT_STATUSES = ['available', 'booked', 'withdrawn'];
