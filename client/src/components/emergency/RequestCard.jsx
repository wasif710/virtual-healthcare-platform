import { useRef, useState } from 'react';
import { Ambulance, MapPin } from 'lucide-react';
import { apiRequest } from '../../api/apiClient.js';
import { useReport } from '../../hooks/useReport.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';
import { statusLabels } from './requestStatus.js';

const practiceAreas = {
  Abbottabad: ['Mandian', 'Jinnahabad'],
  Mansehra: ['City centre', 'Main Bazaar'],
  Islamabad: ['F-11', 'G-10'],
  Rawalpindi: ['Saddar', 'Satellite Town'],
};

function displayContact(phone) {
  return phone.replace(/^\+92(\d{3})(\d{3})(\d{4})$/, '+92 $1 $2 $3');
}

function UnitInput({ fieldId, value, onChange }) {
  const { data, loading, error } = useReport('/admin/emergency-units');
  const choices = data?.units ?? [];
  const available = choices.filter((unit) => unit.available);
  const busy = choices.filter((unit) => !unit.available);
  return <div className="mb-3">
    <label htmlFor={fieldId} className="form-label">Ambulance unit reference</label>
    <input id={fieldId} className="form-control" list={`${fieldId}-available`} aria-describedby={`${fieldId}-status`}
      required maxLength={40} placeholder="Unit reference" value={value} onChange={(event) => onChange(event.target.value)} />
    <datalist id={`${fieldId}-available`}>
      {available.map(({ reference }) => <option key={reference} value={reference} />)}
    </datalist>
    <p id={`${fieldId}-status`} className="form-text" role="status">
      {loading ? 'Checking units…' : error ? 'Unit availability could not be loaded. You can enter a known unit reference.' :
        `${available.length ? `Available: ${available.map((unit) => unit.reference).join(', ')}.` : 'All listed units are busy.'}${busy.length ? ` In use: ${busy.map((unit) => unit.reference).join(', ')}.` : ''}`}
    </p>
  </div>;
}

