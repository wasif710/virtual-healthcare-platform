import { localToday } from '../../utils/localDate.js';
import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { AlertCircle, CalendarCheck, CalendarDays, ChevronRight, Clock3, MapPin, Search, X } from 'lucide-react';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import VisitEscalation from '../../components/admin/VisitEscalation.jsx';
import { apiRequest } from '../../api/apiClient.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import '../../styles/consultations.css';
import '../../styles/home-visit-oversight.css';

const statuses = {
  requested: 'Awaiting agreement', time_proposed: 'Time proposed', scheduled: 'Scheduled',
  in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled', rejected: 'Rejected',
  expired: 'Expired', assigned: 'Assigned', accepted: 'Accepted',
};
const actions = {
  requested: 'Visit requested', accept_time: 'Time agreed', propose_time: 'Alternative time proposed',
  confirm_time: 'Time confirmed', decline_proposal: 'Proposed time declined', start: 'Visit started',
  complete: 'Visit completed', reject: 'Request rejected', cancel: 'Visit cancelled', expired: 'Visit expired',
  expire: 'Visit expired', accept: 'Visit accepted', offer_next: 'Offered to another doctor',
};
const queues = [
  { key: 'today', label: 'Today', Icon: CalendarCheck },
  { key: 'waiting', label: 'Awaiting agreement', Icon: Clock3 },
  { key: 'upcoming', label: 'Upcoming visits', Icon: CalendarDays },
  { key: 'issues', label: 'Open issues', Icon: AlertCircle },
];
function getInitialFilters() {
  const date = new Date();
  const to = localToday(date);
  date.setDate(date.getDate() - 3);
  return { search: '', city: '', doctor: '', status: '', from: localToday(date), to, queue: '' };
}

function VisitStatus({ status }) {
  return <span className="hv-status" data-status={status}>{statuses[status] ?? status}</span>;
}

function VisitDetails({ record, onClose, onChanged }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element.open) element.showModal();
  }, []);
  const map = record.address && `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([record.address, record.city].join(', '))}`;
  const timeline = record.timeline?.filter(({ action, at }) => Object.hasOwn(actions, action) && Number.isFinite(Date.parse(at))) ?? [];
  return <dialog ref={dialog} className="hv-drawer" aria-labelledby="hv-details-title" onClose={onClose}>
    <div className="hv-drawer-heading">
      <div><VisitStatus status={record.status} /><h2 id="hv-details-title">{record.patientName}</h2></div>
      <button type="button" className="hv-icon-button" aria-label="Close visit details" onClick={() => dialog.current.close()}><X size={20} /></button>
    </div>
    <dl className="hv-details">
      <div><dt>Assigned doctor</dt><dd>{record.doctorName || 'Unassigned'}</dd></div>
      <div><dt>City</dt><dd>{record.city}</dd></div>
      <div><dt>Patient contact</dt><dd>{record.contactPhone || '—'}</dd></div>
      <div><dt>Requested</dt><dd>{formatAppointmentTime(record.createdAt)}</dd></div>
      <div><dt>Agreed visit</dt><dd>{record.scheduledAt ? formatAppointmentTime(record.scheduledAt) : '—'}</dd></div>
      {record.proposedStartsAt && <div><dt>Proposed time</dt><dd>{formatAppointmentTime(record.proposedStartsAt)}</dd></div>}
      <div className="hv-address"><dt>Visit address</dt><dd>{record.address || '—'}</dd>
        {map && <a href={map} target="_blank" rel="noreferrer"><MapPin size={15} /> Open in Google Maps</a>}</div>
    </dl>
    {record.preferredTimes.length > 0 && <details className="hv-preferences"><summary>Patient’s preferred times</summary>
      <ul>{record.preferredTimes.map(({ startsAt, endsAt }) => <li key={startsAt}>{formatAppointmentTime(startsAt)} to {formatAppointmentTime(endsAt)}</li>)}</ul>
    </details>}
    <section className="hv-drawer-section"><h3>Visit timeline</h3>
      <ol className="hv-timeline">{(timeline.length ? timeline : [{ action: 'requested', at: record.createdAt }]).map(({ action, at }, index) =>
        <li key={`${action}-${at}-${index}`}><strong>{actions[action]}</strong><time dateTime={at}>{formatAppointmentTime(at)}</time></li>)}</ol>
    </section>
    <div className="hv-drawer-section"><VisitEscalation key={record.version} record={record} onChanged={onChanged} /></div>
  </dialog>;
}

