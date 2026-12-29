import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Users, Stethoscope, House, Ambulance, BookOpen, Map, BarChart3, ArrowRight, ClipboardList, Wallet, UserRound } from 'lucide-react';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { AdminFeedback, AdminRefresh } from '../../components/admin/AdminControls.jsx';
import ServiceTrendChart from '../../components/reports/ServiceTrendChart.jsx';
import { useAdminData } from '../../hooks/useAdminData.js';
import { actionLabel } from '../../utils/adminAuditLabels.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import '../../styles/reports.css';
import '../../styles/admin-dashboard.css';

const shortcuts = [
  ['/admin/users', Users, 'Users & Access'],
  ['/admin/wellness', BookOpen, 'Wellness & Advisories'],
  ['/admin/reports', BarChart3, 'System Reports'],
  ['/admin/heatmap', Map, 'Disease Heatmap'],
  ['/admin/pharmacy-requests', ClipboardList, 'Pharmacy Requests'],
  ['/admin/account', UserRound, 'Administrator Account'],
];

const outcomes = { succeeded: 'Succeeded', failed: 'Failed', unconfirmed: 'Unconfirmed' };

export default function AdminOverviewPage() {
  const overview = useAdminData('/admin/overview');
  const activity = useAdminData('/admin/audit');
  const analytics = useAdminData('/admin/analytics');
  const [period, setPeriod] = useState('weekly');
  useEffect(() => { document.title = 'Administrator Dashboard | Virtual Healthcare'; }, []);

  const { data } = overview;
  const operations = data?.operations;
  const reviews = analytics.data?.pendingPaymentReviews;
  const metrics = [
    ['Doctor applications', operations && (operations.applications.pending ?? 0), Stethoscope, '/admin/doctor-applications', 'Awaiting credential review'],
    ['New dispatch requests', operations && (operations.emergency.requested ?? 0), Ambulance, '/admin/emergencies?group=new', 'Awaiting review'],
    ['Open home visit issues', operations?.escalations, House, '/admin/home-visits?queue=issues', 'Awaiting resolution'],
    ['Pending payment reviews', reviews && Object.values(reviews).reduce((sum, count) => sum + count, 0), Wallet, '/admin/payment-reviews', 'Refunds, disputes and late payments'],
  ];

  function refresh() {
    overview.refresh();
    activity.refresh();
    analytics.refresh();
  }

  return (
    <main id="main-content" className="account-page admin-workspace admin-dashboard" tabIndex={-1} aria-labelledby="admin-title">
      <div className="vh-container">
        <AdminHeader id="admin-title" title="Administrator Dashboard" description="Review work awaiting action and recent platform activity." dashboard />
        <section aria-labelledby="admin-attention" className="admin-dash-section">
          <div className="admin-dash-heading">
            <div><h2 id="admin-attention">Needs attention</h2>
              {operations?.generatedAt && <p>Updated {formatAppointmentTime(operations.generatedAt)} · Pakistan time</p>}
            </div>
            <AdminRefresh onClick={refresh} disabled={overview.loading || activity.loading || analytics.loading} />
          </div>
          <AdminFeedback loading={overview.loading} error={overview.error} />
          <div className="admin-dash-metrics">
            {metrics.map(([title, count, Icon, path, caption]) => (
              <Link to={path} key={title} className="admin-dash-metric">
                <span><Icon size={20} aria-hidden="true" />{title}</span>
                <strong>{count ?? '—'}</strong>
                <small>{caption}</small>
              </Link>
            ))}
          </div>
          {data?.accounts.unclassified > 0 && <p className="alert alert-warning">{data.accounts.unclassified} accounts require access review.</p>}
          {operations?.auditUnconfirmed > 0 && <p className="admin-note">{operations.auditUnconfirmed} administrative actions have an unconfirmed outcome. Check the Audit Log before retrying.</p>}
        </section>

        <div className="admin-dash-grid">
          <section className="admin-dash-panel" aria-labelledby="admin-activity">
            <div className="admin-dash-heading">
              <h2 id="admin-activity">Recent activity</h2>
              <Link to="/admin/audit">View Audit Log <ArrowRight size={15} aria-hidden="true" /></Link>
            </div>
            <AdminFeedback loading={activity.loading} error={activity.error} />
            {activity.data?.records.length === 0 && <p>No administrative actions have been recorded yet.</p>}
            {activity.data?.records.length > 0 && <ul className="admin-dash-activity">
              {activity.data.records.slice(0, 5).map((record) => (
                <li key={record.id}>
                  <div><strong>{actionLabel(record)}</strong><small>{record.actorName} · {formatAppointmentTime(record.createdAt)}</small></div>
                  <span className={`admin-badge admin-badge--${record.outcome}`}>{outcomes[record.outcome] ?? record.outcome}</span>
                </li>
              ))}
            </ul>}
          </section>

          <section className="admin-dash-panel" aria-labelledby="admin-shortcuts">
            <div className="admin-dash-heading"><h2 id="admin-shortcuts">Quick access</h2></div>
            <ul className="admin-dash-shortcuts">
              {shortcuts.map(([path, Icon, title]) => (
                <li key={path}><Link to={path}><Icon size={18} aria-hidden="true" /><span>{title}</span><ArrowRight size={15} aria-hidden="true" /></Link></li>
              ))}
            </ul>
            {data && <p className="admin-dash-accounts">{data.accounts.total.toLocaleString()} accounts · {data.accounts.doctors.toLocaleString()} approved doctors</p>}
          </section>
        </div>

        <section className="admin-dash-panel admin-dash-section" aria-labelledby="admin-trend">
          <div className="admin-dash-heading">
            <div><h2 id="admin-trend">Completed consultations</h2><p>Online and in person · Pakistan time</p></div>
            <div className="admin-dash-period" aria-label="Reporting period" role="group">
              <button className="btn btn-outline-secondary" type="button" onClick={() => setPeriod('weekly')} aria-pressed={period === 'weekly'}>Weekly</button>
              <button className="btn btn-outline-secondary" type="button" onClick={() => setPeriod('monthly')} aria-pressed={period === 'monthly'}>Monthly</button>
            </div>
          </div>
          <AdminFeedback loading={analytics.loading} error={analytics.error} />
          {analytics.data && <ServiceTrendChart rows={analytics.data[period].slice(-6)} monthly={period === 'monthly'} title="Completed consultations" />}
        </section>
      </div>
    </main>
  );
}
