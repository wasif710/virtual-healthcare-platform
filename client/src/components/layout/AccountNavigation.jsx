import { createContext, useContext, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';

import {
  Ambulance,
  BarChart3,
  ScrollText,
  Users,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ClipboardList,
  FileText,
  HeartPulse,
  House,
  LayoutDashboard,
  Map,
  Search,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from 'lucide-react';

import { useAuth } from '../../hooks/useAuth.js';

import '../../styles/account-layout.css';

const NavigationFilter = createContext('');

function SidebarLink({
  to,
  icon: Icon,
  children,
  onNavigate,
  end = false,
}) {
  const filter = useContext(NavigationFilter);
  if (!filter.split(/\s+/).every((word) => children.toLowerCase().includes(word))) return null;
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
  const [search, setSearch] = useState('');
  const filter = search.trim().toLowerCase();

  const isDoctor = user?.roles?.includes('doctor') ?? false;
  const isAdmin = user?.roles?.includes('admin') ?? false;

  function closeMenu() {
    setIsMenuOpen(false);
    setSearch('');
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      if (search) {
        setSearch('');
        return;
      }
      setIsMenuOpen(false);

      event.currentTarget
        .querySelector('.account-sidebar__toggle')
        ?.focus();
    }
  }

  const professionalNavigation = (
            <div className="account-sidebar__group">
              <p className="account-sidebar__group-title">
                Professional access
              </p>

              {!isDoctor && (
              <SidebarLink
                to="/doctor/application"
                icon={Stethoscope}
                onNavigate={closeMenu}
              >
                Doctor application
              </SidebarLink>

              )}
              {isDoctor && (
                <>
                  <SidebarLink to="/doctor/dashboard" icon={LayoutDashboard} onNavigate={closeMenu} end>Professional Dashboard</SidebarLink>
                  <SidebarLink
                    to="/doctor/availability"
                    icon={CalendarPlus}
                    onNavigate={closeMenu}
                  >
                    My Availability
                  </SidebarLink>

                  <SidebarLink
                    to="/doctor/consultations"
                    icon={ClipboardList}
                    onNavigate={closeMenu}
                  >
                    Patient consultations
                  </SidebarLink>

                  <SidebarLink to="/doctor/follow-ups" icon={CalendarCheck} onNavigate={closeMenu}>Follow-up Care</SidebarLink>
                  <SidebarLink to="/doctor/reports" icon={BarChart3} onNavigate={closeMenu}>Care Reports</SidebarLink>
                  <SidebarLink to="/doctor/prescriptions" icon={FileText} onNavigate={closeMenu}>Prescriptions</SidebarLink>
                  <SidebarLink to="/doctor/laboratory" icon={ClipboardList} onNavigate={closeMenu}>Laboratory Orders</SidebarLink>

                  <SidebarLink
                    to="/doctor/case-reviews"
                    icon={FileText}
                    onNavigate={closeMenu}
                  >
                    Clinical case reviews
                  </SidebarLink>

                  <SidebarLink
                    to="/doctor/home-visits"
                    icon={House}
                    onNavigate={closeMenu}
                  >
                    Assigned home visits
                  </SidebarLink>
                </>
              )}
            </div>

  );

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
              <strong>VHP</strong>
              <span>Virtual Healthcare Platform</span>
            </span>
          </Link>

          <button
            type="button"
            className="account-sidebar__toggle"
            aria-label={
              isMenuOpen
                ? 'Close account menu'
                : 'Open account menu'
            }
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
          <div className="account-sidebar__search">
            <Search size={17} aria-hidden="true" />
            <input type="search" aria-label="Find a workspace" placeholder="Find a workspace" value={search}
              onChange={(event) => setSearch(event.target.value)} />
          </div>
          <nav
            className="account-sidebar__navigation"
            aria-label="Account navigation"
          >
            <NavigationFilter.Provider value={filter}>
            {isDoctor && !isAdmin && professionalNavigation}
            {!isAdmin && <div className="account-sidebar__group">
              <p className="account-sidebar__group-title">
                Personal care
              </p>

              <SidebarLink
                to="/account"
                icon={UserRound}
                onNavigate={closeMenu}
              >
                My account
              </SidebarLink>

              <SidebarLink
                to="/my-health"
                icon={HeartPulse}
                onNavigate={closeMenu}
              >
                My Health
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

              <SidebarLink
                to="/consultations"
                icon={FileText}
                onNavigate={closeMenu}
              >
                My Consultations
              </SidebarLink>

              <SidebarLink to="/follow-ups" icon={CalendarCheck} onNavigate={closeMenu}>My Follow-up Care</SidebarLink>
              <SidebarLink to="/doctors-seen" icon={Stethoscope} onNavigate={closeMenu}>Doctors Seen</SidebarLink>
              <SidebarLink to="/prescriptions" icon={FileText} onNavigate={closeMenu}>My Prescriptions</SidebarLink>
              <SidebarLink to="/laboratory" icon={ClipboardList} onNavigate={closeMenu}>My Lab Orders</SidebarLink>
              <SidebarLink to="/payment-history" icon={ClipboardList} onNavigate={closeMenu}>Payment History</SidebarLink>
              <SidebarLink to="/insurance" icon={ShieldCheck} onNavigate={closeMenu}>Insurance Requests</SidebarLink>

              <SidebarLink
                to="/home-visits"
                icon={House}
                onNavigate={closeMenu}
              >
                Home Visits
              </SidebarLink>

              <SidebarLink
                to="/emergencies"
                icon={Ambulance}
                onNavigate={closeMenu}
              >
                Emergency simulation
              </SidebarLink>

              <SidebarLink
                to="/wellness"
                icon={BookOpen}
                onNavigate={closeMenu}
              >
                Health & Wellness
              </SidebarLink>

              <SidebarLink
                to="/disease-map"
                icon={Map}
                onNavigate={closeMenu}
              >
                Disease Heatmap
              </SidebarLink>

              <SidebarLink
                to="/symptom-checker"
                icon={Stethoscope}
                onNavigate={closeMenu}
              >
                Symptom Checker
              </SidebarLink>
            </div>}

            {!isDoctor && !isAdmin && professionalNavigation}

            {isAdmin && (
              <div className="account-sidebar__group">
                <p className="account-sidebar__group-title">
                  Administrator
                </p>

                <SidebarLink
                  to="/admin"
                  icon={ShieldCheck}
                  onNavigate={closeMenu}
                  end
                >
                  Administrator Dashboard
                </SidebarLink>

                <SidebarLink to="/admin/users" icon={Users} onNavigate={closeMenu}>Users & Access</SidebarLink>
                <SidebarLink
                  to="/admin/doctor-applications"
                  icon={ClipboardList}
                  onNavigate={closeMenu}
                >
                  Doctor applications
                </SidebarLink>

                <SidebarLink
                  to="/admin/home-visits"
                  icon={House}
                  onNavigate={closeMenu}
                >
                  Home Visit Oversight
                </SidebarLink>

                <SidebarLink
                  to="/admin/emergencies"
                  icon={Ambulance}
                  onNavigate={closeMenu}
                >
                  Dispatch simulation
                </SidebarLink>

                <SidebarLink
                  to="/admin/wellness"
                  icon={BookOpen}
                  onNavigate={closeMenu}
                >
                  Wellness & Advisories
                </SidebarLink>
                <SidebarLink to="/admin/heatmap" icon={Map} onNavigate={closeMenu}>Aggregated Heatmap</SidebarLink>
                <SidebarLink to="/admin/audit" icon={ScrollText} onNavigate={closeMenu}>Audit Log</SidebarLink>
                <SidebarLink to="/admin/reports" icon={BarChart3} onNavigate={closeMenu}>System Reports</SidebarLink>
                <SidebarLink to="/admin/insurance" icon={ShieldCheck} onNavigate={closeMenu}>Insurance Review</SidebarLink>
                <SidebarLink to="/admin/payment-reviews" icon={ShieldCheck} onNavigate={closeMenu}>Payment Reviews</SidebarLink>
                <SidebarLink to="/admin/pharmacy-requests" icon={ClipboardList} onNavigate={closeMenu}>Pharmacy Requests</SidebarLink>
                <SidebarLink to="/admin/account" icon={UserRound} onNavigate={closeMenu}>Administrator Account</SidebarLink>
              </div>
            )}
            </NavigationFilter.Provider>
            {filter && <p className="account-sidebar__no-results" role="status">No workspace matches.</p>}
          </nav>

          <div className="account-sidebar__bottom">
            <SidebarLink
              to="/"
              icon={House}
              onNavigate={closeMenu}
              end
            >
              Back to home
            </SidebarLink>

            <div className="account-sidebar__user">
              <span className="account-sidebar__avatar">
                <UserRound size={21} aria-hidden="true" />
              </span>

              <div className="account-sidebar__user-copy">
                <strong>{user?.fullName ?? 'Account'}</strong>

                <span>
                  {isAdmin ? 'Administrator' : [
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
