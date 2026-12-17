import { Link } from 'react-router';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import '../../styles/doctor-workspace.css';

export default function WorkspaceHeader({ id, title, description, icon: Icon }) {
  return <header className="workspace-header">
    <div className="workspace-header__content"><span className="workspace-kicker"><ShieldCheck size={15} aria-hidden="true" />Professional workspace</span><h1 id={id}>{title}</h1><p>{description}</p><Link to="/doctor/dashboard"><ArrowLeft size={16} aria-hidden="true" />Professional dashboard</Link></div>
    <span className="workspace-header__icon" aria-hidden="true"><Icon size={56} strokeWidth={1.4} /></span>
  </header>;
}
