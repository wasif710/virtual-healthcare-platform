import {
  Component,
  Suspense,
  lazy,
  useEffect,
} from 'react';

import {
  Link,
  Route,
  Routes,
  useLocation,
} from 'react-router';

import PublicHeader from './components/layout/PublicHeader.jsx';
import PublicFooter from './components/layout/PublicFooter.jsx';
import AccountNavigation from './components/layout/AccountNavigation.jsx';

import ProtectedRoute from './components/auth/ProtectedRoute.jsx';
import GuestRoute from './components/auth/GuestRoute.jsx';
import AdminRoute from './components/auth/AdminRoute.jsx';
import DoctorRoute from './components/auth/DoctorRoute.jsx';

import './styles/public-layout.css';
import './styles/home.css';
import './styles/auth.css';
import './styles/account.css';

const HomePage = lazy(
  () => import('./pages/public/HomePage.jsx'),
);

const LoginPage = lazy(
  () => import('./pages/auth/LoginPage.jsx'),
);

const RegisterPage = lazy(
  () => import('./pages/auth/RegisterPage.jsx'),
);

const AccountPage = lazy(
  () => import('./pages/account/AccountPage.jsx'),
);

const MyHealthPage = lazy(
  () => import('./pages/health/MyHealthPage.jsx'),
);

const DoctorApplicationPage = lazy(
  () => import('./pages/doctor/DoctorApplicationPage.jsx'),
);

const DoctorDashboardPage = lazy(() => import('./pages/doctor/DoctorDashboardPage.jsx'));
const DoctorReportsPage = lazy(() => import('./pages/doctor/DoctorReportsPage.jsx'));
const DoctorsSeenPage = lazy(() => import('./pages/account/DoctorsSeenPage.jsx'));
const ClinicalDocumentsPage = lazy(() => import('./pages/care/ClinicalDocumentsPage.jsx'));
const AppointmentPaymentPage = lazy(() => import('./pages/billing/AppointmentPaymentPage.jsx'));
const PaymentHistoryPage = lazy(() => import('./pages/billing/PaymentHistoryPage.jsx'));
const EmergencyHelpPage = lazy(() => import('./pages/emergency/EmergencyHelpPage.jsx'));
const InsurancePage = lazy(() => import('./pages/billing/InsurancePage.jsx'));
const AdminPaymentReviewsPage = lazy(() => import('./pages/billing/AdminPaymentReviewsPage.jsx'));
const AdminPharmacyPage = lazy(() => import('./pages/admin/AdminPharmacyPage.jsx'));

const DoctorAvailabilityPage = lazy(
  () => import('./pages/doctor/DoctorAvailabilityPage.jsx'),
);

const AdminUsersPage = lazy(() => import('./pages/admin/AdminUsersPage.jsx'));
const AdminAuditPage = lazy(() => import('./pages/admin/AdminAuditPage.jsx'));
const AdminReportsPage = lazy(() => import('./pages/admin/AdminReportsPage.jsx'));
const AdminOverviewPage = lazy(
  () => import('./pages/admin/AdminOverviewPage.jsx'),
);

const AdminDoctorApplicationsPage = lazy(
  () => import('./pages/admin/AdminDoctorApplicationsPage.jsx'),
);

const FindDoctorPage = lazy(
  () => import('./pages/appointments/FindDoctorPage.jsx'),
);

const MyAppointmentsPage = lazy(
  () => import('./pages/appointments/MyAppointmentsPage.jsx'),
);

const ConsultationsPage = lazy(
  () => import('./pages/consultations/ConsultationsPage.jsx'),
);

const FollowUpPage = lazy(() => import('./pages/follow-up/FollowUpPage.jsx'));

const CarePage = lazy(
  () => import('./pages/care/CarePage.jsx'),
);

const EmergencyPage = lazy(
  () => import('./pages/emergency/EmergencyPage.jsx'),
);

const WellnessPage = lazy(
  () => import('./pages/wellness/WellnessPage.jsx'),
);

