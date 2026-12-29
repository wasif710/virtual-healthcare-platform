import '../../styles/patient-workspace.css';
import { todayRange } from '../../utils/localDate.js';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { appointmentDisplay } from '../../utils/appointmentLifecycle.js';

import * as appointmentApi from '../../api/appointmentApi.js';
import HistoryDateFilters from '../../components/reports/HistoryDateFilters.jsx';
import HistoryNavigation from '../../components/reports/HistoryNavigation.jsx';

import {
  formatAppointmentTime,
  formatConsultationFee,
} from '../../utils/appointmentFormatters.js';

const bookingFilters = {
  all: 'All statuses', scheduled: 'Scheduled', 'in-progress': 'In progress', completed: 'Completed',
  'no-show': 'Marked as no-show', cancelled: 'Cancelled', held: 'Held for payment', expired: 'Payment hold expired',
};

function AppointmentCard({ appointment, onCancelled, now }) {
  const display = appointmentDisplay(appointment, now);
  const [showCancellation, setShowCancellation] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  async function handleCancellation(event) {
    event.preventDefault();

    if (submittingRef.current || !display.canCancel) return;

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
          className="report-status align-self-start"
          data-status={appointment.consultationStatus || appointment.bookingStatus}
        >
          {display.label}
        </span>
      </div>

      {appointment.bookingStatus === 'confirmed' && appointment.consultationStatus === 'scheduled' &&
        Date.parse(appointment.startsAt) > now && Date.parse(appointment.startsAt) - now <= 86400000 && (
          <p className="alert alert-info" role="status">Reminder: your consultation is within the next 24 hours.</p>
        )}
      {appointment.clinicAddress && (
        <p className="text-break">
          <strong>Clinic:</strong> {appointment.clinicAddress}
        </p>
      )}

      <p className="text-break">
        <strong>Consultation reason:</strong> {appointment.reason}
      </p>

      <div className="d-flex flex-wrap gap-2 mb-3">
        <Link className="vh-button vh-button--outline" to={`/payments?bookingId=${appointment.bookingId}`}>
          {appointment.bookingStatus === 'held' ? 'Continue to payment' : 'Payment & appointment options'}
        </Link>
        {appointment.bookingStatus === 'confirmed' && <Link className="vh-button vh-button--outline"
          to={`/consultations?slotId=${appointment.slotId}&bookingId=${appointment.bookingId}`}>Open consultation details</Link>}
      </div>

      {appointment.bookingStatus === 'cancelled' ? (
        <p className="text-secondary mb-0 text-break">
          <strong>Cancellation reason:</strong>{' '}
          {appointment.cancellationReason}
        </p>
      ) : (
        <>
          <p className="small text-secondary">
            {display.message}
          </p>

          {display.canCancel && !showCancellation && (
            <button
              type="button"
              className="btn btn-outline-danger"
              onClick={() => setShowCancellation(true)}
            >
              Cancel appointment
            </button>
          )}

          {display.canCancel && showCancellation && (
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
  const [now, setNow] = useState(Date.now);
  const clock = useRef(null);
  useEffect(() => {
    const update = () => setNow(clock.current ? clock.current.server + performance.now() - clock.current.monotonic : Date.now());
    const timer = setInterval(update, 1000);
    window.addEventListener('focus', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dates, setDates] = useState(todayRange);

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
          status: statusFilter,
          ...dates,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        clock.current = { server: Date.parse(data.serverNow) || Date.now(), monotonic: performance.now() };
        const totalPages = Math.max(1, data.pagination.totalPages);
        if (page > totalPages) { setPage(totalPages); return; }
        setNow(clock.current.server);
        setResult({
          status: 'ready',
          appointments: data.appointments,
          totalPages,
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
  }, [page, refreshKey, statusFilter, dates]);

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
      className="account-page patient-workspace patient-appointments"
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

        <HistoryNavigation />
        <section className="report-panel mb-3" aria-label="Appointment filters">
          <div className="report-toolbar mb-0">
            <label className="report-filter">Appointment status<select className="form-select" value={statusFilter} onChange={(event) => {
              setStatusFilter(event.target.value);
              refresh(1);
            }}>{Object.entries(bookingFilters).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <HistoryDateFilters {...dates} onApply={(range) => { setDates(range); refresh(1); }} />
          </div>
          <p className="small">Appointment dates use Pakistan time.</p>
        </section>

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
                <h2 className="h5">{statusFilter !== 'all' || dates.from || dates.through ? 'No appointments match these filters' : 'No appointments yet'}</h2>
                <p className="text-secondary mb-0">
                  {statusFilter !== 'all' || dates.from || dates.through ? 'Change the status or clear the dates to see other appointments.' : 'Choose a doctor and an available time to book a consultation.'}
                </p>
              </section>
            )}

            {result.appointments.map((appointment) => (
              <AppointmentCard
                key={appointment.bookingId}
                appointment={appointment}
                now={now}
                onCancelled={() => {
                  setNotice('Your appointment has been cancelled.');
                  refresh();
                }}
              />
            ))}

            {result.totalPages > 1 && <nav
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
            </nav>}
          </>
        )}
      </div>
    </main>
  );
}
