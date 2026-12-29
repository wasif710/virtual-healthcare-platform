import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Ambulance, ChevronRight, ClipboardCheck, Inbox, X } from 'lucide-react';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import RequestCard from '../../components/emergency/RequestCard.jsx';
import { statusLabels } from '../../components/emergency/requestStatus.js';
import { apiRequest } from '../../api/apiClient.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import '../../styles/home-visit-oversight.css';
import '../../styles/dispatch-workspace.css';

const queues = [
  { key: 'new', label: 'New requests', Icon: Inbox },
  { key: 'progress', label: 'In progress', Icon: Ambulance },
  { key: 'closed', label: 'Closed', Icon: ClipboardCheck },
];

function elapsedSince(value) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} hr`;
  return `${Math.floor(minutes / 1440)} d`;
}

function DispatchDetails({ record, onClose, onChanged }) {
  const dialog = useRef(null);
  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <dialog className="hv-drawer dispatch-drawer" ref={dialog} onClose={onClose} aria-labelledby="dispatch-detail-title">
      <header className="hv-drawer-heading">
        <div><h2 id="dispatch-detail-title">Request details</h2><small className="dispatch-reference">{record.id}</small></div>
        <button className="hv-icon-button" type="button" aria-label="Close request details" onClick={() => dialog.current.close()}><X size={20} /></button>
      </header>
      <RequestCard initial={record} scope="admin" onChanged={onChanged} />
    </dialog>
  );
}

export default function DispatchWorkspace() {
  const [params] = useSearchParams();
  const [filters, setFilters] = useState(() => ({
    group: params.get('group') === 'new' ? 'new' : 'active', status: '', search: '', city: '', from: '', to: '',
  }));
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [failure, setFailure] = useState(null);
  const [selected, setSelected] = useState(null);
  const search = useDeferredValue(filters.search);
  const city = useDeferredValue(filters.city);
  const query = new URLSearchParams({ scope: 'admin', page: String(page) });
  for (const [key, value] of Object.entries({ ...filters, search: search.trim(), city: city.trim() })) {
    if (value) query.set(key, value);
  }
  const path = '/emergencies?' + query;
  const requestKey = path + ':' + revision;
  const invalidRange = Boolean(filters.from && filters.to && filters.from > filters.to);

  useEffect(() => { document.title = 'Dispatch Requests | Virtual Healthcare'; }, []);
  useEffect(() => {
    if (invalidRange) return;
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const data = await apiRequest(path, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, data.pagination.totalPages);
        if (page > lastPage) { setPage(lastPage); return; }
        setResult({ data, requestKey });
        setFailure(null);
      } catch (error) {
        if (!controller.signal.aborted) setFailure({ message: error.message, requestKey });
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 15000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [invalidRange, page, path, requestKey]);

  const error = invalidRange ? 'From date must be on or before To date.'
    : failure?.requestKey === requestKey ? failure.message : '';
  const data = result?.requestKey === requestKey ? result.data : null;
  const reload = () => setRevision((value) => value + 1);
  function changeFilter(key, value) {
    setFilters((previous) => ({ ...previous, [key]: value, ...(key === 'group' && { status: '' }) }));
    setPage(1);
  }

  return (
    <main id="main-content" className="account-page admin-workspace dispatch-workspace" tabIndex={-1} aria-labelledby="emergency-title">
      <div className="vh-container hv-workspace">
        <AdminHeader id="emergency-title" title="Dispatch Requests" description="Review assistance requests and record their progress. Training only. This workspace does not contact emergency services." />
        <div className="hv-metrics dispatch-metrics" aria-label="Request queues">
          {queues.map(({ key, label, Icon }) => (
            <button key={key} type="button" aria-pressed={filters.group === key}
              onClick={() => changeFilter('group', filters.group === key ? 'active' : key)}>
              <Icon size={20} aria-hidden="true" /><span>{label}</span><strong>{result?.data.counts?.[key] ?? '—'}</strong>
            </button>
          ))}
        </div>
        <section className="hv-list" aria-labelledby="dispatch-queue-title">
          <header className="hv-list-heading">
            <div><h2 id="dispatch-queue-title">Assistance request queue</h2>{data && <p>{data.pagination.total} matching requests · Pakistan time</p>}</div>
            <button type="button" className="btn btn-outline-secondary" onClick={reload}>Refresh list</button>
          </header>
          <div className="hv-filters">
            <label className="dispatch-search">Patient name or reference<input type="search" className="form-control" maxLength={100} value={filters.search} onChange={(e) => changeFilter('search', e.target.value)} /></label>
            <label>City<input type="search" className="form-control" maxLength={100} value={filters.city} onChange={(e) => changeFilter('city', e.target.value)} /></label>
            <label>Queue<select className="form-select" value={filters.group} onChange={(e) => changeFilter('group', e.target.value)}>
              <option value="active">Active requests</option><option value="">All requests</option>
              {queues.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label>Request status<select className="form-select" value={filters.status} onChange={(e) => changeFilter('status', e.target.value)}>
              <option value="">Any status</option>
              {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label>From<input type="date" className="form-control" value={filters.from} onChange={(e) => changeFilter('from', e.target.value)} /></label>
            <label>To<input type="date" className="form-control" value={filters.to} onChange={(e) => changeFilter('to', e.target.value)} /></label>
          </div>
          {error && <p role="alert" className="alert alert-danger">{error}</p>}
          {!error && !data && <p role="status" className="hv-message">Loading requests…</p>}
          {!error && data?.records.length === 0 && <p role="status" className="hv-message">No requests match these filters.</p>}
          {!error && data?.records.length > 0 && (
            <>
              <div className="hv-table">
                <div className="dispatch-row hv-column-headings" aria-hidden="true"><span>Patient / reference</span><span>City</span><span>Submitted</span><span>Since submitted</span><span>Status</span><span /></div>
                <ul>{data.records.map((record) => (
                  <li key={record.id}>
                    <button type="button" className="dispatch-row dispatch-entry" onClick={() => setSelected(record)}>
                      <span><strong>{record.patientName}</strong><small className="dispatch-reference">{record.id}</small></span>
                      <span>{record.city}</span>
                      <span><time dateTime={record.createdAt}>{formatAppointmentTime(record.createdAt)}</time></span>
                      <span><span className="dispatch-mobile-label">Since submitted </span>{elapsedSince(record.createdAt)}</span>
                      <span className={`consult-badge emergency-status emergency-status--${record.status}`}>{statusLabels[record.status]}</span>
                      <ChevronRight size={17} aria-hidden="true" />
                    </button>
                  </li>
                ))}</ul>
              </div>
              {data.pagination.totalPages > 1 && (
                <nav className="hv-pagination" aria-label="Request pages">
                  <button className="btn btn-outline-secondary" type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                  <span>Page {page} of {data.pagination.totalPages}</span>
                  <button className="btn btn-outline-secondary" type="button" disabled={page >= data.pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
                </nav>
              )}
            </>
          )}
        </section>
      </div>
      {selected && <DispatchDetails record={selected} onClose={() => setSelected(null)} onChanged={reload} />}
    </main>
  );
}
