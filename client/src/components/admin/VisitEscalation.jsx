import { useRef, useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';
export default function VisitEscalation({ record, onChanged }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(record.escalation?.status === 'open' ? 'resolved' : 'open');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  async function submit(event) {
    event.preventDefault(); if (lock.current || blocked) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const data = await apiRequest(`/admin/home-visits/${record.id}/escalation`, { method: 'PATCH', body: { version: record.version, status, note } });
      onChanged({ ...record, version: data.record.version, escalation: data.record.escalation });
      setOpen(false); setNote(''); setStatus(status === 'open' ? 'resolved' : 'open');
    } catch (failure) { setError(failure.message); if (!failure.status || failure.status === 409 || failure.status >= 500) setBlocked(true); }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="admin-action-form"><h3 className="h6">Operational oversight</h3>{record.escalation && <><span className={`admin-badge admin-badge--${record.escalation.status}`}>{record.escalation.status === 'open' ? 'Escalation open' : 'Escalation resolved'}</span><p className="consult-prose mt-2">{record.escalation.note}</p></>}{!open ? <button type="button" className="vh-button vh-button--outline" disabled={blocked} onClick={() => setOpen(true)}>{record.escalation?.status === 'open' ? 'Resolve escalation' : 'Record an escalation'}</button> : <form onSubmit={submit}><fieldset disabled={busy || blocked}><label>Operational issue / resolution note<textarea className="form-control" rows={3} required minLength={10} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} /></label><p className="admin-muted">Record a scheduling, contact or service issue. This does not change visit timing, booking status or clinical care.</p><div className="d-flex gap-2 flex-wrap"><button type="submit" className="vh-button vh-button--primary">{busy ? 'Saving…' : status === 'open' ? 'Open escalation' : 'Mark resolved'}</button><button type="button" className="btn btn-outline-secondary" onClick={() => setOpen(false)}>Back</button></div></fieldset></form>}{error && <p className="alert alert-danger mt-3" role="alert">{error}{blocked && ' Refresh the visit list before retrying.'}</p>}</section>;
}
