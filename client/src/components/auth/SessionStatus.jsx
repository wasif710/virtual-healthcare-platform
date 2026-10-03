import { Link } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';

export default function SessionStatus() {
  const { status, sessionError, refreshSession } = useAuth();
  const isLoading = status === 'loading';

  return (
    <main
      id="main-content"
      className="vh-container vh-section"
      tabIndex={-1}
      aria-labelledby="session-status-title"
    >
      <div className="mx-auto text-center" style={{ maxWidth: '520px' }}>
        {isLoading ? (
          <div role="status" aria-live="polite">
            <span
              className="spinner-border mb-4"
              aria-hidden="true"
            />

            <h1 id="session-status-title" className="h3">
              Checking your session
            </h1>

            <p>Please wait while we check your account access.</p>
          </div>
        ) : (
          <>
            <h1 id="session-status-title" className="h3">
              We couldn’t check your session
            </h1>

            <p role="alert">
              {sessionError || 'Please check your connection and try again.'}
            </p>

            <div className="d-flex flex-wrap justify-content-center gap-3 mt-4">
              <button
                type="button"
                className="vh-button vh-button--primary"
                onClick={() => void refreshSession()}
              >
                Try again
              </button>

              <Link to="/" className="vh-button vh-button--outline">
                Back to home
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}