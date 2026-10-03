import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowLeft,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';

import { getAdminOverview } from '../../api/adminApi.js';
import { useAuth } from '../../hooks/useAuth.js';

const numberFormatter = new Intl.NumberFormat('en-PK');

export default function AdminOverviewPage() {
  const { refreshSession } = useAuth();

  const [requestNumber, setRequestNumber] = useState(0);
  const [overview, setOverview] = useState({
    status: 'loading',
    accounts: null,
    error: '',
    errorStatus: 0,
  });

  useEffect(() => {
    document.title = 'Admin overview | Virtual Healthcare Platform';
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadOverview() {
      try {
        const accounts = await getAdminOverview({
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setOverview({
          status: 'success',
          accounts,
          error: '',
          errorStatus: 0,
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setOverview({
          status: 'error',
          accounts: null,
          error: error.message || 'Could not load the overview.',
          errorStatus: error.status || 0,
        });
      }
    }

    void loadOverview();

    return () => controller.abort();
  }, [requestNumber]);

  function handleRefresh() {
    setOverview({
      status: 'loading',
      accounts: null,
      error: '',
      errorStatus: 0,
    });

    setRequestNumber((previous) => previous + 1);
  }

  const isLoading = overview.status === 'loading';
  const accessChanged =
    overview.errorStatus === 401 || overview.errorStatus === 403;

  return (
    <main
      id="main-content"
      className="account-page"
      tabIndex={-1}
      aria-labelledby="admin-title"
    >
      <div className="vh-container">
        <header className="account-page__header">
          <div>
            <p className="account-page__eyebrow">Administration</p>
            <h1 id="admin-title">Platform overview</h1>
            <p className="account-page__description">
              Review account status and manage professional access.
            </p>
          </div>

          <Link
            to="/account"
            className="vh-button vh-button--outline"
          >
            <ArrowLeft size={18} aria-hidden="true" />
            My account
          </Link>
        </header>

        <section
          className="account-profile"
          aria-labelledby="account-summary-title"
          aria-busy={isLoading}
        >
          <div className="account-profile__identity">
            <span className="account-profile__avatar">
              <ShieldCheck size={28} aria-hidden="true" />
            </span>

            <div className="account-profile__identity-copy">
              <h2 id="account-summary-title">Account summary</h2>
              <p>Current account totals and professional approvals.</p>
            </div>

            <button
              type="button"
              className="vh-button vh-button--outline ms-auto"
              onClick={handleRefresh}
              disabled={isLoading}
            >
              <RefreshCw size={18} aria-hidden="true" />
              {isLoading ? 'Loading...' : 'Refresh'}
            </button>
          </div>

          {isLoading && (
            <div className="p-4 p-lg-5" role="status">
              <span
                className="spinner-border spinner-border-sm me-2"
                aria-hidden="true"
              />
              Loading account overview...
            </div>
          )}

          {overview.status === 'error' && (
            <div className="p-4 p-lg-5">
              <div
                className="auth-feedback auth-feedback--error"
                role="alert"
              >
                {overview.error}
              </div>

              <button
                type="button"
                className="vh-button vh-button--primary mt-3"
                onClick={
                  accessChanged
                    ? () => void refreshSession()
                    : handleRefresh
                }
              >
                {accessChanged ? 'Check account access' : 'Try again'}
              </button>
            </div>
          )}

          {overview.status === 'success' && (
            <div className="p-4 p-lg-5">
              <dl className="row g-4 mb-4">
                {[
                  ['Total accounts', overview.accounts.total],
                  ['Active accounts', overview.accounts.active],
                  ['Suspended accounts', overview.accounts.suspended],
                  ['Unclassified accounts', overview.accounts.unclassified],
                ].map(([label, count]) => (
                  <div className="col-6 col-xl-3" key={label}>
                    <dt className="fw-normal text-secondary mb-2">
                      {label}
                    </dt>
                    <dd className="h2 mb-0">
                      {numberFormatter.format(count)}
                    </dd>
                  </div>
                ))}
              </dl>

              {overview.accounts.unclassified > 0 && (
                <div className="alert alert-warning">
                  {numberFormatter.format(overview.accounts.unclassified)}{' '}
                  account records have a missing or unrecognized status.
                  These records require review before access can be enabled.
                </div>
              )}

              <h3 className="h5 mt-4 mb-3">
                Professional and administrative access
              </h3>

              <div className="table-responsive">
                <table className="table align-middle mb-0">
                  <caption>
                    Counts can overlap. Approved professional status does
                    not override account suspension.
                  </caption>

                  <thead>
                    <tr>
                      <th scope="col">Category</th>
                      <th scope="col" className="text-end">
                        Count
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    <tr>
                      <th scope="row" className="fw-normal">
                        Approved doctor profiles
                      </th>
                      <td className="text-end">
                        {numberFormatter.format(overview.accounts.doctors)}
                      </td>
                    </tr>

                    <tr>
                      <th scope="row" className="fw-normal">
                        Administrator accounts
                      </th>
                      <td className="text-end">
                        {numberFormatter.format(
                          overview.accounts.administrators,
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <section
          className="account-session"
          aria-labelledby="doctor-management-title"
        >
          <div className="account-session__row">
            <div>
              <h2 id="doctor-management-title">Doctor Management</h2>
              <p>
                Review applications, check professional credentials and
                provide approval or rejection feedback.
              </p>
            </div>

            <Link
              to="/admin/doctor-applications"
              className="vh-button vh-button--primary flex-shrink-0"
            >
              <Stethoscope size={18} aria-hidden="true" />
              Review applications
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}