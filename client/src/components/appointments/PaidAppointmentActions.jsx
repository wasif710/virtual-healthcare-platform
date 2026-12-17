import { useState } from 'react';
import { apiRequest } from '../../api/apiClient.js';
import { useReport } from '../../hooks/useReport.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import { ReportFeedback, ReportPagination } from '../reports/ReportControls.jsx';
import '../../styles/reports.css';

function useAction(refresh) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(path, method, body) {
    setBusy(true);
    setError('');
    try { await apiRequest(path, { method, body }); refresh(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return { error, busy, submit };
}

export function PatientPaidActions({ path }) {
  const [page, setPage] = useState(1);
  const report = useReport(path + '/care?page=' + page);
  const action = useAction(report.refresh);
  const { data } = report;
  return (
    <div className="mt-4">
      <ReportFeedback loading={report.loading} error={report.error || action.error} />
      {data?.reschedule && <div role="status"><strong>Reschedule {data.reschedule.status}</strong>
        <p>Current appointment {formatAppointmentTime(data.currentStartsAt)} · Requested time {formatAppointmentTime(data.reschedule.startsAt)}.
          {data.reschedule.status === 'pending' && ' Your original appointment remains confirmed.'}</p></div>}
      {data?.canReschedule && <form className="clinical-form mb-3" onSubmit={(event) => {
        event.preventDefault();
        action.submit(path + '/reschedule', 'POST', { slotId: new FormData(event.currentTarget).get('slotId') });
      }}>
        <label>Request another time with this doctor
          <select name="slotId" className="form-select" required defaultValue="">
            <option value="">Choose an available time</option>
            {data.slots.map((slot) => <option key={slot.id} value={slot.id}>{formatAppointmentTime(slot.startsAt)} · {slot.mode}</option>)}
          </select>
        </label>
        <button type="submit" className="vh-button vh-button--outline" disabled={action.busy || data.slots.length === 0}>Send reschedule request</button>
        <ReportPagination pagination={{page, totalPages: data.slotPages}} onChange={setPage} />
      </form>}
      {data?.reviews.map((review) => <section className="mb-3" key={review.kind}><strong>
        {review.kind === 'late-payment' ? 'Payment without a confirmed appointment' : review.kind === 'refund' ? 'Refund request' : 'Payment dispute'}
        </strong><ol>
          <li>Submitted · {formatAppointmentTime(review.createdAt)}</li>
          <li>VHP review {review.reviewedAt ? `${review.status} · ${formatAppointmentTime(review.reviewedAt)}` : 'pending'}</li>
        </ol>{review.reviewNote && <p>{review.reviewNote}</p>}
      </section>)}
      {data?.canRequestReview && data.reviews.filter((review) => review.kind !== 'late-payment').length < 2 &&
        <form className="clinical-form" onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          action.submit(path + '/reviews', 'POST', { kind: fields.get('kind'), reason: fields.get('reason') });
        }}>
          <label>Payment review
            <select name="kind" className="form-select" required>
              {!data.reviews.some((review) => review.kind === 'dispute') && <option value="dispute">Report a dispute</option>}
              {!data.reviews.some((review) => review.kind === 'refund') && <option value="refund">Request a refund review</option>}
            </select>
          </label>
          <label>Reason<textarea name="reason" className="form-control" required minLength={10} maxLength={1000} /></label>
          <button type="submit" className="vh-button vh-button--outline" disabled={action.busy}>Send to VHP review</button>
        </form>}
    </div>
  );
}

export function DoctorReschedules({ onChanged }) {
  const [page, setPage] = useState(1);
  const path = '/appointments/reschedules';
  const report = useReport(path + '?page=' + page);
  const action = useAction(() => { report.refresh(); onChanged(); });
  return (
    <section className="report-panel mb-4">
      <h2 className="h5">Reschedule requests</h2>
      <ReportFeedback loading={report.loading} error={report.error || action.error} />
      {report.data?.records.length === 0 && <p>No pending requests.</p>}
      {report.data?.records.map((row) => <div key={row.bookingId} className="mb-3">
        <strong>{row.patientName}</strong>
        <p>{formatAppointmentTime(row.originalStartsAt)} → {formatAppointmentTime(row.startsAt)}</p>
        <div className="d-flex gap-2">
          <button type="button" className="vh-button vh-button--primary" disabled={action.busy}
            onClick={() => action.submit(path + '/' + row.bookingId, 'PATCH', { decision: 'approved' })}>Approve</button>
          <button type="button" className="vh-button vh-button--outline" disabled={action.busy}
            onClick={() => action.submit(path + '/' + row.bookingId, 'PATCH', { decision: 'rejected' })}>Reject</button>
        </div>
      </div>)}
      {report.data && <ReportPagination pagination={{ page, totalPages: page + Number(report.data.hasNext) }} onChange={setPage} />}
    </section>
  );
}
