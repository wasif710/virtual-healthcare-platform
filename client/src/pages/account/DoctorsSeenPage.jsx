import '../../styles/patient-workspace.css';
import { useEffect, useState } from 'react';
import HistoryNavigation from '../../components/reports/HistoryNavigation.jsx';
import { ReportFeedback, ReportPagination } from '../../components/reports/ReportControls.jsx';
import { useReport } from '../../hooks/useReport.js';
import { formatAppointmentTime, formatSpecialty } from '../../utils/appointmentFormatters.js';
import '../../styles/reports.css';

export default function DoctorsSeenPage() {
  const [page, setPage] = useState(1);
  const { data, error, loading, refresh } = useReport('/account/doctors-seen?page=' + page);
  useEffect(() => { document.title = 'Doctors Seen | Virtual Healthcare'; }, []);

  return (
    <main id="main-content" className="account-page patient-workspace patient-doctors-seen" tabIndex={-1} aria-labelledby="doctors-seen-title">
      <div className="vh-container">
        <header className="account-page__header">
          <div>
            <h1 id="doctors-seen-title">Doctors Seen</h1>
            <p className="account-page__description">Your care team, most recent completed visit first.</p>
          </div>
        </header>
        <HistoryNavigation />
        <section className="report-panel" aria-labelledby="care-history-title">
          <div className="report-toolbar">
            <h2 id="care-history-title">{data ? `${data.pagination.total} ${data.pagination.total === 1 ? 'doctor' : 'doctors'}` : 'Completed care'}</h2>
            <button type="button" className="vh-button vh-button--outline" disabled={loading} onClick={refresh}>Refresh</button>
          </div>
          <ReportFeedback loading={loading} error={error} />
          {data && (data.records.length ? (
            <div className="report-table-scroll" role="region" aria-labelledby="care-history-title" tabIndex={0}>
              <table className="report-table">
                <thead><tr><th scope="col">Doctor</th><th scope="col">Consultations</th><th scope="col">Home visits</th><th scope="col">Last service</th></tr></thead>
                <tbody>{data.records.map((row) => (
                  <tr key={row.id}>
                    <th scope="row">{row.professionalName}{row.specialty && <small className="report-specialty">{formatSpecialty(row.specialty)}</small>}</th>
                    <td><span className="patient-status">{row.consultations}</span></td>
                    <td><span className="patient-status">{row.homeVisits}</span></td>
                    <td><time dateTime={row.lastServiceAt}>{formatAppointmentTime(row.lastServiceAt)}</time></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="report-feedback">You have no completed consultations or home visits yet.</p>)}
          {data && <ReportPagination pagination={data.pagination} onChange={setPage} />}
        </section>
      </div>
    </main>
  );
}
