import { useEffect } from 'react';
import { Download } from 'lucide-react';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { AdminFeedback, AdminRefresh } from '../../components/admin/AdminControls.jsx';
import { useAdminData } from '../../hooks/useAdminData.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import OperationalAnalytics from '../../components/reports/OperationalAnalytics.jsx';
const labels = { active: 'Active', suspended: 'Suspended', unclassified: 'Unclassified', pending: 'Pending review', approved: 'Approved', rejected: 'Rejected / declined', requested: 'Requested', time_proposed: 'Awaiting patient time confirmation', scheduled: 'Scheduled', in_progress: 'In progress', 'in-progress': 'In progress', completed: 'Completed', cancelled: 'Cancelled', expired: 'Expired', assigned: 'Assigned (legacy)', accepted: 'Accepted (legacy)', dispatched: 'Dispatched', arrived: 'Arrived', draft: 'Draft', published: 'Published', 'no-show': 'Consultation not started' };
function StatusChart({ title, counts }) {
  const entries = Object.entries(counts);
  const maximum = Math.max(1, ...Object.values(counts));
  return <section className="admin-card">
    <h2>{title}</h2>
    {entries.length ? <table className="admin-table"><caption className="visually-hidden">{title} counts</caption>
      <thead><tr><th scope="col">Status</th><th scope="col">Count</th></tr></thead>
      <tbody>{entries.map(([status, count]) => <tr key={status}>
        <th scope="row" className="text-wrap">{labels[status] || status}</th>
        <td><meter aria-hidden="true" className="w-75 me-2" min={0} max={maximum} value={count} /> <strong>{count}</strong></td>
      </tr>)}</tbody>
    </table> : <p className="admin-muted">No records yet.</p>}
  </section>;
}
export default function AdminReportsPage() {
  const { data, error, loading, refresh } = useAdminData('/admin/reports');
  useEffect(() => { document.title = 'System Reports | Administrator'; }, []);
  function download() {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ scope: 'Platform operational aggregates; dispatch counts reflect training requests; not official disease statistics', ...data }, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'vhp-system-report.json'; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <main id="main-content" className="account-page admin-workspace" tabIndex={-1} aria-labelledby="reports-title"><div className="vh-container"><AdminHeader id="reports-title" title="System Reports" description="Review current operational totals without exporting patient names, contact details or clinical records." /><div className="admin-toolbar"><span className="admin-muted">{data ? `Generated ${formatAppointmentTime(data.generatedAt)} · Pakistan time` : 'Current aggregate snapshot'}</span><div className="d-flex gap-2 flex-wrap"><AdminRefresh onClick={refresh} disabled={loading} /><button type="button" className="vh-button vh-button--primary" disabled={!data} onClick={download}><Download size={17} aria-hidden="true" />Export JSON</button></div></div><AdminFeedback loading={loading} error={error} />
    {data && <><div className="admin-report-grid">{[['Account status', data.accounts], ['Doctor application status', data.applications], ['Home visit status', data.visits], ['Dispatch request status', data.emergency], ['Wellness article status', data.articles], ['Booked consultation status', data.consultations]].map(([title, counts]) => <section className="admin-card" key={title}><h2>{title}</h2>{Object.keys(counts).length ? Object.entries(counts).map(([status, count]) => <div className="admin-report-row" key={status}><span>{labels[status] || status}</span><strong>{count}</strong></div>) : <p className="admin-muted mb-0 mt-3">No records yet.</p>}</section>)}</div><p className="admin-note">Open visit escalations: <strong>{data.escalations}</strong> · Unconfirmed audit outcomes: <strong>{data.auditUnconfirmed}</strong>. Dispatch counts reflect training requests. These totals describe stored platform workflows, not service performance or official outbreak statistics. The snapshot is not a database backup.</p></>}
    {data && <section aria-labelledby="status-distribution" className="mt-4">
      <h2 id="status-distribution" className="h5">Status distribution</h2>
      <div className="admin-report-grid">
        <StatusChart title="Doctor applications" counts={data.applications} />
        <StatusChart title="Dispatch requests" counts={data.emergency} />
      </div>
    </section>}
    <OperationalAnalytics />
  </div></main>;
}
