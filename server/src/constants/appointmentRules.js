// Scheduled consultations use fixed slots in this milestone.
export const SLOT_DURATION_MINUTES = 30;
export const SLOT_DURATION_MS = SLOT_DURATION_MINUTES * 60 * 1000;

// Publish up to 60 days ahead, with at least 30 minutes of notice.
export const BOOKING_NOTICE_MS = 30 * 60 * 1000;
export const PUBLISH_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;

export const MAX_SLOTS_PER_REQUEST = 20;
export const MAX_CONSULTATION_FEE_PKR = 100000;

export const CONSULTATION_MODES = ['online', 'in-person'];
export const SLOT_STATUSES = ['available', 'booked', 'withdrawn'];