import { useRef, useState } from 'react';
import { Save } from 'lucide-react';

import { saveHealthProfile } from '../../api/healthApi.js';
import HealthFeedback from './HealthFeedback.jsx';

const bloodGroups = [
  'unknown',
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
  'O+',
  'O-',
];

function createForm(profile) {
  return {
    version: profile?.version || 0,
    dateOfBirth: profile?.dateOfBirth || '',
    bloodGroup: profile?.bloodGroup || 'unknown',
    allergyStatus: profile?.allergyStatus || 'unknown',
    allergies: (profile?.allergies || []).join('\n'),
    currentMedications: (profile?.currentMedications || []).join('\n'),
    existingConditions: (profile?.existingConditions || []).join('\n'),
    emergencyName: profile?.emergencyContact?.name || '',
    emergencyRelationship:
      profile?.emergencyContact?.relationship || '',
    emergencyPhone: profile?.emergencyContact?.phone || '',
  };
}

function readList(value) {
  return value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean);
}

function validateList(items, label) {
  if (items.length > 30) {
    return `${label}: enter no more than 30 items.`;
  }

  if (items.some((item) => item.length < 2 || item.length > 200)) {
    return `${label}: each item must contain 2–200 characters.`;
  }

  const uniqueItems = new Set(
    items.map((item) => item.toLowerCase()),
  );

  if (uniqueItems.size !== items.length) {
    return `${label}: remove duplicate items.`;
  }

  return '';
}

