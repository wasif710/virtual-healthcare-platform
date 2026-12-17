import { useState } from 'react';
import { Link } from 'react-router';
import { useReport } from '../../hooks/useReport.js';
import { ReportFeedback } from './ReportControls.jsx';
import ServiceTrendChart from './ServiceTrendChart.jsx';
import '../../styles/reports.css';

export default function OperationalAnalytics() {
  const [period, setPeriod] = useState('weekly');
  const { data, loading, error, refresh } = useReport('/admin/analytics');
  return <section className="report-panel mt-4" aria-labelledby="operations-analytics">
    <div className="report-toolbar">
      <div><h2 id="operations-analytics">Completed services over time</h2>
        <p>{period === 'weekly' ? 'Weeks start on Monday' : 'Calendar months'} · Pakistan time</p></div>
      <div className="d-flex flex-wrap gap-2">
        <button className="btn btn-outline-secondary" type="button" onClick={() => setPeriod('weekly')} aria-pressed={period === 'weekly'}>Weekly</button>
        <button className="btn btn-outline-secondary" type="button" onClick={() => setPeriod('monthly')} aria-pressed={period === 'monthly'}>Monthly</button>
        <button className="btn btn-outline-secondary" type="button" disabled={loading} onClick={refresh}>Refresh trends</button>
      </div>
    </div>
    <ReportFeedback loading={loading} error={error} />
    {data && <>
      <ServiceTrendChart rows={data[period]} monthly={period === 'monthly'} includeHomeVisits title="Completed service trends" />
      {data.symptomActivity && <section className="mt-4">
        <h3 className="h5">Symptom assessments and linked bookings</h3>
        <div className="table-responsive"><table className="table">
          <thead><tr><th>Period starting</th><th>Assessments</th><th>Linked to confirmed bookings</th><th>Conversion</th></tr></thead>
          <tbody>{Object.entries(data.symptomActivity[period]).slice(-12).map(([date, counts]) => <tr key={date}>
            <th scope="row">{date}</th><td>{counts.total}</td><td>{counts.booked}</td><td>{Math.round(100 * counts.booked / counts.total)}%</td>
          </tr>)}</tbody>
        </table></div>
        <h4 className="h6">Suggested specialties in the last year</h4>
        <ul>{Object.entries(data.symptomActivity.specialties).sort((a, b) => b[1] - a[1]).map(([specialty, count]) =>
          <li key={specialty}>{specialty.replaceAll('-', ' ')} · {count}</li>)}</ul>
      </section>}
      <section className="mt-4" aria-labelledby="pending-payment-review-counts">
        <h3 className="h5" id="pending-payment-review-counts">Pending payment reviews</h3>
        <dl className="admin-report-grid">
          <div><dt>Late payments</dt><dd>{data.pendingPaymentReviews.latePayments}</dd></div>
          <div><dt>Refund requests</dt><dd>{data.pendingPaymentReviews.refundRequests}</dd></div>
          <div><dt>Disputes</dt><dd>{data.pendingPaymentReviews.disputes}</dd></div>
        </dl>
        <Link to="/admin/payment-reviews">Open payment reviews</Link>
      </section>
    </>}
  </section>;
}
