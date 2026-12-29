import '../../styles/patient-workspace.css';
import DateTimeFields from '../../components/forms/DateTimeFields.jsx';
import { todayWithoutTime } from '../../utils/localDate.js';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CalendarCheck, RefreshCw, Plus, ClipboardCheck } from 'lucide-react';
import WorkspaceHeader from '../../components/doctor/WorkspaceHeader.jsx';
import { apiRequest } from '../../api/apiClient.js';
import { getConsultation, getConsultations } from '../../api/consultationApi.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import '../../styles/consultations.css';

function NewPlan({ source, onSaved, onClose }) {
  const [state, setState] = useState({ loading: true, records: [], error: '', page: 1, pages: 1 });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [reviewAt, setReviewAt] = useState(todayWithoutTime);
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    const request = source ? getConsultation(source.slotId, source.bookingId, { signal: controller.signal })
      : getConsultations({ perspective: 'doctor', status: 'completed', page, signal: controller.signal });
    request.then((data) => {
      if (controller.signal.aborted) return;
      const records = source ? [data.record].filter((record) => record.status === 'completed') : data.records;
      setState({ loading: false, records, error: '', page, pages: data.pagination?.totalPages || 1 });
      if (source && records[0]) { setSelected(records[0]); setInstructions(records[0].consultation?.summary?.followUp || ''); }
    }).catch((failure) => { if (!controller.signal.aborted) setState({ loading: false, records: [], error: failure.message, page, pages: 1 }); });
    return () => controller.abort();
  }, [source, page]);
  const ready = !state.loading && state.page === page;
  async function submit(event) {
    event.preventDefault();
    if (lock.current || !ready || !selected) return;
    const date = new Date(reviewAt);
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) { setError('Choose a future review date.'); return; }
    lock.current = true; setBusy(true); setError('');
    try {
      await apiRequest('/follow-ups', { method: 'POST', body: { slotId: selected.slotId, bookingId: selected.bookingId, reviewAt: date.toISOString(), instructions } });
      onSaved();
    } catch (failure) { setError(failure.message); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="workspace-form" aria-labelledby="new-plan-title"><h2 id="new-plan-title">Create a follow-up plan</h2>
    <p className="workspace-note">Link the plan to one of your completed consultations. One plan is stored per consultation.</p>
    {!ready && <p role="status">Loading completed consultations…</p>}
    {state.error && <p className="alert alert-danger" role="alert">{state.error}</p>}
    {!state.loading && !state.error && !state.records.length && <p className="workspace-info">No completed consultations found. Complete a consultation before creating a plan.</p>}
    <form onSubmit={submit}><fieldset disabled={busy}>
      <label>Completed consultation<select className="form-select" required disabled={!ready} value={selected ? `${selected.slotId}/${selected.bookingId}` : ''} onChange={(event) => {
        const record = state.records.find((item) => `${item.slotId}/${item.bookingId}` === event.target.value);
        setSelected(record || null); setInstructions(''); setError('');
      }}><option value="">Choose patient and consultation</option>{state.records.map((record) => <option key={record.bookingId} value={`${record.slotId}/${record.bookingId}`}>{record.patient?.fullName || 'Patient'} · {formatAppointmentTime(record.startsAt)}</option>)}</select></label>
      {!source && state.pages > 1 && <div className="consult-pagination"><button type="button" className="btn btn-outline-secondary" disabled={page <= 1} onClick={() => { setSelected(null); setPage((value) => value - 1); }}>Previous consultations</button><span>Page {state.page} of {state.pages}</span><button type="button" className="btn btn-outline-secondary" disabled={page >= state.pages} onClick={() => { setSelected(null); setPage((value) => value + 1); }}>Next consultations</button></div>}
      <DateTimeFields label="Review" value={reviewAt} onChange={setReviewAt} /><p className="workspace-note">Enter time in your device’s local timezone ({Intl.DateTimeFormat().resolvedOptions().timeZone}). The plan displays Pakistan time after saving.</p>
      <label>Care instructions and purpose of review<textarea className="form-control" rows={5} required minLength={10} maxLength={2000} value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Explain what the patient should monitor and what you will review." /></label>
      <p className="workspace-note">These instructions are shared with the patient. A review date does not reserve an appointment.</p>
      {error && <p className="alert alert-danger" role="alert">{error}</p>}
      <div className="consult-actions"><button className="vh-button vh-button--primary" type="submit" disabled={!selected || !ready}>{busy ? 'Saving…' : 'Save follow-up plan'}</button><button className="btn btn-outline-secondary" type="button" onClick={onClose}>Close</button></div>
    </fieldset></form></section>;
}
function localDateTime(value) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function PlanCard({ record, doctor, serverNow, onChanged }) {
  const [action, setAction] = useState('');
  const [reviewAt, setReviewAt] = useState(() => localDateTime(record.reviewAt));
  const [instructions, setInstructions] = useState(record.instructions);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const lock = useRef(false);
  const due = record.status === 'planned' && new Date(record.reviewAt) <= new Date(serverNow);
  async function submit(event) {
    event.preventDefault(); if (lock.current || blocked) return;
    const date = new Date(reviewAt);
    if (action === 'planned' && (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now())) { setError('Choose a future review date.'); return; }
    lock.current = true; setBusy(true); setError('');
    const body = action === 'planned' ? { version: record.version, status: action, reviewAt: date.toISOString(), instructions } : { version: record.version, status: action, note };
    try { await apiRequest(`/follow-ups/${record.id}`, { method: 'PATCH', body }); onChanged(); }
    catch (failure) { setError(failure.message); if (failure.status === 409) setBlocked(true); }
    finally { lock.current = false; setBusy(false); }
  }
  return <article className="consult-card"><span className={`consult-badge ${due ? 'follow-up-due' : `consult-badge--${record.status}`}`}>{due ? 'Review due' : record.status === 'planned' ? 'Upcoming review' : record.status === 'completed' ? 'Follow-up completed' : 'Plan cancelled'}</span>
    <h2 className="h5 mt-3">{doctor ? record.patient?.fullName || 'Patient' : record.doctor?.professionalName || 'Your doctor'}</h2>
    <dl className="workspace-data"><div><dt>Review date · Pakistan time</dt><dd>{formatAppointmentTime(record.reviewAt)}</dd></div><div><dt>Original consultation</dt><dd>{formatAppointmentTime(record.consultationAt)}</dd></div></dl>
    {record.caseTitle && <p className="workspace-note">Shared case: {record.caseTitle}</p>}
    <section aria-label="Care instructions"><h3 className="h6">Care instructions</h3><p className="follow-up-instructions">{record.instructions}</p></section>
    {doctor && <Link to={`/doctor/consultations?slotId=${record.slotId}&bookingId=${record.bookingId}`}>View original consultation</Link>}
    {record.completionNote && <><h3 className="h6">{record.status === 'completed' ? 'Review outcome' : 'Cancellation reason'}</h3><p className="consult-prose">{record.completionNote}</p><p className="workspace-note">Recorded {formatAppointmentTime(record.finalizedAt)}</p></>}
    {!doctor && record.status === 'planned' && <><p className="workspace-note">Book a consultation if your doctor has asked for one. You choose the doctor and available time.</p><Link to="/doctors" className="vh-button vh-button--outline">Choose a doctor</Link></>}
    {doctor && record.status === 'planned' && <div className="follow-up-actions">{!action ? <div className="consult-actions"><button type="button" className="btn btn-outline-secondary" onClick={() => setAction('planned')}>Edit plan</button><button type="button" className="vh-button vh-button--outline" onClick={() => setAction('completed')}>Record review outcome</button><button type="button" className="btn btn-outline-secondary" onClick={() => setAction('cancelled')}>Cancel plan</button></div> : <form onSubmit={submit}><fieldset disabled={busy || blocked}>{action === 'planned' ? <><DateTimeFields label="Review" value={reviewAt} onChange={setReviewAt} /><p className="workspace-note">Enter your device’s local time ({Intl.DateTimeFormat().resolvedOptions().timeZone}).</p><label>Care instructions<textarea className="form-control" rows={4} required minLength={10} maxLength={2000} value={instructions} onChange={(event) => setInstructions(event.target.value)} /></label></> : <label>{action === 'completed' ? 'Review outcome and next steps' : 'Reason for cancelling'}<textarea className="form-control" rows={4} required minLength={10} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} /></label>}<p className="workspace-note">{action === 'planned' ? 'Updated instructions are shared with the patient.' : 'This finalizes the plan. The consultation record and clinical case status stay separate.'}</p><div className="consult-actions"><button type="submit" className="vh-button vh-button--primary">{busy ? 'Saving…' : action === 'planned' ? 'Save changes' : action === 'completed' ? 'Complete follow-up' : 'Confirm cancellation'}</button><button type="button" className="btn btn-outline-secondary" onClick={() => setAction('')}>Back</button></div></fieldset></form>}{error && <p className="alert alert-danger mt-3" role="alert">{error}{blocked && ' Refresh the list before another update.'}</p>}</div>}
  </article>;
}
export default function FollowUpPage({ perspective = 'patient' }) {
  const doctor = perspective === 'doctor';
  const [params, setParams] = useSearchParams();
  // A stable source prevents reloading the form while typing.
  const [source, setSource] = useState(() => params.get('slotId') && params.get('bookingId') ? { slotId: params.get('slotId'), bookingId: params.get('bookingId') } : null);
  const [creating, setCreating] = useState(doctor && Boolean(source));
  const [status, setStatus] = useState('planned');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const key = `${perspective}/${status}/${page}/${revision}`;
  useEffect(() => { document.title = 'Follow-up Care | Virtual Healthcare'; }, []);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ perspective, status, page: String(page) });
    apiRequest(`/follow-ups?${query}`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) {
        if (page > data.pagination.totalPages) { setPage(data.pagination.totalPages); return; }
        setState({ data, key }); setError('');
      }
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [perspective, status, page, revision, key]);
  const data = state?.key === key ? state.data : null;
  const refresh = () => { setError(''); setRevision((value) => value + 1); };
  return <main id="main-content" className={`account-page doctor-workspace${!doctor ? ' patient-workspace patient-follow-ups' : ''}`} tabIndex={-1} aria-labelledby="follow-up-title"><div className="vh-container">
    {doctor ? <WorkspaceHeader id="follow-up-title" title="Follow-up Care" description="Keep care connected after consultation. Plan a review, track due dates and record the outcome for your patient." icon={CalendarCheck} /> : <header className="account-page__header"><div><h1 id="follow-up-title">My Follow-up Care</h1><p className="account-page__description">Review dates, care instructions and outcomes shared by your doctors.</p></div></header>}
    <div className="workspace-summary"><div><strong>{data?.summary.planned ?? '—'}</strong><span>Open plans</span></div><div><strong>{data?.summary.due ?? '—'}</strong><span>Reviews due</span></div><div><strong>{data?.summary.completed ?? '—'}</strong><span>Completed follow-ups</span></div></div>
    {doctor && creating && <NewPlan source={source} onClose={() => { setCreating(false); setSource(null); setParams({}); }} onSaved={() => { setCreating(false); setSource(null); setParams({}); setStatus('planned'); setPage(1); refresh(); }} />}
    <div className="consult-toolbar"><div><label className="form-label" htmlFor="followup-filter">Plan status</label><select id="followup-filter" className="form-select" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); setError(''); }}><option value="planned">Open plans</option><option value="due">Reviews due</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="all">All plans</option></select></div><div className="consult-actions">{doctor && !creating && <button type="button" className="vh-button vh-button--primary" onClick={() => setCreating(true)}><Plus size={17} aria-hidden="true" />New plan</button>}<button type="button" className="btn btn-outline-secondary" onClick={refresh}><RefreshCw size={16} aria-hidden="true" /> Refresh</button></div></div>
    {error && <p className="alert alert-danger" role="alert">{error}</p>}{!data && !error && <p role="status">Loading follow-up plans…</p>}
    {data && <><p className="workspace-note">{data.pagination.total} plans match this filter. Review dates are care reminders; appointments are booked separately.</p>{!data.records.length ? <div className="workspace-empty"><ClipboardCheck size={35} aria-hidden="true" /><h2>No follow-up plans here yet</h2><p>{doctor ? 'Create a plan after completing a consultation, or try another filter.' : 'Plans will appear here when your doctor arranges a follow-up review.'}</p></div> : <div className="workspace-cards">{data.records.map((record) => <PlanCard key={`${record.id}-${record.version}`} record={record} doctor={doctor} serverNow={data.serverNow} onChanged={refresh} />)}</div>}{data.pagination.totalPages > 1 && <nav className="consult-pagination" aria-label="Follow-up pages"><button type="button" className="btn btn-outline-secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {page} of {data.pagination.totalPages}</span><button type="button" className="btn btn-outline-secondary" disabled={page >= data.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next</button></nav>}</>}
  </div></main>;
}
