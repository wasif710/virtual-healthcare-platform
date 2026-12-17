import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useAuth } from '../../hooks/useAuth.js';
import { getDoctorSlots } from '../../api/appointmentApi.js';
import { getHealthCases } from '../../api/healthApi.js';
import { bookConsultation } from '../../api/consultationApi.js';

import {
  formatAppointmentTime,
  formatConsultationFee,
  formatSpecialty,
} from '../../utils/appointmentFormatters.js';

function Pagination({ page, totalPages, disabled, onChange, label }) {
  return (
    <nav className="consult-pagination" aria-label={label}>
      <button
        type="button"
        className="btn btn-outline-secondary btn-sm"
        disabled={disabled || page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </button>

      <span className="small">
        Page {page} of {totalPages}
      </span>

      <button
        type="button"
        className="btn btn-outline-secondary btn-sm"
        disabled={disabled || page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}

function CasePage({ page, selected, onSelect, onPage }) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    cases: [],
    totalPages: 1,
  });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const data = await getHealthCases({
          status: 'open',
          page,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const totalPages = Math.max(1, data.pagination.totalPages);

        if (page > totalPages) {
          onPage(totalPages);
          return;
        }

        setState({
          loading: false,
          error: '',
          cases: data.cases,
          totalPages,
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setState({
          loading: false,
          error: error.message,
          cases: [],
          totalPages: 1,
        });
      }
    }

    void load();
    return () => controller.abort();
  }, [page, onPage]);

  if (state.loading) {
    return <p role="status">Loading open health cases…</p>;
  }

  if (state.error) {
    return (
      <p className="alert alert-danger" role="alert">
        {state.error} Use Reload cases to try again.
      </p>
    );
  }

  return (
    <>
      <label htmlFor="booking-case" className="form-label">
        Select an open health case
      </label>

      <select
        id="booking-case"
        className="form-select"
        value={selected?.id || ''}
        onChange={(event) => {
          const next = state.cases.find(
            (item) => item.id === event.target.value,
          );

          onSelect(next || null);
        }}
      >
        <option value="">Do not attach a case</option>

        {selected &&
          !state.cases.some((item) => item.id === selected.id) && (
            <option value={selected.id}>
              {selected.title} — selected
            </option>
          )}

        {state.cases.map((item) => (
          <option key={item.id} value={item.id}>
            {item.title}
          </option>
        ))}
      </select>

      {state.cases.length === 0 && (
        <p className="form-text">
          No open health cases. You can book using your consultation
          reason, or create a case in My Health first.
        </p>
      )}

      {state.totalPages > 1 && (
        <Pagination
          page={page}
          totalPages={state.totalPages}
          onChange={onPage}
          label="Open health case pages"
        />
      )}
    </>
  );
}