export default function HomeVisitOversightPage() {
  const [params] = useSearchParams();
  const [filters, setFilters] = useState(() => {
    const initial = getInitialFilters();
    return params.get('queue') === 'issues' ? { ...initial, queue: 'issues', from: '', to: '' } : initial;
  });
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [failure, setFailure] = useState(null);
  const [selected, setSelected] = useState(null);
  const search = useDeferredValue(filters.search);
  const query = new URLSearchParams({ scope: 'admin', view: 'oversight', page: String(page) });
  for (const [name, value] of Object.entries({ ...filters, search: search.trim() })) if (value) query.set(name, value);
  const path = '/care/home-visits?' + query;
  const requestKey = path + ':' + refresh;

  useEffect(() => { document.title = 'Home Visit Oversight | Virtual Healthcare'; }, []);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(path, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      const lastPage = Math.max(1, result.pagination.totalPages);
      if (page > lastPage) { setPage(lastPage); return; }
      setData({ ...result, requestKey });
      setFailure(null);
    }).catch((error) => {
      if (!controller.signal.aborted) setFailure({ requestKey, message: error.message });
    });
    return () => controller.abort();
  }, [path, page, requestKey]);

  const ready = data?.requestKey === requestKey;
  const error = failure?.requestKey === requestKey ? failure.message : '';
  const reload = () => setRefresh((n) => n + 1);
  const changeFilter = (name, value) => {
    setFilters((previous) => ({ ...previous, [name]: value }));
    setPage(1);
  };
  const pick = (record, event) => {
    event.currentTarget.focus();
    setSelected(record);
  };
  return <main id="main-content" className="account-page admin-workspace" tabIndex={-1} aria-labelledby="care-title">
    <div className="vh-container hv-workspace">
      <AdminHeader id="care-title" title="Home Visit Oversight" description="Review visits, time agreements and issues that need follow-up." />
      <div className="hv-metrics" aria-label="Home visit queues">
        {queues.map(({ key, label, Icon }) => <button key={key} type="button" aria-pressed={filters.queue === key}
          onClick={() => changeFilter('queue', filters.queue === key ? '' : key)}>
          <Icon size={20} aria-hidden="true" /><span>{label}</span><strong>{data?.counts[key] ?? '—'}</strong>
        </button>)}
      </div>
      <section className="hv-list" aria-labelledby="hv-list-heading">
        <header className="hv-list-heading">
          <div><h2 id="hv-list-heading">Visit queue</h2>{ready && <p>{data.pagination.total} matching visits · Pakistan time</p>}</div>
          <button type="button" className="btn btn-outline-secondary" onClick={reload}>Refresh list</button>
        </header>
        <div className="hv-filters">
          <label className="hv-search">Search by patient or doctor<span><Search size={16} /><input className="form-control" type="search" maxLength={100} value={filters.search} onChange={(e) => changeFilter('search', e.target.value)} /></span></label>
          <label>City<select className="form-select" value={filters.city} onChange={(e) => changeFilter('city', e.target.value)}><option value="">All cities</option>
            {data?.cities.map((city) => <option key={city}>{city}</option>)}</select></label>
          <label>Doctor<select className="form-select" value={filters.doctor} onChange={(e) => changeFilter('doctor', e.target.value)}><option value="">All doctors</option>
            {data?.doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}</select></label>
          <label>Status<select className="form-select" value={filters.status} onChange={(e) => changeFilter('status', e.target.value)}><option value="">All statuses</option>
            {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>From<input type="date" className="form-control" value={filters.from} onChange={(e) => changeFilter('from', e.target.value)} /></label>
          <label>To<input type="date" className="form-control" value={filters.to} onChange={(e) => changeFilter('to', e.target.value)} /></label>
          <button type="button" className="btn btn-link" onClick={() => { setFilters(getInitialFilters()); setPage(1); }}>Reset filters</button>
        </div>
        {error && <p role="alert" className="alert alert-danger">{error}</p>}
        {!error && !ready && <p role="status" className="hv-message">Loading visits…</p>}
        {ready && !data.records.length && <p className="hv-message" role="status">No visits match these filters.</p>}
        {ready && data.records.length > 0 && <>
          <div className="hv-table">
            <div className="hv-row hv-column-headings" aria-hidden="true"><span>Patient</span><span>Doctor / city</span><span>Visit time</span><span>Status</span><span>Issue</span><span /></div>
            <ul>{data.records.map((record) => <li key={record.id}>
              <button type="button" className="hv-row hv-visit" aria-label={`View visit for ${record.patientName}, ${statuses[record.status] ?? record.status}`} onClick={(event) => pick(record, event)}>
                <strong>{record.patientName}</strong>
                <span>{record.doctorName || 'Unassigned'}<small>{record.city}</small></span>
                <span>{record.scheduledAt ? formatAppointmentTime(record.scheduledAt) : record.proposedStartsAt ? formatAppointmentTime(record.proposedStartsAt) : '—'}</span>
                <VisitStatus status={record.status} />
                <span className={record.escalation?.status === 'open' ? 'hv-issue' : ''}>{record.escalation?.status === 'open' ? 'Open' : record.escalation?.status === 'resolved' ? 'Resolved' : '—'}</span>
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </li>)}</ul>
          </div>
          {data.pagination.totalPages > 1 && <nav className="hv-pagination" aria-label="Visit pages">
            <button type="button" className="btn btn-outline-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} of {data.pagination.totalPages}</span>
            <button type="button" className="btn btn-outline-secondary" disabled={page === data.pagination.totalPages} onClick={() => setPage(page + 1)}>Next</button>
          </nav>}
        </>}
      </section>
      {selected && <VisitDetails record={selected} onClose={() => setSelected(null)} onChanged={(record) => { setSelected(record); reload(); }} />}
    </div>
  </main>;
}