export default function HealthProfileForm({
  profile,
  onSaved,
  onReload,
}) {
  const [form, setForm] = useState(() => createForm(profile));
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const submittingRef = useRef(false);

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

    const allergies = readList(form.allergies);
    const currentMedications = readList(form.currentMedications);
    const existingConditions = readList(form.existingConditions);

    const listError =
      validateList(allergies, 'Allergies') ||
      validateList(currentMedications, 'Current medicines') ||
      validateList(existingConditions, 'Existing conditions');

    if (listError) {
      setError({ message: listError });
      return;
    }

    if (form.allergyStatus === 'reported' && allergies.length === 0) {
      setError({
        message: 'Please enter at least one allergy.',
      });
      return;
    }

    if (form.allergyStatus !== 'reported' && allergies.length > 0) {
      setError({
        message:
          'Select "I have allergies" or clear the allergy list.',
      });
      return;
    }

    const emergencyContact = {
      name: form.emergencyName.trim(),
      relationship: form.emergencyRelationship.trim(),
      phone: form.emergencyPhone.trim(),
    };

    const hasEmergencyContact = Object.values(emergencyContact)
      .some(Boolean);

    if (
      hasEmergencyContact &&
      (
        emergencyContact.name.length < 2 ||
        emergencyContact.relationship.length < 2 ||
        !/^\+?[0-9]{10,15}$/.test(emergencyContact.phone)
      )
    ) {
      setError({
        message:
          'Complete the emergency contact name, relationship and ' +
          'phone number. Use 10–15 digits, optionally starting with +.',
      });
      return;
    }

    const payload = {
      version: form.version,
      dateOfBirth: form.dateOfBirth,
      bloodGroup: form.bloodGroup,
      allergyStatus: form.allergyStatus,
      allergies,
      currentMedications,
      existingConditions,
      emergencyContact,
    };

    submittingRef.current = true;
    setIsSaving(true);

    try {
      const data = await saveHealthProfile(payload);

      setForm(createForm(data.profile));
      setSuccess('Your health profile has been saved.');
      onSaved(data.profile);
    } catch (requestError) {
      // Preserve the user's input when saving fails.
      setError(requestError);
    } finally {
      submittingRef.current = false;
      setIsSaving(false);
    }
  }

  function handleReload() {
    const confirmed = window.confirm(
      'Load the latest saved profile? Unsaved changes in this form will be lost.',
    );

    if (confirmed) onReload();
  }

  const needsReload = error?.status === 409 || error?.status === 0;

  return (
    <section className="health-card" aria-labelledby="health-profile-title">
      <div className="health-card__heading">
        <div>
          <p className="health-eyebrow">Your background information</p>
          <h2 id="health-profile-title">Health profile</h2>
        </div>

        <span className="health-badge">Self-reported</span>
      </div>

      <p className="health-muted">
        Keep your information up to date. These details do not
        confirm a diagnosis.
      </p>

      <HealthFeedback error={error} success={success} />

      {needsReload && (
        <div className="health-notice mb-4">
          <p>
            Your entries are still in this form. Load the saved
            profile to check whether another request or browser
            tab changed it.
          </p>

          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={handleReload}
            disabled={isSaving}
          >
            Load saved profile
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <fieldset disabled={isSaving}>
          <legend className="visually-hidden">Health profile details</legend>

          <div className="health-form-grid">
            <div>
              <label htmlFor="health-date-of-birth" className="form-label">
                Date of birth
              </label>
              <input
                id="health-date-of-birth"
                name="dateOfBirth"
                type="date"
                min="1900-01-01"
                autoComplete="bday"
                className="form-control"
                value={form.dateOfBirth}
                onChange={updateField}
              />
            </div>

            <div>
              <label htmlFor="health-blood-group" className="form-label">
                Blood group
              </label>
              <select
                id="health-blood-group"
                name="bloodGroup"
                className="form-select"
                value={form.bloodGroup}
                onChange={updateField}
              >
                {bloodGroups.map((group) => (
                  <option key={group} value={group}>
                    {group === 'unknown' ? 'Not known' : group}
                  </option>
                ))}
              </select>
            </div>

            <div className="health-form-grid__full">
              <p className="form-text">Patient reported{profile?.updatedAt ? ` · Updated ${new Date(profile.updatedAt).toLocaleDateString('en-PK')}` : ''}</p>
              <label htmlFor="health-allergy-status" className="form-label">
                Allergy information
              </label>
              <select
                id="health-allergy-status"
                name="allergyStatus"
                className="form-select"
                value={form.allergyStatus}
                onChange={updateField}
              >
                <option value="unknown">Not sure / not recorded</option>
                <option value="none-known">No known allergies</option>
                <option value="reported">I have allergies</option>
              </select>
            </div>

            <div className="health-form-grid__full">
              <label htmlFor="health-allergies" className="form-label">
                Allergies
              </label>
              <textarea
                id="health-allergies"
                name="allergies"
                className="form-control"
                rows={3}
                maxLength={6030}
                value={form.allergies}
                onChange={updateField}
                aria-describedby="health-list-help"
                placeholder="Enter one allergy per line"
              />
              <p id="health-list-help" className="form-text">
                For each list, enter one item per line. Maximum 30
                items, with 2–200 characters per item.
              </p>
            </div>

            <div>
              <label htmlFor="health-medications" className="form-label">
                Current medicines
              </label>
              <textarea
                id="health-medications"
                name="currentMedications"
                className="form-control"
                rows={4}
                maxLength={6030}
                value={form.currentMedications}
                onChange={updateField}
                placeholder="Name and dose, if known"
              />
            </div>

            <div>
              <label htmlFor="health-conditions" className="form-label">
                Existing conditions
              </label>
              <textarea
                id="health-conditions"
                name="existingConditions"
                className="form-control"
                rows={4}
                maxLength={6030}
                value={form.existingConditions}
                onChange={updateField}
                placeholder="Conditions you have previously been told about"
              />
            </div>
          </div>

          <div className="health-form-section">
            <h3>Emergency contact</h3>
            <p className="health-muted">
              Optional. If provided, complete all three fields.
              Saving a contact does not notify them.
            </p>

            <div className="health-form-grid">
              <div>
                <label htmlFor="health-contact-name" className="form-label">
                  Contact name
                </label>
                <input
                  id="health-contact-name"
                  name="emergencyName"
                  className="form-control"
                  maxLength={100}
                  value={form.emergencyName}
                  onChange={updateField}
                />
              </div>

              <div>
                <label htmlFor="health-contact-relation" className="form-label">
                  Relationship
                </label>
                <input
                  id="health-contact-relation"
                  name="emergencyRelationship"
                  className="form-control"
                  maxLength={50}
                  value={form.emergencyRelationship}
                  onChange={updateField}
                  placeholder="For example, brother"
                />
              </div>

              <div className="health-form-grid__full">
                <label htmlFor="health-contact-phone" className="form-label">
                  Phone number
                </label>
                <input
                  id="health-contact-phone"
                  name="emergencyPhone"
                  type="tel"
                  className="form-control"
                  maxLength={20}
                  value={form.emergencyPhone}
                  onChange={updateField}
                  placeholder="+923001234567"
                />
              </div>
            </div>
          </div>

          <div className="health-actions">
            <button
              type="submit"
              className="vh-button vh-button--primary"
            >
              <Save size={18} aria-hidden="true" />
              {isSaving ? 'Saving profile…' : 'Save health profile'}
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}