function BookingForm({ slot, onBooked, onChangeSlot }) {
  const [reason, setReason] = useState('');
  const [selectedCase, setSelectedCase] = useState(null);
  const [consent, setConsent] = useState(false);
  const [casePage, setCasePage] = useState(1);
  const [caseReload, setCaseReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checkRequired, setCheckRequired] = useState(false);

  const submittingRef = useRef(false);

  async function submit(event) {
    event.preventDefault();

    if (submittingRef.current || checkRequired) return;

    const cleanReason = reason.trim();

    if (cleanReason.length < 10) {
      setError('Enter a consultation reason of at least 10 characters.');
      return;
    }

    if (selectedCase && !consent) {
      setError('Please confirm sharing the selected case.');
      return;
    }

    submittingRef.current = true;
    setBusy(true);
    setError('');

    try {
      const data = await bookConsultation(slot.id, {
        reason: cleanReason,
        caseId: selectedCase?.id,
        shareCase: Boolean(selectedCase && consent),
      });

      onBooked(data.appointment);
    } catch (requestError) {
      setError(
        requestError.message || 'The booking could not be confirmed.',
      );

      if (!requestError.status || requestError.status >= 500) {
        setCheckRequired(true);
      }
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  function changeSlot() {
    const hasDraft = Boolean(
      reason.trim() || selectedCase || consent,
    );

    if (
      !hasDraft ||
      window.confirm('Change slot and discard this unsaved booking form?')
    ) {
      onChangeSlot();
    }
  }

  return (
    <form onSubmit={submit} className="consult-booking">
      <h3 className="h5">Confirm your appointment</h3>

      <p className="mb-1">
        <strong>{formatAppointmentTime(slot.startsAt)}</strong>
      </p>
      <p className="text-secondary">
        {slot.mode === 'online' ? 'Online' : 'In person'}
        {' · '}
        {formatConsultationFee(slot.feePkr)}
      </p>

      {slot.clinicAddress && (
        <p className="consult-prose">{slot.clinicAddress}</p>
      )}

      {error && (
        <div className="alert alert-danger" role="alert">
          <p className="mb-2">{error}</p>
          <Link to="/appointments">Check My Appointments</Link>
        </div>
      )}

      {checkRequired && (
        <p className="alert alert-warning">
          The server response was uncertain. Your booking may already
          exist. Check My Appointments before making another booking.
        </p>
      )}

      <fieldset disabled={busy || checkRequired}>
        <label htmlFor="booking-reason" className="form-label">
          Reason for consultation
        </label>
        <textarea
          id="booking-reason"
          className="form-control"
          rows={3}
          required
          minLength={10}
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />

        <div className="consult-subsection">
          <h4 className="h6">Attach a health case — optional</h4>

          <p className="small text-secondary">
            Only the selected case is attached. Your complete health
            profile and other cases are not shared through this form.
          </p>

          <CasePage
            key={`${casePage}-${caseReload}`}
            page={casePage}
            selected={selectedCase}
            onPage={setCasePage}
            onSelect={(item) => {
              setSelectedCase(item);
              setConsent(false);
            }}
          />

          <div className="consult-actions">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={() => setCaseReload((value) => value + 1)}
            >
              Reload cases
            </button>

            {selectedCase && (
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                onClick={() => {
                  setSelectedCase(null);
                  setConsent(false);
                }}
              >
                Remove attached case
              </button>
            )}
          </div>

          {selectedCase && (
            <div className="consult-shared-case mt-3">
              <strong>{selectedCase.title}</strong>
              <p className="consult-prose mt-2">
                {selectedCase.description}
              </p>

              <div className="form-check">
                <input
                  id="booking-consent"
                  className="form-check-input"
                  type="checkbox"
                  required
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                />
                <label
                  htmlFor="booking-consent"
                  className="form-check-label"
                >
                  I agree to share the selected case&apos;s title,
                  description, concern type, symptom start date and
                  clinical status with the booked doctor.
                </label>
              </div>

              <p className="small text-secondary mt-2 mb-0">
                The server saves the case&apos;s current details when
                you book. Later edits do not change that saved copy.
              </p>
            </div>
          )}
        </div>

        <p className="small text-secondary mt-3">
          No payment is collected through this form.
        </p>

        <div className="consult-actions">
          <button
            type="submit"
            className="vh-button vh-button--primary"
            disabled={Boolean(selectedCase && !consent)}
          >
            {busy ? 'Saving…' : slot.feePkr > 0 ? 'Hold slot for payment' : 'Confirm appointment'}
          </button>

          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={changeSlot}
          >
            Choose another slot
          </button>
        </div>
      </fieldset>
    </form>
  );
}

function SlotPage({ doctor, page, onPage, onSelect, isOwnProfile, startsBefore }) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    slots: [],
    totalPages: 1,
  });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const data = await getDoctorSlots(doctor.id, {
          page,
          startsBefore,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const totalPages = Math.max(1, data.pagination.totalPages);

        if (page > totalPages) {
          onPage(totalPages);
          return;
        }

        setState({
          loading: false,
          error: '',
          slots: startsBefore ? data.slots.filter((slot) => Date.parse(slot.startsAt) < Date.parse(startsBefore)) : data.slots,
          totalPages,
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setState({
          loading: false,
          error: error.message,
          slots: [],
          totalPages: 1,
        });
      }
    }

    void load();
    return () => controller.abort();
  }, [doctor.id, page, onPage, startsBefore]);

  if (state.loading) {
    return <p role="status">Loading available slots…</p>;
  }

  if (state.error) {
    return (
      <p className="alert alert-danger" role="alert">
        {state.error} Use Refresh slots to try again.
      </p>
    );
  }

  return (
    <>
      {state.slots.length === 0 && (
        <p className="consult-note">
          {startsBefore ? 'No same-day slots remain for this doctor. Contact a clinician today as advised.' : 'No available slots. Try another doctor or check again later.'}
        </p>
      )}

      <div className="consult-slot-list">
        {state.slots.map((slot) => (
          <button
            key={slot.id}
            type="button"
            className="consult-slot"
            disabled={isOwnProfile}
            onClick={() => onSelect(slot)}
          >
            <strong>{formatAppointmentTime(slot.startsAt)}</strong>
            <span>
              {slot.mode === 'online' ? 'Online' : 'In person'}
              {' · '}
              {formatConsultationFee(slot.feePkr)}
            </span>
            {slot.clinicAddress && <span>{slot.clinicAddress}</span>}
          </button>
        ))}
      </div>

      {state.totalPages > 1 && (
        <Pagination
          page={page}
          totalPages={state.totalPages}
          onChange={onPage}
          label="Available consultation slots"
        />
      )}
    </>
  );
}

