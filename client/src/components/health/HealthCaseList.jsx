import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';

import {
  closeHealthCase,
  getHealthCases,
} from '../../api/healthApi.js';

import HealthFeedback from './HealthFeedback.jsx';

const concernLabels = {
  symptoms: 'Symptoms or concern',
  checkup: 'Routine checkup',
  'follow-up': 'Follow-up',
  other: 'Other',
};

const clinicalLabels = {
  'not-assessed': 'Not assessed',
  active: 'Active condition',
  resolved: 'Resolved',
};

const dateFormatter = new Intl.DateTimeFormat('en-PK', {
  dateStyle: 'medium',
  timeZone: 'Asia/Karachi',
});

function formatDate(value) {
  if (!value) return 'Not recorded';

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? 'Not recorded'
    : dateFormatter.format(date);
}

function normalizeActiveCaseCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function HealthCaseCard({ healthCase, onClosed }) {
  const [isClosing, setIsClosing] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  const isOpen = healthCase.status === 'open';
  const needsDoctorReview = healthCase.clinicalStatus === 'active';

  async function handleClose(event) {
    event.preventDefault();

    if (submittingRef.current) return;

    const closureReason = reason.trim();

    if (closureReason.length < 10) {
      setError({
        message: 'Please enter a closing reason of at least 10 characters.',
      });
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setError(null);

    try {
      await closeHealthCase(healthCase.id, {
        version: healthCase.version,
        closureReason,
      });

      setIsClosing(false);
      setReason('');
      onClosed();
    } catch (requestError) {
      setError(requestError);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <article className="health-case">
      <div className="health-case__heading">
        <div>
          <p className="health-eyebrow">
            {concernLabels[healthCase.concernType] || 'Health concern'}
          </p>
          <h3>{healthCase.title}</h3>
        </div>

        <span
          className={`health-badge ${
            isOpen ? 'health-badge--open' : 'health-badge--closed'
          }`}
        >
          {isOpen ? 'Open case' : 'Closed case'}
        </span>
      </div>

      <div className="health-case__metadata">
        <span>Created {formatDate(healthCase.createdAt)}</span>
        <span>
          Clinical status:{' '}
          <strong>
            {clinicalLabels[healthCase.clinicalStatus] || 'Not recorded'}
          </strong>
        </span>
      </div>

      <p className="health-case__description">{healthCase.description}</p>

      {healthCase.symptomsStartedOn && (
        <p className="health-muted">
          Symptoms started: {formatDate(healthCase.symptomsStartedOn)}
        </p>
      )}

      {!isOpen && (
        <div className="health-notice">
          <strong>Closed {formatDate(healthCase.closedAt)}</strong>
          <p className="health-case__description mt-2 mb-0">
            {healthCase.closureReason}
          </p>
        </div>
      )}

      {isOpen && needsDoctorReview && (
        <p className="health-notice">
          This case has an active clinical condition. A doctor
          needs to review it before you can close the case.
        </p>
      )}

      {isOpen && !needsDoctorReview && !isClosing && (
        <button
          type="button"
          className="btn btn-outline-secondary mt-2"
          onClick={() => setIsClosing(true)}
        >
          Close this case
        </button>
      )}

      {isClosing && (
        <form className="health-case__close-form" onSubmit={handleClose}>
          <HealthFeedback error={error} />

          <p className="health-muted">
            Closing keeps this case in your history. It does not
            change the clinical status or confirm that a condition
            has been resolved.
          </p>

          <label
            htmlFor={`close-reason-${healthCase.id}`}
            className="form-label"
          >
            Reason for closing
          </label>

          <textarea
            id={`close-reason-${healthCase.id}`}
            className="form-control"
            rows={3}
            minLength={10}
            maxLength={500}
            required
            disabled={isSubmitting}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />

          <div className="health-actions">
            <button
              type="submit"
              className="btn btn-outline-danger"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Closing…' : 'Confirm closure'}
            </button>

            <button
              type="button"
              className="btn btn-outline-secondary"
              disabled={isSubmitting}
              onClick={() => {
                setIsClosing(false);
                setError(null);
              }}
            >
              Keep case open
            </button>
          </div>
        </form>
      )}
    </article>
  );
}

export default function HealthCaseList({ refreshKey }) {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState('');

  const [result, setResult] = useState({
    loading: true,
    error: null,
    cases: [],
    total: 0,
    totalPages: 1,
    patientStatus: null,
    activeCaseCount: null,
  });

  useEffect(() => {
    const controller = new AbortController();

    async function loadCases() {
      setResult((previous) => ({
        ...previous,
        loading: true,
        error: null,
      }));

      try {
        const data = await getHealthCases({
          status,
          page,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const totalPages = Math.max(1, data.pagination.totalPages || 1);

        // A closure can remove the last case from the current filter.
        if (page > totalPages) {
          setPage(totalPages);
          return;
        }

        const patientStatus = ['active', 'inactive'].includes(
          data.patientStatus,
        )
          ? data.patientStatus
          : null;

        setResult({
          loading: false,
          error: null,
          cases: data.cases,
          total: data.pagination.total,
          totalPages,
          patientStatus,
          activeCaseCount: normalizeActiveCaseCount(data.activeCaseCount),
        });
      } catch (requestError) {
        if (controller.signal.aborted) return;

        setResult({
          loading: false,
          error: requestError,
          cases: [],
          total: 0,
          totalPages: 1,
          patientStatus: null,
          activeCaseCount: null,
        });
      }
    }

    void loadCases();

    return () => controller.abort();
  }, [status, page, reloadKey, refreshKey]);

  function refresh() {
    setReloadKey((previous) => previous + 1);
    setNotice('');
  }

  function handleClosed() {
    setNotice('The case was closed and retained in your history.');
    setReloadKey((previous) => previous + 1);
  }

  const patientIsActive = result.patientStatus === 'active';
  const patientStatusLabel =
    result.patientStatus === 'active'
      ? 'Active patient'
      : result.patientStatus === 'inactive'
        ? 'No active case'
        : 'Status unavailable';

  return (
    <section
      className="health-card health-case-list"
      aria-labelledby="health-case-list-title"
      aria-busy={result.loading}
    >
      <div className="health-card__heading">
        <div>
          <p className="health-eyebrow">Your care history</p>
          <h2 id="health-case-list-title">Health cases</h2>
        </div>

        <button
          type="button"
          className="btn btn-outline-secondary health-icon-button"
          disabled={result.loading}
          onClick={refresh}
        >
          <RefreshCw size={16} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {!result.loading && !result.error && (
        <div
          className="health-notice d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-3"
          role="status"
          aria-live="polite"
        >
          <div>
            <p className="health-eyebrow mb-1">Patient status</p>
            <strong>{patientStatusLabel}</strong>

            {result.activeCaseCount !== null && (
              <p className="health-muted mb-0 mt-1">
                {result.activeCaseCount}{' '}
                {result.activeCaseCount === 1
                  ? 'active case'
                  : 'active cases'}
              </p>
            )}

            <p className="health-muted mb-0 mt-2">
              This status is based on your open, unresolved cases. It
              does not by itself confirm a diagnosis. Resolved and
              closed cases remain in your history.
            </p>
          </div>

          {result.patientStatus && (
            <span
              className={`health-badge ${
                patientIsActive
                  ? 'health-badge--open'
                  : 'health-badge--closed'
              }`}
            >
              {patientStatusLabel}
            </span>
          )}
        </div>
      )}

      <div className="health-case-list__toolbar">
        <div>
          <label htmlFor="health-case-filter" className="form-label">
            Show cases
          </label>
          <select
            id="health-case-filter"
            className="form-select"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
              setNotice('');
            }}
          >
            <option value="all">All cases</option>
            <option value="open">Open cases</option>
            <option value="closed">Closed cases</option>
          </select>
        </div>

        {!result.loading && !result.error && (
          <p className="health-muted mb-0" role="status">
            {result.total} {result.total === 1 ? 'case' : 'cases'}
          </p>
        )}
      </div>

      <HealthFeedback error={result.error} success={notice} />

      {result.loading && (
        <p className="health-loading" role="status">
          Loading your health cases…
        </p>
      )}

      {!result.loading && !result.error && result.cases.length === 0 && (
        <div className="health-empty">
          <h3>No {status === 'all' ? '' : `${status} `}cases yet</h3>
          <p>
            {status === 'closed'
              ? 'Closed cases will remain available here.'
              : 'Use the new case form to record a concern or checkup.'}
          </p>
        </div>
      )}

      {!result.loading && !result.error && result.cases.map((healthCase) => (
        <HealthCaseCard
          key={`${healthCase.id}-${healthCase.version}`}
          healthCase={healthCase}
          onClosed={handleClosed}
        />
      ))}

      {!result.loading && !result.error && result.totalPages > 1 && (
        <nav className="health-pagination" aria-label="Health case pages">
          <button
            type="button"
            className="btn btn-outline-secondary health-icon-button"
            disabled={page === 1}
            onClick={() => setPage((previous) => previous - 1)}
          >
            <ChevronLeft size={17} aria-hidden="true" />
            Previous
          </button>

          <span>Page {page} of {result.totalPages}</span>

          <button
            type="button"
            className="btn btn-outline-secondary health-icon-button"
            disabled={page >= result.totalPages}
            onClick={() => setPage((previous) => previous + 1)}
          >
            Next
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        </nav>
      )}
    </section>
  );
}