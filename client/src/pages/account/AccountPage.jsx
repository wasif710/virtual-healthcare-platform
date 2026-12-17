import '../../styles/admin-workspace.css';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ArrowLeft,
  LogOut,
  ShieldCheck,
  UserRound,
} from 'lucide-react';

import { useAuth } from '../../hooks/useAuth.js';
import ProfessionalOverview from '../../components/account/ProfessionalOverview.jsx';
import ApplicationStatus from '../../components/account/ApplicationStatus.jsx';
import PersonalOverview from '../../components/account/PersonalOverview.jsx';
import { AccountSecurity, PersonalProfileForm, ProfessionalProfileForm } from '../../components/account/AccountSettings.jsx';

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
    document.title = user?.roles?.includes('admin') ? 'Administrator Account | Virtual Healthcare Platform' : 'My account | Virtual Healthcare Platform';
  }, [user]);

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
      className={`account-page${isAdmin ? ' admin-workspace' : ''}`}
      tabIndex={-1}
      aria-labelledby="account-title"
    >
      <div className="vh-container">
        <header className="account-page__header">
          <div>
            <h1 id="account-title">{isAdmin ? 'Administrator Account' : 'My account'}</h1>
            <p className="account-page__description">
              {isAdmin ? 'Your administrator identity and current sign-in.' : isDoctor ? 'Your professional workspace, personal care and account details.' : 'Your care overview, account details and current sign-in.'}
            </p>
          </div>

          <div className="d-flex flex-wrap gap-3">
            {isAdmin && (
              <Link to="/admin" className="vh-button vh-button--primary">
                <ShieldCheck size={18} aria-hidden="true" />
                Administrator dashboard
              </Link>
            )}

            <Link to="/" className="vh-button vh-button--outline">
              <ArrowLeft size={18} aria-hidden="true" />
              Back to home
            </Link>
          </div>
        </header>

        {isDoctor && !isAdmin && <ProfessionalOverview />}
        {!isAdmin && (isDoctor ? <section className="dd-personal"><h2>Personal Care</h2><p>Your own health, kept separate from the patients you treat.</p><PersonalOverview user={user} /></section> : <PersonalOverview user={user} />)}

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
                {isAdmin ? 'Administrator' : user.roles.map((role) => roleLabels[role] || role).join(' / ')}
              </dd>
            </div>

            <div>
              <dt>Member since</dt>
              <dd>{formatDate(user.createdAt)}</dd>
            </div>
          </dl>
          <PersonalProfileForm key={user.id} user={user} />
        </section>

        {isDoctor && !isAdmin && <ProfessionalProfileForm />}
        <AccountSecurity />
        {!isDoctor && !isAdmin && <ApplicationStatus />}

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
