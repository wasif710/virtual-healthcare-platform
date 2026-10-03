import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ArrowLeft,
  LogOut,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from 'lucide-react';

import { useAuth } from '../../hooks/useAuth.js';

const roleLabels = {
  user: 'Personal account',
  doctor: 'Doctor',
  admin: 'Administrator',
};

const dateFormatter = new Intl.DateTimeFormat('en-PK', {
  dateStyle: 'medium',
  timeZone: 'Asia/Karachi',
});

function formatDate(value) {
  if (!value) return 'Not available';

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? 'Not available'
    : dateFormatter.format(date);
}

export default function AccountPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  const logoutInProgress = useRef(false);
  const errorRef = useRef(null);

  useEffect(() => {
    document.title = 'My account | Virtual Healthcare Platform';
  }, []);

  useEffect(() => {
    if (logoutError) {
      errorRef.current?.focus();
    }
  }, [logoutError]);

  async function handleLogout() {
    if (logoutInProgress.current) return;

    logoutInProgress.current = true;
    setIsLoggingOut(true);
    setLogoutError('');

    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      setLogoutError(
        error.message || 'Logout could not be confirmed. Please try again.',
      );
    } finally {
      logoutInProgress.current = false;
      setIsLoggingOut(false);
    }
  }

  if (!user) return null;

  const isDoctor = user.roles.includes('doctor');
  const isAdmin = user.roles.includes('admin');

  return (
    <main
      id="main-content"
      className="account-page"
      tabIndex={-1}
      aria-labelledby="account-title"
    >
      <div className="vh-container">
        <header className="account-page__header">
          <div>
            <p className="account-page__eyebrow">Your personal space</p>
            <h1 id="account-title">My account</h1>
            <p className="account-page__description">
              View your account details, professional access and current
              sign-in.
            </p>
          </div>

          <div className="d-flex flex-wrap gap-3">
            {isAdmin && (
              <Link to="/admin" className="vh-button vh-button--primary">
                <ShieldCheck size={18} aria-hidden="true" />
                Administration
              </Link>
            )}

            <Link to="/" className="vh-button vh-button--outline">
              <ArrowLeft size={18} aria-hidden="true" />
              Back to home
            </Link>
          </div>
        </header>

        <section
          className="account-profile"
          aria-labelledby="account-profile-title"
        >
          <div className="account-profile__identity">
            <span className="account-profile__avatar">
              <UserRound size={30} aria-hidden="true" />
            </span>

            <div className="account-profile__identity-copy">
              <h2 id="account-profile-title">{user.fullName}</h2>
              <p>{user.email}</p>
            </div>

            <span className="account-profile__status">Signed in</span>
          </div>

          <dl className="account-profile__details">
            <div>
              <dt>Full name</dt>
              <dd>{user.fullName}</dd>
            </div>

            <div>
              <dt>Email address</dt>
              <dd>{user.email}</dd>
            </div>

            <div>
              <dt>Account access</dt>
              <dd>
                {user.roles
                  .map((role) => roleLabels[role] || role)
                  .join(' / ')}
              </dd>
            </div>

            <div>
              <dt>Member since</dt>
              <dd>{formatDate(user.createdAt)}</dd>
            </div>
          </dl>
        </section>

        <section
          className="account-session"
          aria-labelledby="professional-access-title"
        >
          <div className="account-session__row">
            <div>
              <h2 id="professional-access-title">
                {isDoctor ? 'Your professional access' : 'For healthcare professionals'}
              </h2>

              <p>
                {isDoctor
                  ? 'Your doctor application has been approved. Your personal account remains available under the same sign-in.'
                  : 'Apply for doctor access or check an existing application. Professional access requires administrator approval.'}
              </p>
            </div>

            <Link
              to="/doctor/application"
              className="vh-button vh-button--primary flex-shrink-0"
            >
              <Stethoscope size={18} aria-hidden="true" />
              {isDoctor ? 'View application' : 'Doctor application'}
            </Link>
          </div>
        </section>

        <section
          className="account-session"
          aria-labelledby="account-session-title"
        >
          <div className="account-session__row">
            <div>
              <h2 id="account-session-title">Sign out of this browser</h2>
              <p>
                Finished for now? Log out to end your current session,
                especially on a shared computer.
              </p>
            </div>

            <button
              type="button"
              className="vh-button vh-button--outline account-session__button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              aria-busy={isLoggingOut}
            >
              {isLoggingOut ? (
                <>
                  <span
                    className="spinner-border spinner-border-sm"
                    aria-hidden="true"
                  />
                  Logging out...
                </>
              ) : (
                <>
                  <LogOut size={18} aria-hidden="true" />
                  Log out
                </>
              )}
            </button>
          </div>

          {logoutError && (
            <div
              ref={errorRef}
              className="auth-feedback auth-feedback--error account-session__error"
              role="alert"
              tabIndex={-1}
            >
              {logoutError}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}