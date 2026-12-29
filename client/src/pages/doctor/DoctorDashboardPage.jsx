import { useEffect } from 'react';
import { Link } from 'react-router';
import ProfessionalOverview from '../../components/account/ProfessionalOverview.jsx';
export default function DoctorDashboardPage() {
  useEffect(() => { document.title = 'Professional Dashboard | Virtual Healthcare'; }, []);
  return <main id="main-content" className="account-page" tabIndex={-1} aria-labelledby="doctor-dashboard-title"><div className="vh-container"><header className="account-page__header"><div><h1 id="doctor-dashboard-title">Professional Dashboard</h1><p className="account-page__description">Review your clinical workload and plan the next step.</p></div><Link to="/account" className="vh-button vh-button--outline">My account</Link></header><ProfessionalOverview /><nav className="doctor-quick-links" aria-label="Clinical workspaces"><Link to="/doctor/follow-ups">Follow-up care</Link><Link to="/doctor/prescriptions">Prescriptions</Link><Link to="/doctor/laboratory">Lab orders</Link><Link to="/doctor/home-visits">Assigned home visits</Link><Link to="/doctor/reports">Care reports</Link></nav></div></main>;
}
