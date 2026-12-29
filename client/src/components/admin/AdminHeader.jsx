import { Link } from 'react-router';
import {
  ArrowLeft, ShieldCheck, Users, Stethoscope, House, Ambulance,
  BookOpen, Map, ScrollText, BarChart3, PillBottle,
} from 'lucide-react';
import '../../styles/admin-workspace.css';

const pageIcons = {
  'Users & Access': Users,
  'Doctor Applications': Stethoscope,
  'Home Visit Oversight': House,
  'Dispatch Requests': Ambulance,
  'Wellness & Advisories': BookOpen,
  'Aggregated Disease Heatmap': Map,
  'Audit Log': ScrollText,
  'System Reports': BarChart3,
  'Pharmacy Requests': PillBottle,
};

export default function AdminHeader({ id, title, description, dashboard = false }) {
  const Icon = pageIcons[title] || ShieldCheck;

  return (
    <header className="admin-header">
      <div className="admin-header-copy">
        <span className="admin-kicker">
          <ShieldCheck size={15} aria-hidden="true" />Administrator
        </span>
        <h1 id={id}>{title}</h1>
        <p>{description}</p>
        {!dashboard && (
          <Link to="/admin" className="admin-back-link">
            <ArrowLeft size={16} aria-hidden="true" />Administrator dashboard
          </Link>
        )}
      </div>
      <span className="admin-header-mark" aria-hidden="true">
        <Icon size={48} strokeWidth={1.4} />
      </span>
    </header>
  );
}
