import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { apiRequest } from '../../api/apiClient.js';
import { useReport } from '../../hooks/useReport.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import { ReportPagination } from '../reports/ReportControls.jsx';

const documentGroups = [
  { id: 'prescriptions', api: 'prescriptions', title: 'Prescriptions', label: (record) => record.status === 'revoked' ? 'Revoked prescription' : 'Issued prescription' },
  { id: 'laboratory', api: 'lab-orders', title: 'Lab tests', label: (record) => record.testName + (record.status === 'released' ? ' · Result released' : ' · Result pending') },
];

function VisitDocumentList({ group, bookingId }) {
  const [page, setPage] = useState(1);
  const { id, api, title, label } = group;
  const report = useReport('/' + api + '?' + new URLSearchParams({ bookingId, page: String(page) }));
  return (
    <section className="mt-3">
      <h3 className="h6">{title}</h3>
      {report.loading && <p role="status">Loading records…</p>}
      {report.error && <p role="alert">Could not load records. <button type="button" onClick={report.refresh}>Try again</button></p>}
      {report.data && (report.data.records.length ? <ul>{report.data.records.map((record) => (
        <li key={record.id}><Link to={'/' + id + '?record=' + record.id}>{label(record)}</Link></li>
      ))}</ul> : <p>No records for this visit.</p>)}
      {report.data && <ReportPagination pagination={report.data.pagination} onChange={setPage} />}
    </section>
  );
}

export function VisitDocuments({ bookingId, filter = 'all' }) {
  return documentGroups.filter(({ id }) => filter === 'all' || id === filter).map((group) =>
    <VisitDocumentList key={bookingId + ':' + group.id} group={group} bookingId={bookingId} />);
}

export function LabReleaseNotices() {
  const [records, setRecords] = useState([]);
  useEffect(() => {
    let request;
    async function check() {
      request?.abort();
      const current = new AbortController();
      request = current;
      try {
        const data = await apiRequest('/lab-orders/recent-releases', { signal: current.signal });
        if (!current.signal.aborted) setRecords(data.records);
      } catch { /* Keep the last successfully loaded notifications. */ }
    }
    void check();
    const timer = setInterval(check, 30000);
    return () => { clearInterval(timer); request?.abort(); };
  }, []);
  return <div aria-live="polite">{records.length > 0 && <section className="health-card mb-3">
    <h2 className="h5">Recently released lab results</h2>
    <ul>{records.map((record) => <li key={record.id}><Link to={'/laboratory?record=' + record.id}>
      View result for {record.testName}
    </Link> · {formatAppointmentTime(record.releasedAt)}</li>)}</ul>
  </section>}</div>;
}

export default function VisitTimeline() {
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(null);
  const report = useReport('/appointments/consultations/mine?perspective=patient&status=completed&page=' + page);
  return <section className="health-card mb-4" aria-labelledby="visit-timeline-title">
    <h2 id="visit-timeline-title">Visit timeline</h2>
    <label>Show <select className="form-select" value={filter} onChange={(event) => setFilter(event.target.value)}>
      <option value="all">All visit records</option>
      <option value="prescriptions">Prescriptions</option>
      <option value="laboratory">Lab tests and results</option>
    </select></label>
    {report.loading && <p role="status">Loading completed visits…</p>}
    {report.error && <p role="alert">Could not load visits. <button type="button" onClick={report.refresh}>Try again</button></p>}
    {report.data?.records.length === 0 && <p>No completed visits yet.</p>}
    {report.data?.records.map((visit) => (
      <details className="consult-card mt-3" key={visit.bookingId} open={expanded === visit.bookingId}
        onToggle={(event) => {
          const open = event.currentTarget.open;
          setExpanded((current) => open ? visit.bookingId : current === visit.bookingId ? null : current);
        }}>
        <summary>{formatAppointmentTime(visit.startsAt)} · {visit.doctor?.professionalName || 'Consultation'}</summary>
        {expanded === visit.bookingId && <>
          {filter === 'all' && <Link to={'/consultations?' + new URLSearchParams({ slotId: visit.slotId, bookingId: visit.bookingId })}>View consultation summary</Link>}
          <VisitDocuments bookingId={visit.bookingId} filter={filter} />
        </>}
      </details>
    ))}
    {report.data?.pagination.totalPages > 1 && <nav aria-label="Timeline pages" className="d-flex gap-2 mt-3">
      <button type="button" disabled={page <= 1} onClick={() => { setExpanded(null); setPage(page - 1); }}>Previous</button>
      <span>Page {page} of {report.data.pagination.totalPages}</span>
      <button type="button" disabled={page >= report.data.pagination.totalPages} onClick={() => { setExpanded(null); setPage(page + 1); }}>Next</button>
    </nav>}
  </section>;
}
