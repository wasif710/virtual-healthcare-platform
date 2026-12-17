import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';
import { loginDestination } from '../../utils/accountDestination.js';
import SessionStatus from './SessionStatus.jsx';

export default function GuestRoute() {
  const { status, user } = useAuth();
  const { state } = useLocation();

  if (status === 'loading' || status === 'error') {
    return <SessionStatus />;
  }

  if (status === 'authenticated') {
    return <Navigate to={loginDestination(user, state?.returnTo)} replace />;
  }

  return <Outlet />;
}
