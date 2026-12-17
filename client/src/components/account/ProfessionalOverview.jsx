import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, CalendarDays, CalendarPlus, ClipboardList, FileText, House, RefreshCw, ShieldCheck, Stethoscope, Video } from 'lucide-react';
import { apiRequest } from '../../api/apiClient.js';
import { formatAppointmentTime, formatSpecialty } from '../../utils/appointmentFormatters.js';
import '../../styles/doctor-dashboard.css';

const priorities = { standard: 'Standard review', urgent: 'Priority review', 'emergency-warning': 'Emergency warning reported' };
export default function ProfessionalOverview() {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    apiRequest('/doctors/overview', { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) { setState({ data, revision }); setError(''); }
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [revision]);
  const ready = state?.revision === revision;
  const data = ready ? state.data : null;
  const metrics = [
    { title: 'Scheduled consultations', value: data?.scheduled, caption: 'Upcoming or within the start window', icon: CalendarDays, to: '/doctor/consultations' },
    { title: 'In progress', value: data?.inProgress, caption: 'Consultations already started', icon: Video, to: '/doctor/consultations' },
    { title: 'Shared case reviews', value: data?.reviewable, caption: 'Completed consultations with a shared case', icon: FileText, to: '/doctor/case-reviews' },
    { title: 'Bookable slots', value: data?.availableSlots, caption: 'Published times available to patients', icon: CalendarPlus, to: '/doctor/availability' },
    { title: 'Home visit time agreements', value: data?.pendingVisits, caption: 'Requests or proposed times to follow up', icon: House, to: '/doctor/home-visits' },
    { title: 'Completed consultations', value: data?.completed, caption: 'Your recorded consultation history', icon: ClipboardList, to: '/doctor/consultations' },
  ];
  return <div className="doctor-dashboard" aria-busy={!ready && !error}>
    <section className="dd-hero" aria-labelledby="dd-welcome"><div><span className="dd-eyebrow"><ShieldCheck size={16} aria-hidden="true" />Approved professional access</span><h2 id="dd-welcome">{data?.profile.professionalName || 'Your professional workspace'}</h2><p>{data ? `${formatSpecialty(data.profile.specialty)} · ${data.profile.city}` : 'Consultations, clinical reviews and availability in one place.'}</p><div className="dd-actions"><Link to="/doctor/consultations"><Stethoscope size={18} aria-hidden="true" />Open consultation queue<ArrowRight size={17} aria-hidden="true" /></Link><Link className="dd-secondary" to="/doctor/availability">Manage availability</Link></div></div><div className="dd-hero-mark" aria-hidden="true"><Stethoscope size={90} strokeWidth={1.3} /></div></section>
    <div className="dd-refresh"><span>{data ? `Updated ${new Date(data.serverNow).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })} (Pakistan time)` : 'Your assigned professional records'}</span><button type="button" onClick={() => { setError(''); setRevision((old) => old + 1); }} disabled={!ready && !error}><RefreshCw size={16} aria-hidden="true" />Refresh overview</button></div>
    {error && <p className="alert alert-danger" role="alert">{error}</p>}
    {!ready && !error && <p role="status">Loading your professional overview…</p>}
    <div className="dd-metrics">{metrics.map(({ title, value, caption, icon: Icon, to }) => <Link className="dd-metric" key={title} to={to}><span className="dd-icon"><Icon size={22} aria-hidden="true" /></span><strong>{value ?? '—'}</strong><h3>{title}</h3><p>{caption}</p></Link>)}</div>
    {data && <div className="dd-panels">
      <section className="dd-card"><div className="dd-card-heading"><h3>Priority queue</h3><Link to="/doctor/consultations">View queue<ArrowRight size={16} aria-hidden="true" /></Link></div><div className="dd-queue-counts"><span><strong>{data.priority.emergencyWarnings}</strong>Emergency warnings</span><span><strong>{data.priority.urgent}</strong>Priority reviews</span><span><strong>{data.priority.standard}</strong>Standard reviews</span></div><p className="dd-muted">Priority uses consented, shared assessment guidance. Clinical decisions remain with you.</p>{data.queue.length ? <ul className="dd-queue">{data.queue.map((record) => <li key={record.bookingId}><span className="dd-icon"><Video size={18} aria-hidden="true" /></span><div><strong>{formatAppointmentTime(record.startsAt)}</strong><span>{record.mode === 'online' ? 'Online' : 'In person'} · {record.hasSharedCase ? 'Case shared' : 'No case shared'}</span></div><span className={`dd-priority dd-priority--${record.priority || 'standard'}`}>{priorities[record.priority] || priorities.standard}</span></li>)}</ul> : <div className="dd-empty"><CalendarDays size={30} aria-hidden="true" /><h4>No consultations waiting</h4><p>Your upcoming bookings will appear here. Publish availability so patients can book.</p></div>}</section>
      <div className="dd-side"><section className="dd-card"><span className="dd-icon"><CalendarDays size={23} aria-hidden="true" /></span><h3>Follow-up Care</h3><p className="dd-muted">Plan reviews after consultations, track due dates and record the next steps for each patient.</p><Link to="/doctor/follow-ups">Manage follow-up plans<ArrowRight size={16} aria-hidden="true" /></Link></section><section className="dd-card"><span className="dd-icon"><CalendarDays size={23} aria-hidden="true" /></span><h3>Next scheduled consultation</h3>{data.nextConsultation ? <><p className="dd-next-time">{formatAppointmentTime(data.nextConsultation.startsAt)}</p><p className="dd-muted">Pakistan time · {data.nextConsultation.mode === 'online' ? 'Online' : 'In person'}</p><Link to="/doctor/consultations">Open consultations<ArrowRight size={16} aria-hidden="true" /></Link></> : <p className="dd-muted">No upcoming consultation is scheduled.</p>}</section><section className="dd-card"><span className="dd-icon"><House size={23} aria-hidden="true" /></span><h3>Home visits</h3><p><strong>{data.scheduledVisits}</strong> upcoming visits agreed</p><p className="dd-muted">Review your assigned requests and agree a suitable time with the patient.</p><Link to="/doctor/home-visits">Open assigned visits<ArrowRight size={16} aria-hidden="true" /></Link></section></div>
    </div>}
  </div>;
}
