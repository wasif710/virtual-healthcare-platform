import { localToday } from '../../utils/localDate.js';
import WorkspaceHeader from '../../components/doctor/WorkspaceHeader.jsx';
import { useEffect, useRef, useState } from 'react';

import { CalendarDays, RefreshCw } from 'lucide-react';

import * as appointmentApi from '../../api/appointmentApi.js';
import DoctorSlotActions from '../../components/doctor/DoctorSlotActions.jsx';
import { DoctorReschedules } from '../../components/appointments/PaidAppointmentActions.jsx';

const FIVE_MINUTES_MS = 5 * 60 * 1000;
const HALF_HOUR_MS = 30 * 60 * 1000;
const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;

const statusClasses = {
  available: 'text-bg-success',
  booked: 'text-bg-primary',
  held: 'text-bg-warning',
  withdrawn: 'text-bg-secondary',
};

const dateFormatter = new Intl.DateTimeFormat('en-PK', {
  timeZone: 'Asia/Karachi',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat('en-PK', {
  timeZone: 'Asia/Karachi',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const feeFormatter = new Intl.NumberFormat('en-PK', {
  style: 'currency',
  currency: 'PKR',
  maximumFractionDigits: 0,
});

function formatTime(value) {
  return timeFormatter.format(new Date(value));
}

function formatDate(value) {
  return dateFormatter.format(new Date(value));
}

function PublishSlotsForm({ onPublished }) {
  const [values, setValues] = useState(() => ({
    date: localToday(),
    time: '',
    count: '1',
    mode: 'online',
    feePkr: '',
    clinicAddress: '',
  }));

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState([]);

  const submittingRef = useRef(false);

  function handleChange(event) {
    const { name, value } = event.target;

    setValues((previous) => ({
      ...previous,
      [name]: value,
      ...(name === 'mode' && value === 'online'
        ? { clinicAddress: '' }
        : {}),
    }));

    setError('');
    setResults([]);
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (submittingRef.current) return;

    setError('');
    setResults([]);

    // Interpret the entered time as Pakistan time, not browser local time.
    const startsAt = new Date(
      `${values.date}T${values.time}:00+05:00`,
    ).getTime();

    const count = Number(values.count);
    const feePkr = Number(values.feePkr);
    const now = Date.now();

    if (
      !Number.isFinite(startsAt) ||
      startsAt % FIVE_MINUTES_MS !== 0
    ) {
      setError('Choose a start time in 5-minute increments.');
      return;
    }

    if (!Number.isInteger(count) || count < 1 || count > 20) {
      setError('Choose between 1 and 20 slots.');
      return;
    }

    if (
      startsAt < now + FIVE_MINUTES_MS ||
      startsAt + (count - 1) * HALF_HOUR_MS > now + SIXTY_DAYS_MS
    ) {
      setError(
        'Slots must start at least 5 minutes from now and within the next 60 days.',
      );
      return;
    }

    if (
      values.feePkr.trim() === '' ||
      !Number.isInteger(feePkr) ||
      feePkr < 0 ||
      feePkr > 100000
    ) {
      setError('Enter a whole-number fee between PKR 0 and PKR 100,000.');
      return;
    }

    if (
      values.mode === 'in-person' &&
      values.clinicAddress.trim().length < 10
    ) {
      setError('Enter a complete clinic address of at least 10 characters.');
      return;
    }

    const slots = Array.from({ length: count }, (_, index) => ({
      startsAt: new Date(startsAt + index * HALF_HOUR_MS).toISOString(),
      mode: values.mode,
      feePkr,
      clinicAddress:
        values.mode === 'in-person' ? values.clinicAddress.trim() : '',
    }));

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const data = await appointmentApi.publishSlots(slots);
      setResults(data.results);
      onPublished();
    } catch (requestError) {
      setError(
        requestError.message ||
          'Publishing could not be confirmed. Refresh your schedule.',
      );

      // An interrupted request may have saved some slots.
      onPublished();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section
      className="account-profile p-4 p-lg-5"
      aria-labelledby="publish-slots-title"
    >
      <h2 id="publish-slots-title" className="h4">
        Publish consultation slots
      </h2>

      <p className="text-secondary mb-4">
        Each consultation lasts 30 minutes. Published slots can be booked
        without a separate acceptance request.
      </p>

      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <fieldset disabled={isSubmitting}>
          <div className="row g-4">
            <div className="col-md-6 col-xl-3">
              <label htmlFor="slot-date" className="form-label">
                Consultation date
              </label>
              <input
                id="slot-date"
                className="form-control"
                type="date"
                name="date"
                required
                value={values.date}
                onChange={handleChange}
              />
            </div>

            <div className="col-md-6 col-xl-3">
              <label htmlFor="slot-time" className="form-label">
                First slot starts at
              </label>
              <input
                id="slot-time"
                className="form-control"
                type="time"
                name="time"
                step={300}
                required
                aria-describedby="slot-time-help"
                value={values.time}
                onChange={handleChange}
              />
              <div id="slot-time-help" className="form-text">
                Choose any 5-minute increment, such as 7:50 PM. Pakistan time
                (UTC+05:00).
              </div>
            </div>

            <div className="col-md-6 col-xl-3">
              <label htmlFor="slot-count" className="form-label">
                Consecutive slots
              </label>
              <input
                id="slot-count"
                className="form-control"
                type="number"
                name="count"
                min={1}
                max={20}
                step={1}
                required
                aria-describedby="slot-count-help"
                value={values.count}
                onChange={handleChange}
              />
              <div id="slot-count-help" className="form-text">
                Example: 4 slots cover two hours.
              </div>
            </div>

            <div className="col-md-6 col-xl-3">
              <label htmlFor="slot-fee" className="form-label">
                Fee per consultation (PKR)
              </label>
              <input
                id="slot-fee"
                className="form-control"
                type="number"
                name="feePkr"
                min={0}
                max={100000}
                step={1}
                required
                value={values.feePkr}
                onChange={handleChange}
              />
            </div>

            <div className="col-md-6">
              <label htmlFor="slot-mode" className="form-label">
                Consultation mode
              </label>
              <select
                id="slot-mode"
                name="mode"
                className="form-select"
                value={values.mode}
                onChange={handleChange}
              >
                <option value="online">Online consultation</option>
                <option value="in-person">In-person consultation</option>
              </select>
            </div>

            {values.mode === 'in-person' && (
              <div className="col-md-6">
                <label htmlFor="slot-address" className="form-label">
                  Clinic address
                </label>
                <input
                  id="slot-address"
                  name="clinicAddress"
                  className="form-control"
                  required
                  minLength={10}
                  maxLength={300}
                  value={values.clinicAddress}
                  onChange={handleChange}
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            className="vh-button vh-button--primary mt-4"
            aria-busy={isSubmitting}
          >
            <CalendarDays size={18} aria-hidden="true" />
            {isSubmitting ? 'Publishing...' : 'Publish slots'}
          </button>
        </fieldset>
      </form>

      {results.length > 0 && (
        <div className="mt-4" role="status">
          <h3 className="h6">Publishing results</h3>

          <ul className="list-unstyled mb-0">
            {results.map((result) => (
              <li
                key={result.startsAt}
                className={`border rounded-3 p-3 mt-2 ${
                  result.outcome === 'published'
                    ? 'text-success'
                    : 'text-secondary'
                }`}
              >
                <strong>
                  {formatDate(result.startsAt)} at{' '}
                  {formatTime(result.startsAt)}
                </strong>
                {' - '}
                {result.outcome === 'published'
                  ? 'Published'
                  : result.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function DoctorAvailabilityPage() {
  const [mode, setMode] = useState('all');
  const [slotStatus, setSlotStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  const [schedule, setSchedule] = useState({
    status: 'loading',
    slots: [],
    totalPages: 1,
    error: '',
  });

  useEffect(() => {
    document.title = 'Doctor Availability | Virtual Healthcare';
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadSchedule() {
      try {
        const data = await appointmentApi.getDoctorSchedule({
          page,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setSchedule({
          status: 'ready',
          slots: data.slots,
          totalPages: Math.max(1, data.pagination.totalPages),
          error: '',
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setSchedule({
          status: 'error',
          slots: [],
          totalPages: 1,
          error: error.message || 'Could not load your schedule.',
        });
      }
    }

    void loadSchedule();

    return () => controller.abort();
  }, [page, refreshKey]);

  function refreshSchedule() {
    setSchedule({
      status: 'loading',
      slots: [],
      totalPages: 1,
      error: '',
    });

    setRefreshKey((previous) => previous + 1);
  }

  function changePage(nextPage) {
    setPage(nextPage);
    refreshSchedule();
  }

  const visibleSlots = schedule.slots.filter((slot) => (mode === 'all' || slot.mode === mode) && (slotStatus === 'all' || slot.status === slotStatus));

  return (
    <main
      id="main-content"
      className="account-page doctor-workspace"
      tabIndex={-1}
      aria-labelledby="availability-title"
    >
      <div className="vh-container">
        <WorkspaceHeader id="availability-title" title="My Availability" description="Publish consultation times, review your bookings and keep your schedule up to date. All published times are shown in Pakistan time." icon={CalendarDays} />
        <div className="workspace-info">Publish your online or in-person consultation times below. Booked appointments require a cancellation reason; unbooked slots can be withdrawn or reopened.</div>
        {schedule.status === 'ready' && <><p className="workspace-note">Upcoming schedule on this page</p><div className="workspace-summary"><div><strong>{schedule.slots.filter((slot) => slot.status === 'available').length}</strong><span>Available to book</span></div><div><strong>{schedule.slots.filter((slot) => slot.status === 'booked').length}</strong><span>Patient bookings</span></div><div><strong>{schedule.slots.filter((slot) => slot.status === 'withdrawn').length}</strong><span>Withdrawn times</span></div></div></>}
        <details open className="mb-3"><summary className="fw-semibold mb-2">Publish consultation slots</summary><PublishSlotsForm onPublished={refreshSchedule} /></details>
        <DoctorReschedules onChanged={refreshSchedule} />

        <section
          className="account-session mt-4"
          aria-labelledby="schedule-title"
          aria-busy={schedule.status === 'loading'}
        >
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
            <div>
              <h2 id="schedule-title" className="h4 mb-1">
                Upcoming schedule
              </h2>
              <p className="text-secondary mb-0">
                Withdraw unbooked slots, reopen withdrawn times or cancel
                booked appointments with a reason.
              </p>
            </div>

            <button
              type="button"
              className="vh-button vh-button--outline"
              onClick={refreshSchedule}
              disabled={schedule.status === 'loading'}
            >
              <RefreshCw size={18} aria-hidden="true" />
              Refresh schedule
            </button>
          </div>

          {schedule.status === 'loading' && (
            <p role="status">Loading your schedule...</p>
          )}

          {schedule.status === 'error' && (
            <div className="alert alert-danger" role="alert">
              {schedule.error}
            </div>
          )}

          {schedule.status === 'ready' && (
            <>
              <div className="d-flex flex-wrap gap-3 mb-3" aria-label="Filters for slots on this page">
                <label>Visit type<select className="form-select" value={mode} onChange={(event) => setMode(event.target.value)}>
                  <option value="all">All visit types</option><option value="online">Online</option><option value="in-person">In person</option>
                </select></label>
                <label>Slot status<select className="form-select" value={slotStatus} onChange={(event) => setSlotStatus(event.target.value)}>
                  <option value="all">All statuses</option><option value="available">Available</option><option value="held">Held for payment</option><option value="booked">Booked</option><option value="withdrawn">Withdrawn</option>
                </select></label>
              </div>
              {visibleSlots.length === 0 ? (
                <div className="border rounded-4 p-4 text-center">
                  <CalendarDays size={32} aria-hidden="true" />
                  <h3 className="h5 mt-3">
                    No matching upcoming slots on this page
                  </h3>
                  <p className="text-secondary mb-0">
                    Change the filters or publish additional consultation times.
                  </p>
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="table align-middle">
                    <caption>
                      Published fees do not indicate that payment has been
                      collected.
                    </caption>

                    <thead>
                      <tr>
                        <th scope="col">Date and time</th>
                        <th scope="col">Consultation</th>
                        <th scope="col">Fee</th>
                        <th scope="col">Status</th>
                        <th scope="col">Booking / action</th>
                      </tr>
                    </thead>

                    <tbody>
                      {visibleSlots.map((slot) => (
                        <tr key={slot.id}>
                          <td>
                            <span className="d-block fw-semibold">
                              {formatDate(slot.startsAt)}
                            </span>
                            <span className="small text-secondary">
                              {formatTime(slot.startsAt)}
                              {' - '}
                              {formatTime(slot.endsAt)}
                            </span>
                          </td>

                          <td>
                            {slot.mode === 'online'
                              ? 'Online'
                              : 'In person'}

                            {slot.clinicAddress && (
                              <span className="d-block small text-secondary text-break">
                                {slot.clinicAddress}
                              </span>
                            )}
                          </td>

                          <td className="text-nowrap">
                            {feeFormatter.format(slot.feePkr)}
                          </td>

                          <td>
                            <span
                              className={`badge ${
                                statusClasses[slot.status] ||
                                'text-bg-secondary'
                              }`}
                            >
                              {({ available: 'Available to book', booked: 'Patient booked', held: 'Held for payment', withdrawn: 'Withdrawn' })[slot.status] || slot.status}
                            </span>
                          </td>

                          <td>
                            <DoctorSlotActions
                              slot={slot}
                              onChanged={refreshSchedule}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <nav
                className="d-flex justify-content-between align-items-center gap-3 mt-4"
                aria-label="Schedule pages"
              >
                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  disabled={page <= 1}
                  onClick={() => changePage(page - 1)}
                >
                  Previous
                </button>

                <span className="small">
                  Page {page} of {schedule.totalPages}
                </span>

                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  disabled={page >= schedule.totalPages}
                  onClick={() => changePage(page + 1)}
                >
                  Next
                </button>
              </nav>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
