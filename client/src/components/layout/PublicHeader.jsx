import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Menu, X } from 'lucide-react';

import { defaultAccountPath } from '../../utils/accountDestination.js';
import BrandMark from './BrandMark.jsx';
import { useAuth } from '../../hooks/useAuth.js';

const navigationItems = [
  { label: 'Home', href: '#home-title' },
  { label: 'Our Services', href: '#care-services' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'FAQs', href: '#common-questions' },
];

export default function PublicHeader() {
  const { status, user } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const headerRef = useRef(null);
  const menuButtonRef = useRef(null);

  const isAuthenticated = status === 'authenticated';
  const isCheckingSession = status === 'loading';

  useEffect(() => {
    if (!isMenuOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setIsMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }

    function handlePointerDown(event) {
      if (!headerRef.current?.contains(event.target)) {
        setIsMenuOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isMenuOpen]);

  useEffect(() => {
    const desktopQuery = window.matchMedia('(min-width: 992px)');

    function handleScreenChange(event) {
      if (event.matches) {
        setIsMenuOpen(false);
      }
    }

    desktopQuery.addEventListener('change', handleScreenChange);

    return () => {
      desktopQuery.removeEventListener('change', handleScreenChange);
    };
  }, []);

  function closeMenu() {
    setIsMenuOpen(false);
  }

  function handleHeaderBlur(event) {
    // Close the mobile menu when keyboard focus leaves the header.
    if (!event.currentTarget.contains(event.relatedTarget)) {
      closeMenu();
    }
  }

  function handleSectionNavigation(event, href) {
    // Preserve opening links in another tab or window.
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const section = document.getElementById(href.slice(1));

    if (section) {
      if (!section.hasAttribute('tabindex')) {
        section.setAttribute('tabindex', '-1');

        section.addEventListener(
          'blur',
          () => section.removeAttribute('tabindex'),
          { once: true },
        );
      }

      section.focus({ preventScroll: true });
    }

    closeMenu();
  }

  return (
    <header
      ref={headerRef}
      className="public-header"
      onBlur={handleHeaderBlur}
    >
      <a
        className="vh-skip-link"
        href="#main-content"
        onClick={(event) =>
          handleSectionNavigation(event, '#main-content')
        }
      >
        Skip to main content
      </a>

      <div className="vh-container public-header__inner">
        <a
          href="#home-title"
          className="public-header__brand"
          aria-label="Virtual Healthcare Platform home"
          onClick={(event) =>
            handleSectionNavigation(event, '#home-title')
          }
        >
          <BrandMark />

          <span className="public-header__brand-copy">
            <span className="public-header__brand-name">
              Virtual Healthcare
            </span>

            <span className="public-header__brand-caption">
              Platform
            </span>
          </span>
        </a>

        <button
          ref={menuButtonRef}
          type="button"
          className="public-header__menu-toggle"
          aria-label={
            isMenuOpen ? 'Close navigation' : 'Open navigation'
          }
          aria-expanded={isMenuOpen}
          aria-controls="public-navigation"
          onClick={() => setIsMenuOpen((previous) => !previous)}
        >
          {isMenuOpen ? (
            <X size={24} aria-hidden="true" />
          ) : (
            <Menu size={24} aria-hidden="true" />
          )}
        </button>

        <nav
          id="public-navigation"
          className={`public-header__navigation${
            isMenuOpen ? ' is-open' : ''
          }`}
          aria-label="Main navigation"
        >
          <ul className="public-header__links">
            {navigationItems.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  onClick={(event) =>
                    handleSectionNavigation(event, item.href)
                  }
                >
                  {item.label}
                </a>
              </li>
            ))}
            <li><Link to="/emergency-help" onClick={closeMenu}>Emergency Help</Link></li>
          </ul>

          {isCheckingSession ? (
            <button
              type="button"
              className="vh-button vh-button--primary public-header__action"
              disabled
              aria-busy="true"
            >
              Checking…
            </button>
          ) : (
            <Link
              to={
                isAuthenticated || status === 'error'
                  ? defaultAccountPath(user)
                  : '/login'
              }
              className="vh-button vh-button--primary public-header__action"
              onClick={closeMenu}
            >
              {isAuthenticated
                ? 'My account'
                : status === 'error'
                  ? 'Account access'
                  : 'Log in'}
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
