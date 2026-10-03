import { Link, Outlet } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';

export default function AdminRoute() {
  const { user } = useAuth();

  if (!user?.roles.includes('admin')) {
    return (
      <main
        id="main-content"
        className="vh-container vh-section"
        tabIndex={-1}
        aria-labelledby="access-denied-title"
      >
        <p className="auth-panel__eyebrow">Restricted access</p>

        <h1 id="access-denied-title" className="h2">
          Administrator access required
        </h1>

        <p className="mt-3 mb-4">
          Your account does not have permission to open this area.
        </p>

        <Link
          to="/account"
          className="vh-button vh-button--primary"
        >
          Back to my account
        </Link>
      </main>
    );
  }

  return <Outlet />;
}