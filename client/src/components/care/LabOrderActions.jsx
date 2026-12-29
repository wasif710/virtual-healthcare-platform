import DateTimeFields from '../forms/DateTimeFields.jsx';
import { todayWithoutTime } from '../../utils/localDate.js';
import { useState } from 'react';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';

const collectionLabels = {
  unbooked: 'Choose a collection time', requested: 'Awaiting doctor confirmation', confirmed: 'Collection time confirmed',
  declined: 'Time declined', cancelled: 'Collection cancelled',
};
const maxReportBytes = 5 * 1024 * 1024;

export default function LabOrderActions({ record, doctor, busy, onCollection, onUpload }) {
  const { status, collectionAt, collectionStatus, hasReport, id } = record;
  const [collectionTime, setCollectionTime] = useState(todayWithoutTime);
  const [attachmentError, setAttachmentError] = useState('');
  const canRequest = !doctor && status !== 'released' && ['unbooked', 'requested', 'declined', 'cancelled'].includes(collectionStatus);
  const canCancel = !doctor && status !== 'released' && ['requested', 'confirmed'].includes(collectionStatus);
  const canReview = doctor && status !== 'released' && collectionStatus === 'requested';

  function requestTime(event) {
    event.preventDefault();
    onCollection({ action: 'request', at: new Date(`${collectionTime}+05:00`).toISOString() });
  }

  function upload(event) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get('report');
    if (!file?.size || file.size > maxReportBytes || !/\.pdf$/i.test(file.name)) {
      setAttachmentError('Choose a PDF file up to 5 MB.');
      return;
    }
    setAttachmentError('');
    onUpload(file.slice(0, file.size, 'application/pdf'));
  }

  return (
    <>
      {(status !== 'released' || collectionAt) && <section aria-label="Lab sample collection" className="clinical-form">
        <h3 className="h6 mb-0">Sample collection</h3>
        <p className="mb-0">{collectionLabels[collectionStatus]}{collectionAt && ` · ${formatAppointmentTime(collectionAt)} (Pakistan time)`}</p>
        {canRequest && <form className="clinical-form" onSubmit={requestTime}>
          <DateTimeFields label="Preferred collection" value={collectionTime} onChange={setCollectionTime} />
          <p>Collection times are in Pakistan time.</p>
          <div><button className="vh-button vh-button--outline" disabled={busy}>Request collection time</button></div>
        </form>}
        {canCancel && <div><button type="button" className="vh-button vh-button--outline" disabled={busy}
          onClick={() => onCollection({ action: 'cancel' })}>Cancel collection time</button></div>}
        {canReview && <div className="clinical-actions">
          <button type="button" className="vh-button vh-button--primary" disabled={busy} onClick={() => onCollection({ action: 'confirm' })}>Confirm collection time</button>
          <button type="button" className="vh-button vh-button--outline" disabled={busy} onClick={() => onCollection({ action: 'decline' })}>Decline time</button>
        </div>}
      </section>}
      {hasReport && <a className="vh-button vh-button--outline" href={`/api/lab-orders/${id}/report?perspective=${doctor ? 'doctor' : 'patient'}`}>
        Download {status === 'released' ? 'lab report (PDF)' : 'draft report (PDF)'}
      </a>}
      {doctor && status === 'result-draft' && <form className="clinical-form" onSubmit={upload}>
        <label>Report PDF (up to 5 MB)<input name="report" className="form-control" type="file" accept="application/pdf,.pdf" required /></label>
        {attachmentError && <p role="alert" className="text-danger mb-0">{attachmentError}</p>}
        <div><button className="vh-button vh-button--outline" disabled={busy}>{hasReport ? 'Replace draft PDF' : 'Attach report PDF'}</button></div>
      </form>}
    </>
  );
}
