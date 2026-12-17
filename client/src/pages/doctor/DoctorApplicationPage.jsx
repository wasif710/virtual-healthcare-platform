import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import AuthField from '../../components/auth/AuthField.jsx';
import * as doctorApi from '../../api/doctorApi.js';
import { useAuth } from '../../hooks/useAuth.js';

const applicationFields = [
  {
    name: 'professionalName',
    label: 'Professional name',
    maxLength: 100,
    minLength: 2,
    autoComplete: 'name',
  },
  {
    name: 'registrationNumber',
    label: 'Medical registration number',
    maxLength: 60,
    minLength: 2,
  },
  {
    name: 'qualification',
    label: 'Qualifications',
    maxLength: 200,
    minLength: 2,
    placeholder: 'For example: MBBS, FCPS',
  },
  {
    name: 'experienceYears',
    label: 'Experience in years',
    type: 'number',
    min: 0,
    max: 70,
    step: 1,
  },
  {
    name: 'phone',
    label: 'Contact number',
    type: 'tel',
    maxLength: 16,
    autoComplete: 'tel',
    placeholder: '+923001234567',
  },
  {
    name: 'city',
    label: 'City',
    maxLength: 100,
    minLength: 2,
    autoComplete: 'address-level2',
  },
  {
    name: 'workplace',
    label: 'Hospital or clinic (optional)',
    maxLength: 200,
    autoComplete: 'organization',
    optional: true,
  },
];

function ApplicationForm({ application, specialties, onSaved }) {
  const { user } = useAuth();

  const [values, setValues] = useState({
    professionalName: application?.professionalName || user.fullName,
    registrationNumber: application?.registrationNumber || '',
    qualification: application?.qualification || '',
    experienceYears: application?.experienceYears ?? '',
    phone: application?.phone || '',
    city: application?.city || '',
    workplace: application?.workplace || '',
    specialty: application?.specialty || '',
    biography: application?.biography || '',
    declarationAccepted: false,
  });

  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const errorRef = useRef(null);

  useEffect(() => {
    if (message) errorRef.current?.focus();
  }, [message]);

  function handleChange(event) {
    const { name, value, type, checked } = event.target;

    setValues((previous) => ({
      ...previous,
      [name]: type === 'checkbox' ? checked : value,
    }));

    setErrors((previous) => ({
      ...previous,
      [name]: undefined,
    }));

    setMessage('');
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (submittingRef.current) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    setErrors({});
    setMessage('');

    try {
      const saved = await doctorApi.submitApplication({
        ...values,
        experienceYears: Number(values.experienceYears),
      });

      onSaved(saved);
    } catch (error) {
      setErrors(error.errors?.fields || {});
      setMessage(error.message || 'Could not submit your application.');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} aria-busy={isSubmitting}>
      {message && (
        <div
          ref={errorRef}
          className="auth-feedback auth-feedback--error mb-4"
          role="alert"
          tabIndex={-1}
        >
          {message}
        </div>
      )}

      <div className="row g-4">
        {applicationFields.map(({ optional, ...field }) => (
          <div className="col-12 col-md-6" key={field.name}>
            <AuthField
              {...field}
              value={values[field.name]}
              onChange={handleChange}
              error={errors[field.name]}
              disabled={isSubmitting}
              required={!optional}
            />
          </div>
        ))}

        <div className="col-12 col-md-6">
          <label className="auth-field__label" htmlFor="doctor-specialty">
            Specialty
          </label>

          <select
            id="doctor-specialty"
            name="specialty"
            className="auth-field__input"
            value={values.specialty}
            onChange={handleChange}
            disabled={isSubmitting}
            required
            aria-invalid={errors.specialty ? true : undefined}
            aria-describedby={
              errors.specialty ? 'doctor-specialty-error' : undefined
            }
          >
            <option value="">Select your specialty</option>
            {specialties.map((specialty) => (
              <option key={specialty.value} value={specialty.value}>
                {specialty.label}
              </option>
            ))}
          </select>

          {errors.specialty && (
            <p id="doctor-specialty-error" className="auth-field__error">
              {errors.specialty}
            </p>
          )}
        </div>

        <div className="col-12">
          <label className="auth-field__label" htmlFor="doctor-biography">
            Professional background
          </label>

          <textarea
            id="doctor-biography"
            name="biography"
            className="auth-field__input"
            rows={5}
            minLength={30}
            maxLength={1500}
            value={values.biography}
            onChange={handleChange}
            disabled={isSubmitting}
            required
            aria-invalid={errors.biography ? true : undefined}
            aria-describedby="doctor-biography-help"
          />

          <p
            id="doctor-biography-help"
            className={
              errors.biography
                ? 'auth-field__error'
                : 'auth-field__hint'
            }
          >
            {errors.biography ||
              'Describe your qualifications and experience in 30–1500 characters.'}
          </p>
        </div>

        <div className="col-12">
          <div className="form-check">
            <input
              id="doctor-declaration"
              name="declarationAccepted"
              type="checkbox"
              className="form-check-input"
              checked={values.declarationAccepted}
              onChange={handleChange}
              disabled={isSubmitting}
              required
              aria-invalid={
                errors.declarationAccepted ? true : undefined
              }
              aria-describedby={
                errors.declarationAccepted
                  ? 'doctor-declaration-error'
                  : undefined
              }
            />

            <label
              htmlFor="doctor-declaration"
              className="form-check-label"
            >
              I confirm that these details are accurate and understand
              that professional access requires administrator approval.
            </label>
          </div>

          {errors.declarationAccepted && (
            <p
              id="doctor-declaration-error"
              className="auth-field__error"
            >
              {errors.declarationAccepted}
            </p>
          )}
        </div>

        <div className="col-12">
          <button
            type="submit"
            className="vh-button vh-button--primary"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? 'Submitting…'
              : application
                ? 'Resubmit application'
                : 'Submit application'}
          </button>
        </div>
      </div>
    </form>
  );
}

