import { Link } from 'react-router';
import { X } from 'lucide-react';
import { useDeferredValue, useEffect, useRef, useState } from 'react';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { AdminFeedback, AdminPager, AdminRefresh } from '../../components/admin/AdminControls.jsx';
import { useAdminData } from '../../hooks/useAdminData.js';
import { apiRequest } from '../../api/apiClient.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import '../../styles/home-visit-oversight.css';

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
  return <article className="admin-card"><span className={`admin-badge admin-badge--${record.accountStatus}`}>{record.accountStatus}</span>{record.approvedDoctor && <span className="admin-badge">Approved doctor profile</span>}<span className="admin-badge">{roleLabel(record)}</span>{record.seededTestAccount && <span className="admin-badge">Test account</span>}<h3 className="mt-3">{record.fullName}</h3><p className="admin-muted">{record.email}</p><dl className="admin-data"><div><dt>{record.seededTestAccount ? 'Fixture registration' : 'Registered'}</dt><dd>{formatAppointmentTime(record.createdAt)}</dd></div><div><dt>Last sign-in</dt><dd>{record.lastLoginAt ? formatAppointmentTime(record.lastLoginAt) : 'No sign-in recorded'}</dd></div></dl>
    {record.administrator ? <p className="admin-muted">Protected administrator account.</p> : !action ? <button className={record.accountStatus === 'active' ? 'btn btn-outline-danger' : 'vh-button vh-button--outline'} type="button" onClick={() => setAction(record.accountStatus === 'active' ? 'suspended' : 'active')}>{record.accountStatus === 'active' ? 'Suspend access' : 'Restore access'}</button> : <form className="admin-action-form" onSubmit={submit}><fieldset disabled={busy || blocked}><h3 className="h6">{action === 'suspended' ? 'Suspend this account' : 'Restore this account'}</h3><label>Reason for this access change<textarea required minLength={10} maxLength={1000} rows={3} className="form-control" value={reason} onChange={(event) => setReason(event.target.value)} /></label><p className="admin-muted">The reason is recorded. Existing sessions are invalidated. This action does not delete records or grant doctor/administrator roles.</p><div className="d-flex gap-2 flex-wrap"><button type="submit" className="vh-button vh-button--primary">{busy ? 'Saving…' : 'Confirm access change'}</button><button type="button" className="btn btn-outline-secondary" onClick={() => setAction('')}>Back</button></div></fieldset></form>}
    {error && <p className="alert alert-danger mt-3" role="alert">{error}{blocked && ' Refresh before another action.'}</p>}
  </article>;
}

const defaults = { status: 'all', role: 'all', search: '', sort: 'registered', page: 1 };
const statuses = { all: 'All accounts', active: 'Active', suspended: 'Suspended', unclassified: 'Needs review' };

function roleLabel(record) {
  if (record.administrator) return 'Administrator';
  return record.doctor ? 'Doctor' : 'Patient';
}

function AccessDrawer({ record, onClose, onChanged }) {
  const dialog = useRef(null);
  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
  }, []);
  return <dialog ref={dialog} className="hv-drawer hv-workspace" aria-labelledby="access-details" onClose={onClose}>
    <div className="hv-drawer-heading">
      <h2 id="access-details">Account details</h2>
      <button type="button" className="hv-icon-button" aria-label="Close account details" onClick={() => dialog.current.close()}><X size={20} /></button>
    </div>
    <UserCard record={record} onChanged={onChanged} />
  </dialog>;
}

export default function AdminUsersPage() {
  const [filters, setFilters] = useState(defaults);
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const search = useDeferredValue(filters.search);
  const query = new URLSearchParams({ ...filters, search: search.trim() });
  const { data, error, loading, refresh } = useAdminData('/admin/users?' + query);
  const overview = useAdminData('/admin/overview');
  const counts = overview.data?.accounts;
  useEffect(() => { document.title = 'Users & Access | Administrator'; }, []);

  function change(field, value) {
    setFilters((previous) => ({ ...previous, [field]: value, page: field === 'page' ? value : 1 }));
  }

  function reload() {
    refresh();
    overview.refresh();
  }

  return <main id="main-content" className="account-page admin-workspace" tabIndex={-1} aria-labelledby="users-title">
    <div className="vh-container hv-workspace">
      <AdminHeader id="users-title" title="Users & Access" description="Find accounts and manage their access." />
      <div className="hv-metrics" role="group" aria-label="Account status">
        {Object.entries(statuses).map(([value, label]) => <button type="button" key={value} aria-pressed={filters.status === value} onClick={() => change('status', value)}>
          <span>{label}</span><strong>{counts?.[value === 'all' ? 'total' : value]?.toLocaleString() ?? '—'}</strong>
        </button>)}
      </div>
      <section className="hv-list" aria-labelledby="account-directory">
        <div className="hv-list-heading">
          <h2 id="account-directory">Account directory</h2>
          <AdminRefresh onClick={reload} disabled={loading} />
        </div>
        <div className="hv-filters">
          <label className="hv-search">Search name or email<input className="form-control" maxLength={100} type="search" value={filters.search} onChange={(e) => change('search', e.target.value)} /></label>
          <label>Role<select className="form-select" value={filters.role} onChange={(e) => change('role', e.target.value)}>
            <option value="all">All roles</option><option value="patient">Patient</option><option value="doctor">Doctor</option><option value="admin">Administrator</option>
          </select></label>
          <label>Sort by<select className="form-select" value={filters.sort} onChange={(e) => change('sort', e.target.value)}>
            <option value="registered">Newest registration</option><option value="last-sign-in">Latest sign-in</option>
          </select></label>
          <button type="button" className="btn btn-link" onClick={() => setFilters(defaults)}>Clear filters</button>
        </div>
        {notice && <p role="status" className="alert alert-success">{notice} <Link to="/admin/audit">View Audit Log</Link></p>}
        <AdminFeedback loading={loading} error={error || overview.error} />
        {data && <>
          <p className="admin-muted">{data.pagination.total.toLocaleString()} matching accounts · Pakistan time</p>
          {data.records.length ? <div className="admin-table-wrap" tabIndex={0} role="region" aria-label="Accounts">
            <table className="admin-table">
              <thead><tr><th scope="col">Name / email</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Registered</th><th scope="col">Last sign-in</th></tr></thead>
              <tbody>{data.records.map((record) => <tr key={record.id}>
                <td><button type="button" className="btn btn-link p-0 text-start fw-semibold" onClick={() => setSelected(record)}>{record.fullName}</button><span className="admin-target">{record.email}</span></td>
                <td>{roleLabel(record)}{record.approvedDoctor && <span className="admin-target">Approved doctor profile</span>}</td>
                <td><span className={'admin-badge admin-badge--' + record.accountStatus}>{statuses[record.accountStatus]}</span>
                  {record.administrator && <span className="admin-target">Protected</span>}
                  {record.seededTestAccount && <span className="admin-target">Test account</span>}</td>
                <td>{formatAppointmentTime(record.createdAt)}</td>
                <td>{record.lastLoginAt ? formatAppointmentTime(record.lastLoginAt) : 'No sign-in recorded'}</td>
              </tr>)}</tbody>
            </table>
          </div> : <p className="hv-message">No accounts match these filters.</p>}
          <AdminPager page={filters.page} pages={data.pagination.totalPages} onPage={(page) => change('page', page)} />
        </>}
      </section>
      {selected && <AccessDrawer record={selected} onClose={() => setSelected(null)} onChanged={() => {
        setSelected(null);
        setNotice('Account access updated.');
        change('page', 1);
        reload();
      }} />}
    </div>
  </main>;
}
