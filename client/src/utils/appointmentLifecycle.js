const GRACE_MS = 10 * 60 * 1000;
export function appointmentDisplay(appointment, now = Date.now()) {
  if (appointment.bookingStatus === 'cancelled') return { label: 'Cancelled', canCancel: false };
  if (appointment.bookingStatus === 'expired' ||
      (appointment.bookingStatus === 'held' && now >= Date.parse(appointment.holdExpiresAt))) {
    return { label: 'Payment hold expired', canCancel: false, message: 'The slot hold has ended. Open payment options to check any payment you made.' };
  }
  if (appointment.bookingStatus === 'held') {
    return { label: 'Held for payment', canCancel: false, message: 'Complete payment before the hold ends to confirm this appointment.' };
  }
  const status = appointment.consultationStatus;
  if (status === 'completed') return { label: 'Completed', canCancel: false, message: 'This consultation has been completed.' };
  if (status === 'in-progress') return { label: 'In progress', canCancel: false, message: 'Your consultation has started. Open My Consultations to continue.' };
  if (status === 'no-show') return { label: 'Consultation not started', canCancel: false, message: 'The consultation was not started within the allowed time. Book another appointment if needed.' };
  const starts = Date.parse(appointment.startsAt);
  const ends = Date.parse(appointment.endsAt);
  if (!Number.isFinite(starts) || !Number.isFinite(ends)) return { label: 'Check consultation', canCancel: false, message: 'Refresh or open My Consultations to check this appointment.' };
  const cutoff = appointment.startCutoffAt ? Date.parse(appointment.startCutoffAt) : ends + GRACE_MS;
  if (now > cutoff) return { label: 'Start window closed', canCancel: false, message: 'Open My Consultations for the latest status.' };
  if (now >= starts) return { label: 'Awaiting consultation', canCancel: false, message: 'Open My Consultations for the current start window.' };
  return { label: 'Confirmed', canCancel: true, message: 'Your appointment is upcoming. Cancellation is available before its start time.' };
}
