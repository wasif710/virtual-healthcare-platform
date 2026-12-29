import '../../styles/patient-workspace.css';
import { useEffect, useState } from 'react';
import { HeartPulse } from 'lucide-react';
import { Link } from 'react-router';

import { getHealthProfile } from '../../api/healthApi.js';
import HealthProfileForm from '../../components/health/HealthProfileForm.jsx';
import CreateHealthCaseForm from '../../components/health/CreateHealthCaseForm.jsx';
import HealthCaseList from '../../components/health/HealthCaseList.jsx';
import VisitTimeline, { LabReleaseNotices } from '../../components/health/VisitTimeline.jsx';
import HealthFeedback from '../../components/health/HealthFeedback.jsx';

import '../../styles/health.css';

export default function MyHealthPage() {
  const [profileReloadKey, setProfileReloadKey] = useState(0);
  const [caseRefreshKey, setCaseRefreshKey] = useState(0);

  const [profileState, setProfileState] = useState({
    loading: true,
    error: null,
    profile: null,
  });

  useEffect(() => {
    document.title = 'My Health | Virtual Healthcare Platform';
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadProfile() {
      setProfileState((previous) => ({
        ...previous,
        loading: true,
        error: null,
      }));

      try {
        const data = await getHealthProfile({
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        setProfileState({
          loading: false,
          error: null,
          profile: data.profile,
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setProfileState({
          loading: false,
          error,
          profile: null,
        });
      }
    }

    void loadProfile();

    return () => controller.abort();
  }, [profileReloadKey]);

  function reloadProfile() {
    setProfileReloadKey((previous) => previous + 1);
  }

  function handleProfileSaved(profile) {
    setProfileState({
      loading: false,
      error: null,
      profile,
    });
  }

  function handleCaseCreated() {
    setCaseRefreshKey((previous) => previous + 1);
  }

  return (
    <main
      id="main-content"
      className="vh-container health-page patient-workspace patient-health"
      tabIndex={-1}
      aria-labelledby="my-health-title"
    >
      <header className="health-page__header">
        <div className="health-page__icon">
          <HeartPulse size={28} aria-hidden="true" />
        </div>

        <div>
          <p className="health-eyebrow">Personal care</p>
          <h1 id="my-health-title">My Health</h1>
          <p>
            Your profile, care cases and visit history.
          </p>
          <Link to="/laboratory" className="vh-button vh-button--outline">Lab orders and reports</Link>
        </div>
      </header>

      <LabReleaseNotices />
      <VisitTimeline />

      <div className="health-workspace">
        <div className="health-workspace__profile">
          {profileState.loading && (
            <div className="health-card health-loading" role="status">
              Loading your health profile…
            </div>
          )}

          {!profileState.loading && profileState.error && (
            <section className="health-card" aria-label="Profile loading error">
              <HealthFeedback error={profileState.error} />

              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={reloadProfile}
              >
                Try loading profile again
              </button>
            </section>
          )}

          {!profileState.loading && !profileState.error && (
            <HealthProfileForm
              key={profileReloadKey}
              profile={profileState.profile}
              onSaved={handleProfileSaved}
              onReload={reloadProfile}
            />
          )}
        </div>

        <div className="health-workspace__cases">
          <CreateHealthCaseForm onCreated={handleCaseCreated} />

          <HealthCaseList
            key={caseRefreshKey}
            refreshKey={caseRefreshKey}
          />
        </div>
      </div>
    </main>
  );
}
