import '../../styles/patient-workspace.css';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { apiRequest } from '../../api/apiClient.js';
import { ReportFeedback, ReportPagination } from '../../components/reports/ReportControls.jsx';
import LabOrderActions from '../../components/care/LabOrderActions.jsx';
import { useReport } from '../../hooks/useReport.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import { pharmacyStatus } from '../../utils/pharmacyStatus.js';
import '../../styles/reports.css';
import '../../styles/clinical-documents.css';

const medicationFields = [['name', 'Medication'], ['dose', 'Dose'], ['frequency', 'Frequency'],
  ['duration', 'Duration'], ['instructions', 'Additional instructions']];

function DraftForm({ kind, initial, onSave, busy, onCancel }) {
  const isLab = kind === 'lab';
  const [medications, setMedications] = useState(() => initial?.medications?.map((item) => ({ ...item, key: crypto.randomUUID() }))
    ?? [{ key: crypto.randomUUID() }]);
  const [notes, setNotes] = useState(initial?.notes || '');

  function submit(event) {
    event.preventDefault();
    if (isLab) {
      const values = new FormData(event.currentTarget);
      onSave({ testName: values.get('testName'), instructions: values.get('instructions') });
    } else {
      onSave({ medications: medications.map(({ key: _key, ...item }) => item), notes });
    }
  }

  return (
    <form className="report-panel clinical-form" onSubmit={submit}>
      <h2>{isLab ? 'Order a laboratory test' : initial ? 'Edit prescription draft' : 'Draft a prescription'}</h2>
      {isLab ? (
        <>
          <label>Test name<input className="form-control" name="testName" minLength={2} maxLength={140} required /></label>
          <label>Instructions to patient<textarea className="form-control" name="instructions" maxLength={1000} rows={3} /></label>
        </>
      ) : (
        <>
          {medications.map((item, index) => (
            <fieldset className="clinical-medication" key={item.key}>
              <legend>Medication {index + 1}</legend>
              <div className="clinical-field-grid">
                {medicationFields.map(([field, label]) => (
                  <label key={field}>{label}
                    <input className="form-control" value={item[field] || ''} required={field !== 'instructions'}
                      maxLength={field === 'instructions' ? 500 : 120}
                      onChange={(event) => setMedications((current) => current.map((row) =>
                        row.key === item.key ? { ...row, [field]: event.target.value } : row))} />
                  </label>
                ))}
              </div>
              {medications.length > 1 && (
                <button type="button" className="vh-button vh-button--outline"
                  onClick={() => setMedications((current) => current.filter((row) => row.key !== item.key))}>
                  Remove medication {index + 1}
                </button>
              )}
            </fieldset>
          ))}
          <button type="button" className="vh-button vh-button--outline" disabled={medications.length >= 12}
            onClick={() => setMedications((current) => [...current, { key: crypto.randomUUID() }])}>Add medication</button>
          <label>Patient instructions<textarea className="form-control" value={notes} maxLength={2000} rows={3}
            onChange={(event) => setNotes(event.target.value)} /></label>
        </>
      )}
      <div className="clinical-actions">
        <button className="vh-button vh-button--primary" disabled={busy}>{isLab ? 'Place order' : 'Save draft'}</button>
        <button className="vh-button vh-button--outline" type="button" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

const labels = {
  draft: 'Draft', issued: 'Issued', revoked: 'Revoked',
  ordered: 'Awaiting results', 'result-draft': 'Result draft', released: 'Released',
};

function DocumentCard({ record, doctor, isLab, busy, onChange, onEdit, onPharmacyChange, labActions }) {
  const [result, setResult] = useState(record.result || '');
  const [reason, setReason] = useState('');
  const [revoking, setRevoking] = useState(false);
  return (
    <details className="report-panel clinical-card" open={labActions?.open} onToggle={labActions?.onToggle}>
      <summary>
        <span><strong>{isLab ? record.testName : doctor ? record.patientName : record.doctorName}</strong>
          <small>{isLab ? `${doctor ? record.patientName : record.doctorName} · ` : ''}{formatAppointmentTime(record.createdAt)}</small></span>
        <span className="clinical-status">{labels[record.status]}</span>
      </summary>
      <div className="clinical-card__body">
        {isLab ? (
          <>
            <ol className="patient-progress" aria-label="Lab order progress">
              <li>Test ordered</li>
              {['requested', 'confirmed', 'declined', 'cancelled'].includes(record.collectionStatus) && <li>Collection {record.collectionStatus}{record.collectionAt && ` · ${formatAppointmentTime(record.collectionAt)}`}</li>}
              <li>{record.status === 'released' ? 'Result released' : 'Result pending'}{record.releasedAt && ` · ${formatAppointmentTime(record.releasedAt)}`}</li>
            </ol>
            {record.instructions && <p className="clinical-text">{record.instructions}</p>}
            <LabOrderActions record={record} doctor={doctor} busy={busy} onCollection={labActions.onCollection} onUpload={labActions.onUpload} />
            {record.result && <div className="clinical-result">
              <h3>{record.status === 'released' ? 'Released result' : 'Saved draft'}</h3>
              <p className="clinical-text">{record.result}</p>
            </div>}
            {doctor && record.status !== 'released' && (
              <form className="clinical-form" onSubmit={(event) => {
                event.preventDefault();
                onChange(record, { action: 'record', result });
              }}>
                <label>Lab result<textarea className="form-control" value={result} required rows={4} maxLength={4000}
                  onChange={(event) => setResult(event.target.value)} /></label>
                <div className="clinical-actions">
                  <button className="vh-button vh-button--outline" disabled={busy}>Save result draft</button>
                  {record.status === 'result-draft' && (
                    <button type="button" className="vh-button vh-button--primary" disabled={busy || result.trim() !== record.result}
                      onClick={() => onChange(record, { action: 'release' })}>Release to patient</button>
                  )}
                </div>
              </form>
            )}
          </>
        ) : (
          <>
            {record.status === 'revoked' && <p className="alert alert-warning">Revoked prescription. {record.revocationReason}</p>}
            {(record.status !== 'revoked' || doctor) && (
              <>
                <ul className="clinical-medications">
                  {record.medications.map((item, index) => <li key={index}>
                    <strong>{item.name}</strong>
                    <span>{item.dose} · {item.frequency} · {item.duration}</span>
                    {item.instructions && <p className="clinical-text">{item.instructions}</p>}
                  </li>)}
                </ul>
                {record.notes && <p className="clinical-text">{record.notes}</p>}
              </>
            )}
            {(record.pharmacy || (!doctor && record.status === 'issued')) && (
              <section className="clinical-form" aria-label="Pharmacy Requests">
                <h3 className="h6">Pharmacy Requests</h3>
                {record.pharmacy ? <p className="mb-1">Status: {pharmacyStatus[record.pharmacy.status]}<br />
                  <span className="small text-secondary text-break">Reference {record.id} · Updated {formatAppointmentTime(record.pharmacy.updatedAt)}</span></p>
                  : <p className="small mb-1">Track fulfillment status here. No medication is dispensed.</p>}
                {record.pharmacy?.history?.length > 0 && <ol className="patient-progress" aria-label="Pharmacy request progress">
                  {record.pharmacy.history.map((entry, index) => <li key={index}>
                    <strong>{entry.action === 'prescription-revoked' ? 'Cancelled because the prescription was revoked' : pharmacyStatus[entry.action]}</strong><time dateTime={entry.at}>{formatAppointmentTime(entry.at)}</time>{entry.reason && <p>{entry.reason}</p>}
                  </li>)}
                </ol>}
                {!doctor && record.status === 'issued' && (
                  !record.pharmacy ? <button type="button" className="vh-button vh-button--outline" disabled={busy}
                    onClick={() => onPharmacyChange(record, false)}>Request fulfillment</button>
                    : ['requested', 'preparing'].includes(record.pharmacy.status) && <button type="button" className="vh-button vh-button--outline" disabled={busy}
                      onClick={() => onPharmacyChange(record, true)}>Cancel pharmacy request</button>
                )}
              </section>
            )}
            {doctor && record.status === 'draft' && <div className="clinical-actions">
              <button type="button" className="vh-button vh-button--outline" disabled={busy} onClick={() => onEdit(record)}>Edit draft</button>
              <button type="button" className="vh-button vh-button--primary" disabled={busy}
                onClick={() => onChange(record, { action: 'issue' })}>Issue to patient</button>
            </div>}
            {doctor && record.status === 'issued' && (!revoking ? (
              <button type="button" className="vh-button vh-button--outline" onClick={() => setRevoking(true)}>Revoke</button>
            ) : (
              <form className="clinical-form" onSubmit={(event) => {
                event.preventDefault();
                onChange(record, { action: 'revoke', reason });
              }}>
                <label>Reason for revocation<input className="form-control" value={reason} minLength={10} maxLength={500}
                  required onChange={(event) => setReason(event.target.value)} /></label>
                <button className="vh-button vh-button--outline" disabled={busy}>Confirm revocation</button>
              </form>
            ))}
          </>
        )}
      </div>
    </details>
  );
}

export default function ClinicalDocumentsPage({ perspective = 'patient', kind = 'prescription' }) {
  const doctor = perspective === 'doctor';
  const isLab = kind === 'lab';
  const title = isLab ? 'Laboratory' : 'Prescriptions';
  const path = isLab ? '/lab-orders' : '/prescriptions';
  const [params, setParams] = useSearchParams();
  const slotId = params.get('slotId');
  const bookingId = params.get('bookingId');
  const newDraft = doctor && slotId && bookingId;
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [creationKey, setCreationKey] = useState(() => crypto.randomUUID());
  const [feedback, setFeedback] = useState(null);
  const [openLabOrders, setOpenLabOrders] = useState({});
  const [busy, setBusy] = useState(false);
  const recordId = !doctor && /^[a-f0-9]{24}$/i.test(params.get('record') ?? '') ? params.get('record') : null;
  const { data, error, loading, refresh } = useReport(recordId ? `${path}/${recordId}` : `${path}?perspective=${perspective}&page=${page}`);
  const records = recordId ? (data?.record ? [data.record] : []) : data?.records ?? [];
  useEffect(() => { document.title = title + ' | Virtual Healthcare'; }, [title]);

  function closeForm() {
    setEditing(null);
    setParams({}, { replace: true });
    setCreationKey(crypto.randomUUID());
  }

  async function mutate(url, method, body, message, onSuccess) {
    setBusy(true);
    setFeedback(null);
    try {
      await apiRequest(url, { method, body });
      onSuccess?.();
      setFeedback({ message });
      refresh();
    } catch (error) {
      setFeedback({ error: error.message });
    } finally {
      setBusy(false);
    }
  }

  function save(details) {
    if (editing) {
      return mutate(path + '/' + editing.id, 'PATCH', { ...details, version: editing.version, action: 'save' }, 'Draft saved.', closeForm);
    }
    return mutate(path, 'POST', { ...details, creationKey, slotId, bookingId }, isLab ? 'Lab order placed.' : 'Prescription draft saved.',
      () => { closeForm(); setPage(1); });
  }

  return (
    <main id="main-content" className={`account-page${doctor ? ' doctor-workspace' : ' patient-workspace patient-clinical-records'}`} tabIndex={-1} aria-labelledby="clinical-documents-title">
      <div className="vh-container">
        <header className="account-page__header">
          <div><h1 id="clinical-documents-title">{title}</h1><p className="account-page__description">
            {doctor ? 'Start a new record from a completed consultation.' : isLab ? 'Book a collection time and view released results.' : 'Review prescriptions issued by your treating doctors.'}
          </p></div>
          {doctor && <Link to="/doctor/consultations" className="vh-button vh-button--outline">Patient consultations</Link>}
        </header>
        {feedback && <p className={feedback.error ? 'alert alert-danger' : 'alert alert-success'} role={feedback.error ? 'alert' : 'status'}>
          {feedback.error || feedback.message}</p>}
        {(newDraft || editing) && <DraftForm key={editing?.id || bookingId} kind={kind} initial={editing}
          onSave={save} busy={busy} onCancel={closeForm} />}
        {recordId && <Link className="btn btn-outline-secondary mb-3" to={isLab ? '/laboratory' : '/prescriptions'}>Back to all records</Link>}
        <ReportFeedback loading={loading} error={error} />
        {data && <div className="clinical-document-list">
          {records.length === 0 && <p className="report-panel">No records yet.</p>}
          {records.map((record) => <DocumentCard key={record.id + ':' + record.version} record={record}
            doctor={doctor} isLab={isLab} busy={busy}
            labActions={isLab ? {
              open: openLabOrders[record.id] ?? record.id === recordId,
              onToggle: (event) => {
                const open = event.currentTarget.open;
                setOpenLabOrders((previous) => (previous[record.id] ?? record.id === recordId) === open ? previous : { ...previous, [record.id]: open });
              },
              onCollection: (action) => mutate(`${path}/${record.id}/collection`, 'PATCH', { ...action, version: record.version }, 'Collection status updated.'),
              onUpload: (pdf) => mutate(`${path}/${record.id}/report?version=${record.version}`, 'PUT', pdf, 'Report PDF attached to the draft.'),
            } : undefined}
            onPharmacyChange={(item, cancel) => mutate(`${path}/${item.id}/pharmacy`, cancel ? 'PATCH' : 'POST',
              cancel ? { version: item.pharmacy.version } : {}, cancel ? 'Pharmacy request cancelled.' : 'Pharmacy request submitted.')}
            onEdit={(item) => {
              setEditing(item);
              requestAnimationFrame(() => document.querySelector('.clinical-form input')?.focus());
            }}
            onChange={(item, action) => mutate(path + '/' + item.id, 'PATCH', { ...action, version: item.version }, 'Record updated.')} />)}
          {data.pagination && <ReportPagination pagination={data.pagination} onChange={setPage} />}
        </div>}
      </div>
    </main>
  );
}
