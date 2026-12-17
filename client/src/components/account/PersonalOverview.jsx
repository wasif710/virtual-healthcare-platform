import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight, CalendarDays, CheckCircle2, ClipboardList,
  HeartPulse, House, RefreshCw, Search, Stethoscope, Video,
} from 'lucide-react';
import { apiRequest } from '../../api/apiClient.js';
import { formatAppointmentTime, formatSpecialty } from '../../utils/appointmentFormatters.js';
import '../../styles/personal-dashboard.css';

const caseLabels = { 'not-assessed': 'Awaiting clinical review', active: 'Under care', resolved: 'Resolved' };
const actions = [
  { to: '/symptom-checker', icon: Stethoscope, title: 'Check your symptoms', text: 'Understand your concerns and the next step.' },
  { to: '/doctors', icon: Search, title: 'Find a doctor', text: 'Choose the professional you want to see.' },
  { to: '/home-visits', icon: House, title: 'Care at home', text: 'Request a visit and agree a time with your doctor.' },
];

export default function PersonalOverview({ user }) {
  const [reload, setReload] = useState(0);
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  useEffect(() => {
    const controller = new AbortController();
    apiRequest('/account/overview', { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setState({ data, loading: false, error: '' });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ data: null, loading: false, error: error.message });
      });
    return () => controller.abort();
  }, [reload]);

  function refreshOverview() {
    setState((previous) => ({ ...previous, loading: true, error: '' }));
    setReload((value) => value + 1);
  }

  const { data, loading, error } = state;
  const firstName = user.fullName?.trim().split(/\s+/)[0] || 'there';
  const metrics = [
    { title: 'Active care cases', value: data?.activeCaseCount, to: '/my-health', icon: HeartPulse, caption: 'Open, unresolved concerns' },
    { title: 'Scheduled consultations', value: data?.upcomingCount, to: '/consultations', icon: CalendarDays, caption: 'Upcoming or in the start window' },
    { title: 'Pending home visits', value: data?.pendingHomeVisits, to: '/home-visits', icon: House, caption: 'Requests awaiting a time agreement' },
    { title: 'Completed consultations', value: data?.completedConsultations, to: '/consultations', icon: ClipboardList, caption: 'Your saved consultation history' },
  ];
  return (
    <div className="personal-dashboard" aria-busy={loading}>
      <section className="pd-welcome" aria-labelledby="pd-welcome-title">
        <div className="pd-welcome__copy">
          <p className="pd-eyebrow">Your care, connected</p>
          <h2 id="pd-welcome-title">Welcome back, {firstName}.</h2>
          <p>Keep your health concerns, appointments and next steps together.</p>
          <div className="pd-welcome__actions">
            <Link to="/my-health" className="pd-primary-link">My Health <ArrowRight size={17} aria-hidden="true" /></Link>
            <Link to="/doctors" className="pd-secondary-link">Find a doctor</Link>
          </div>
        </div>
        <div className="pd-care-status">
          <HeartPulse size={28} aria-hidden="true" />
          <span>Care status</span>
          <strong>{loading ? 'Checking…' : error ? 'Unavailable' : data?.careStatus === 'active' ? 'Active care' : 'No active care cases'}</strong>
          <p>{data?.careStatus === 'active' ? 'You have an open concern that is awaiting review or under care.' : 'Your account and health history stay available when care ends.'}</p>
        </div>
      </section>

      <div className="pd-summary-heading">
        <h2>Your care overview</h2>
        <button type="button" className="pd-refresh" onClick={refreshOverview} disabled={loading}>
          <RefreshCw size={16} aria-hidden="true" /> {loading ? 'Updating…' : 'Refresh'}
        </button>
      </div>
      {loading && <p className="visually-hidden" role="status">Loading your care overview.</p>}
      {error && <p className="alert alert-danger" role="alert">{error} Select Refresh to try again.</p>}
      <div className="pd-metrics">
        {metrics.map(({ title, value, to, icon: Icon, caption }) => (
          <Link className="pd-metric" to={to} key={title}>
            <span className="pd-icon"><Icon size={21} aria-hidden="true" /></span>
            <strong className="pd-metric__value">{loading || error ? '—' : value ?? '—'}</strong>
            <span className="pd-metric__title">{title}</span>
            <span className="pd-metric__caption">{caption}</span>
          </Link>
        ))}
      </div>

      <div className="pd-care-grid">
        <section className="pd-panel" aria-labelledby="pd-appointment-title">
          <div className="pd-panel__heading"><h2 id="pd-appointment-title">Next consultation</h2><CalendarDays size={21} aria-hidden="true" /></div>
          {loading || error ? <p className="pd-muted">{loading ? 'Loading your appointment…' : 'Appointment details are unavailable.'}</p> : data?.nextAppointment ? (
            <>
              <div className="pd-appointment">
                <span className="pd-icon pd-icon--large"><Stethoscope size={27} aria-hidden="true" /></span>
                <div><h3>{data.nextAppointment.doctorName}</h3><p>{data.nextAppointment.specialty ? formatSpecialty(data.nextAppointment.specialty) : 'Healthcare professional'}</p></div>
              </div>
              <div className="pd-appointment__time"><CalendarDays size={17} aria-hidden="true" /><strong>{formatAppointmentTime(data.nextAppointment.startsAt)}</strong></div>
              <p className="pd-appointment__mode"><Video size={17} aria-hidden="true" />{data.nextAppointment.mode === 'online' ? 'Online consultation' : 'In-person consultation'}</p>
              <Link to="/consultations" className="pd-text-link">View consultation <ArrowRight size={16} aria-hidden="true" /></Link>
            </>
          ) : (
            <div className="pd-empty"><span className="pd-icon pd-icon--large"><CalendarDays size={26} aria-hidden="true" /></span><h3>No consultation scheduled</h3><p>Browse available doctors and choose a time that works for you.</p><Link to="/doctors" className="pd-text-link">Find a doctor <ArrowRight size={16} aria-hidden="true" /></Link></div>
          )}
        </section>
        <section className="pd-panel" aria-labelledby="pd-cases-title">
          <div className="pd-panel__heading"><h2 id="pd-cases-title">Recent active cases</h2><Link to="/my-health">View all</Link></div>
          {loading || error ? <p className="pd-muted">{loading ? 'Loading your cases…' : 'Case details are unavailable.'}</p> : data?.recentCases.length ? (
            <ul className="pd-case-list">{data.recentCases.map((item) => <li key={item.id}><span className="pd-icon"><HeartPulse size={18} aria-hidden="true" /></span><div><h3>{item.title}</h3><span>{caseLabels[item.clinicalStatus] || 'Awaiting clinical review'}</span></div></li>)}</ul>
          ) : (
            <div className="pd-empty"><span className="pd-icon pd-icon--large"><CheckCircle2 size={26} aria-hidden="true" /></span><h3>No active cases</h3><p>Open a health case when you need care. Previous records remain in My Health.</p><Link to="/my-health" className="pd-text-link">Open My Health <ArrowRight size={16} aria-hidden="true" /></Link></div>
          )}
          {!loading && !error && !data?.hasHealthProfile && <Link className="pd-profile-prompt" to="/my-health">Complete your health profile <ArrowRight size={16} aria-hidden="true" /></Link>}
        </section>
      </div>
      <section className="pd-tools" aria-labelledby="pd-tools-title">
        <h2 id="pd-tools-title">How can we help today?</h2>
        <div className="pd-actions">{actions.map(({ to, icon: Icon, title, text }) => <Link key={to} to={to} className="pd-action"><span className="pd-icon"><Icon size={22} aria-hidden="true" /></span><h3>{title}</h3><p>{text}</p><ArrowRight className="pd-action__arrow" size={19} aria-hidden="true" /></Link>)}</div>
      </section>
    </div>
  );
}
