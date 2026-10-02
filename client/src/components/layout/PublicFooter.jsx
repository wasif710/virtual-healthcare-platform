import BrandMark from './BrandMark.jsx';

const footerLinks = [
  { label: 'Our Services', href: '#care-services' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Common Questions', href: '#common-questions' },
];

const socialPlatforms = ['Facebook', 'LinkedIn', 'Instagram'];

const currentYear = new Date().getFullYear();

// Inline SVGs keep these small brand icons independent of icon packages.
function SocialIcon({ platform }) {
  if (platform === 'Facebook') {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h2V1.4C17.3 1.2 16.1 1 14.8 1 11.6 1 10 2.9 10 6.3V9H7v4h3v8h4Z" />
      </svg>
    );
  }

  if (platform === 'LinkedIn') {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="4" cy="4" r="2" />
        <path d="M2 8h4v14H2V8Zm7 0h4v2c.8-1.5 2.2-2.3 4-2.3 3.5 0 5 2.2 5 6V22h-4v-7.4c0-2-.6-3.2-2.3-3.2-1.8 0-2.7 1.3-2.7 3.2V22H9V8Z" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function PublicFooter() {
  return (
    <footer className="public-footer">
      <div className="vh-container">
        <div className="public-footer__main">
          <div className="public-footer__intro">
            <a href="#home-title" className="public-footer__brand">
  <BrandMark />
  <span>Virtual Healthcare Platform</span>
</a>

            <p>
              Your care, connected. A simpler way to find doctors,
              manage appointments and keep your health records together.
            </p>

            <div className="public-footer__social">
              <h2>Our social channels</h2>

              <ul aria-label="Social channels">
                {socialPlatforms.map((platform) => (
                  <li key={platform}>
                    <span className="public-footer__social-icon">
                      <SocialIcon platform={platform} />
                    </span>

                    <span className="public-footer__social-text">
                      <span className="public-footer__social-name">
                        {platform}
                      </span>
                      <span className="public-footer__social-account">
                        Virtual Healthcare
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <nav
            className="public-footer__navigation"
            aria-label="Footer navigation"
          >
            <h2>Explore</h2>

            <ul>
              {footerLinks.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="public-footer__notice">
            <h2>About this platform</h2>

            <p>
              Virtual Healthcare Platform brings doctor discovery,
              appointments and personal health information into one
              connected experience. Designed around patients and
              healthcare professionals, it helps make care easier
              to navigate and manage.
            </p>
          </div>
        </div>

        <div className="public-footer__bottom">
          <p>© {currentYear} Virtual Healthcare Platform</p>
          <a href="#home-title">Back to top ↑</a>
        </div>
      </div>
    </footer>
  );
}

export default PublicFooter;