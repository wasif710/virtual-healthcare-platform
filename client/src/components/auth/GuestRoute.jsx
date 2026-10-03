import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';
import SessionStatus from './SessionStatus.jsx';

export default function GuestRoute() {
  const { status } = useAuth();

  if (status === 'loading' || status === 'error') {
    return <SessionStatus />;
  }

  if (status === 'authenticated') {
    return <Navigate to="/account" replace />;
  }

  return <Outlet />;
}