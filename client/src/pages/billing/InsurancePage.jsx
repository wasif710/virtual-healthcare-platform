import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { apiRequest } from '../../api/apiClient.js';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { ReportFeedback, ReportPagination } from '../../components/reports/ReportControls.jsx';
import { useReport } from '../../hooks/useReport.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import '../../styles/reports.css';
import '../../styles/clinical-documents.css';

const statusLabels = { all: 'All statuses', submitted: 'Awaiting VHP review', approved: 'Approved by VHP', rejected: 'Rejected by VHP' };

function InsuranceCard({ record, admin, busy, onReview }) {
  return (
    <details className="report-panel clinical-card">
      <summary>
        <span><strong>{admin ? record.patientName : record.planName}</strong>
          <small>Appointment · {formatAppointmentTime(record.appointmentAt)}</small></span>
        <span className="clinical-status">{statusLabels[record.status]}</span>
      </summary>
      <div className="clinical-card__body">
        {admin && <p>Plan: {record.planName}</p>}
        <p>Reference: {record.reference}</p>
        <p>Submitted {formatAppointmentTime(record.createdAt)}</p>
        {record.status === 'submitted' && <p>VHP will post the decision here after review.</p>}
        {record.requestNote && <p className="clinical-text">{record.requestNote}</p>}
        {record.reviewNote && <p className="clinical-text">VHP review note: {record.reviewNote}</p>}
        {admin && record.status === 'submitted' && (
          <form className="clinical-form" onSubmit={(event) => {
            event.preventDefault();
            const input = new FormData(event.currentTarget);
            onReview(record, { status: input.get('status'), reviewNote: input.get('reviewNote') });
          }}>
            <label>VHP decision<select name="status" className="form-select" required defaultValue="">
              <option value="" disabled>Choose a decision</option><option value="approved">Approve</option><option value="rejected">Reject</option>
            </select></label>
            <label>Note for the patient<textarea name="reviewNote" className="form-control" rows={3} minLength={10} maxLength={500} required /></label>
            <button className="vh-button vh-button--primary" disabled={busy}>Record VHP decision</button>
          </form>
        )}
      </div>
    </details>
  );
}

function InsuranceAppointmentPicker({ onSelect }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, refresh } = useReport('/insurance/eligible-appointments?page=' + page);
  return <section className="report-panel mb-3" aria-labelledby="insurance-choose-appointment">
    <h2 className="h5" id="insurance-choose-appointment">Choose an appointment</h2>
    <ReportFeedback loading={loading} error={error} />
    {error && <button type="button" className="vh-button vh-button--outline" onClick={refresh}>Try again</button>}
    {data?.records.length === 0 && <p className="mb-0">You have no confirmed appointments without an insurance request.</p>}
    {data?.records.map((item) => <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 py-2" key={item.bookingId}>
      <span>{item.doctorName} · {formatAppointmentTime(item.appointmentAt)}</span>
      <button type="button" className="vh-button vh-button--outline" onClick={() => onSelect(item)}>Select appointment</button>
    </div>)}
    {data && <ReportPagination pagination={data.pagination} onChange={setPage} />}
  </section>;
}

export default function InsurancePage({ admin = false }) {
  const [params, setParams] = useSearchParams();
  const bookingId = params.get('bookingId');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(admin ? 'submitted' : 'all');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [choosing, setChoosing] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const hasBooking = /^[a-f0-9]{24}$/i.test(bookingId ?? '');
  const path = admin ? '/admin/insurance' : '/insurance';
  const { data, error, loading, refresh } = useReport(`${path}?status=${status}&page=${page}`);
  useEffect(() => { document.title = 'Insurance | VHP Review'; }, []);

  async function send(url, method, body, notice) {
    setBusy(true);
    setFeedback(null);
    try {
      await apiRequest(url, { method, body });
      if (!admin) {
        setParams({}, { replace: true });
        setStatus('all');
      }
      setPage(1);
      setFeedback({ message: notice });
      refresh();
    } catch (failure) { setFeedback({ error: failure.message }); }
    finally { setBusy(false); }
  }

  return (
    <main id="main-content" className={`account-page${admin ? ' admin-workspace' : ''}`} tabIndex={-1} aria-labelledby="insurance-title">
      <div className="vh-container">
        {admin ? <AdminHeader id="insurance-title" title="Insurance Requests"
          description="Approve or reject appointment insurance requests through internal VHP review." />
          : <header className="account-page__header"><div><h1 id="insurance-title">Insurance Requests</h1>
            <p className="account-page__description">Track internal VHP review. Requests are not submitted to an insurer.</p></div>
            <div className="d-flex gap-2 flex-wrap align-items-center">
              <Link to="/appointments" className="vh-button vh-button--outline">My Appointments</Link>
              {!hasBooking && <button type="button" className="vh-button vh-button--primary" aria-expanded={choosing}
                onClick={() => setChoosing((value) => !value)}>{choosing ? 'Close appointment list' : 'New insurance request'}</button>}
            </div>
          </header>}
        {feedback && <p className={feedback.error ? 'alert alert-danger' : 'alert alert-success'} role={feedback.error ? 'alert' : 'status'}>
          {feedback.error || feedback.message}</p>}
        {!admin && choosing && !hasBooking && <InsuranceAppointmentPicker onSelect={(item) => {
          setSelectedAppointment(item);
          setParams({ bookingId: item.bookingId });
          setChoosing(false);
        }} />}
        {!admin && hasBooking && (
          <form className="report-panel clinical-form" onSubmit={(event) => {
            event.preventDefault();
            const input = new FormData(event.currentTarget);
            send(path, 'POST', { bookingId, planName: input.get('planName'), reference: input.get('reference'),
              requestNote: input.get('requestNote') }, 'Request submitted for VHP review.');
          }}>
            <h2>Request VHP review</h2>
            {selectedAppointment?.bookingId === bookingId &&
              <p>{selectedAppointment.doctorName} · {formatAppointmentTime(selectedAppointment.appointmentAt)}</p>}
            <div className="clinical-field-grid">
              <label>Plan name<input name="planName" className="form-control" required minLength={2} maxLength={120} /></label>
              <label>Plan reference<input name="reference" className="form-control" required minLength={2} maxLength={80} /></label>
            </div>
            <label>Note for the reviewer<textarea name="requestNote" className="form-control" rows={3} maxLength={500} /></label>
            <div className="clinical-actions">
              <button className="vh-button vh-button--primary" disabled={busy}>Submit request</button>
              <button type="button" className="vh-button vh-button--outline" disabled={busy} onClick={() => {
                setParams({}, { replace: true });
                setSelectedAppointment(null);
              }}>Cancel</button>
            </div>
          </form>
        )}
        <div className="report-toolbar">
          <label className="report-filter">Status<select className="form-select" value={status} onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <button type="button" className="vh-button vh-button--outline" disabled={loading} onClick={refresh}>Refresh</button>
        </div>
        <ReportFeedback loading={loading} error={error} />
        {data && <div className="clinical-document-list">
          {!data.records.length && <p className="report-panel">No requests match this status.</p>}
          {data.records.map((record) => <InsuranceCard key={record.id + ':' + record.version} record={record} admin={admin}
            busy={busy} onReview={(item, decision) => send(path + '/' + item.id, 'PATCH',
              { ...decision, version: item.version }, 'VHP decision recorded.')} />)}
          <ReportPagination pagination={data.pagination} onChange={setPage} />
        </div>}
      </div>
    </main>
  );
}
