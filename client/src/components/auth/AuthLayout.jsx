import { Link } from 'react-router';
import {
  ArrowLeft,
  CalendarDays,
  FileText,
  HeartPulse,
} from 'lucide-react';

const careFeatures = [
  {
    icon: CalendarDays,
    title: 'Plan your care',
    description: 'Find doctors and manage your appointments.',
  },
  {
    icon: FileText,
    title: 'Keep your history connected',
    description: 'Organize your consultations and health records.',
  },
  {
    icon: HeartPulse,
    title: 'Make room for your wellbeing',
    description: 'Manage your personal health in one place.',
  },
];

export default function AuthLayout({
  eyebrow,
  title,
  description,
  children,
  footer,
}) {
  return (
    <main
      id="main-content"
      className="auth-page"
      tabIndex={-1}
      aria-labelledby="auth-title"
    >
      <div className="vh-container">
        <Link to="/" className="auth-page__back">
          <ArrowLeft size={18} aria-hidden="true" />
          Back to home
        </Link>

        <div className="auth-layout">
          <aside
            className="auth-story"
            aria-labelledby="auth-story-title"
          >
            <div className="auth-story__intro">
              <span className="auth-story__eyebrow">
                Virtual Healthcare Platform
              </span>

              <h2 id="auth-story-title" className="auth-story__title">
                A simpler way to stay connected to your care.
              </h2>

              <p className="auth-story__description">
                Your account brings your healthcare journey together,
                from planning a consultation to keeping track of what
                comes next.
              </p>
            </div>

            <ul className="auth-story__features">
              {careFeatures.map((feature) => {
                const Icon = feature.icon;

                return (
                  <li key={feature.title}>
                    <span className="auth-story__icon">
                      <Icon size={22} aria-hidden="true" />
                    </span>

                    <div>
                      <h3>{feature.title}</h3>
                      <p>{feature.description}</p>
                    </div>
                  </li>
                );
              })}
            </ul>

            <p className="auth-story__note">
              For everyday wellbeing, ongoing care and the people
              who care for others.
            </p>
          </aside>

          <section className="auth-panel" aria-labelledby="auth-title">
            <div className="auth-panel__inner">
              <header className="auth-panel__header">
                <p className="auth-panel__eyebrow">{eyebrow}</p>
                <h1 id="auth-title">{title}</h1>
                <p className="auth-panel__description">
                  {description}
                </p>
              </header>

              {children}

              {footer && (
                <div className="auth-panel__footer">
                  {footer}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}