export default function DoctorBookingPanel({ doctor, startsBefore }) {
  const { user } = useAuth();

  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState(null);
  const [confirmed, setConfirmed] = useState(null);

  const isOwnProfile = user.id === doctor.userId;

  function refreshSlots() {
    setReload((value) => value + 1);
  }

  function handleBooked(appointment) {
    setConfirmed(appointment);
    setSelected(null);
    setPage(1);
    refreshSlots();
  }

  return (
    <section className="consult-card">
      <h2 className="h4">{doctor.professionalName}</h2>
      <p>
        {formatSpecialty(doctor.specialty)} · {doctor.city}
      </p>
      <p className="consult-prose">{doctor.biography}</p>
      <p className="small text-secondary">All times are Pakistan time.</p>

      {isOwnProfile && (
        <p className="alert alert-info">
          You cannot book your own consultation. Choose another doctor
          for your personal care.
        </p>
      )}

      {confirmed && (
        <div className="alert alert-success" role="status">
          <strong>{confirmed.bookingStatus === 'held' ? 'Slot held for payment' : 'Appointment confirmed'}</strong>
          <p className="mt-2 mb-2">
            {formatAppointmentTime(confirmed.startsAt)}
          </p>
          {confirmed.bookingStatus === 'held' ? (
            <Link to={`/payments?bookingId=${confirmed.bookingId}`}>Continue to payment</Link>
          ) : (
            <><Link to="/appointments">My Appointments</Link>{' · '}<Link to="/consultations">My Consultations</Link></>
          )}
        </div>
      )}

      {!selected && (
        <>
          <div className="consult-heading">
            <h3 className="h5 mb-0">Available consultations</h3>
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={refreshSlots}
            >
              Refresh slots
            </button>
          </div>

          <SlotPage
            key={`${page}-${reload}`}
            doctor={doctor}
            page={page}
            onPage={setPage}
            isOwnProfile={isOwnProfile}
            startsBefore={startsBefore}
            onSelect={(slot) => {
              setSelected(slot);
              setConfirmed(null);
            }}
          />
        </>
      )}

      {selected && !isOwnProfile && (
        <BookingForm
          key={selected.id}
          slot={selected}
          onBooked={handleBooked}
          onChangeSlot={() => {
            setSelected(null);
            refreshSlots();
          }}
        />
      )}
    </section>
  );
}
