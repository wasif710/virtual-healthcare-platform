import { Link, Outlet } from 'react-router';
import { useAuth } from '../../hooks/useAuth.js';

export default function DoctorRoute() {
  const { user } = useAuth();

  if (!user?.roles.includes('doctor')) {
    return (
      <main
        id="main-content"
        className="vh-container vh-section"
        tabIndex={-1}
      >
        <h1 className="h2">Approved doctor access required</h1>
        <p className="text-secondary mt-3">
          Your professional application must be approved before you can
          publish consultation slots.
        </p>

        <div className="d-flex flex-wrap gap-3 mt-4">
          <Link
            to="/doctor/application"
            className="vh-button vh-button--primary"
          >
            View application
          </Link>

          <Link to="/account" className="vh-button vh-button--outline">
            My account
          </Link>
        </div>
      </main>
    );
  }

  return <Outlet />;
}