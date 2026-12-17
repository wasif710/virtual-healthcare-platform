import { useEffect, useRef, useState } from 'react';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { AdminFeedback, AdminPager, AdminRefresh } from '../../components/admin/AdminControls.jsx';
import { useAdminData } from '../../hooks/useAdminData.js';
import { apiRequest } from '../../api/apiClient.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
function UserCard({ record, onChanged }) {
  const [action, setAction] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const lock = useRef(false);
  async function submit(event) {
    event.preventDefault(); if (lock.current || blocked) return;
    lock.current = true; setBusy(true); setError('');
    try { await apiRequest(`/admin/users/${record.id}/access`, { method: 'PATCH', body: { version: record.accessVersion, status: action, reason } }); onChanged(); }
    catch (failure) { setError(failure.message); if (!failure.status || failure.status === 409 || failure.status >= 500) setBlocked(true); }
    finally { lock.current = false; setBusy(false); }
  }
  return <article className="admin-card"><span className={`admin-badge admin-badge--${record.accountStatus}`}>{record.accountStatus}</span>{record.approvedDoctor && <span className="admin-badge">Approved doctor profile</span>}{record.administrator && <span className="admin-badge">Administrator</span>}<h2 className="mt-3">{record.fullName}</h2><p className="admin-muted">{record.email}</p><dl className="admin-data"><div><dt>Registered</dt><dd>{formatAppointmentTime(record.createdAt)}</dd></div><div><dt>Last sign-in</dt><dd>{record.lastLoginAt ? formatAppointmentTime(record.lastLoginAt) : 'No sign-in recorded'}</dd></div></dl>
    {record.administrator ? <p className="admin-muted">Administrator access is protected in this workspace.</p> : !action ? <button className={record.accountStatus === 'active' ? 'btn btn-outline-danger' : 'vh-button vh-button--outline'} type="button" onClick={() => setAction(record.accountStatus === 'active' ? 'suspended' : 'active')}>{record.accountStatus === 'active' ? 'Suspend access' : 'Restore access'}</button> : <form className="admin-action-form" onSubmit={submit}><fieldset disabled={busy || blocked}><h3 className="h6">{action === 'suspended' ? 'Suspend this account' : 'Restore this account'}</h3><label>Reason for this access change<textarea required minLength={10} maxLength={1000} rows={3} className="form-control" value={reason} onChange={(event) => setReason(event.target.value)} /></label><p className="admin-muted">The reason is recorded. Existing sessions are invalidated. This action does not delete records or grant doctor/administrator roles.</p><div className="d-flex gap-2 flex-wrap"><button type="submit" className="vh-button vh-button--primary">{busy ? 'Saving…' : 'Confirm access change'}</button><button type="button" className="btn btn-outline-secondary" onClick={() => setAction('')}>Back</button></div></fieldset></form>}
    {error && <p className="alert alert-danger mt-3" role="alert">{error}{blocked && ' Refresh before another action.'}</p>}
  </article>;
}
export default function AdminUsersPage() {
  const [status, setStatus] = useState('all'); const [search, setSearch] = useState(''); const [draft, setDraft] = useState(''); const [page, setPage] = useState(1);
  const query = new URLSearchParams({ status, search, page: String(page) });
  const { data, error, loading, refresh } = useAdminData(`/admin/users?${query}`);
  useEffect(() => { document.title = 'Users & Access | Administrator'; }, []);
  return <main id="main-content" className="account-page admin-workspace" tabIndex={-1} aria-labelledby="users-title"><div className="vh-container"><AdminHeader id="users-title" title="Users & Access" description="Review account status and manage access with a recorded reason. Professional approval remains part of the doctor application workflow." />
    <div className="admin-toolbar"><form onSubmit={(event) => { event.preventDefault(); setSearch(draft.trim()); setPage(1); }}><label>Search name or email<input className="form-control" maxLength={100} value={draft} onChange={(event) => setDraft(event.target.value)} type="search" placeholder="Name or email" /></label><button className="vh-button vh-button--outline" type="submit">Search</button></form><label>Account status<select className="form-select" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="all">All accounts</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="unclassified">Unclassified</option></select></label><AdminRefresh onClick={refresh} disabled={loading} /></div>
    <AdminFeedback loading={loading} error={error} />{data && <><p className="admin-muted">{data.pagination.total} accounts match your filters.</p>{data.records.length ? <div className="admin-cards">{data.records.map((record) => <UserCard key={`${record.id}-${record.accessVersion}`} record={record} onChanged={refresh} />)}</div> : <div className="admin-empty"><h2>No matching accounts</h2><p>Try another status or search term.</p></div>}<AdminPager page={page} pages={data.pagination.totalPages} onPage={setPage} /></>}
  </div></main>;
}
