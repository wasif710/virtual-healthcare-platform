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
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const report = useReport(`${path}?page=${page}`);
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
        <AdminHeader id="pharmacy-title" title="Pharmacy Requests" description="Manage the VHP simulation queue by request reference. No medication is dispensed through this workspace." />
        <ReportFeedback loading={report.loading} error={feedback?.error || report.error} />
        {feedback?.notice && <p role="status" className="alert alert-success">{feedback.notice}</p>}
        {report.data?.records.length === 0 && <p className="report-panel">No pharmacy requests on this page.</p>}
        {report.data?.records.map((record) => {
          const active = ['requested', 'preparing'].includes(record.status);
          return <article key={record.prescriptionId} className="report-panel mb-3">
            <h2 className="h5">{pharmacyStatus[record.status]}</h2>
            <p className="small text-break">Reference {record.prescriptionId} · {formatAppointmentTime(record.requestedAt)}</p>
            {active && <div className="clinical-actions">
              {record.status === 'requested' ? (
                <button type="button" className="vh-button vh-button--primary" disabled={busy} onClick={() => change(record, 'preparing')}>Mark preparing</button>
              ) : (
                <button type="button" className="vh-button vh-button--primary" disabled={busy} onClick={() => change(record, 'fulfilled')}>Complete simulated fulfillment</button>
              )}
              <form className="d-flex align-items-end gap-2 flex-wrap" onSubmit={(event) => {
                event.preventDefault();
                change(record, 'rejected', String(new FormData(event.currentTarget).get('reason')).trim());
              }}>
                <label>Rejection reason <input className="form-control" name="reason" required minLength={3} maxLength={300} /></label>
                <button className="vh-button vh-button--outline" disabled={busy}>Reject request</button>
              </form>
            </div>}
          </article>;
        })}
        {report.data && <ReportPagination pagination={{ page, totalPages: page + Number(report.data.hasNext) }} onChange={setPage} />}
      </div>
    </main>
  );
}
