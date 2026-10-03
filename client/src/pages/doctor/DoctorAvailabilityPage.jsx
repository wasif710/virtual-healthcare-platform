import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CalendarDays, RefreshCw } from 'lucide-react';

import * as appointmentApi from '../../api/appointmentApi.js';

const HALF_HOUR_MS = 30 * 60 * 1000;
const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;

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
  const [values, setValues] = useState({
    date: '',
    time: '',
    count: '1',
    mode: 'online',
    feePkr: '',
    clinicAddress: '',
  });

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

    // An explicit offset prevents browser timezone differences.
    const startsAt = new Date(
      `${values.date}T${values.time}:00+05:00`,
    ).getTime();

    const count = Number(values.count);
    const feePkr = Number(values.feePkr);
    const now = Date.now();

    if (
      !Number.isFinite(startsAt) ||
      startsAt % HALF_HOUR_MS !== 0
    ) {
      setError('Choose a start time on the hour or half hour.');
      return;
    }

    if (!Number.isInteger(count) || count < 1 || count > 20) {
      setError('Choose between 1 and 20 slots.');
      return;
    }

    if (
      startsAt < now + HALF_HOUR_MS ||
      startsAt + (count - 1) * HALF_HOUR_MS > now + SIXTY_DAYS_MS
    ) {
      setError(
        'Slots must start at least 30 minutes from now and within the next 60 days.',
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

      // A interrupted request may have saved some of the requested slots.
      onPublished();
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section className="account-profile p-4 p-lg-5">
      <h2 className="h4">Publish consultation slots</h2>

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
                step={1800}
                required
                aria-describedby="slot-time-help"
                value={values.time}
                onChange={handleChange}
              />
              <div id="slot-time-help" className="form-text">
                Pakistan time (UTC+05:00).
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
                value={values.count}
                onChange={handleChange}
              />
              <div className="form-text">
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
                  {formatDate(result.startsAt)} at {formatTime(result.startsAt)}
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
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pendingWithdrawal, setPendingWithdrawal] = useState(null);
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');

  const withdrawingRef = useRef(false);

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
    setPendingWithdrawal(null);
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

  async function confirmWithdrawal() {
    if (!pendingWithdrawal || withdrawingRef.current) return;

    withdrawingRef.current = true;
    setIsWithdrawing(true);
    setActionError('');
    setNotice('');

    try {
      await appointmentApi.withdrawSlot(pendingWithdrawal.id);
      setNotice('The slot has been withdrawn and is no longer bookable.');
      refreshSchedule();
    } catch (error) {
      setActionError(
        error.message || 'Could not confirm the withdrawal. Refresh your schedule.',
      );
      refreshSchedule();
    } finally {
      withdrawingRef.current = false;
      setIsWithdrawing(false);
    }
  }

  return (
    <main
      id="main-content"
      className="account-page"
      tabIndex={-1}
      aria-labelledby="availability-title"
    >
      <div className="vh-container">
        <header className="account-page__header">
          <div>
            <p className="account-page__eyebrow">Doctor Management</p>
            <h1 id="availability-title">My availability</h1>
            <p className="account-page__description">
              Publish consultation times and review your upcoming schedule.
              All times are shown in Pakistan time.
            </p>
          </div>

          <Link to="/account" className="vh-button vh-button--outline">
            My account
          </Link>
        </header>

        <PublishSlotsForm onPublished={refreshSchedule} />

        <section
          className="account-session mt-4"
          aria-labelledby="schedule-title"
        >
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
            <div>
              <h2 id="schedule-title" className="h4 mb-1">
                Upcoming schedule
              </h2>
              <p className="text-secondary mb-0">
                Withdrawals apply to unbooked slots only.
              </p>
            </div>

            <button
              type="button"
              className="vh-button vh-button--outline"
              onClick={refreshSchedule}
              disabled={schedule.status === 'loading' || isWithdrawing}
            >
              <RefreshCw size={18} aria-hidden="true" />
              Refresh schedule
            </button>
          </div>

          {notice && (
            <div className="alert alert-success" role="status">
              {notice}
            </div>
          )}

          {actionError && (
            <div className="alert alert-danger" role="alert">
              {actionError}
            </div>
          )}

          {pendingWithdrawal && (
            <div className="alert alert-warning">
              <p>
                Withdraw the slot on{' '}
                <strong>
                  {formatDate(pendingWithdrawal.startsAt)} at{' '}
                  {formatTime(pendingWithdrawal.startsAt)}
                </strong>
                ? It will no longer accept bookings.
              </p>

              <div className="d-flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={confirmWithdrawal}
                  disabled={isWithdrawing}
                >
                  {isWithdrawing ? 'Withdrawing...' : 'Confirm withdrawal'}
                </button>

                <button
                  type="button"
                  className="btn btn-outline-secondary"
                  onClick={() => setPendingWithdrawal(null)}
                  disabled={isWithdrawing}
                >
                  Keep slot
                </button>
              </div>
            </div>
          )}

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
              {schedule.slots.length === 0 ? (
                <div className="border rounded-4 p-4 text-center">
                  <CalendarDays size={32} aria-hidden="true" />
                  <h3 className="h5 mt-3">No upcoming slots on this page</h3>
                  <p className="text-secondary mb-0">
                    Publish consultation times using the form above.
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
                      {schedule.slots.map((slot) => (
                        <tr key={slot.id}>
                          <td>
                            <span className="d-block fw-semibold">
                              {formatDate(slot.startsAt)}
                            </span>
                            <span className="small text-secondary">
                              {formatTime(slot.startsAt)} - {formatTime(slot.endsAt)}
                            </span>
                          </td>

                          <td>
                            {slot.mode === 'online' ? 'Online' : 'In person'}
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
                                slot.status === 'available'
                                  ? 'text-bg-success'
                                  : slot.status === 'booked'
                                    ? 'text-bg-primary'
                                    : 'text-bg-secondary'
                              }`}
                            >
                              {slot.status}
                            </span>
                          </td>

                          <td>
                            {slot.booking ? (
                              <>
                                <span className="d-block fw-semibold">
                                  {slot.booking.fullName}
                                </span>
                                <span className="small text-break">
                                  {slot.booking.reason}
                                </span>
                              </>
                            ) : slot.status === 'available' ? (
                              <button
                                type="button"
                                className="btn btn-outline-danger btn-sm"
                                disabled={isWithdrawing}
                                aria-label={`Withdraw slot on ${formatDate(slot.startsAt)} at ${formatTime(slot.startsAt)}`}
                                onClick={() => {
                                  setActionError('');
                                  setNotice('');
                                  setPendingWithdrawal(slot);
                                }}
                              >
                                Withdraw
                              </button>
                            ) : (
                              <span className="text-secondary">
                                Not bookable
                              </span>
                            )}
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
                  disabled={page <= 1 || isWithdrawing}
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
                  disabled={page >= schedule.totalPages || isWithdrawing}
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