import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';
import SessionStatus from './SessionStatus.jsx';

export default function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading' || status === 'error') {
    return <SessionStatus />;
  }

  if (status !== 'authenticated') {
    // Remember the requested page for the login flow.
    const returnTo =
      location.pathname + location.search + location.hash;

    return (
      <Navigate
        to="/login"
        replace
        state={{ returnTo }}
      />
    );
  }

  return <Outlet />;
}