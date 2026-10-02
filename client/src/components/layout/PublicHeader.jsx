import { useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import BrandMark from './BrandMark.jsx';

const navigationItems = [
  { label: 'Home', href: '#home-title' },
  { label: 'Our Services', href: '#care-services' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'FAQs', href: '#common-questions' },
];

function PublicHeader() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const headerRef = useRef(null);
  const menuButtonRef = useRef(null);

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

  function handleHeaderBlur(event) {
    // Close the menu when keyboard focus leaves the header.
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setIsMenuOpen(false);
    }
  }

  function handleSectionNavigation(event, href) {
    // Preserve normal browser behavior for opening a link in another tab.
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    setIsMenuOpen(false);

    const section = document.getElementById(href.slice(1));

    if (!section) return;

    // Move keyboard focus to the destination without overriding anchor scrolling.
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

  return (
    <header
      className="public-header"
      ref={headerRef}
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
          aria-label={isMenuOpen ? 'Close navigation' : 'Open navigation'}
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
          className={`public-header__navigation${isMenuOpen ? ' is-open' : ''}`}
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
          </ul>

          <a
            href="#care-services"
            className="vh-button vh-button--primary public-header__action"
            onClick={(event) =>
              handleSectionNavigation(event, '#care-services')
            }
          >
            Explore care
          </a>
        </nav>
      </div>
    </header>
  );
}

export default PublicHeader;