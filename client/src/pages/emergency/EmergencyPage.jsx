import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { useEffect, useRef, useState } from 'react';
import { Ambulance, ArrowUpRight, ClipboardList, HeartPulse, Hospital, MapPin, Navigation, ShieldCheck } from 'lucide-react';

import { apiRequest } from '../../api/apiClient.js';
import { useReport } from '../../hooks/useReport.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';

import '../../styles/consultations.css';
import '../../styles/emergency.css';
import EmergencyAccess from '../../components/emergency/EmergencyAccess.jsx';

const statusLabels = {
  requested: 'Requested',
  dispatched: 'Dispatched — simulation',
  arrived: 'Arrived — simulation',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
};

function ErrorMessage({ message }) {
  return message
    ? <p className="alert alert-danger" role="alert">{message}</p>
    : null;
}

function CreateRequest({ onCreated }) {
  const [form, setForm] = useState({
    contactPhone: '',
    city: '',
    address: '',
    description: '',
  });

  const [creationKey, setCreationKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const lock = useRef(false);

  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;

    const body = {
      creationKey,
      ...Object.fromEntries(
        Object.entries(form).map(([key, value]) => [key, value.trim()]),
      ),
    };

    if (
      !/^\+?[0-9]{7,15}$/.test(body.contactPhone) ||
      body.city.length < 2 ||
      body.address.length < 10 ||
      body.description.length < 10
    ) {
      setError('Check the phone number, city, full address and description.');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');

    try {
      await apiRequest('/emergencies', {
        method: 'POST',
        body,
      });

      setForm({
        contactPhone: '',
        city: '',
        address: '',
        description: '',
      });
      setCreationKey(crypto.randomUUID());
      setUncertain(false);
      setNotice('Simulation request recorded. No real ambulance was contacted.');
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
    <form id="emergency-request-form" className="consult-card emergency-request-form mb-4" onSubmit={submit}>
      <div className="emergency-section-heading"><span className="emergency-icon emergency-icon--rose"><Ambulance size={24} aria-hidden="true" /></span><div><span className="emergency-kicker">ASSISTANCE WORKFLOW · SIMULATION</span><h2 className="h5">Create an assistance request</h2></div></div>
      <p className="small text-secondary">
        Use test contact and location details to practise the simulated response flow.
      </p>

      <ErrorMessage message={error} />

      {notice && (
        <p className="alert alert-success" role="status">{notice}</p>
      )}

      {uncertain && (
        <p className="alert alert-warning">
          The result is uncertain. Keep this page open and retry the
          same request. Its request key prevents a duplicate.
        </p>
      )}

      <fieldset disabled={busy || uncertain}>
        {[
          ['contactPhone', 'Contact phone — digits, optional leading +', 16],
          ['city', 'City', 100],
        ].map(([name, label, max]) => (
          <div className="mb-3" key={name}>
            <label htmlFor={`emergency-${name}`} className="form-label">
              {label}
            </label>
            <input
              id={`emergency-${name}`}
              className="form-control"
              required
              maxLength={max}
              value={form[name]}
              onChange={(event) => setForm((previous) => ({
                ...previous,
                [name]: event.target.value,
              }))}
            />
          </div>
        ))}

        {[
          ['address', 'Full pickup address', 500],
          ['description', 'Situation description', 2000],
        ].map(([name, label, max]) => (
          <div className="mb-3" key={name}>
            <label htmlFor={`emergency-${name}`} className="form-label">
              {label}
            </label>
            <textarea
              id={`emergency-${name}`}
              className="form-control"
              required
              minLength={10}
              maxLength={max}
              rows={3}
              value={form[name]}
              onChange={(event) => setForm((previous) => ({
                ...previous,
                [name]: event.target.value,
              }))}
            />
          </div>
        ))}
      </fieldset>

      <button
        type="submit"
        className="vh-button vh-button--primary"
        disabled={busy}
      >
        {busy
          ? 'Recording…'
          : uncertain
            ? 'Retry same simulation request'
            : 'Submit simulation request'}
      </button>
    </form>
  );
}

function UnitInput({ fieldId, value, onChange }) {
  const { data, loading, error } = useReport('/admin/emergency-units');
  const choices = data?.units ?? [];
  const available = choices.filter((unit) => unit.available);
  const busy = choices.filter((unit) => !unit.available);
  return <div className="mb-3">
    <label htmlFor={fieldId} className="form-label">Simulated ambulance/unit reference</label>
    <input id={fieldId} className="form-control" list={`${fieldId}-available`} aria-describedby={`${fieldId}-status`}
      required maxLength={40} placeholder="DEMO-01" value={value} onChange={(event) => onChange(event.target.value)} />
    <datalist id={`${fieldId}-available`}>
      {available.map(({ reference }) => <option key={reference} value={reference} />)}
    </datalist>
    <p id={`${fieldId}-status`} className="form-text" role="status">
      {loading ? 'Checking simulated units…' : error ? 'Unit availability could not be loaded. You can enter a known simulation reference.' :
        `${available.length ? `Available: ${available.map((unit) => unit.reference).join(', ')}.` : 'All listed demo units are busy.'}${busy.length ? ` In use: ${busy.map((unit) => unit.reference).join(', ')}.` : ''}`}
    </p>
  </div>;
}

function RequestCard({ initial, scope }) {
  const [record, setRecord] = useState(initial);
  const [action, setAction] = useState('');
  const [unitReference, setUnitReference] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [unitRevision, setUnitRevision] = useState(0);

  const lock = useRef(false);
  const isAdmin = scope === 'admin';

  let actions = [];

  if (isAdmin) {
    if (record.status === 'requested') {
      actions = [
        ['dispatch', 'Record simulated dispatch'],
        ['reject', 'Reject request'],
        ['cancel', 'Cancel request'],
      ];
    } else if (record.status === 'dispatched') {
      actions = [
        ['arrive', 'Record simulated arrival'],
        ['cancel', 'Cancel dispatch'],
      ];
    } else if (record.status === 'arrived') {
      actions = [
        ['complete', 'Complete simulation'],
        ['cancel', 'Cancel request'],
      ];
    }
  } else if (record.status === 'requested') {
    actions = [['cancel', 'Cancel request']];
  }

  async function submit(event) {
    event.preventDefault();
    if (lock.current || blocked) return;

    if (note.trim().length < 10) {
      setError('Enter an action note of at least 10 characters.');
      return;
    }

    const unit = unitReference.trim().toUpperCase();

    if (
      action === 'dispatch' &&
      !/^[A-Z0-9][A-Z0-9-]{1,39}$/.test(unit)
    ) {
      setError('Use a unit reference such as DEMO-01.');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');

    try {
      const data = await apiRequest(
        `/emergencies/${record.id}/action`,
        {
          method: 'POST',
          body: {
            version: record.version,
            action,
            note: note.trim(),
            ...(action === 'dispatch' ? { unitReference: unit } : {}),
          },
        },
      );

      setRecord(data.record);
      setAction('');
      setNote('');
      setNotice('Simulation status updated.');
    } catch (requestError) {
      setError(requestError.message);

      if (requestError.code === 'SIMULATION_UNIT_BUSY') {
        setUnitReference('');
        setUnitRevision((value) => value + 1);
        return;
      }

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

  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${
    encodeURIComponent(`${record.address}, ${record.city}`)
  }`;

  return (
    <article className="consult-card emergency-record">
      <span className={`consult-badge emergency-status emergency-status--${record.status}`}>
        <Ambulance size={16} aria-hidden="true" />{statusLabels[record.status]}
      </span>

      <h2 className="h5 mt-3">{record.patientName}</h2>
      <p className="small text-secondary">
        Created {formatAppointmentTime(record.createdAt)}
      </p>

      <p><strong>City:</strong> {record.city}</p>
      <p><strong>Contact:</strong> {record.contactPhone}</p>
      <p className="consult-prose">{record.address}</p>
      <p className="consult-prose">{record.description}</p>

      {record.unitReference && (
        <p><strong>Simulated unit:</strong> {record.unitReference}</p>
      )}

      <a href={mapUrl} target="_blank" rel="noreferrer">
        <MapPin size={16} aria-hidden="true" /> Open address in Google Maps
      </a>

      <details className="mt-3">
        <summary className="fw-semibold">Status history</summary>
        <ol className="mt-3 emergency-timeline">
          {record.events.map((event, index) => (
            <li key={`${event.at}-${index}`} className="mb-3">
              <strong>{statusLabels[event.status] || event.status}</strong>
              <div className="small text-secondary">
                {formatAppointmentTime(event.at)}
              </div>
              <p className="consult-prose mb-0">{event.note}</p>
            </li>
          ))}
        </ol>
      </details>

      <ErrorMessage message={error} />

      {notice && (
        <p className="text-success mt-3" role="status">{notice}</p>
      )}

      {blocked && (
        <p className="alert alert-warning">
          Refresh the list before another action. The request or unit
          availability may have changed.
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
        <form onSubmit={submit} className="consult-subsection">
          <fieldset disabled={busy || blocked}>
            <h3 className="h6 text-capitalize">{action} request</h3>

            {action === 'dispatch' && <UnitInput key={unitRevision} fieldId={`unit-${record.id}`} value={unitReference} onChange={setUnitReference} />}

            <label htmlFor={`action-${record.id}`} className="form-label">
              Action note — visible to the patient
            </label>
            <textarea
              id={`action-${record.id}`}
              className="form-control"
              required
              rows={3}
              minLength={10}
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />

            <div className="consult-actions">
              <button type="submit" className="vh-button vh-button--primary">
                {busy ? 'Saving…' : `Confirm ${action}`}
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => setAction('')}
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

function RequestList({ scope, status, page, onPage }) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    records: [],
    total: 0,
    pages: 1,
  });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const query = new URLSearchParams({
          scope,
          status,
          page: String(page),
        });

        const data = await apiRequest(`/emergencies?${query}`, {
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
          total: data.pagination.total,
          pages,
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            loading: false,
            error: error.message,
            records: [],
            total: 0,
            pages: 1,
          });
        }
      }
    }

    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [scope, status, page, onPage]);

  return (
    <>
      {state.loading && <p role="status">Loading requests…</p>}
      <ErrorMessage message={state.error} />

      {!state.loading && !state.error && (
        <>
          <p className="text-secondary">
            {state.total} request(s) at last refresh. Refresh after
            updates to recalculate the filter results.
          </p>

          {state.records.length === 0 && (
            <p className="consult-note">No matching simulation requests.</p>
          )}

          <div className="consult-doctors">
            {state.records.map((record) => (
              <RequestCard
                key={record.id + ':' + record.version}
                initial={record}
                scope={scope}
              />
            ))}
          </div>

          {state.pages > 1 && (
            <nav className="consult-pagination" aria-label="Request pages">
              <button
                type="button"
                className="btn btn-outline-secondary"
                disabled={page <= 1}
                onClick={() => onPage(page - 1)}
              >
                Previous
              </button>
              <span>Page {page} of {state.pages}</span>
              <button
                type="button"
                className="btn btn-outline-secondary"
                disabled={page >= state.pages}
                onClick={() => onPage(page + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </>
  );
}

export default function EmergencyPage({ scope = 'patient' }) {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);

  const title = scope === 'admin'
    ? 'Emergency dispatch simulation'
    : 'Emergency Services';

  useEffect(() => {
    document.title = `${title} | Virtual Healthcare`;
  }, [title]);

  function confirmDiscard() {
    return window.confirm(
      'Refresh or change the list? Unsaved action notes will be discarded.',
    );
  }

  return (
    <main
      id="main-content"
      className="account-page emergency-page"
      tabIndex={-1}
      aria-labelledby="emergency-title"
    >
      <div className="vh-container">
        {scope === 'admin' ? <AdminHeader id="emergency-title" title="Emergency Simulation" description="Manage assistance requests and record each stage of simulated ambulance dispatch. No real ambulance is contacted or sent." /> : (
        <header className="emergency-hero">
          <div className="emergency-hero-copy">
            <span className="emergency-hero-label"><HeartPulse size={18} aria-hidden="true" />Care when it matters</span>
            <h1 id="emergency-title">{title}</h1>
            <p>Find emergency departments and follow VHP assistance simulations.</p>
            <div className="emergency-hero-actions"><a href="#emergency-request-form" className="emergency-primary">VHP assistance simulation<ArrowUpRight size={17} aria-hidden="true" /></a><a href="#nearby-title" className="emergency-secondary"><Hospital size={19} aria-hidden="true" />Find nearby hospitals</a></div>
          </div>
          <div className="emergency-hero-art" aria-hidden="true"><span className="emergency-orbit" /><span className="emergency-orbit emergency-orbit--two" /><div className="emergency-ambulance"><Ambulance size={104} strokeWidth={1.4} /></div><span className="emergency-art-pin"><MapPin size={25} /></span><span className="emergency-art-heart"><HeartPulse size={25} /></span></div>
        </header>
        )}
        {scope === 'patient' && <>
          <div className="emergency-feature-row"><span><MapPin size={19} aria-hidden="true" />Location-based hospital search</span><span><Navigation size={19} aria-hidden="true" />Maps & directions</span><span><ClipboardList size={19} aria-hidden="true" />Your request history</span></div>
          <EmergencyAccess />
          <section className="emergency-flow" aria-label="Simulation request process"><div><ShieldCheck size={23} aria-hidden="true" /><strong>Assistance simulation</strong><span>Practise the response process</span></div><ol><li><span>1</span>Submit request</li><li><span>2</span>Administrator review</li><li><span>3</span>Simulated response</li></ol></section>
        </>}

        {scope === 'patient' && (
          <CreateRequest
            onCreated={() => {
              setStatus('all');
              setPage(1);
              setReload((value) => value + 1);
            }}
          />
        )}

        <div className="emergency-history-heading"><ClipboardList size={23} aria-hidden="true" /><div><h2>{scope === 'admin' ? 'Assistance request queue' : 'Your assistance requests'}</h2><p>Review recorded requests and their latest status.</p></div></div>
        <div className="consult-toolbar emergency-history-toolbar">
          <div>
            <label htmlFor="emergency-filter" className="form-label">
              Request status
            </label>
            <select
              id="emergency-filter"
              className="form-select"
              value={status}
              onChange={(event) => {
                if (!confirmDiscard()) return;
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="all">All requests</option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => {
              if (confirmDiscard()) {
                setReload((value) => value + 1);
              }
            }}
          >
            Refresh list
          </button>
        </div>

        <RequestList
          key={`${scope}-${status}-${page}-${reload}`}
          scope={scope}
          status={status}
          page={page}
          onPage={(nextPage) => {
            if (confirmDiscard()) setPage(nextPage);
          }}
        />
      </div>
    </main>
  );
}
