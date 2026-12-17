import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';

import { createHealthCase } from '../../api/healthApi.js';
import HealthFeedback from './HealthFeedback.jsx';

const emptyForm = {
  title: '',
  description: '',
  concernType: 'symptoms',
  symptomsStartedOn: '',
};

export default function CreateHealthCaseForm({ onCreated }) {
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasUnconfirmedRequest, setHasUnconfirmedRequest] = useState(false);

  const submittingRef = useRef(false);
  const pendingRequestRef = useRef(null);

  function updateField(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));

    setSuccess('');
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (submittingRef.current) return;

    setError(null);
    setSuccess('');

    const title = form.title.trim();
    const description = form.description.trim();

    if (!pendingRequestRef.current) {
      if (title.length < 3 || description.length < 10) {
        setError({
          message:
            'Enter a title of at least 3 characters and a description ' +
            'of at least 10 characters.',
        });
        return;
      }

      // Keep this payload unchanged if the response is interrupted.
      pendingRequestRef.current = {
        creationKey: crypto.randomUUID(),
        title,
        description,
        concernType: form.concernType,
        symptomsStartedOn: form.symptomsStartedOn,
      };
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const data = await createHealthCase(pendingRequestRef.current);

      pendingRequestRef.current = null;
      setHasUnconfirmedRequest(false);
      setForm(emptyForm);
      setSuccess('Your health case has been saved.');
      onCreated(data.healthCase);
    } catch (requestError) {
      setError(requestError);

      // Validation or access failures did not create a case.
      const canEdit = [400, 401, 403, 422, 429]
        .includes(requestError.status);

      if (canEdit) {
        pendingRequestRef.current = null;
        setHasUnconfirmedRequest(false);
      } else {
        setHasUnconfirmedRequest(true);
      }
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section className="health-card" aria-labelledby="create-health-case-title">
      <div className="health-card__heading">
        <div>
          <p className="health-eyebrow">Start a care record</p>
          <h2 id="create-health-case-title">New health case</h2>
        </div>
      </div>

      <p className="health-muted">
        Record a concern, checkup or follow-up. A case can be
        created before a diagnosis is known.
      </p>

      <HealthFeedback error={error} success={success} />

      {hasUnconfirmedRequest && (
        <div className="health-notice mb-4" role="status">
          The previous request could not be confirmed. Your entries
          are temporarily locked. Retry below using the same request
          to avoid creating a duplicate case.
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <fieldset disabled={isSubmitting || hasUnconfirmedRequest}>
          <legend className="visually-hidden">New case details</legend>

          <div className="mb-3">
            <label htmlFor="health-case-title" className="form-label">
              Case title
            </label>
            <input
              id="health-case-title"
              name="title"
              className="form-control"
              minLength={3}
              maxLength={120}
              required
              value={form.title}
              onChange={updateField}
              placeholder="A short description of your concern"
            />
          </div>

          <div className="health-form-grid">
            <div>
              <label htmlFor="health-case-type" className="form-label">
                Reason for care
              </label>
              <select
                id="health-case-type"
                name="concernType"
                className="form-select"
                value={form.concernType}
                onChange={updateField}
              >
                <option value="symptoms">Symptoms or concern</option>
                <option value="checkup">Routine checkup</option>
                <option value="follow-up">Follow-up</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="health-case-started" className="form-label">
                Symptoms started on
              </label>
              <input
                id="health-case-started"
                name="symptomsStartedOn"
                type="date"
                min="1900-01-01"
                className="form-control"
                value={form.symptomsStartedOn}
                onChange={updateField}
              />
              <p className="form-text">Optional, if applicable.</p>
            </div>
          </div>

          <div className="mt-3">
            <label htmlFor="health-case-description" className="form-label">
              Describe your concern
            </label>
            <textarea
              id="health-case-description"
              name="description"
              className="form-control"
              rows={5}
              minLength={10}
              maxLength={3000}
              required
              value={form.description}
              onChange={updateField}
              placeholder="Describe what you have noticed and what you would like help with."
            />
          </div>
        </fieldset>

        <div className="health-actions">
          <button
            type="submit"
            className="vh-button vh-button--primary"
            disabled={isSubmitting}
          >
            <Plus size={18} aria-hidden="true" />
            {isSubmitting
              ? 'Saving case…'
              : hasUnconfirmedRequest
                ? 'Retry the same request'
                : 'Create health case'}
          </button>
        </div>
      </form>
    </section>
  );
}