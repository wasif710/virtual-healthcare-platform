import '../../styles/patient-workspace.css';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ReportFeedback, ReportPagination } from '../../components/reports/ReportControls.jsx';
import { useReport } from '../../hooks/useReport.js';
import { formatAppointmentTime, formatConsultationFee } from '../../utils/appointmentFormatters.js';
import { paymentStatus } from '../../utils/paymentStatus.js';
import '../../styles/reports.css';

export default function PaymentHistoryPage() {
  const [page, setPage] = useState(1);
  const { data, error, loading } = useReport(`/payments/history?page=${page}`);
  useEffect(() => { document.title = 'Payment History | Virtual Healthcare'; }, []);

  return <main id="main-content" className="account-page patient-workspace patient-payment-history" tabIndex={-1} aria-labelledby="payment-history-title">
    <div className="vh-container">
      <header className="account-page__header"><div><h1 id="payment-history-title">Payment history</h1>
        <p className="account-page__description">Review your appointment and home visit payments in PKR.</p></div>
      </header>
      <ReportFeedback loading={loading} error={error} />
      {data && <section className="report-panel" aria-label="Recorded payments">
        {data.records.length ? <div className="report-table-scroll" tabIndex={0} aria-label="Payments table" role="region"><table className="report-table">
          <thead><tr><th scope="col">Service</th><th scope="col">Doctor</th><th scope="col">Checkout started</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col">Details</th></tr></thead>
          <tbody>{data.records.map((row) => {
            const home = row.kind === 'home-visit';
            return <tr key={row.paymentId}>
              <td>{home ? 'Home visit' : 'Appointment'}</td><td>{row.doctorName}</td>
              <td>{formatAppointmentTime(row.createdAt)}</td><td>{formatConsultationFee(row.amountMinor / 100)}</td>
              <td><span className="patient-status" data-status={row.status}>{paymentStatus[row.status]}</span></td>
              <td><Link to={`/payments?${home ? 'visitId' : 'bookingId'}=${row.serviceId}`}>Payment details</Link></td>
            </tr>;
          })}</tbody>
        </table></div> : <p>No payments recorded yet.</p>}
        <ReportPagination pagination={data.pagination} onChange={setPage} />
      </section>}
    </div>
  </main>;
}