const DiseaseMapPage = lazy(
  () => import('./pages/disease-map/DiseaseMapPage.jsx'),
);

const SymptomCheckerPage = lazy(
  () => import('./pages/symptoms/SymptomCheckerPage.jsx'),
);

class PageErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <main
          id="main-content"
          className="vh-container vh-section"
          tabIndex={-1}
        >
          <h1 className="h3">This page could not be displayed</h1>

          <p>
            Check your connection and reload the page.
            Unsaved form text may be lost.
          </p>

          <button
            type="button"
            className="vh-button vh-button--primary"
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
        </main>
      );
    }

    return this.props.children;
  }
}

function PageLoading() {
  return (
    <div
      className="vh-container vh-section"
      role="status"
      aria-live="polite"
    >
      Loading page…
    </div>
  );
}

function Page({ children }) {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const destination = hash
        ? document.getElementById(hash.slice(1))
        : document.getElementById('main-content');

      if (!hash) {
        window.scrollTo({
          top: 0,
          left: 0,
          behavior: 'instant',
        });
      }

      if (!destination) return;

      if (!destination.hasAttribute('tabindex')) {
        destination.setAttribute('tabindex', '-1');

        destination.addEventListener(
          'blur',
          () => destination.removeAttribute('tabindex'),
          { once: true },
        );
      }

      destination.focus({ preventScroll: true });

      if (hash) {
        destination.scrollIntoView({ block: 'start' });
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [pathname, hash]);

  return children;
}

function Screen({ children }) {
  const { pathname } = useLocation();

  return (
    <PageErrorBoundary key={pathname}>
      <Suspense fallback={<PageLoading />}>
        <Page>{children}</Page>
      </Suspense>
    </PageErrorBoundary>
  );
}

function HomeScreen() {
  useEffect(() => {
    document.title = 'Virtual Healthcare Platform';
  }, []);

  return (
    <>
      <PublicHeader />
      <HomePage />
      <PublicFooter />
    </>
  );
}

function NotFoundPage() {
  useEffect(() => {
    document.title = 'Page not found | Virtual Healthcare Platform';
  }, []);

  return (
    <main
      id="main-content"
      className="vh-container vh-section text-center"
      tabIndex={-1}
      aria-labelledby="not-found-title"
    >
      <p className="auth-panel__eyebrow">
        404 | Page not found
      </p>

      <h1 id="not-found-title" className="h2">
        We could not find that page
      </h1>

      <p className="mt-3 mb-4">
        The address may be incorrect, or the page may have moved.
      </p>

      <Link to="/" className="vh-button vh-button--primary">
        Back to home
      </Link>
    </main>
  );
}

function screen(element) {
  return <Screen>{element}</Screen>;
}

