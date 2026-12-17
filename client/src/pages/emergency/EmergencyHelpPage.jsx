import { useEffect } from 'react';
import { Link } from 'react-router';
import EmergencyAccess from '../../components/emergency/EmergencyAccess.jsx';
import '../../styles/consultations.css';
import '../../styles/emergency.css';

export default function EmergencyHelpPage() {
  useEffect(() => { document.title = 'Emergency Help | Virtual Healthcare'; }, []);
  return <main id="main-content" className="account-page emergency-page" tabIndex={-1} aria-labelledby="emergency-help-title">
    <div className="vh-container">
      <header className="account-page__header">
        <div><h1 id="emergency-help-title">Emergency Help</h1></div>
        <Link to="/" className="vh-button vh-button--outline">VHP home</Link>
      </header>
      <EmergencyAccess />
      <section className="consult-card" aria-labelledby="emergency-workspace-title">
        <h2 className="h5" id="emergency-workspace-title">VHP assistance simulation</h2>
        <p>Sign in to practise requesting assistance and follow the simulated response.</p>
        <Link to="/emergencies#emergency-request-form" className="vh-button vh-button--primary">Open VHP emergency workspace</Link>
      </section>
    </div>
  </main>;
}
