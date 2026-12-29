import { useEffect, useState } from 'react';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { AdminFeedback, AdminPager, AdminRefresh } from '../../components/admin/AdminControls.jsx';
import { useAdminData } from '../../hooks/useAdminData.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import { actionLabel } from '../../utils/adminAuditLabels.js';
export default function AdminAuditPage() {
  const [page, setPage] = useState(1); const [outcome, setOutcome] = useState('all');
  const [action, setAction] = useState('');
  const [date, setDate] = useState('');
  const filters = { outcome, page: String(page), ...(action && { action }), ...(date && { date }) };
  const { data, error, loading, refresh } = useAdminData(`/admin/audit?${new URLSearchParams(filters)}`);
  useEffect(() => { document.title = 'Audit Log | Administrator'; }, []);
  return <main id="main-content" className="account-page admin-workspace" tabIndex={-1} aria-labelledby="audit-title"><div className="vh-container"><AdminHeader id="audit-title" title="Audit Log" description="Trace administrative action attempts across access management, doctor reviews, home-visit oversight, wellness content and dispatch requests." /><div className="admin-toolbar"><label>Response outcome<select className="form-select" value={outcome} onChange={(event) => { setOutcome(event.target.value); setPage(1); }}><option value="all">All outcomes</option><option value="succeeded">Succeeded</option><option value="failed">Failed</option><option value="unconfirmed">Outcome unconfirmed</option></select></label><label>Action category<select className="form-select" value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }}>
    <option value="">All actions</option><option value="administrator.management">Administration</option><option value="wellness.editorial">Wellness publishing</option><option value="emergency.simulation">Dispatch requests</option>
    </select></label><label>Action date (Pakistan time)<input className="form-control" type="date" value={date} onChange={(event) => { setDate(event.target.value); setPage(1); }} /></label><AdminRefresh onClick={refresh} disabled={loading} /></div><AdminFeedback loading={loading} error={error} />
    {data && <><p className="admin-muted">{data.pagination.total} recorded attempts match this filter.</p>{data.records.length ? <div className="admin-table-wrap"><table className="admin-table"><caption className="visually-hidden">Administrative action attempts, latest first. Times shown in Pakistan time.</caption><thead><tr><th scope="col">Administrator / time</th><th scope="col">Action</th><th scope="col">Recorded outcome</th></tr></thead><tbody>{data.records.map((record) => <tr key={record.id}><td><strong>{record.actorName}</strong><span className="admin-target">{formatAppointmentTime(record.createdAt)}</span></td><td>{actionLabel(record)}<details className="admin-audit-reference"><summary>View details</summary><span className="admin-target">{record.method} {record.target}{record.responseStatus && <> · HTTP {record.responseStatus}</>}</span></details></td><td><span title={record.outcome === 'unconfirmed' ? 'The final response was not recorded. Check the affected record before repeating this action.' : undefined} className={`admin-badge admin-badge--${record.outcome}`}>{record.outcome === 'unconfirmed' ? 'Outcome unconfirmed' : record.outcome}</span></td></tr>)}</tbody></table></div> : <div className="admin-empty"><h2>No audit entries yet</h2><p>New administrative actions will be recorded here.</p></div>}<AdminPager page={page} pages={data.pagination.totalPages} onPage={setPage} /></>}
  </div></main>;
}