export default function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={screen(<HomeScreen />)}
      />
      <Route path="/emergency-help" element={screen(<EmergencyHelpPage />)} />

      <Route element={<GuestRoute />}>
        <Route
          path="/login"
          element={screen(<LoginPage />)}
        />

        <Route
          path="/register"
          element={screen(<RegisterPage />)}
        />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AccountNavigation />}>
          <Route
            path="/account"
            element={screen(<AccountPage />)}
          />

          <Route
            path="/my-health"
            element={screen(<MyHealthPage />)}
          />

          <Route
            path="/doctors"
            element={screen(<FindDoctorPage />)}
          />

          <Route
            path="/appointments"
            element={screen(<MyAppointmentsPage />)}
          />
          <Route path="/doctors-seen" element={screen(<DoctorsSeenPage />)} />
          <Route path="/prescriptions" element={screen(<ClinicalDocumentsPage key="patient-prescriptions" />)} />
          <Route path="/laboratory" element={screen(<ClinicalDocumentsPage key="patient-laboratory" kind="lab" />)} />
          <Route path="/payments" element={screen(<AppointmentPaymentPage />)} />
          <Route path="/payment-history" element={screen(<PaymentHistoryPage />)} />
          <Route path="/insurance" element={screen(<InsurancePage key="patient-insurance" />)} />

          <Route
            path="/consultations"
            element={screen(
              <ConsultationsPage
                key="personal-consultations"
                perspective="patient"
              />,
            )}
          />

          <Route path="/follow-ups" element={screen(<FollowUpPage key="patient-followups" />)} />

          <Route
            path="/home-visits"
            element={screen(
              <CarePage
                key="patient-visits"
                scope="patient"
              />,
            )}
          />

          <Route
            path="/emergencies"
            element={screen(
              <EmergencyPage
                key="patient-emergencies"
                scope="patient"
              />,
            )}
          />

          <Route
            path="/wellness"
            element={screen(
              <WellnessPage
                key="reader-wellness"
                scope="reader"
              />,
            )}
          />

          <Route
            path="/disease-map"
            element={screen(<DiseaseMapPage />)}
          />

          <Route
            path="/symptom-checker"
            element={screen(<SymptomCheckerPage />)}
          />

          <Route
            path="/doctor/application"
            element={screen(<DoctorApplicationPage />)}
          />

          <Route element={<DoctorRoute />}>
            <Route path="/doctor/follow-ups" element={screen(<FollowUpPage key="doctor-followups" perspective="doctor" />)} />
            <Route path="/doctor/dashboard" element={screen(<DoctorDashboardPage />)} />
            <Route path="/doctor/reports" element={screen(<DoctorReportsPage />)} />
            <Route path="/doctor/prescriptions" element={screen(<ClinicalDocumentsPage key="doctor-prescriptions" perspective="doctor" />)} />
            <Route path="/doctor/laboratory" element={screen(<ClinicalDocumentsPage key="doctor-laboratory" perspective="doctor" kind="lab" />)} />
            <Route
              path="/doctor/availability"
              element={screen(<DoctorAvailabilityPage />)}
            />

            <Route
              path="/doctor/consultations"
              element={screen(
                <ConsultationsPage
                  key="professional-consultations"
                  perspective="doctor"
                />,
              )}
            />

            <Route
              path="/doctor/home-visits"
              element={screen(
                <CarePage
                  key="doctor-visits"
                  scope="doctor"
                />,
              )}
            />

            <Route
              path="/doctor/case-reviews"
              element={screen(
                <CarePage
                  key="doctor-reviews"
                  scope="doctor"
                  clinical
                />,
              )}
            />
          </Route>

          <Route element={<AdminRoute />}>
            <Route path="/admin/account" element={screen(<AccountPage />)} />
            <Route path="/admin/users" element={screen(<AdminUsersPage />)} />
            <Route path="/admin/audit" element={screen(<AdminAuditPage />)} />
            <Route path="/admin/reports" element={screen(<AdminReportsPage />)} />
            <Route path="/admin/insurance" element={screen(<InsurancePage key="admin-insurance" admin />)} />
            <Route path="/admin/payment-reviews" element={screen(<AdminPaymentReviewsPage />)} />
            <Route path="/admin/pharmacy-requests" element={screen(<AdminPharmacyPage />)} />
            <Route path="/admin/heatmap" element={screen(<DiseaseMapPage />)} />
            <Route
              path="/admin"
              element={screen(<AdminOverviewPage />)}
            />

            <Route
              path="/admin/doctor-applications"
              element={screen(<AdminDoctorApplicationsPage />)}
            />

            <Route
              path="/admin/home-visits"
              element={screen(
                <CarePage
                  key="admin-visits"
                  scope="admin"
                />,
              )}
            />

            <Route
              path="/admin/emergencies"
              element={screen(
                <EmergencyPage
                  key="admin-emergencies"
                  scope="admin"
                />,
              )}
            />

            <Route
              path="/admin/wellness"
              element={screen(
                <WellnessPage
                  key="admin-wellness"
                  scope="admin"
                />,
              )}
            />
          </Route>
        </Route>
      </Route>

      <Route
        path="*"
        element={screen(<NotFoundPage />)}
      />
    </Routes>
  );
}
