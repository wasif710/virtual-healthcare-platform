import { useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';
import { useReport } from '../../hooks/useReport.js';
import { ReportFeedback, ReportPagination } from '../../components/reports/ReportControls.jsx';
import { formatConsultationFee } from '../../utils/appointmentFormatters.js';
import '../../styles/reports.css';
import '../../styles/clinical-documents.css';

const labels = { 'late-payment': 'Verified payment without a confirmed booking', dispute: 'Payment dispute', refund: 'Refund review' };
const path = '/admin/payment-reviews';

export default function AdminPaymentReviewsPage() {
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const report = useReport(path + '?page=' + page);

  async function decide(event, row) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      await apiRequest(`${path}/${row.bookingId}/${row.kind}`, { method: 'PATCH',
        body: { status: fields.get('status'), note: fields.get('note') } });
      report.refresh();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return (
    <main id="main-content" className="account-page" tabIndex={-1} aria-labelledby="payment-reviews-title">
      <div className="vh-container">
        <h1 id="payment-reviews-title">Payment reviews</h1>
        <p>Review disputes and refund requests. A VHP decision records the review outcome. Any refund is handled separately with Safepay.</p>
        <ReportFeedback loading={report.loading} error={error || report.error} />
        {report.data?.records.length === 0 && <p>No payment reviews on this page.</p>}
        {report.data?.records.map((row) => <details key={row.bookingId + row.kind} className="report-panel clinical-card mb-3">
          <summary>{labels[row.kind]} · {formatConsultationFee(row.amountMinor / 100)} · {row.status}</summary>
          <div className="clinical-card__body">
            <p>Booking {row.bookingId} · {row.appointmentStatus} · payment {row.paymentStatus}</p>
            <p className="text-break">{row.reason}</p>
            {row.status === 'pending' ? <form className="clinical-form" onSubmit={(event) => decide(event, row)}>
              <label>Decision<select name="status" className="form-select" required defaultValue="">
                <option value="">Choose a decision</option><option value="approved">Approve review</option><option value="rejected">Reject review</option>
              </select></label>
              <label>Review note<textarea name="note" required minLength={10} maxLength={1000} className="form-control" /></label>
              <button type="submit" disabled={busy} className="vh-button vh-button--primary">Save decision</button>
            </form> : <p className="text-break">{row.reviewNote}</p>}
          </div>
        </details>)}
        {report.data && <ReportPagination pagination={{ page, totalPages: page + Number(report.data.hasNext) }} onChange={setPage} />}
      </div>
    </main>
  );
}
