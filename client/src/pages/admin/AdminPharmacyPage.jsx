import { useEffect, useState } from 'react';
import AdminHeader from '../../components/admin/AdminHeader.jsx';
import { ReportFeedback, ReportPagination } from '../../components/reports/ReportControls.jsx';
import { useReport } from '../../hooks/useReport.js';
import { apiRequest } from '../../api/apiClient.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import { pharmacyStatus } from '../../utils/pharmacyStatus.js';
import '../../styles/reports.css';
import '../../styles/clinical-documents.css';

const path = '/admin/pharmacy-requests';

export default function AdminPharmacyPage() {
  const [reference, setReference] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const report = useReport(`${path}?${new URLSearchParams({ page, reference })}`);
  useEffect(() => { document.title = 'Pharmacy Requests | Virtual Healthcare'; }, []);

  async function change(record, status, reason) {
    setBusy(true);
    setFeedback(null);
    try {
      await apiRequest(`${path}/${record.prescriptionId}`, { method: 'PATCH', body: { status, version: record.version, ...(reason && { reason }) } });
      setFeedback({ notice: 'Pharmacy request updated.' });
    } catch (error) {
      setFeedback({ error: error.message });
    } finally {
      setBusy(false);
      report.refresh();
    }
  }

  return (
    <main id="main-content" className="account-page admin-workspace" tabIndex={-1} aria-labelledby="pharmacy-title">
      <div className="vh-container">
        <AdminHeader id="pharmacy-title" title="Pharmacy Requests" description="Manage pharmacy requests by reference. No medication is dispensed through this workspace." />
        <div className="admin-toolbar"><label>Prescription reference<input className="form-control" type="search" maxLength={24}
          value={reference} onChange={(event) => { setReference(event.target.value.replace(/[^a-f0-9]/gi, '')); setPage(1); }} /></label></div>
        <ReportFeedback loading={report.loading} error={feedback?.error || report.error} />
        {feedback?.notice && <p role="status" className="alert alert-success">{feedback.notice}</p>}
        {report.data?.records.length === 0 && <p className="report-panel">No pharmacy requests on this page.</p>}
        {report.data?.records.map((record) => {
          const active = ['requested', 'preparing'].includes(record.status);
          return <details key={record.prescriptionId} className="admin-card mb-2">
            <summary className="text-break"><strong>{record.prescriptionId}</strong> · {pharmacyStatus[record.status]} · {formatAppointmentTime(record.requestedAt)}</summary>
            {['requested', 'preparing', 'fulfilled'].includes(record.status) && <ol className="d-flex flex-wrap gap-4 mt-3" aria-label="Request progress">
              {['requested', 'preparing', 'fulfilled'].map((status) => <li key={status} aria-current={record.status === status ? 'step' : undefined}
                className={record.status === status ? 'fw-bold text-success' : 'text-secondary'}>{pharmacyStatus[status]}</li>)}
            </ol>}
            {active && <div className="clinical-actions">
              {record.status === 'requested' ? (
                <button type="button" className="vh-button vh-button--primary" disabled={busy} onClick={() => change(record, 'preparing')}>Mark preparing</button>
              ) : (
                <button type="button" className="vh-button vh-button--primary" disabled={busy} onClick={() => change(record, 'fulfilled')}>Mark fulfilled</button>
              )}
              <form className="d-flex align-items-end gap-2 flex-wrap" onSubmit={(event) => {
                event.preventDefault();
                change(record, 'rejected', String(new FormData(event.currentTarget).get('reason')).trim());
              }}>
                <label>Rejection reason <input className="form-control" name="reason" required minLength={3} maxLength={300} /></label>
                <button className="vh-button vh-button--outline" disabled={busy}>Reject request</button>
              </form>
            </div>}
          </details>;
        })}
        {report.data && <ReportPagination pagination={{ page, totalPages: page + Number(report.data.hasNext) }} onChange={setPage} />}
      </div>
    </main>
  );
}