export default function RequestCard({ initial, scope, onChanged }) {
  const [record, setRecord] = useState(initial);
  const [action, setAction] = useState('');
  const [unitReference, setUnitReference] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [unitRevision, setUnitRevision] = useState(0);

  const lock = useRef(false);
  const isAdmin = scope === 'admin';

  let actions = [];

  if (isAdmin) {
    if (record.status === 'requested') {
      actions = [
        ['dispatch', 'Record dispatch'],
        ['reject', 'Reject request'],
        ['cancel', 'Cancel request'],
      ];
    } else if (record.status === 'dispatched') {
      actions = [
        ['arrive', 'Record arrival'],
        ['cancel', 'Cancel dispatch'],
      ];
    } else if (record.status === 'arrived') {
      actions = [
        ['complete', 'Complete request'],
        ['cancel', 'Cancel request'],
      ];
    }
  } else if (record.status === 'requested') {
    actions = [['cancel', 'Cancel request']];
  }

  async function submit(event) {
    event.preventDefault();
    if (lock.current || blocked) return;

    if (note.trim().length < 10) {
      setError('Enter an action note of at least 10 characters.');
      return;
    }

    const unit = unitReference.trim().toUpperCase();

    if (
      action === 'dispatch' &&
      !/^[A-Z0-9][A-Z0-9-]{1,39}$/.test(unit)
    ) {
      setError('Use 2–40 letters, digits or hyphens, starting with a letter or digit.');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');

    try {
      const data = await apiRequest(
        `/emergencies/${record.id}/action`,
        {
          method: 'POST',
          body: {
            version: record.version,
            action,
            note: note.trim(),
            ...(action === 'dispatch' ? { unitReference: unit } : {}),
          },
        },
      );

      setRecord(data.record);
      onChanged?.();
      setAction('');
      setNote('');
      setNotice('Request status updated.');
    } catch (requestError) {
      setError(requestError.message);

      if (requestError.code === 'SIMULATION_UNIT_BUSY') {
        setUnitReference('');
        setUnitRevision((value) => value + 1);
        return;
      }

      if (
        !requestError.status ||
        requestError.status === 409 ||
        requestError.status >= 500
      ) {
        setBlocked(true);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const practiceRequest = record.description.startsWith('VHP synthetic dispatch practice batch 01 | ');
  const locationOptions = practiceAreas[record.city] ?? ['City centre'];
  const exampleIndex = parseInt(record.id.slice(-4), 16);
  const pickup = practiceRequest
    ? `${locationOptions[exampleIndex % locationOptions.length]}, ${record.city}, Pakistan`
    : record.address;
  const contact = practiceRequest ? `+92 000 000 ${String(exampleIndex % 10000).padStart(4, '0')}` : displayContact(record.contactPhone);
  const mapQuery = practiceRequest ? pickup : `${pickup}, ${record.city}`;
  const mapUrl = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(mapQuery);

  return (
    <article className="consult-card emergency-record">
      <span className={`consult-badge emergency-status emergency-status--${record.status}`}>
        <Ambulance size={16} aria-hidden="true" />{statusLabels[record.status]}
      </span>

      <h3 className="h5 mt-3">{record.patientName}</h3>
      <p className="small text-secondary">
        Updated {formatAppointmentTime(record.updatedAt || record.createdAt)}
      </p>

      <p><strong>City:</strong> {record.city}</p>
      <p><strong>{practiceRequest ? 'Test contact' : 'Contact'}:</strong> {contact}</p>
      <p className="consult-prose">{pickup}</p>
      {!practiceRequest && <p className="consult-prose">{record.description}</p>}

      {record.unitReference && (
        <p><strong>Ambulance unit:</strong> {record.unitReference}</p>
      )}

      <a href={mapUrl} target="_blank" rel="noreferrer">
        <MapPin size={16} aria-hidden="true" /> Open address in Google Maps
      </a>

      <section className="mt-3" aria-label="Request progress">
        <h4 className="h6">Request progress</h4>
        <ol className="mt-3 emergency-timeline">
          {record.events.map((event, index) => (
            <li key={`${event.at}-${index}`} className="mb-3">
              <strong>{statusLabels[event.status] || event.status}</strong>
              <div className="small text-secondary">
                {formatAppointmentTime(event.at)}
              </div>
              {!(practiceRequest && event.note === 'Synthetic simulation request submitted for committee practice.') &&
                <p className="consult-prose mb-0">{event.note}</p>}
            </li>
          ))}
        </ol>
      </section>

      {error && <p className="alert alert-danger" role="alert">{error}</p>}

      {notice && (
        <p className="text-success mt-3" role="status">{notice}</p>
      )}

      {blocked && (
        <p className="alert alert-warning">
          Refresh the list before another action. The request or unit
          availability may have changed.
        </p>
      )}

      {!action && (
        <div className="consult-actions">
          {actions.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="btn btn-outline-secondary"
              disabled={busy || blocked}
              onClick={() => setAction(value)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {action && (
        <form onSubmit={submit} className="consult-subsection">
          <fieldset disabled={busy || blocked}>
            <h4 className="h6 text-capitalize">{action} request</h4>

            {action === 'dispatch' && <UnitInput key={unitRevision} fieldId={`unit-${record.id}`} value={unitReference} onChange={setUnitReference} />}

            <label htmlFor={`action-${record.id}`} className="form-label">
              Action note — visible to the patient
            </label>
            <textarea
              id={`action-${record.id}`}
              className="form-control"
              required
              rows={3}
              minLength={10}
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />

            <div className="consult-actions">
              <button type="submit" className="vh-button vh-button--primary">
                {busy ? 'Saving…' : `Confirm ${action}`}
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => setAction('')}
              >
                Back
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </article>
  );
}
