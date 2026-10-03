import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import * as appointmentApi from '../../api/appointmentApi.js';

import {
  formatAppointmentTime,
  formatConsultationFee,
} from '../../utils/appointmentFormatters.js';

function AppointmentCard({ appointment, onCancelled }) {
  const [showCancellation, setShowCancellation] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  async function handleCancellation(event) {
    event.preventDefault();

    if (submittingRef.current) return;

    if (reason.trim().length < 10) {
      setError('Please provide a cancellation reason of at least 10 characters.');
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setError('');

    try {
      await appointmentApi.cancelBooking(
        appointment.slotId,
        appointment.bookingId,
        reason.trim(),
      );
      onCancelled();
    } catch (requestError) {
      setError(requestError.message || 'Could not confirm cancellation.');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <article className="account-profile p-4 mb-4">
      <div className="d-flex flex-wrap justify-content-between gap-3">
        <div>
          <h2 className="h5">{appointment.professionalName}</h2>
          <p className="mb-2">
            {formatAppointmentTime(appointment.startsAt)} (Pakistan time)
          </p>
          <p className="text-secondary mb-2">
            {appointment.mode === 'online' ? 'Online consultation' : 'In-person consultation'}
            {' | '}
            {formatConsultationFee(appointment.feePkr)}
          </p>
        </div>

        <span
          className={`badge align-self-start ${
            appointment.bookingStatus === 'cancelled'
              ? 'text-bg-secondary'
              : 'text-bg-success'
          }`}
        >
          {appointment.bookingStatus}
        </span>
      </div>

      {appointment.clinicAddress && (
        <p className="text-break">
          <strong>Clinic:</strong> {appointment.clinicAddress}
        </p>
      )}

      <p className="text-break">
        <strong>Consultation reason:</strong> {appointment.reason}
      </p>

      {appointment.bookingStatus === 'cancelled' ? (
        <p className="text-secondary mb-0 text-break">
          <strong>Cancellation reason:</strong>{' '}
          {appointment.cancellationReason}
        </p>
      ) : (
        <>
          <p className="small text-secondary">
            Cancellation is available before the appointment start time.
            A confirmed booking does not indicate completed treatment or payment.
          </p>

          {!showCancellation && (
            <button
              type="button"
              className="btn btn-outline-danger"
              onClick={() => setShowCancellation(true)}
            >
              Cancel appointment
            </button>
          )}

          {showCancellation && (
            <form onSubmit={handleCancellation} className="border-top pt-3">
              {error && (
                <div className="alert alert-danger" role="alert">
                  {error}
                </div>
              )}

              <label
                htmlFor={`cancel-${appointment.bookingId}`}
                className="form-label"
              >
                Why are you cancelling?
              </label>
              <textarea
                id={`cancel-${appointment.bookingId}`}
                className="form-control"
                rows={2}
                required
                minLength={10}
                maxLength={500}
                disabled={isSubmitting}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />

              <div className="d-flex flex-wrap gap-3 mt-3">
                <button
                  type="submit"
                  className="btn btn-danger"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Cancelling...' : 'Confirm cancellation'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  disabled={isSubmitting}
                  onClick={() => setShowCancellation(false)}
                >
                  Keep appointment
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </article>
  );
}

export default function MyAppointmentsPage() {
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState('');

  const [result, setResult] = useState({
    status: 'loading',
    appointments: [],
    totalPages: 1,
    error: '',
  });

  useEffect(() => {
    document.title = 'My Appointments | Virtual Healthcare';
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadAppointments() {
      try {
        const data = await appointmentApi.getMyAppointments({
          page,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setResult({
          status: 'ready',
          appointments: data.appointments,
          totalPages: Math.max(1, data.pagination.totalPages),
          error: '',
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setResult({
          status: 'error',
          appointments: [],
          totalPages: 1,
          error: error.message,
        });
      }
    }

    void loadAppointments();

    return () => controller.abort();
  }, [page, refreshKey]);

  function refresh(nextPage = page) {
    setPage(nextPage);
    setResult({
      status: 'loading',
      appointments: [],
      totalPages: 1,
      error: '',
    });
    setRefreshKey((previous) => previous + 1);
  }

  return (
    <main
      id="main-content"
      className="account-page"
      tabIndex={-1}
      aria-labelledby="appointments-title"
    >
      <div className="vh-container">
        <header className="account-page__header">
          <div>
            <p className="account-page__eyebrow">Your consultations</p>
            <h1 id="appointments-title">My Appointments</h1>
            <p className="account-page__description">
              Review bookings and cancellation history for your own care.
            </p>
          </div>

          <div className="d-flex flex-wrap gap-3">
            <Link to="/doctors" className="vh-button vh-button--primary">
              Find Doctor
            </Link>
            <button
              type="button"
              className="vh-button vh-button--outline"
              disabled={result.status === 'loading'}
              onClick={() => refresh()}
            >
              Refresh
            </button>
          </div>
        </header>

        {notice && (
          <div className="alert alert-success" role="status">
            {notice}
          </div>
        )}

        {result.status === 'loading' && (
          <p role="status">Loading appointments...</p>
        )}

        {result.status === 'error' && (
          <div className="alert alert-danger" role="alert">
            {result.error}
          </div>
        )}

        {result.status === 'ready' && (
          <>
            {result.appointments.length === 0 && (
              <section className="account-profile p-4">
                <h2 className="h5">No appointments yet</h2>
                <p className="text-secondary mb-0">
                  Choose a doctor and an available time to book a consultation.
                </p>
              </section>
            )}

            {result.appointments.map((appointment) => (
              <AppointmentCard
                key={appointment.bookingId}
                appointment={appointment}
                onCancelled={() => {
                  setNotice('Your appointment has been cancelled.');
                  refresh();
                }}
              />
            ))}

            <nav
              className="d-flex justify-content-between align-items-center gap-3 mt-4"
              aria-label="Appointment pages"
            >
              <button
                type="button"
                className="btn btn-outline-secondary"
                disabled={page <= 1}
                onClick={() => refresh(page - 1)}
              >
                Previous
              </button>
              <span>
                Page {page} of {result.totalPages}
              </span>
              <button
                type="button"
                className="btn btn-outline-secondary"
                disabled={page >= result.totalPages}
                onClick={() => refresh(page + 1)}
              >
                Next
              </button>
            </nav>
          </>
        )}
      </div>
    </main>
  );
}