export default function DoctorApplicationPage() {
  const { refreshSession } = useAuth();

  const [requestNumber, setRequestNumber] = useState(0);
  const [state, setState] = useState({
    status: 'loading',
    application: null,
    specialties: [],
    error: '',
  });

  useEffect(() => {
    document.title = 'Doctor application | Virtual Healthcare Platform';
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const [application, specialties] = await Promise.all([
          doctorApi.getMyApplication({ signal: controller.signal }),
          doctorApi.getSpecialties({ signal: controller.signal }),
        ]);

        if (!controller.signal.aborted) {
          setState({
            status: 'ready',
            application,
            specialties,
            error: '',
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setState({
            status: 'error',
            application: null,
            specialties: [],
            error: error.message || 'Could not load your application.',
          });
        }
      }
    }

    void load();

    return () => controller.abort();
  }, [requestNumber]);

  function reload() {
    setState((previous) => ({
      ...previous,
      status: 'loading',
      error: '',
    }));

    setRequestNumber((previous) => previous + 1);
  }

  function handleSaved(application) {
    setState((previous) => ({
      ...previous,
      application,
      status: 'ready',
      error: '',
    }));

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  const application = state.application;
  const latestReview = application?.reviewHistory.at(-1);
  const canEdit =
    !application || application.status === 'rejected';

  return (
    <main
      id="main-content"
      className="account-page"
      tabIndex={-1}
      aria-labelledby="doctor-application-title"
    >
      <div className="vh-container">
        <header className="account-page__header">
          <div>
            <p className="account-page__eyebrow">Doctor Management</p>
            <h1 id="doctor-application-title">Professional application</h1>
            <p className="account-page__description">
              Submit your professional details for review.
              Your personal account remains available.
            </p>
          </div>

          <Link to="/account" className="vh-button vh-button--outline">
            My account
          </Link>
        </header>

        <section
          className="account-profile p-4 p-lg-5"
          aria-label="Application details"
          aria-busy={state.status === 'loading'}
        >
          {state.status === 'loading' && (
            <p role="status" className="mb-0">
              Loading your application…
            </p>
          )}

          {state.status === 'error' && (
            <>
              <div
                role="alert"
                className="auth-feedback auth-feedback--error mb-3"
              >
                {state.error}
              </div>
              <button
                type="button"
                className="vh-button vh-button--primary"
                onClick={reload}
              >
                Try again
              </button>
            </>
          )}

          {state.status === 'ready' && (
            <>
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
                <h2 className="h4 mb-0">
                  {application
                    ? `Application: ${application.status}`
                    : 'Your professional details'}
                </h2>

                <button
                  type="button"
                  className="vh-button vh-button--outline"
                  onClick={reload}
                >
                  Refresh status
                </button>
              </div>

              {application?.status === 'pending' && (
                <div
                  className="auth-feedback auth-feedback--success"
                  role="status"
                >
                  Your application is awaiting review. Doctor access
                  will become available only after approval.
                </div>
              )}

              {application?.status === 'rejected' && <p className="alert alert-warning" role="status">Application rejected. Review the feedback before submitting an updated application.</p>}

              {latestReview && (
                <div className="border rounded-3 p-3 mb-4 mt-3">
                  <h3 className="h6">{application?.status === 'rejected' ? 'Rejection reason' : 'Latest review feedback'}</h3>
                  <p className="mb-0">{latestReview.feedback}</p>
                </div>
              )}

              {application?.status === 'approved' && (
                <div>
                  <p>
                    Your professional application is approved.
                    Update your account access to load your doctor role.
                  </p>
                  <button
                    type="button"
                    className="vh-button vh-button--primary"
                    onClick={() => void refreshSession()}
                  >
                    Update account access
                  </button>
                </div>
              )}

              {canEdit && (
                <ApplicationForm
                  key={application?.applicationVersion || 'new'}
                  application={application}
                  specialties={state.specialties}
                  onSaved={handleSaved}
                />
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}