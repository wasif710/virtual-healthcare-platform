import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import {
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ClipboardList,
  HeartPulse,
  House,
  Search,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from 'lucide-react';

import { useAuth } from '../../hooks/useAuth.js';
import '../../styles/account-layout.css';

function SidebarLink({ to, icon: Icon, children, onNavigate, end = false }) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        `account-sidebar__link${isActive ? ' is-active' : ''}`
      }
    >
      <Icon size={20} aria-hidden="true" />
      <span>{children}</span>
    </NavLink>
  );
}

export default function AccountNavigation() {
  const { user } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const isDoctor = user.roles.includes('doctor');
  const isAdmin = user.roles.includes('admin');

  function closeMenu() {
    setIsMenuOpen(false);
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      setIsMenuOpen(false);

      const toggle = event.currentTarget.querySelector(
        '.account-sidebar__toggle',
      );

      toggle?.focus();
    }
  }

  return (
    <div className="account-shell">
      <a className="vh-skip-link" href="#main-content">
        Skip to main content
      </a>

      <aside
        className={`account-sidebar${isMenuOpen ? ' is-open' : ''}`}
        aria-label="Account sidebar"
        onKeyDown={handleKeyDown}
      >
        <div className="account-sidebar__top">
          <Link
            to="/"
            className="account-sidebar__brand"
            onClick={closeMenu}
          >
            <span className="account-sidebar__brand-icon">
              <HeartPulse size={25} aria-hidden="true" />
            </span>

            <span className="account-sidebar__brand-copy">
              <strong>Virtual Healthcare</strong>
              <span>Platform</span>
            </span>
          </Link>

          <button
            type="button"
            className="account-sidebar__toggle"
            aria-label={isMenuOpen ? 'Close account menu' : 'Open account menu'}
            aria-expanded={isMenuOpen}
            aria-controls="account-sidebar-content"
            onClick={() => setIsMenuOpen((previous) => !previous)}
          >
            <ChevronDown size={22} aria-hidden="true" />
          </button>
        </div>

        <div
          id="account-sidebar-content"
          className="account-sidebar__content"
        >
          <nav className="account-sidebar__navigation" aria-label="Account navigation">
            <div className="account-sidebar__group">
              <p className="account-sidebar__group-title">Personal care</p>

              <SidebarLink
                to="/account"
                icon={UserRound}
                onNavigate={closeMenu}
              >
                My account
              </SidebarLink>

              <SidebarLink
                to="/doctors"
                icon={Search}
                onNavigate={closeMenu}
              >
                Find Doctor
              </SidebarLink>

              <SidebarLink
                to="/appointments"
                icon={CalendarDays}
                onNavigate={closeMenu}
              >
                My Appointments
              </SidebarLink>
            </div>

            <div className="account-sidebar__group">
              <p className="account-sidebar__group-title">
                Professional access
              </p>

              <SidebarLink
                to="/doctor/application"
                icon={Stethoscope}
                onNavigate={closeMenu}
              >
                Doctor application
              </SidebarLink>

              {isDoctor && (
                <SidebarLink
                  to="/doctor/availability"
                  icon={CalendarPlus}
                  onNavigate={closeMenu}
                >
                  My Availability
                </SidebarLink>
              )}
            </div>

            {isAdmin && (
              <div className="account-sidebar__group">
                <p className="account-sidebar__group-title">
                  Administration
                </p>

                <SidebarLink
                  to="/admin"
                  icon={ShieldCheck}
                  onNavigate={closeMenu}
                  end
                >
                  Platform overview
                </SidebarLink>

                <SidebarLink
                  to="/admin/doctor-applications"
                  icon={ClipboardList}
                  onNavigate={closeMenu}
                >
                  Doctor applications
                </SidebarLink>
              </div>
            )}
          </nav>

          <div className="account-sidebar__bottom">
            <SidebarLink to="/" icon={House} onNavigate={closeMenu} end>
              Back to home
            </SidebarLink>

            <div className="account-sidebar__user">
              <span className="account-sidebar__avatar">
                <UserRound size={21} aria-hidden="true" />
              </span>

              <div className="account-sidebar__user-copy">
                <strong>{user.fullName}</strong>
                <span>
                  {[
                    'Personal account',
                    ...(isDoctor ? ['Doctor'] : []),
                    ...(isAdmin ? ['Administrator'] : []),
                  ].join(' / ')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </aside>

      <div className="account-shell__workspace">
        <Outlet />
      </div>
    </div>
  );
}