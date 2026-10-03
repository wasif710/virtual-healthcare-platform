import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useAuth } from '../../hooks/useAuth.js';
import { getSpecialties } from '../../api/doctorApi.js';
import * as appointmentApi from '../../api/appointmentApi.js';

import {
  formatAppointmentTime,
  formatConsultationFee,
  formatSpecialty,
} from '../../utils/appointmentFormatters.js';

function DoctorSlots({ doctor }) {
  const { user } = useAuth();

  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [reason, setReason] = useState('');
  const [isBooking, setIsBooking] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [confirmed, setConfirmed] = useState(null);

  const bookingRef = useRef(false);

  const [result, setResult] = useState({
    status: 'loading',
    slots: [],
    totalPages: 1,
    error: '',
  });

  const isOwnProfile = user.id === doctor.userId;

  useEffect(() => {
    const controller = new AbortController();

    async function loadSlots() {
      try {
        const data = await appointmentApi.getDoctorSlots(doctor.id, {
          page,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setResult({
          status: 'ready',
          slots: data.slots,
          totalPages: Math.max(1, data.pagination.totalPages),
          error: '',
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setResult({
          status: 'error',
          slots: [],
          totalPages: 1,
          error: error.message,
        });
      }
    }

    void loadSlots();

    return () => controller.abort();
  }, [doctor.id, page, refreshKey]);

  function refreshSlots(nextPage = page) {
    setSelectedSlot(null);
    setPage(nextPage);
    setResult({
      status: 'loading',
      slots: [],
      totalPages: 1,
      error: '',
    });
    setRefreshKey((previous) => previous + 1);
  }

  async function handleBooking(event) {
    event.preventDefault();

    if (!selectedSlot || bookingRef.current || isOwnProfile) return;

    if (reason.trim().length < 10) {
      setBookingError('Enter a consultation reason of at least 10 characters.');
      return;
    }

    bookingRef.current = true;
    setIsBooking(true);
    setBookingError('');

    try {
      const data = await appointmentApi.bookSlot(
        selectedSlot.id,
        reason.trim(),
      );

      setConfirmed(data.appointment);
      setReason('');
      refreshSlots();
    } catch (error) {
      setBookingError(error.message || 'Could not confirm the booking.');

      // Do not retry automatically: a lost response may follow a saved booking.
      refreshSlots();
    } finally {
      bookingRef.current = false;
      setIsBooking(false);
    }
  }

  return (
    <section className="account-profile p-4">
      <h2 className="h4">{doctor.professionalName}</h2>
      <p className="text-secondary text-capitalize">
        {formatSpecialty(doctor.specialty)} | {doctor.city}
      </p>

      <p className="text-break">{doctor.biography}</p>

      <div className="d-flex justify-content-between align-items-center gap-3 mb-3">
        <h3 className="h5 mb-0">Available consultations</h3>

        <button
          type="button"
          className="btn btn-outline-secondary btn-sm"
          disabled={isBooking || result.status === 'loading'}
          onClick={() => refreshSlots()}
        >
          Refresh
        </button>
      </div>

      <p className="small text-secondary">
        All times are Pakistan time. Consultations last 30 minutes.
      </p>

      {isOwnProfile && (
        <div className="alert alert-info">
          This is your professional profile. You can book care with another
          doctor, but cannot book your own slots.
        </div>
      )}

      {confirmed && (
        <div className="alert alert-success" role="status">
          <h3 className="h6">Appointment confirmed</h3>
          <p className="mb-2">
            {formatAppointmentTime(confirmed.startsAt)}
          </p>
          <Link to="/appointments">View My Appointments</Link>
        </div>
      )}

      {bookingError && (
        <div className="alert alert-danger" role="alert">
          <p className="mb-2">{bookingError}</p>
          <Link to="/appointments">
            Check My Appointments before trying again
          </Link>
        </div>
      )}

      {result.status === 'loading' && (
        <p role="status">Loading available slots...</p>
      )}

      {result.status === 'error' && (
        <div className="alert alert-danger" role="alert">
          {result.error}
        </div>
      )}

      {result.status === 'ready' && (
        <>
          {result.slots.length === 0 ? (
            <p className="border rounded-3 p-3 text-secondary">
              No bookable slots on this page. Try another doctor or check
              again later.
            </p>
          ) : (
            <div className="d-grid gap-2">
              {result.slots.map((slot) => (
                <button
                  type="button"
                  key={slot.id}
                  className={`btn text-start p-3 ${
                    selectedSlot?.id === slot.id
                      ? 'btn-primary'
                      : 'btn-outline-secondary'
                  }`}
                  disabled={isOwnProfile || isBooking}
                  aria-pressed={selectedSlot?.id === slot.id}
                  onClick={() => {
                    setSelectedSlot(slot);
                    setConfirmed(null);
                    setBookingError('');
                  }}
                >
                  <span className="d-block fw-semibold">
                    {formatAppointmentTime(slot.startsAt)}
                  </span>
                  <span className="d-block small mt-1">
                    {slot.mode === 'online' ? 'Online' : 'In person'}
                    {' | '}
                    {formatConsultationFee(slot.feePkr)}
                  </span>
                  {slot.clinicAddress && (
                    <span className="d-block small mt-1 text-break">
                      {slot.clinicAddress}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          <nav
            className="d-flex justify-content-between align-items-center gap-2 my-4"
            aria-label="Available slot pages"
          >
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              disabled={page <= 1 || isBooking}
              onClick={() => refreshSlots(page - 1)}
            >
              Previous
            </button>

            <span className="small">
              Page {page} of {result.totalPages}
            </span>

            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              disabled={page >= result.totalPages || isBooking}
              onClick={() => refreshSlots(page + 1)}
            >
              Next
            </button>
          </nav>
        </>
      )}

      {selectedSlot && (
        <form onSubmit={handleBooking} className="border-top pt-4">
          <h3 className="h5">Confirm your appointment</h3>

          <p>
            {formatAppointmentTime(selectedSlot.startsAt)}
            {' | '}
            {formatConsultationFee(selectedSlot.feePkr)}
          </p>

          <label htmlFor="consultation-reason" className="form-label">
            Reason for consultation
          </label>
          <textarea
            id="consultation-reason"
            className="form-control"
            rows={3}
            required
            minLength={10}
            maxLength={1000}
            disabled={isBooking}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-describedby="consultation-reason-help"
          />
          <p id="consultation-reason-help" className="form-text">
            Briefly describe what you want to discuss with the doctor.
          </p>

          <p className="small text-secondary">
            Booking confirms your appointment. No payment is collected
            through this form.
          </p>

          <button
            type="submit"
            className="vh-button vh-button--primary"
            disabled={isBooking}
            aria-busy={isBooking}
          >
            {isBooking ? 'Confirming...' : 'Confirm appointment'}
          </button>
        </form>
      )}
    </section>
  );
}

export default function FindDoctorPage() {
  const [filters, setFilters] = useState({ specialty: '', city: '' });
  const [query, setQuery] = useState({
    specialty: '',
    city: '',
    page: 1,
  });

  const [specialties, setSpecialties] = useState([]);
  const [specialtyError, setSpecialtyError] = useState('');
  const [selectedDoctor, setSelectedDoctor] = useState(null);

  const [result, setResult] = useState({
    status: 'loading',
    doctors: [],
    total: 0,
    totalPages: 1,
    error: '',
  });

  useEffect(() => {
    document.title = 'Find Doctor | Virtual Healthcare';

    const controller = new AbortController();

    async function loadSpecialties() {
      try {
        const data = await getSpecialties({ signal: controller.signal });

        if (!controller.signal.aborted) {
          setSpecialties(data);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setSpecialtyError(error.message);
        }
      }
    }

    void loadSpecialties();

    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDoctors() {
      try {
        const data = await appointmentApi.findDoctors({
          ...query,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setResult({
          status: 'ready',
          doctors: data.doctors,
          total: data.pagination.total,
          totalPages: Math.max(1, data.pagination.totalPages),
          error: '',
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setResult({
          status: 'error',
          doctors: [],
          total: 0,
          totalPages: 1,
          error: error.message,
        });
      }
    }

    void loadDoctors();

    return () => controller.abort();
  }, [query]);

  function search(nextQuery) {
    setSelectedDoctor(null);
    setResult({
      status: 'loading',
      doctors: [],
      total: 0,
      totalPages: 1,
      error: '',
    });
    setQuery(nextQuery);
  }

  function handleSearch(event) {
    event.preventDefault();
    search({ ...filters, city: filters.city.trim(), page: 1 });
  }

  return (
    <main
      id="main-content"
      className="account-page"
      tabIndex={-1}
      aria-labelledby="find-doctor-title"
    >
      <div className="vh-container">
        <header className="account-page__header">
          <div>
            <p className="account-page__eyebrow">Choose your care</p>
            <h1 id="find-doctor-title">Find Doctor</h1>
            <p className="account-page__description">
              Explore approved professional profiles and choose an available
              consultation.
            </p>
          </div>
        </header>

        <form
          onSubmit={handleSearch}
          className="account-profile p-4 mb-4"
        >
          <div className="row g-3 align-items-end">
            <div className="col-md-5">
              <label htmlFor="doctor-specialty" className="form-label">
                Specialty
              </label>
              <select
                id="doctor-specialty"
                className="form-select"
                value={filters.specialty}
                onChange={(event) =>
                  setFilters((previous) => ({
                    ...previous,
                    specialty: event.target.value,
                  }))
                }
              >
                <option value="">All specialties</option>
                {specialties.map((specialty) => (
                  <option key={specialty.value} value={specialty.value}>
                    {specialty.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-4">
              <label htmlFor="doctor-city" className="form-label">
                City
              </label>
              <input
                id="doctor-city"
                className="form-control"
                maxLength={100}
                value={filters.city}
                onChange={(event) =>
                  setFilters((previous) => ({
                    ...previous,
                    city: event.target.value,
                  }))
                }
                placeholder="For example, Abbottabad"
              />
            </div>

            <div className="col-md-3">
              <button
                type="submit"
                className="vh-button vh-button--primary w-100"
                disabled={result.status === 'loading'}
              >
                Search doctors
              </button>
            </div>
          </div>

          {specialtyError && (
            <p className="text-danger mt-3 mb-0" role="alert">
              Specialty filters could not load. You can still search by
              city. Refresh the page to retry.
            </p>
          )}
        </form>

        {result.status === 'loading' && (
          <p role="status">Finding doctors...</p>
        )}

        {result.status === 'error' && (
          <div className="alert alert-danger" role="alert">
            {result.error}
          </div>
        )}

        {result.status === 'ready' && (
          <div className="row g-4">
            <div className="col-lg-5">
              <p className="text-secondary">
                {result.total} doctor profiles found
              </p>

              {result.doctors.length === 0 && (
                <div className="account-profile p-4">
                  No doctors match these filters. Try another city or specialty.
                </div>
              )}

              {result.doctors.map((doctor) => (
                <article key={doctor.id} className="account-profile p-4 mb-3">
                  <h2 className="h5">{doctor.professionalName}</h2>
                  <p className="text-capitalize mb-2">
                    {formatSpecialty(doctor.specialty)}
                  </p>
                  <p className="small text-secondary mb-2">
                    {doctor.qualification} | {doctor.experienceYears} years
                    of experience
                  </p>
                  <p className="small text-secondary">
                    {doctor.city}
                    {doctor.workplace ? ` | ${doctor.workplace}` : ''}
                  </p>

                  <button
                    type="button"
                    className="vh-button vh-button--outline"
                    aria-pressed={selectedDoctor?.id === doctor.id}
                    onClick={() => setSelectedDoctor(doctor)}
                  >
                    View available slots
                  </button>
                </article>
              ))}

              <nav
                className="d-flex justify-content-between align-items-center gap-2 mt-4"
                aria-label="Doctor search pages"
              >
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm"
                  disabled={query.page <= 1}
                  onClick={() => search({ ...query, page: query.page - 1 })}
                >
                  Previous
                </button>
                <span className="small">
                  Page {query.page} of {result.totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm"
                  disabled={query.page >= result.totalPages}
                  onClick={() => search({ ...query, page: query.page + 1 })}
                >
                  Next
                </button>
              </nav>
            </div>

            <div className="col-lg-7">
              {selectedDoctor ? (
                <DoctorSlots
                  key={selectedDoctor.id}
                  doctor={selectedDoctor}
                />
              ) : (
                <section className="account-profile p-4">
                  <h2 className="h5">Choose a doctor</h2>
                  <p className="text-secondary mb-0">
                    Select a profile to see consultation times, fees and
                    booking options.
                  </p>
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}