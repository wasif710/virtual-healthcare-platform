import '../../styles/patient-workspace.css';
import DispatchWorkspace from './DispatchWorkspace.jsx';
import RequestCard from '../../components/emergency/RequestCard.jsx';
import { statusLabels } from '../../components/emergency/requestStatus.js';
import { useEffect, useRef, useState } from 'react';
import { Ambulance, ArrowUpRight, ClipboardList, HeartPulse, Hospital, MapPin, Navigation, ShieldCheck } from 'lucide-react';

import { apiRequest } from '../../api/apiClient.js';

import '../../styles/consultations.css';
import '../../styles/emergency.css';
import EmergencyAccess from '../../components/emergency/EmergencyAccess.jsx';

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
      setNotice('Request created.');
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
      <div className="emergency-section-heading"><span className="emergency-icon emergency-icon--rose"><Ambulance size={24} aria-hidden="true" /></span><div><h2 className="h5">Create an assistance request</h2></div></div>
      <p className="small text-secondary">
        Use sample contact and pickup details for this training request.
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
            ? 'Retry request'
            : 'Submit request'}
      </button>
    </form>
  );
}

function RequestList({ status, page, onPage }) {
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
  }, [status, page, onPage]);

  return (
    <>
      {state.loading && <p role="status">Loading requests…</p>}
      <ErrorMessage message={state.error} />

      {!state.loading && !state.error && (
        <>
          <p className="text-secondary">
            {state.total} matching requests. Status refreshes every 15 seconds.
          </p>

          {state.records.length === 0 && (
            <p className="consult-note">No matching requests.</p>
          )}

          <div className="consult-doctors">
            {state.records.map((record) => (
              <RequestCard
                key={record.id + ':' + record.version}
                initial={record}
                scope="patient"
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

function PatientEmergencyPage() {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);

  const title = 'Emergency Services';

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
      className="account-page emergency-page patient-workspace patient-emergency"
      tabIndex={-1}
      aria-labelledby="emergency-title"
    >
      <div className="vh-container">
        <header className="emergency-hero">
          <div className="emergency-hero-copy">
            <span className="emergency-hero-label"><HeartPulse size={18} aria-hidden="true" />Care when it matters</span>
            <h1 id="emergency-title">{title}</h1>
            <p>Find nearby emergency departments and track VHP assistance requests.</p>
            <div className="emergency-hero-actions"><a href="#emergency-request-form" className="emergency-primary">Create assistance request<ArrowUpRight size={17} aria-hidden="true" /></a><a href="#nearby-title" className="emergency-secondary"><Hospital size={19} aria-hidden="true" />Find nearby hospitals</a></div>
          </div>
          <div className="emergency-hero-art" aria-hidden="true"><span className="emergency-orbit" /><span className="emergency-orbit emergency-orbit--two" /><div className="emergency-ambulance"><Ambulance size={104} strokeWidth={1.4} /></div><span className="emergency-art-pin"><MapPin size={25} /></span><span className="emergency-art-heart"><HeartPulse size={25} /></span></div>
        </header>
          <div className="emergency-feature-row"><span><MapPin size={19} aria-hidden="true" />Location-based hospital search</span><span><Navigation size={19} aria-hidden="true" />Maps & directions</span><span><ClipboardList size={19} aria-hidden="true" />Your request history</span></div>
          <EmergencyAccess />
          <section className="emergency-flow" aria-label="Assistance request process"><div><ShieldCheck size={23} aria-hidden="true" /><strong>Request process</strong></div><ol><li><span>1</span>Submit request</li><li><span>2</span>Administrator review</li><li><span>3</span>Status update</li></ol></section>
          <CreateRequest
            onCreated={() => {
              setStatus('all');
              setPage(1);
              setReload((value) => value + 1);
            }}
          />

        <div className="emergency-history-heading"><ClipboardList size={23} aria-hidden="true" /><div><h2>Your assistance requests</h2><p>Review recorded requests and their latest status.</p></div></div>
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
          key={`${status}-${page}-${reload}`}
          status={status}
          page={page}
          onPage={setPage}
        />
      </div>
    </main>
  );
}

export default function EmergencyPage({ scope = 'patient' }) {
  return scope === 'admin' ? <DispatchWorkspace /> : <PatientEmergencyPage />;
}
