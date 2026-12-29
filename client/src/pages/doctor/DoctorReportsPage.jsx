import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { Link } from 'react-router';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import WorkspaceHeader from '../../components/doctor/WorkspaceHeader.jsx';
import { ReportFeedback, ReportPagination } from '../../components/reports/ReportControls.jsx';
import { useReport } from '../../hooks/useReport.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import ServiceTrendChart from '../../components/reports/ServiceTrendChart.jsx';
import '../../styles/reports.css';

const statusLabels = {
  all: 'All statuses',
  scheduled: 'Scheduled',
  'in-progress': 'In progress',
  completed: 'Completed',
  'no-show': 'Not started',
  cancelled: 'Cancelled',
};

export default function DoctorReportsPage() {
  const [view, setView] = useState('summary');
  const [period, setPeriod] = useState('weekly');
  const [chartStyle, setChartStyle] = useState('line');
  const [status, setStatus] = useState('all');
  const [repeatOnly, setRepeatOnly] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [patientPage, setPatientPage] = useState(1);
  const filters = new URLSearchParams({ historyPage, patientPage, status, repeatOnly, limit: '12' });
  const { data, error, loading, refresh } = useReport('/doctors/reports?' + filters);
  useEffect(() => { document.title = 'Care Reports | Virtual Healthcare'; }, []);

  return (
    <main id="main-content" className="account-page doctor-workspace" tabIndex={-1} aria-labelledby="doctor-report-title">
      <div className="vh-container">
        <WorkspaceHeader id="doctor-report-title" title="Care Reports" icon={BarChart3}
          description="Review your appointment history, completed consultations and repeat patients." />
        <div className="report-toolbar">
          <div className="report-switch" aria-label="Report view" role="group">
            {[['summary', 'Summary'], ['patients', 'Patients'], ['history', 'Appointment History']].map(([value, label]) => (
              <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}>{label}</button>
            ))}
          </div>
          <button type="button" className="vh-button vh-button--outline" disabled={loading} onClick={refresh}>Refresh</button>
        </div>
        <ReportFeedback loading={loading} error={error} />
        {data && view === 'summary' && (
          <>
            <dl className="report-summary">
              <div><dt>Completed consultations</dt><dd>{data.summary.completedConsultations}</dd><small>All time</small></div>
              <div><dt>Patients treated</dt><dd>{data.summary.patientsTreated}</dd><small>Unique patients with a completed consultation</small></div>
              <div><dt>Repeat patients</dt><dd>{data.summary.repeatPatients}</dd><small>Six or more completed consultations</small></div>
            </dl>
            <section className="report-panel" aria-labelledby="consultations-chart-title">
              <div className="report-toolbar">
                <div>
                  <h2 id="consultations-chart-title">Completed consultations</h2>
                  <p>{period === 'weekly' ? 'Weeks start on Monday' : 'Calendar months'} · Pakistan time</p>
                </div>
                <div className="report-switch" aria-label="Chart period" role="group">
                  <button type="button" aria-pressed={period === 'weekly'} onClick={() => setPeriod('weekly')}>Weekly</button>
                  <button type="button" aria-pressed={period === 'monthly'} onClick={() => setPeriod('monthly')}>Monthly</button>
                </div>
                <label>Chart style<select className="form-select" value={chartStyle} onChange={(event) => setChartStyle(event.target.value)}>
                  <option value="line">Trend lines</option><option value="bars">Bars and data table</option>
                </select></label>
              </div>
              {data.chartTrends ? chartStyle === 'line' ? <div className="w-100" style={{ height: 300, minWidth: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.chartTrends[period]} accessibilityLayer>
                    <CartesianGrid vertical={false} stroke="#e4ebf1" />
                    <XAxis dataKey="period" tickFormatter={(value) => value.slice(5)} minTickGap={24} />
                    <YAxis allowDecimals={false} width={38} />
                    <Tooltip labelFormatter={(value) => `${period === 'weekly' ? 'Week of' : 'Month of'} ${value}`} />
                    <Legend />
                    <Line dataKey="online" name="Online" stroke="#086f63" strokeWidth={3} />
                    <Line dataKey="inPerson" name="In person" stroke="#315fa3" strokeWidth={3} strokeDasharray="5 3" />
                  </LineChart>
                </ResponsiveContainer>
              </div> : <ServiceTrendChart rows={data.chartTrends[period]} monthly={period === 'monthly'} title="Doctor consultation trends" />
                : <p className="report-feedback">Consultation trends are unavailable.</p>}
            </section>
          </>
        )}
        {view === 'patients' && (
          <section className="report-panel" aria-labelledby="report-patients-title">
            <div className="report-toolbar">
              <div>
                <h2 id="report-patients-title">Consultations by patient</h2>
                <p>Repeat patients have at least six completed consultations with you.</p>
              </div>
              <label className="report-check">
                <input type="checkbox" checked={repeatOnly} onChange={(event) => {
                  setRepeatOnly(event.target.checked);
                  setPatientPage(1);
                }} />
                Repeat patients only
              </label>
            </div>
            {data && (data.patient_consultation_counts.length ? (
              <table className="report-table" aria-labelledby="report-patients-title">
                <thead><tr><th scope="col">Patient</th><th scope="col">Completed consultations</th></tr></thead>
                <tbody>{data.patient_consultation_counts.map((row) => (
                  <tr key={row.patient_id}>
                    <th scope="row">{row.patient_name}</th><td>{row.completed_consultations}</td>
                  </tr>
                ))}</tbody>
              </table>
            ) : <p className="report-feedback">{repeatOnly ? 'No repeat patients found.' : 'No completed consultations yet.'}</p>)}
            {data && <ReportPagination pagination={data.pagination.patients} onChange={setPatientPage} />}
          </section>
        )}
        {view === 'history' && (
          <section className="report-panel" aria-labelledby="report-history-title">
            <div className="report-toolbar">
              <div><h2 id="report-history-title">Appointments and consultations</h2><p>Times shown in Pakistan time.</p></div>
              <label className="report-filter">
                Status
                <select className="form-select" value={status} onChange={(event) => {
                  setStatus(event.target.value);
                  setHistoryPage(1);
                }}>
                  {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
            {data && (data.appointment_history.length ? (
              <div className="report-table-scroll" role="region" aria-labelledby="report-history-title" tabIndex={0}>
                <table className="report-table">
                  <thead><tr><th scope="col">Patient</th><th scope="col">Appointment</th><th scope="col">Status</th><th scope="col">Completed</th><th scope="col">Details</th></tr></thead>
                  <tbody>{data.appointment_history.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">{row.patient_name}</th>
                      <td>{formatAppointmentTime(row.starts_at)}<small>{row.mode === 'online' ? 'Online' : 'In person'}</small></td>
                      <td><span className="report-status" data-status={row.status}>{statusLabels[row.status]}</span></td>
                      <td>{row.completed_at ? formatAppointmentTime(row.completed_at) : '—'}</td>
                      <td>{row.status !== 'cancelled' && <Link to={`/doctor/consultations?slotId=${row.slot_id}&bookingId=${row.id}`}>Open consultation</Link>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="report-feedback">No appointments match this filter.</p>)}
            {data && <ReportPagination pagination={data.pagination.history} onChange={setHistoryPage} />}
          </section>
        )}
      </div>
    </main>
  );
}
