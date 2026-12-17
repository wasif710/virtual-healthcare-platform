import AdminHeader from '../../components/admin/AdminHeader.jsx';
import VisitEscalation from '../../components/admin/VisitEscalation.jsx';
import WorkspaceHeader from '../../components/doctor/WorkspaceHeader.jsx';
import { FileText, House, CalendarCheck } from 'lucide-react';
import { Link } from 'react-router';
import { useEffect, useRef, useState } from 'react';

import { apiRequest } from '../../api/apiClient.js';
import { getConsultation, getConsultations } from '../../api/consultationApi.js';
import { formatAppointmentTime, formatConsultationFee } from '../../utils/appointmentFormatters.js';

import '../../styles/consultations.css';

const VISIT_DURATION_MS = 60 * 60 * 1000;
const MIN_NOTICE_MS = 30 * 60 * 1000;
const MAX_WINDOW_MS = 60 * 24 * 60 * 60 * 1000;

function ErrorMessage({ message }) {
  return message
    ? <p className="alert alert-danger" role="alert">{message}</p>
    : null;
}

function Pager({ page, pages, onPage }) {
  if (pages <= 1) return null;

  return (
    <nav className="consult-pagination" aria-label="Result pages">
      <button
        type="button"
        className="btn btn-outline-secondary"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </button>
      <span>Page {page} of {pages}</span>
      <button
        type="button"
        className="btn btn-outline-secondary"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}

function startToIso(value) {
  return new Date(value).toISOString();
}

function endAfterOneHour(value) {
  return new Date(new Date(value).getTime() + VISIT_DURATION_MS).toISOString();
}

function preferredTimePayload(values) {
  return values.map((value) => ({ startsAt: startToIso(value), endsAt: endAfterOneHour(value) }));
}

function validatePreferredTimes(values) {
  if (values.length < 1 || values.length > 3 || values.some((value) => !value)) {
    return 'Add between one and three preferred visit times.';
  }

  const now = Date.now();
  const starts = values.map((value) => new Date(value).getTime());

  if (starts.some((start) => !Number.isFinite(start))) {
    return 'Enter valid preferred visit times.';
  }

  if (starts.some((start) => start < now + MIN_NOTICE_MS)) {
    return 'Each preferred time must be at least 30 minutes in the future.';
  }

  if (starts.some((start) => start > now + MAX_WINDOW_MS)) {
    return 'Preferred times can be within the next 60 days.';
  }

  if (new Set(starts).size !== starts.length) {
    return 'Each preferred time must be different.';
  }

  return '';
}

function RequestVisit({ onCreated }) {
  const [form, setForm] = useState({
    city: '',
    address: '',
    contactPhone: '',
    reason: '',
  });
  const [preferredTimes, setPreferredTimes] = useState(['']);
  const [doctorQuery, setDoctorQuery] = useState('');
  const [doctors, setDoctors] = useState([]);
  const [locationMatched, setLocationMatched] = useState(false);
  const [matchLocation, setMatchLocation] = useState(null);
  const [autoAssign, setAutoAssign] = useState(false);
  const [doctorId, setDoctorId] = useState('');
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const [doctorError, setDoctorError] = useState('');
  const [notice, setNotice] = useState('');
  const [fee, setFee] = useState(null);
  const [feeError, setFeeError] = useState('');
  const [feeRefresh, setFeeRefresh] = useState(0);
  const lock = useRef(false);
  const searchLock = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest('/care/home-visits/fee', { signal: controller.signal }).then((quote) => {
      if (!controller.signal.aborted) setFee(quote);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      // The previous backend supports visits without a charge during a rollout.
      if (failure.status === 404) setFee({ legacy: true, amountMinor: 0 });
      else setFeeError(failure.message);
    });
    return () => controller.abort();
  }, [feeRefresh]);

  async function searchDoctors() {
    if (searchLock.current || busy || uncertain) return;

    const city = form.city.trim();
    if (city.length < 2) {
      setDoctorError('Enter your city before searching for doctors.');
      return;
    }

    searchLock.current = true;
    setSearchBusy(true);
    setDoctorError('');
    setDoctors([]);
    setDoctorId('');
    setLocationMatched(false);

    try {
      const params = new URLSearchParams({ city });
      if (doctorQuery.trim()) params.set('q', doctorQuery.trim());

      const data = await apiRequest(
        `/care/home-visits/doctors?${params.toString()}`,
      );

      setDoctors(data.doctors);
      if (data.doctors.length === 0) {
        setDoctorError('No matching approved doctors were found in this city.');
      }
    } catch (requestError) {
      setDoctorError(requestError.message);
    } finally {
      searchLock.current = false;
      setSearchBusy(false);
    }
  }

  async function findNearestDoctor() {
    if (searchLock.current || busy || uncertain) return;
    const city = form.city.trim();
    const timeError = validatePreferredTimes(preferredTimes);
    if (city.length < 2 || timeError) {
      setDoctorError(city.length < 2 ? 'Enter the visit city first.' : timeError);
      return;
    }
    if (!navigator.geolocation) {
      setDoctorError('Location is unavailable in this browser. You can search by city.');
      return;
    }
    searchLock.current = true;
    setSearchBusy(true);
    setDoctorError('');
    try {
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error('Could not get your location. You can search by city.')),
          { timeout: 10000, maximumAge: 0 });
      });
      const location = { latitude: Number(position.coords.latitude.toFixed(3)), longitude: Number(position.coords.longitude.toFixed(3)) };
      const data = await apiRequest('/care/home-visits/nearest-doctors', { method: 'POST', body: {
        city, preferredTimes: preferredTimePayload(preferredTimes), location,
      } });
      setMatchLocation(data.doctors.length ? location : null);
      setAutoAssign(false);
      setDoctors(data.doctors);
      setDoctorId(data.doctors[0]?.id ?? '');
      setLocationMatched(data.doctors.length > 0);
      if (data.doctors.length === 0) setDoctorError('No doctor with a practice location matched these times. Try different times or search by city.');
    } catch (requestError) {
      setDoctorError(requestError.message);
    } finally {
      searchLock.current = false;
      setSearchBusy(false);
    }
  }

  function clearLocationMatch() {
    if (!locationMatched) return;
    setLocationMatched(false);
    setMatchLocation(null);
    setAutoAssign(false);
    setDoctors([]);
    setDoctorId('');
  }

  function updateTime(index, value) {
    clearLocationMatch();
    setPreferredTimes((previous) =>
      previous.map((time, itemIndex) => itemIndex === index ? value : time),
    );
  }

  function addPreferredTime() {
    clearLocationMatch();
    setPreferredTimes((previous) =>
      previous.length >= 3 ? previous : [...previous, ''],
    );
  }

  function removePreferredTime(index) {
    clearLocationMatch();
    setPreferredTimes((previous) =>
      previous.length <= 1
        ? previous
        : previous.filter((_, itemIndex) => itemIndex !== index),
    );
  }

  async function submit(event) {
    event.preventDefault();
    if (lock.current || searchLock.current || !fee) return;

    const cleaned = Object.fromEntries(
      Object.entries(form).map(([name, value]) => [name, value.trim()]),
    );

    if (
      cleaned.city.length < 2 ||
      cleaned.address.length < 10 ||
      cleaned.reason.length < 10 ||
      !/^\+?[0-9]{7,15}$/.test(cleaned.contactPhone)
    ) {
      setError('Check your city, full address, contact phone and reason for the visit.');
      return;
    }

    if (!doctorId && !(locationMatched && autoAssign && matchLocation)) {
      setError('Select a doctor before sending your request.');
      return;
    }

    const timeError = validatePreferredTimes(preferredTimes);
    if (timeError) {
      setError(timeError);
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');

    const body = {
      creationKey: key,
      ...(locationMatched && autoAssign && matchLocation ? { matchLocation } : { doctorId }),
      ...(!fee.legacy && { expectedFeeMinor: fee.amountMinor }),
      ...cleaned,
      preferredTimes: preferredTimePayload(preferredTimes),
    };

    try {
      await apiRequest('/care/home-visits', {
        method: 'POST',
        body,
      });

      setForm({ city: '', address: '', contactPhone: '', reason: '' });
      setPreferredTimes(['']);
      setDoctorQuery('');
      setDoctors([]);
      setDoctorId('');
      setLocationMatched(false);
      setKey(crypto.randomUUID());
      setUncertain(false);
      setNotice(
        'Your request has been sent to the doctor. They can confirm a preferred time or suggest an alternative.',
      );
      onCreated();
    } catch (requestError) {
      setError(requestError.message);
      if (!requestError.status || requestError.status >= 500) {
        setUncertain(true);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="consult-card mb-4" onSubmit={submit}>
      <h2 className="h5">Request a home visit</h2>
      <p className="small text-secondary">
        Choose a doctor in your city and suggest up to three visit times.
        Each visit lasts one hour. Your doctor can confirm a preferred time
        or suggest another time for you to approve. Home visits are for
        scheduled care.
      </p>
      {fee && !fee.legacy && <p className="small"><strong>Home visit fee</strong> · {formatConsultationFee(fee.amountMinor / 100)}
        {fee.amountMinor > 0 && ' · Pay after the visit.'}</p>}
      {feeError && <p role="alert">{feeError}{' '}
        <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => { setFeeError(''); setFeeRefresh((value) => value + 1); }}>Reload visit fee</button></p>}

      <ErrorMessage message={error} />
      {notice && <p className="alert alert-success" role="status">{notice}</p>}

      {uncertain && (
        <p className="alert alert-warning">
          The result could not be confirmed. Keep this page open and retry
          the same request. Your request reference prevents duplicates.
        </p>
      )}

      <fieldset disabled={busy || uncertain || searchBusy}>
        <div className="mb-3">
          <label htmlFor="visit-city" className="form-label">City</label>
          <input
            id="visit-city"
            className="form-control"
            required
            minLength={2}
            maxLength={100}
            value={form.city}
            onChange={(event) => {
              setForm((previous) => ({ ...previous, city: event.target.value }));
              setDoctors([]);
              setDoctorId('');
              setLocationMatched(false);
            }}
          />
        </div>

        <div className="mb-3">
          <label htmlFor="visit-doctor-search" className="form-label">
            Search approved doctors in this city
          </label>
          <div className="d-flex gap-2">
            <input
              id="visit-doctor-search"
              className="form-control"
              maxLength={100}
              value={doctorQuery}
              onChange={(event) => setDoctorQuery(event.target.value)}
              placeholder="Doctor name (optional)"
            />
            <button
              type="button"
              className="btn btn-outline-secondary text-nowrap"
              disabled={searchBusy}
              onClick={() => void searchDoctors()}
            >
              {searchBusy ? 'Searching…' : 'Search doctors'}
            </button>
          </div>
        </div>

        <div className="mb-3">
          <label htmlFor="visit-doctor" className="form-label">
            Select doctor
          </label>
          <select
            id="visit-doctor"
            className="form-select"
            required
            value={doctorId}
            onChange={(event) => setDoctorId(event.target.value)}
          >
            <option value="">Choose a doctor</option>
            {doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.name} — {doctor.city}{doctor.specialty ? ` · ${doctor.specialty}` : ''}
                {doctor.distanceKm != null ? ` · ${doctor.distanceKm.toFixed(1)} km` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="mb-3">
          <span className="form-label d-block">Preferred visit times</span>
          <p className="form-text">
            Choose the start time for each one-hour visit option, at least
            30 minutes in the future.
          </p>
          {preferredTimes.map((value, index) => (
            <div className="d-flex gap-2 mb-2" key={`preferred-time-${index}`}>
              <label className="visually-hidden" htmlFor={`preferred-time-${index}`}>
                Preferred time {index + 1}
              </label>
              <input
                id={`preferred-time-${index}`}
                className="form-control"
                type="datetime-local"
                step="300"
                required
                value={value}
                onChange={(event) => updateTime(index, event.target.value)}
              />
              {preferredTimes.length > 1 && (
                <button
                  type="button"
                  className="btn btn-outline-secondary text-nowrap"
                  onClick={() => removePreferredTime(index)}
                  aria-label={`Remove preferred time ${index + 1}`}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          {preferredTimes.length < 3 && (
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm"
              onClick={addPreferredTime}
            >
              Add another time
            </button>
          )}
        </div>

        <div className="mb-3">
          <button type="button" className="btn btn-outline-secondary" onClick={() => void findNearestDoctor()}>
            Find nearest doctor using my location
          </button>
          <p className="form-text">Use this at the visit address. Distances are straight-line estimates from clinics. The doctor confirms the time.</p>
          {locationMatched && <label className="form-check mt-2">
            <input className="form-check-input" type="checkbox" checked={autoAssign} onChange={(event) => setAutoAssign(event.target.checked)} />
            Automatically offer this visit to the nearest eligible doctor at my current location. If they decline or time out, try the next available doctor.
          </label>}
          <ErrorMessage message={doctorError} />
        </div>

        <div className="mb-3">
          <label htmlFor="visit-contactPhone" className="form-label">
            Contact phone — digits, optional leading +
          </label>
          <input
            id="visit-contactPhone"
            className="form-control"
            required
            maxLength={16}
            value={form.contactPhone}
            onChange={(event) => setForm((previous) => ({
              ...previous,
              contactPhone: event.target.value,
            }))}
          />
        </div>

        <div className="mb-3">
          <label htmlFor="visit-address" className="form-label">
            Full visit address
          </label>
          <textarea
            id="visit-address"
            className="form-control"
            required
            rows={3}
            minLength={10}
            maxLength={500}
            value={form.address}
            onChange={(event) => setForm((previous) => ({
              ...previous,
              address: event.target.value,
            }))}
          />
        </div>

        <div className="mb-3">
          <label htmlFor="visit-reason" className="form-label">
            Reason for the visit
          </label>
          <textarea
            id="visit-reason"
            className="form-control"
            required
            rows={3}
            minLength={10}
            maxLength={2000}
            value={form.reason}
            onChange={(event) => setForm((previous) => ({
              ...previous,
              reason: event.target.value,
            }))}
          />
        </div>
      </fieldset>

      <button
        type="submit"
        className="vh-button vh-button--primary"
          disabled={busy || searchBusy || !fee}
      >
        {busy ? 'Sending…' : uncertain ? 'Retry same request' : 'Send to doctor'}
      </button>
    </form>
  );
}

function VisitCard({ initial, scope }) {
  const [record, setRecord] = useState(initial);
  const [action, setAction] = useState('');
  const [preferredTimeIndex, setPreferredTimeIndex] = useState('0');
  const [proposedTime, setProposedTime] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const lock = useRef(false);

  const doctorActions = scope === 'doctor' && record.status === 'requested'
    ? [
        ['accept_time', 'Confirm a patient time'],
        ['propose_time', 'Suggest another time'],
        ['reject', 'Decline request'],
      ]
    : scope === 'doctor' && record.status === 'scheduled'
      ? [['start', 'Start visit'], ['propose_time', 'Suggest a new time'], ['cancel', 'Cancel visit']]
      : scope === 'doctor' && record.status === 'in_progress'
        ? [['complete', 'Complete visit']]
        : scope === 'doctor' && record.status === 'assigned'
          ? [['accept', 'Accept older request']]
          : scope === 'doctor' && record.status === 'accepted'
            ? [['complete', 'Complete older visit']]
            : scope === 'doctor' && record.status === 'time_proposed'
              ? [['propose_time', 'Change suggested time'], ['cancel', 'Cancel request']]
              : [];

  const patientActions = scope === 'patient' && record.proposedStartsAt && ['time_proposed', 'scheduled'].includes(record.status)
    ? [
        ['confirm_time', 'Confirm the proposed time'],
        ['decline_proposal', 'Decline proposed time'],
        ['cancel', 'Cancel visit'],
      ]
    : scope === 'patient' &&
        ['requested', 'time_proposed', 'scheduled', 'assigned', 'accepted'].includes(record.status)
      ? [['cancel', 'Cancel visit']]
      : [];

  const actions = scope === 'doctor' ? doctorActions : patientActions;

  async function submit(event) {
    event.preventDefault();
    if (lock.current || blocked) return;

    if (['reject', 'cancel', 'complete'].includes(action) && note.trim().length < 10) {
      setError('Add a note of at least 10 characters for this action.');
      return;
    }

    if (action === 'propose_time' && !proposedTime) {
      setError('Select the visit time you want to suggest.');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');

    const body = {
      version: record.version,
      action,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(action === 'accept_time'
        ? { preferredTimeIndex: Number(preferredTimeIndex) }
        : {}),
      ...(action === 'propose_time'
        ? { startsAt: startToIso(proposedTime) }
        : {}),
    };

    try {
      const data = await apiRequest(`/care/home-visits/${record.id}/action`, {
        method: 'POST',
        body,
      });

      setRecord(action === 'reject' && data.record.status === 'requested' ? { ...record, status: 'rejected' } : data.record);
      setAction('');
      setNote('');
      setProposedTime('');
      setNotice('Home visit updated.');
    } catch (requestError) {
      setError(requestError.message);
      if (
        !requestError.status ||
        requestError.status === 409 ||
        requestError.status >= 500
      ) {
        setBlocked(true);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const mapDestination = `${record.address}, ${record.city}`;
  const mapUrl = scope === 'doctor'
    ? `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: mapDestination })}`
    : `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: mapDestination })}`;

  return (
    <article className="consult-card">
      <span className={`consult-badge consult-badge--${record.status}`}>{({ requested: record.responseBy ? 'Waiting for doctor' : 'Time agreement needed', time_proposed: 'Awaiting patient confirmation', scheduled: 'Visit scheduled', in_progress: 'Visit in progress', completed: 'Visit completed', cancelled: 'Cancelled', rejected: 'Declined', expired: 'Request expired', assigned: 'Assigned', accepted: 'Accepted' })[record.status] || 'Visit status unavailable'}</span>
      <h2 className="h5 mt-3">{record.patientName}</h2>
      <p className="small text-secondary">
        Requested {formatAppointmentTime(record.createdAt)}
      </p>

      <dl className="workspace-data"><div><dt>Assigned doctor</dt><dd>{record.doctorName || 'Not selected'}</dd></div><div><dt>City</dt><dd>{record.city}</dd></div><div><dt>Patient contact</dt><dd>{record.contactPhone}</dd></div><div><dt>Visit address</dt><dd>{record.address}</dd></div></dl>
      {record.reason && <><h3 className="h6">Reason for the visit</h3><p className="consult-prose">{record.reason}</p></>}
      {scope === 'patient' && record.feeMinor > 0 && <div className="mt-3">
        <p className="mb-2">Visit fee · {formatConsultationFee(record.feeMinor / 100)}</p>
        {record.status === 'completed' && <Link className="vh-button vh-button--outline" to={`/payments?visitId=${record.id}`}>Home visit payment</Link>}
      </div>}

      {record.preferredTimes?.length > 0 && (
        <section className="mt-3">
          <h3 className="h6">Patient’s preferred times</h3>
          <ul>
            {record.preferredTimes.map((time, index) => (
              <li key={`${time.startsAt}-${index}`}>
                {formatAppointmentTime(time.startsAt)} — {formatAppointmentTime(time.endsAt)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {record.proposedStartsAt && (
        <p className="alert alert-info">
          <strong>Proposed by the doctor:</strong>{' '}
          {formatAppointmentTime(record.proposedStartsAt)}
          {record.status === 'scheduled' && <span className="d-block small mt-2">Your current agreed time remains reserved until you confirm the new time.</span>}
        </p>
      )}

      {record.scheduledAt && (
        <p className="alert alert-success">
          <strong>Scheduled visit:</strong>{' '}
          {formatAppointmentTime(record.scheduledAt)}
        </p>
      )}

      <a href={mapUrl} target="_blank" rel="noreferrer">
        {scope === 'doctor' ? 'Get directions in Google Maps' : 'Open address in Google Maps'}
      </a>

      {record.lastAction?.note && (
        <p className="consult-note mt-3">{record.lastAction.note}</p>
      )}

      {record.completionNote && (
        <section className="mt-3">
          <h3 className="h6">Visit completion summary</h3>
          <p className="consult-prose">{record.completionNote}</p>
        </section>
      )}

      {scope === 'admin' && <VisitEscalation key={record.version} record={record} onChanged={setRecord} />}
      {scope !== 'admin' && record.escalation?.status === 'open' && <p className="consult-note mt-3"><strong>Operational escalation:</strong> {record.escalation.note}</p>}
      <ErrorMessage message={error} />
      {notice && <p role="status" className="text-success mt-3">{notice}</p>}

      {blocked && (
        <p className="alert alert-warning">
          Refresh the visit status before trying this action again.
        </p>
      )}

      {!action && (
        <div className="consult-actions">
          {actions.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="btn btn-outline-secondary"
              disabled={busy || blocked}
              onClick={() => setAction(value)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {action && (
        <form className="consult-subsection" onSubmit={submit}>
          <fieldset disabled={busy || blocked}>
            <h3 className="h6">{action.replaceAll('_', ' ')} home visit</h3>

            {action === 'accept_time' && (
              <label className="form-label d-block">
                Confirm one preferred time
                <select
                  className="form-select mt-1"
                  value={preferredTimeIndex}
                  onChange={(event) => setPreferredTimeIndex(event.target.value)}
                >
                  {record.preferredTimes.map((time, index) => (
                    <option key={`${time.startsAt}-${index}`} value={index}>
                      {formatAppointmentTime(time.startsAt)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {action === 'propose_time' && (
              <label className="form-label d-block">
                Suggested visit start time
                <input
                  className="form-control mt-1"
                  type="datetime-local"
                  step="300"
                  required
                  value={proposedTime}
                  onChange={(event) => setProposedTime(event.target.value)}
                />
                <span className="form-text">
                  Proposed visit duration is one hour. Patient confirmation is
                  required before it becomes scheduled.
                </span>
              </label>
            )}

            {['reject', 'cancel', 'complete'].includes(action) && (
              <label htmlFor={`note-${record.id}`} className="form-label d-block">
                {action === 'complete'
                  ? 'Visit summary and follow-up advice'
                  : action === 'cancel'
                    ? 'Cancellation reason'
                    : 'Reason for declining'}
                <textarea
                  id={`note-${record.id}`}
                  className="form-control mt-1"
                  required
                  minLength={10}
                  maxLength={2000}
                  rows={4}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </label>
            )}

            <div className="consult-actions">
              <button type="submit" className="vh-button vh-button--primary">
                {busy ? 'Saving…' : 'Confirm'}
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => {
                  setAction('');
                  setError('');
                }}
              >
                Back
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </article>
  );
}

function VisitList({ scope, page, onPage }) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    records: [],
    pages: 1,
  });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const data = await apiRequest(
          `/care/home-visits?scope=${scope}&page=${page}`,
          { signal: controller.signal },
        );

        if (controller.signal.aborted) return;

        const pages = Math.max(1, data.pagination.totalPages);
        if (page > pages) {
          onPage(pages);
          return;
        }

        setState({ loading: false, error: '', records: data.records, pages });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            loading: false,
            error: error.message,
            records: [],
            pages: 1,
          });
        }
      }
    }

    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [scope, page, onPage]);

  return (
    <>
      {state.loading && <p role="status">Loading home visits…</p>}
      <ErrorMessage message={state.error} />

      {!state.loading && !state.error && state.records.length === 0 && (
        <p className="consult-note">No home visits found.</p>
      )}

      {scope === 'doctor' && !state.loading && !state.error && <><p className="workspace-note">Home visits on this page · Pakistan time</p><div className="workspace-summary"><div><strong>{state.records.filter((item) => ['requested', 'time_proposed'].includes(item.status)).length}</strong><span>Time agreements</span></div><div><strong>{state.records.filter((item) => ['scheduled', 'assigned', 'accepted'].includes(item.status)).length}</strong><span>Scheduled / assigned</span></div><div><strong>{state.records.filter((item) => item.status === 'in_progress').length}</strong><span>Visits in progress</span></div></div></>}
      <div className="consult-doctors">
        {state.records.map((record) => (
          <VisitCard key={record.id + ':' + record.version} initial={record} scope={scope} />
        ))}
      </div>

      <Pager page={page} pages={state.pages} onPage={onPage} />
    </>
  );
}

function ClinicalEditor({ consultation }) {
  const [record, setRecord] = useState(null);
  const [context, setContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState('active');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const lock = useRef(false);

  const path = `/care/clinical/${consultation.slotId}/${consultation.bookingId}`;

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const [data, details] = await Promise.all([apiRequest(path, { signal: controller.signal }), getConsultation(consultation.slotId, consultation.bookingId, { signal: controller.signal })]);
        if (controller.signal.aborted) return;

        setRecord(data.case);
        setContext(details.record);
        setError('');
        setBlocked(false);
      } catch (requestError) {
        if (!controller.signal.aborted) { setError(requestError.message); setBlocked(true); }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [path, reload, consultation.slotId, consultation.bookingId]);

  async function submit(event) {
    event.preventDefault();
    if (lock.current || !record || blocked || loading) return;

    if (note.trim().length < 10) {
      setError('Enter a clinical review note of at least 10 characters.');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');

    try {
      const data = await apiRequest(path, {
        method: 'POST',
        body: {
          version: record.version,
          clinicalStatus: status,
          note: note.trim(),
        },
      });

      setRecord(data.case);
      setNote('');
      setNotice(
        'Clinical status updated. The case remains in its current open/closed state.',
      );
    } catch (requestError) {
      setError(requestError.message);
      setBlocked(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="consult-card mt-3">
      <div className="consult-heading">
        <div><h3 className="h5">Clinical review</h3><p className="workspace-note mb-0">{consultation.patient?.fullName || 'Patient'} · {formatAppointmentTime(consultation.startsAt)}</p></div>
        <button
          type="button"
          className="btn btn-outline-secondary btn-sm"
          disabled={busy || loading}
          onClick={() => {
            setLoading(true);
            setReload((value) => value + 1);
          }}
        >
          Refresh case
        </button>
      </div>

      {loading && <p role="status">Loading current case status…</p>}
      <ErrorMessage message={error} />
      {notice && <p className="alert alert-success" role="status">{notice}</p>}

      {record && (
        <>
          {context && <div className="clinical-context"><section className="consult-shared-case"><h4 className="h6">Shared case at booking</h4><strong>{context.sharedCase?.title || record.title}</strong><p className="consult-prose mb-0">{context.sharedCase?.description}</p><p className="workspace-note mt-2 mb-0">Patient-consented snapshot · Shared {formatAppointmentTime(context.sharedCase?.sharedAt || context.bookedAt)}</p></section><details className="consult-subsection mb-4"><summary className="fw-semibold">View completed consultation summary</summary>{Object.entries(context.consultation?.summary || {}).map(([field, text]) => <section key={field} className="consult-summary-section"><h4 className="h6">{({ complaint: 'Presenting concern', findings: 'Clinical findings', assessment: 'Clinical assessment', advice: 'Care advice', followUp: 'Follow-up advice' })[field] || field}</h4><p className="consult-prose mb-0">{text}</p></section>)}</details></div>}
          <h4 className="h6">Current case status</h4>
          <p>
            Case: <strong>{record.status}</strong>
            {' · Clinical status: '}
            <strong>{({ 'not-assessed': 'Not yet assessed', active: 'Active care', resolved: 'Resolved' })[record.clinicalStatus] || record.clinicalStatus}</strong>
          </p>

          {record.status === 'closed' ? (
            <p className="consult-note">
              This case is closed and cannot be updated here.
            </p>
          ) : (
            <form onSubmit={submit}>
              <fieldset disabled={busy || loading || blocked}>
                <label className="form-label d-block">
                  New clinical status
                  <select
                    className="form-select mt-1"
                    value={status}
                    onChange={(event) => setStatus(event.target.value)}
                  >
                    <option value="active">Active</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </label>

                <label className="form-label d-block mt-3">
                  Clinical review note
                  <textarea
                    className="form-control mt-1"
                    rows={4}
                    required
                    minLength={10}
                    maxLength={2000}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>

                <p className="small text-secondary">
                  This records your clinical review. It does not change the
                  saved consultation summary or automatically close the case.
                </p>

                <button
                  type="submit"
                  className="vh-button vh-button--primary"
                  disabled={status === record.clinicalStatus}
                >
                  {busy ? 'Saving…' : 'Save clinical review'}
                </button>
              </fieldset>
            </form>
          )}

          {blocked && (
            <p className="text-secondary mt-3">
              Refresh the case before another update. Draft text remains here.
            </p>
          )}
        </>
      )}
    </section>
  );
}

function ClinicalList({ page, onPage }) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    records: [],
    pages: 1,
  });
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const data = await getConsultations({
          perspective: 'doctor',
          status: 'completed',
          page,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const pages = Math.max(1, data.pagination.totalPages);
        if (page > pages) {
          onPage(pages);
          return;
        }

        setState({
          loading: false,
          error: '',
          records: data.records,
          pages,
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({ loading: false, error: error.message, records: [], pages: 1 });
        }
      }
    }

    void load();
    return () => controller.abort();
  }, [page, onPage]);

  return (
    <>
      {state.loading && <p role="status">Loading completed consultations…</p>}
      <ErrorMessage message={state.error} />

      {!state.loading && !state.error && state.records.length === 0 && (
        <p className="consult-note">
          Complete a consultation with an attached health case first.
        </p>
      )}

      <div className="clinical-list">{state.records.map((item) => (
        <article className={`consult-card${selected?.bookingId === item.bookingId ? ' is-selected' : ''}`} key={item.bookingId}>
          <span className="consult-badge consult-badge--completed">Consultation completed</span>
          <h2 className="h5 mt-3">{item.patient?.fullName || 'Patient'}</h2>
          <p className="consult-scheduled-time"><CalendarCheck size={17} aria-hidden="true" />{formatAppointmentTime(item.startsAt)}</p>
          <p className="workspace-note">{item.mode === 'online' ? 'Online consultation' : 'In-person consultation'} · {item.hasSharedCase ? 'Patient consented to share a case' : 'No case shared with this booking'}</p>
          <button
            type="button"
            className="btn btn-outline-secondary"
            disabled={!item.hasSharedCase}
            onClick={() => {
              if (
                !selected ||
                window.confirm(
                  'Open this case? Any unsaved review text will be discarded.',
                )
              ) {
                setSelected(item);
              }
            }}
          >
            {item.hasSharedCase ? 'Review linked case' : 'No case attached'}
          </button>
          <div className="mt-3"><Link to={`/doctor/follow-ups?slotId=${item.slotId}&bookingId=${item.bookingId}`}>Plan follow-up care</Link></div>
        </article>
      ))}</div>

      {selected && (
        <ClinicalEditor key={selected.bookingId} consultation={selected} />
      )}

      <Pager page={page} pages={state.pages} onPage={onPage} />
    </>
  );
}

export default function CarePage({ scope = 'patient', clinical = false }) {
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);

  const title = clinical
    ? 'Clinical case reviews'
    : scope === 'admin'
      ? 'Home visit overview'
      : scope === 'doctor'
        ? 'Assigned Home Visits'
        : 'My Home Visits';

  useEffect(() => {
    document.title = `${title} | Virtual Healthcare`;
  }, [title]);

  return (
    <main
      id="main-content"
      className={`account-page${scope === 'doctor' ? ' doctor-workspace' : scope === 'admin' ? ' admin-workspace' : ''}`}
      tabIndex={-1}
      aria-labelledby="care-title"
    >
      <div className="vh-container">
        {scope === 'admin' ? <AdminHeader id="care-title" title="Home Visit Oversight" description="Monitor visit progress and track operational issues. Doctor–patient agreements proceed without administrator approval." /> : scope === 'doctor' ? <WorkspaceHeader id="care-title" title={title} description={clinical ? 'Review consented cases from completed consultations. Record your clinical assessment and update the case status with a clear review note.' : 'Coordinate visit times with your patients, review the location and record care delivered. Time agreements stay between doctor and patient.'} icon={clinical ? FileText : House} /> : (
        <header className="account-page__header">
          <div>
            <p className="account-page__eyebrow">
              {scope === 'patient' ? 'Personal care' : 'Care management'}
            </p>
            <h1 id="care-title">{title}</h1>
          </div>
        </header>
        )}
        {scope === 'doctor' && <div className="workspace-info">{clinical ? 'A shared case is required for clinical review. Case status, the finalized consultation summary and follow-up plans are maintained separately.' : 'Requested → Time agreed → Visit in progress → Completed. Review patient preferences before confirming or proposing a time.'}</div>}

        {!clinical && scope === 'patient' && (
          <RequestVisit
            onCreated={() => {
              setPage(1);
              setReload((value) => value + 1);
            }}
          />
        )}

        <button
          type="button"
          className="btn btn-outline-secondary mb-4"
          onClick={() => {
            if (
              window.confirm(
                'Refresh the list? Unsaved action or review notes will be discarded.',
              )
            ) {
              setReload((value) => value + 1);
            }
          }}
        >
          Refresh list
        </button>

        {clinical ? (
          <ClinicalList
            key={`${page}-${reload}`}
            page={page}
            onPage={setPage}
          />
        ) : (
          <VisitList
            key={`${scope}-${page}-${reload}`}
            scope={scope}
            page={page}
            onPage={setPage}
          />
        )}
      </div>
    </main>
  );
}
