import { useEffect } from 'react';
import { Link } from 'react-router';
import { Users, Stethoscope, House, Ambulance, BookOpen, Map, ScrollText, BarChart3, ArrowRight, ClipboardList } from 'lucide-react';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { AdminFeedback, AdminRefresh } from '../../components/admin/AdminControls.jsx';
import { useAdminData } from '../../hooks/useAdminData.js';
const modules = [
  ['/admin/users', Users, 'Users & Access', 'Review accounts, suspend or restore access and invalidate existing sessions.'],
  ['/admin/doctor-applications', Stethoscope, 'Doctor Applications', 'Check credentials and give applicants a clear approval or rejection decision.'],
  ['/admin/home-visits', House, 'Home Visit Oversight', 'Monitor doctor–patient time agreements and track operational escalations.'],
  ['/admin/pharmacy-requests', ClipboardList, 'Pharmacy Requests', 'Review statuses in the pharmacy fulfillment simulation.'],
  ['/admin/emergencies', Ambulance, 'Emergency Simulation', 'Manage simulated ambulance requests, unit references and response stages.'],
  ['/admin/wellness', BookOpen, 'Wellness & Advisories', 'Prepare articles and source-backed preventive-care advisories for editorial review.'],
  ['/admin/heatmap', Map, 'Aggregated Disease Heatmap', 'Review platform reports with privacy thresholds and city/month filters.'],
  ['/admin/audit', ScrollText, 'Audit Log', 'Review administrative action attempts and their recorded response outcomes.'],
  ['/admin/reports', BarChart3, 'System Reports', 'Inspect account and operational totals, then export an aggregate snapshot.'],
];
export default function AdminOverviewPage() {
  const { data, error, loading, refresh } = useAdminData('/admin/overview');
  useEffect(() => { document.title = 'Administrator Dashboard | Virtual Healthcare'; }, []);
  const metrics = [
    ['Total accounts', data?.accounts.total, Users, '/admin/users', 'All registered account records'],
    ['Pending applications', data?.operations.applications.pending || (data ? 0 : null), Stethoscope, '/admin/doctor-applications', 'Waiting for credential review'],
    ['Open visit escalations', data?.operations.escalations, House, '/admin/home-visits', 'Operational follow-up needed'],
    ['Simulation requests', data?.operations.emergency.requested || (data ? 0 : null), Ambulance, '/admin/emergencies', 'Awaiting simulated response'],
  ];
  return <main id="main-content" className="account-page admin-workspace" tabIndex={-1} aria-labelledby="admin-title"><div className="vh-container">
    <AdminHeader id="admin-title" title="Administrator Dashboard" description="Manage platform access, monitor service workflows and keep administrative decisions accountable." dashboard />
    <div className="admin-toolbar"><span className="admin-muted">{data ? `Updated ${new Date(data.operations.generatedAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })} · Pakistan time` : 'Current platform overview'}</span><AdminRefresh onClick={refresh} disabled={loading} /></div>
    <AdminFeedback loading={loading} error={error} />
    <div className="admin-metrics">{metrics.map(([title, count, Icon, path, caption]) => <Link to={path} key={title} className="admin-metric"><span>{title}<Icon size={21} aria-hidden="true" /></span><strong>{count ?? '—'}</strong><small>{caption}</small></Link>)}</div>
    {data?.accounts.unclassified > 0 && <p className="alert alert-warning">{data.accounts.unclassified} accounts have an unclassified status and require access review.</p>}
    {data?.operations.auditUnconfirmed > 0 && <p className="admin-note">{data.operations.auditUnconfirmed} administrative action outcomes are unconfirmed. Review the Audit Log and the affected record before retrying.</p>}
    <h2 className="admin-section-title">Management workspaces</h2><div className="admin-modules">{modules.map(([path, Icon, title, description]) => <Link key={path} to={path} className="admin-module"><span className="admin-module-icon"><Icon size={23} aria-hidden="true" /></span><h3>{title}</h3><p>{description}</p><span>Open workspace<ArrowRight size={16} aria-hidden="true" /></span></Link>)}</div>
  </div></main>;
}
