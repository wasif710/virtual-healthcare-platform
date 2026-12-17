import { useRef, useState } from 'react';
import * as appointmentApi from '../../api/appointmentApi.js';

export default function DoctorSlotActions({ slot, onChanged }) {
  const [action, setAction] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  function chooseAction(value) {
    setAction(value);
    setError('');
    setReason('');
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (!action || submittingRef.current) return;

    if (action === 'cancel' && reason.trim().length < 10) {
      setError('Provide a cancellation reason of at least 10 characters.');
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setError('');

    try {
      if (action === 'cancel') {
        await appointmentApi.cancelBooking(
          slot.id,
          slot.booking.id,
          reason.trim(),
        );
      } else if (action === 'reopen') {
        await appointmentApi.reopenSlot(slot.id);
      } else {
        await appointmentApi.withdrawSlot(slot.id);
      }

      setAction('');
      onChanged();
    } catch (requestError) {
      setError(
        requestError.message ||
          'The result could not be confirmed. Refresh the schedule before retrying.',
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <div>
      {slot.booking && (
        <div className="mb-2">
          <strong className="d-block">{slot.booking.fullName}</strong>
          <span className="small text-break">{slot.booking.reason}</span>
        </div>
      )}

      {!action && (
        <>
          {slot.status === 'available' && (
            <button
              type="button"
              className="btn btn-outline-danger btn-sm"
              onClick={() => chooseAction('withdraw')}
            >
              Withdraw slot
            </button>
          )}

          {slot.status === 'withdrawn' && (
            <button
              type="button"
              className="btn btn-outline-success btn-sm"
              onClick={() => chooseAction('reopen')}
            >
              Reopen slot
            </button>
          )}

          {slot.status === 'booked' && slot.booking && (
            <button
              type="button"
              className="btn btn-outline-danger btn-sm"
              onClick={() => chooseAction('cancel')}
            >
              Cancel appointment
            </button>
          )}
        </>
      )}

      {action && (
        <form onSubmit={handleSubmit} className="border rounded-3 p-3">
          <p className="small">
            {action === 'cancel'
              ? 'The appointment will be cancelled and this slot will be withdrawn. Your reason will appear in the user’s appointment history.'
              : action === 'reopen'
                ? 'This slot will become available for new bookings at its existing fee and consultation mode.'
                : 'This unbooked slot will no longer accept bookings.'}
          </p>

          {error && (
            <div className="alert alert-danger small" role="alert">
              {error}
            </div>
          )}

          {action === 'cancel' && (
            <div className="mb-3">
              <label
                htmlFor={`doctor-cancellation-${slot.id}`}
                className="form-label small"
              >
                Cancellation reason
              </label>
              <textarea
                id={`doctor-cancellation-${slot.id}`}
                className="form-control"
                rows={3}
                required
                minLength={10}
                maxLength={500}
                disabled={isSubmitting}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
          )}

          <div className="d-flex flex-wrap gap-2">
            <button
              type="submit"
              className={`btn btn-sm ${
                action === 'reopen' ? 'btn-success' : 'btn-danger'
              }`}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : 'Confirm'}
            </button>

            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              disabled={isSubmitting}
              onClick={() => setAction('')}
            >
              Back
            </button>
          </div>
        </form>
      )}
    </div>
  );
}