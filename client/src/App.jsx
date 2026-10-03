import { useEffect } from 'react';
import {
  Link,
  Route,
  Routes,
  useLocation,
} from 'react-router';

import PublicHeader from './components/layout/PublicHeader.jsx';
import PublicFooter from './components/layout/PublicFooter.jsx';

import ProtectedRoute from './components/auth/ProtectedRoute.jsx';
import GuestRoute from './components/auth/GuestRoute.jsx';

import HomePage from './pages/public/HomePage.jsx';
import LoginPage from './pages/auth/LoginPage.jsx';
import RegisterPage from './pages/auth/RegisterPage.jsx';
import AccountPage from './pages/account/AccountPage.jsx';

import './styles/public-layout.css';
import './styles/home.css';
import './styles/auth.css';
import './styles/account.css';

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
      <p className="auth-panel__eyebrow">404 · Page not found</p>

      <h1 id="not-found-title" className="h2">
        We couldn’t find that page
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

function App() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    // Move keyboard focus to the destination after route rendering.
    const frame = window.requestAnimationFrame(() => {
      const destination = hash
        ? document.getElementById(hash.slice(1))
        : document.getElementById('main-content');

      if (!hash) {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }

      if (!destination) return;

      const needsTabIndex = !destination.hasAttribute('tabindex');

      if (needsTabIndex) {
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

  return (
    <Routes>
      <Route path="/" element={<HomeScreen />} />

      <Route element={<GuestRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route path="/account" element={<AccountPage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default App;