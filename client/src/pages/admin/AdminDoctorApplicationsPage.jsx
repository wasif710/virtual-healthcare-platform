import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import * as doctorApi from '../../api/doctorApi.js';

const statusOptions = [
  { value: 'pending', label: 'Pending review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All applications' },
];

function ApplicationReview({ application, onReviewed }) {
  const [feedback, setFeedback] = useState('');
  const [verificationNotes, setVerificationNotes] = useState('');
  const [credentialsChecked, setCredentialsChecked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const submittingRef = useRef(false);

  async function submitReview(event) {
    event.preventDefault();

    if (submittingRef.current) return;

    const decision = event.nativeEvent.submitter?.value;

    if (!['approved', 'rejected'].includes(decision)) return;

    if (feedback.trim().length < 10) {
      setError('Please provide at least 10 characters of applicant feedback.');
      return;
    }

    if (
      decision === 'approved' &&
      (!credentialsChecked || verificationNotes.trim().length < 10)
    ) {
      setError(
        'Approval requires a completed credential check and verification notes.',
      );
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setError('');

    try {
      await doctorApi.reviewApplication(application.id, {
        applicationVersion: application.applicationVersion,
        decision,
        feedback: feedback.trim(),
        credentialsChecked,
        verificationNotes: verificationNotes.trim(),
      });

      onReviewed(
        decision === 'approved'
          ? 'Application approved successfully.'
          : 'Application rejected. The applicant can review your feedback and resubmit.',
      );
    } catch (requestError) {
      setError(requestError.message || 'Could not save the review.');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  const details = [
    ['Applicant', application.applicant?.fullName],
    ['Email', application.applicant?.email],
    ['Account status', application.applicant?.accountStatus],
    ['Professional name', application.professionalName],
    ['Registration number', application.registrationNumber],
    ['Specialty', application.specialty?.replaceAll('-', ' ')],
    ['Qualification', application.qualification],
    ['Experience', `${application.experienceYears} years`],
    ['Phone', application.phone],
    ['City', application.city],
    ['Workplace', application.workplace || 'Not provided'],
  ];

  return (
    <section className="border rounded-4 p-4 bg-white">
      <h2 className="h4 mb-4">Application details</h2>

      <dl className="row mb-0">
        {details.map(([label, value]) => (
          <div className="col-md-6 mb-3" key={label}>
            <dt className="small text-secondary">{label}</dt>
            <dd className="mb-0 text-break">{value || 'Not available'}</dd>
          </div>
        ))}
      </dl>

      <h3 className="h6 mt-3">Professional biography</h3>
      <p className="text-break" style={{ whiteSpace: 'pre-wrap' }}>
        {application.biography}
      </p>

      {application.reviewHistory?.length > 0 && (
        <div className="mt-4">
          <h3 className="h6">Review history</h3>

          {application.reviewHistory.map((review) => (
            <div
              className="border rounded-3 p-3 mb-3"
              key={review.applicationVersion}
            >
              <p className="fw-semibold mb-2">
                Submission {review.applicationVersion}: {review.decision}
              </p>
              <p className="mb-2 text-break">{review.feedback}</p>

              {review.verificationNotes && (
                <p className="small text-secondary mb-0 text-break">
                  Internal verification notes: {review.verificationNotes}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {application.status === 'pending' && (
        <form onSubmit={submitReview} className="border-top pt-4 mt-4">
          <h3 className="h5">Review decision</h3>

          <p className="text-secondary">
            Verify professional credentials before approving doctor access.
            Applicant feedback is visible to the applicant; verification notes
            are for administrators.
          </p>

          {error && (
            <div className="alert alert-danger" role="alert">
              {error}
            </div>
          )}

          <fieldset disabled={isSubmitting}>
            <div className="mb-3">
              <label htmlFor="review-feedback" className="form-label">
                Applicant feedback
              </label>
              <textarea
                id="review-feedback"
                className="form-control"
                rows={3}
                required
                minLength={10}
                maxLength={1000}
                value={feedback}
                onChange={(event) => setFeedback(event.target.value)}
              />
            </div>

            <div className="mb-3">
              <label htmlFor="verification-notes" className="form-label">
                Internal verification notes
              </label>
              <textarea
                id="verification-notes"
                className="form-control"
                rows={3}
                maxLength={2000}
                aria-describedby="verification-help"
                value={verificationNotes}
                onChange={(event) => setVerificationNotes(event.target.value)}
              />
              <p id="verification-help" className="form-text">
                For approval, record what you checked and the verification
                source. Do not include passwords or unnecessary personal data.
              </p>
            </div>

            <div className="form-check mb-4">
              <input
                id="credentials-checked"
                type="checkbox"
                className="form-check-input"
                checked={credentialsChecked}
                onChange={(event) =>
                  setCredentialsChecked(event.target.checked)
                }
              />
              <label
                htmlFor="credentials-checked"
                className="form-check-label"
              >
                I have checked the applicant’s professional credentials.
              </label>
            </div>

            <div className="d-flex flex-wrap gap-3">
              <button
                type="submit"
                value="approved"
                className="vh-button vh-button--primary"
              >
                {isSubmitting ? 'Saving review…' : 'Approve application'}
              </button>

              <button
                type="submit"
                value="rejected"
                className="btn btn-outline-danger"
              >
                Reject application
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}

function AdminDoctorApplicationsPage() {
  const [status, setStatus] = useState('pending');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState({
    status: 'loading',
    applications: [],
    total: 0,
    error: '',
  });

  useEffect(() => {
    document.title = 'Doctor Applications | Virtual Healthcare';
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadApplications() {
      try {
        const data = await doctorApi.getApplications({
          status,
          page,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setResult({
          status: 'ready',
          applications: data.applications,
          total: data.pagination.total,
          error: '',
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setResult({
          status: 'error',
          applications: [],
          total: 0,
          error: error.message || 'Could not load applications.',
        });
      }
    }

    void loadApplications();

    return () => controller.abort();
  }, [status, page, refreshKey]);

  function prepareReload() {
    setSelectedId(null);
    setResult({
      status: 'loading',
      applications: [],
      total: 0,
      error: '',
    });
  }

  function refreshApplications() {
    prepareReload();
    setRefreshKey((previous) => previous + 1);
  }

  function changeStatus(event) {
    prepareReload();
    setNotice('');
    setStatus(event.target.value);
    setPage(1);
  }

  function changePage(nextPage) {
    prepareReload();
    setPage(nextPage);
  }

  function handleReviewed(message) {
    setNotice(message);
    refreshApplications();
  }

  const selectedApplication = result.applications.find(
    (application) => application.id === selectedId,
  );

  const totalPages = Math.max(1, Math.ceil(result.total / 20));

  return (
    <main id="main-content" className="account-page">
      <div className="vh-container">
        <header className="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-4">
          <div>
            <p className="text-secondary mb-2">Administration</p>
            <h1 className="h2">Doctor applications</h1>
            <p className="text-secondary mb-0">
              Review professional details and manage doctor access.
            </p>
          </div>

          <Link to="/admin" className="btn btn-outline-secondary">
            Back to administration
          </Link>
        </header>

        {notice && (
          <div className="alert alert-success" role="status">
            {notice}
          </div>
        )}

        <div className="d-flex flex-wrap align-items-end gap-3 mb-4">
          <div>
            <label htmlFor="application-status" className="form-label">
              Application status
            </label>
            <select
              id="application-status"
              className="form-select"
              value={status}
              onChange={changeStatus}
            >
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={refreshApplications}
            disabled={result.status === 'loading'}
          >
            Refresh applications
          </button>
        </div>

        {result.status === 'loading' && (
          <p role="status">Loading applications…</p>
        )}

        {result.status === 'error' && (
          <div className="alert alert-danger" role="alert">
            {result.error}
          </div>
        )}

        {result.status === 'ready' && (
          <div className="row g-4">
            <div className="col-lg-5">
              <section className="border rounded-4 p-4 bg-white">
                <h2 className="h5 mb-3">
                  Applications ({result.total})
                </h2>

                {result.applications.length === 0 ? (
                  <p className="text-secondary mb-0">
                    No applications found for this selection.
                  </p>
                ) : (
                  <ul className="list-unstyled mb-0">
                    {result.applications.map((application) => (
                      <li key={application.id} className="mb-3">
                        <button
                          type="button"
                          className={`btn w-100 text-start p-3 ${
                            selectedId === application.id
                              ? 'btn-light border-primary'
                              : 'btn-outline-secondary'
                          }`}
                          aria-pressed={selectedId === application.id}
                          onClick={() => setSelectedId(application.id)}
                        >
                          <span className="d-block fw-semibold text-break">
                            {application.professionalName}
                          </span>
                          <span className="d-block small mt-1">
                            {application.specialty.replaceAll('-', ' ')}
                          </span>
                          <span className="d-block small mt-1">
                            {application.city} · {application.status}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <nav
                  className="d-flex justify-content-between align-items-center gap-2 mt-4"
                  aria-label="Application pages"
                >
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    disabled={page <= 1}
                    onClick={() => changePage(page - 1)}
                  >
                    Previous
                  </button>

                  <span className="small">
                    Page {page} of {totalPages}
                  </span>

                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    disabled={page >= totalPages}
                    onClick={() => changePage(page + 1)}
                  >
                    Next
                  </button>
                </nav>
              </section>
            </div>

            <div className="col-lg-7">
              {selectedApplication ? (
                <ApplicationReview
                  key={`${selectedApplication.id}-${selectedApplication.applicationVersion}`}
                  application={selectedApplication}
                  onReviewed={handleReviewed}
                />
              ) : (
                <section className="border rounded-4 p-4 bg-white">
                  <h2 className="h5">Select an application</h2>
                  <p className="text-secondary mb-0">
                    Choose an applicant to view their professional details and
                    review history.
                  </p>
                </section>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

export default AdminDoctorApplicationsPage;