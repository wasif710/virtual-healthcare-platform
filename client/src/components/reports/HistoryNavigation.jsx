import { NavLink } from 'react-router';
import '../../styles/reports.css';

export default function HistoryNavigation() {
  return <nav aria-label="Care history" className="report-history-nav">
    <NavLink to="/appointments">Appointments</NavLink>
    <NavLink to="/consultations">Consultations</NavLink>
    <NavLink to="/doctors-seen">Doctors seen</NavLink>
  </nav>;
}
