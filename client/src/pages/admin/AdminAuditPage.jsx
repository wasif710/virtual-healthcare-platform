import { useEffect, useState } from 'react';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { AdminFeedback, AdminPager, AdminRefresh } from '../../components/admin/AdminControls.jsx';
import { useAdminData } from '../../hooks/useAdminData.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
function actionLabel(record) {
  if (/\/users\/[^/]+\/access$/.test(record.target)) return 'Account access change';
  if (/\/doctor-applications\/[^/]+\/review$/.test(record.target)) return 'Doctor application review';
  if (/\/home-visits\/[^/]+\/escalation$/.test(record.target)) return 'Home visit escalation';
  if (record.action === 'wellness.editorial') return record.method === 'POST' ? 'Save article draft' : 'Update wellness article';
  if (record.action === 'emergency.simulation') return 'Update simulated response';
  return actions[record.action] || record.action;
}
const actions = { 'administrator.management': 'Administrator management', 'wellness.editorial': 'Wellness editorial action', 'emergency.simulation': 'Emergency simulation action' };
export default function AdminAuditPage() {
  const [page, setPage] = useState(1); const [outcome, setOutcome] = useState('all');
  const { data, error, loading, refresh } = useAdminData(`/admin/audit?${new URLSearchParams({ outcome, page: String(page) })}`);
  useEffect(() => { document.title = 'Audit Log | Administrator'; }, []);
  return <main id="main-content" className="account-page admin-workspace" tabIndex={-1} aria-labelledby="audit-title"><div className="vh-container"><AdminHeader id="audit-title" title="Audit Log" description="Trace administrative action attempts across access management, doctor reviews, home-visit oversight, wellness content and emergency simulation." /><div className="admin-toolbar"><label>Response outcome<select className="form-select" value={outcome} onChange={(event) => { setOutcome(event.target.value); setPage(1); }}><option value="all">All outcomes</option><option value="succeeded">Succeeded</option><option value="failed">Failed</option><option value="unconfirmed">Outcome unconfirmed</option></select></label><AdminRefresh onClick={refresh} disabled={loading} /></div><AdminFeedback loading={loading} error={error} />
    {data && <><p className="admin-muted">{data.pagination.total} recorded attempts match this filter.</p>{data.records.length ? <div className="admin-table-wrap"><table className="admin-table"><caption className="visually-hidden">Administrative action attempts, latest first. Times shown in Pakistan time.</caption><thead><tr><th scope="col">Administrator / time</th><th scope="col">Action / target</th><th scope="col">Recorded outcome</th></tr></thead><tbody>{data.records.map((record) => <tr key={record.id}><td><strong>{record.actorName}</strong><span className="admin-target">{formatAppointmentTime(record.createdAt)}</span></td><td>{actionLabel(record)}<details className="admin-audit-reference"><summary>View reference</summary><span className="admin-target">{record.method} {record.target}</span></details></td><td><span title={record.outcome === 'unconfirmed' ? 'The final response was not recorded. Check the affected record before repeating this action.' : undefined} className={`admin-badge admin-badge--${record.outcome}`}>{record.outcome === 'unconfirmed' ? 'Outcome unconfirmed' : record.outcome}</span>{record.responseStatus && <span className="admin-target">Response {record.responseStatus}</span>}</td></tr>)}</tbody></table></div> : <div className="admin-empty"><h2>No audit entries yet</h2><p>New administrative actions will be recorded here.</p></div>}<AdminPager page={page} pages={data.pagination.totalPages} onPage={setPage} /></>}
  </div></main>;
}
