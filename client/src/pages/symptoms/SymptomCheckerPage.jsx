import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { apiRequest } from '../../api/apiClient.js';

import GuidedAssessment from '../../components/symptoms/GuidedAssessment.jsx';
import SuggestedDoctors from '../../components/symptoms/SuggestedDoctors.jsx';
import AssessmentSteps from '../../components/symptoms/AssessmentSteps.jsx';

import '../../styles/symptom-checker.css';

function Result({ assessment, historical }) {
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState('');
  const [showDoctors, setShowDoctors] = useState(false);

  const lock = useRef(false);
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, [showDoctors]);
  const result = assessment.result;
  const presentation = result.presentation || { tone: result.level, title: result.title, action: result.action }; 
  const concern = result.matchedRules.includes('pattern:flu-like')
    ? 'Flu-like respiratory illness'
    : result.matchedRules.includes('pattern:cold-like')
      ? 'Cold-like respiratory illness'
      : result.matchedRules.includes('pattern:digestive')
        ? 'Digestive symptom pattern'
        : null;
  const emergency = result.level === 'emergency';
  const uncertainty = result.matchedRules.some((rule) => rule.startsWith('uncertain:'));

  async function saveCase() {
    if (lock.current || !confirmed) return;

    lock.current = true;
    setBusy(true);
    setMessage('');

    try {
      await apiRequest(
        `/symptoms/${assessment.id}/health-case`,
        {
          method: 'POST',
          body: { confirmed: true },
        },
      );

      setSaved(true);

      setMessage(
        'Saved in My Health as self-reported symptoms. '
        + 'It is not a confirmed diagnosis.',
      );
    } catch (error) {
      setMessage(
        `${error.message} You can retry this same save; `
        + 'it will not create another case.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (showDoctors && !emergency) return (
    <section className="sc-card" aria-labelledby="sc-doctors-title">
      <AssessmentSteps current={4} />
      <h2 id="sc-doctors-title" ref={heading} tabIndex={-1}>Find a suitable doctor</h2>
      <div className="sc-toolbar">
        <button type="button" onClick={() => setShowDoctors(false)}>Back to assessment guidance</button>
      </div>
      <SuggestedDoctors assessmentId={assessment.id} level={result.level} />
    </section>
  );

  return (
    <section
      className={`sc-card sc-result sc-result--${presentation.tone}`}
      aria-labelledby="sc-result-title"
    >
      {!historical && <AssessmentSteps current={3} />}
      <h2 id="sc-result-title" ref={heading} tabIndex={-1}>{emergency ? 'Emergency warning' : presentation.title}</h2>

      <p
        className="sc-action"
        role={result.level === 'emergency' ? 'alert' : 'status'}
      >
        {presentation.action}
      </p>
      {emergency ? <div className="sc-care-next" role="alert"><strong>Seek emergency medical help now.</strong><p>Your answers indicate a potentially serious warning sign.</p><ul>{result.reasons.map((reason, index) => <li key={result.matchedRules[index]}>{reason}</li>)}</ul><p>Contact local emergency services or visit the nearest emergency department. Do not wait for routine booking. Do not drive yourself if seriously unwell.</p><Link className="sc-button" to="/emergency-help">Open Emergency Help</Link></div> : <>
        {assessment.recommendedSpecialty && <p><strong>Suggested specialty</strong> · {assessment.recommendedSpecialty.label}</p>}
        <div className="sc-toolbar"><button type="button" onClick={() => setShowDoctors(true)}>See recommended doctors</button></div>
      </>}

      <p className="sc-muted">
        Recorded: {new Date(assessment.createdAt).toLocaleString('en-PK')}.
        {historical && ' This guidance reflects the answers saved at that time.'}
      </p>

      {presentation.focus && <div className="sc-concern"><h3>Reported concern</h3><p>{presentation.focus}</p>{presentation.contextLabel && <span>{presentation.contextLabel}. This is self-reported and requires clinician assessment.</span>}</div>}
      {concern && <div className="sc-concern"><h3>Possible concern</h3><p>{concern}</p><span>A doctor can confirm the cause after evaluating you.</span></div>}
      {!emergency && !concern && <div className="sc-concern"><h3>Possible concern</h3>
        <p>{uncertainty ? 'Some answers were uncertain, so the assessment could not suggest a specific concern.' : 'The answers did not match a specific supported symptom pattern.'}</p>
      </div>}

      <h3>Why this guidance appeared</h3>

      <ul>
        {result.reasons.map((reason, index) => (
          <li key={result.matchedRules[index]}>
            {reason}
          </li>
        ))}
      </ul>

      {result.explanations.length > 0 && (
        <>
          <h3>What this concern may mean</h3>

          {result.explanations.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </>
      )}

      <details>
        <summary>Reference material</summary>


        <ul>
          {result.sources.map((source) => (
            <li key={source.url}>
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer"
              >
                {source.title}
              </a>
            </li>
          ))}
        </ul>

        <p>
          Emergency numbers in linked UK articles are location-specific.
        </p>
      </details>

      <p className="sc-muted">Detailed evaluation and treatment ke liye apne doctor se consult karein.</p>

      <div className="sc-save">
        <h3>Keep a record in My Health</h3>

        <p>{result.level === 'emergency' ? 'This optional save must not delay seeking care.' : 'Save privately in My Health. You choose whether to share a case when booking.'}</p>

        <label className="sc-check">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={saved || busy}
            onChange={(event) => setConfirmed(event.target.checked)}
          />

          <span>
            I want to save these self-reported symptoms in My Health.
          </span>
        </label>

        <button
          type="button"
          disabled={!confirmed || busy || saved}
          onClick={saveCase}
        >
          {saved
            ? 'Saved'
            : busy
              ? 'Saving…'
              : 'Save to My Health'}
        </button>

        {saved && (
          <Link to="/my-health">
            Open My Health
          </Link>
        )}

        {message && <p role="status">{message}</p>}
      </div>
    </section>
  );
}

function History({ onOpen }) {
  const [page, setPage] = useState(1);
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    apiRequest(`/symptoms?page=${page}`, {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({
            ...data,
            page,
            revision,
          });
          setError('');
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setError(failure.message);
        }
      });

    return () => controller.abort();
  }, [page, revision]);

  const ready =
    state?.page === page &&
    state?.revision === revision;

  return (
    <section className="sc-card">
      <h2>Your assessment history</h2>

      <p>
        These are past answers and guidance, not a current health status.
      </p>

      {error && <p role="alert">{error}</p>}

      <button
        type="button"
        onClick={() => setRevision((value) => value + 1)}
      >
        Refresh history
      </button>

      {!ready && !error && (
        <p role="status">Loading…</p>
      )}

      {ready && (
        <>
          <div className="sc-history">
            {state.assessments.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => onOpen(item)}
              >
                <strong>{item.result.presentation?.title || item.result.title}</strong>
                <span>
                  {new Date(item.createdAt).toLocaleString('en-PK')}
                </span>
              </button>
            ))}
          </div>

          {!state.assessments.length && (
            <p>No assessments saved yet.</p>
          )}

          <div className="sc-toolbar">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((value) => value - 1)}
            >
              Previous
            </button>

            <span>
              Page {page} / {Math.max(1, state.pagination.totalPages)}
            </span>

            <button
              type="button"
              disabled={page >= state.pagination.totalPages}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export default function SymptomCheckerPage() {
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('new');
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    document.title = 'Symptom Checker | Virtual Healthcare';

    const controller = new AbortController();

    apiRequest('/symptoms/catalog', {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          setCatalog(data);
          setError('');
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setError(failure.message);
        }
      });

    return () => controller.abort();
  }, [reload]);

  function startNew() {
    if (
      tab === 'new' &&
      !result &&
      !window.confirm('Start again? Unsaved answers will be discarded.')
    ) {
      return;
    }

    setTab('new');
    setResult(null);
    setRevision((value) => value + 1);
  }

  function openHistory() {
    if (
      tab === 'new' &&
      !result &&
      !window.confirm('Open history? Unsaved answers will be discarded.')
    ) {
      return;
    }

    setTab('history');
    setResult(null);
  }

  return (
    <main
      id="main-content"
      className="sc-page"
      tabIndex={-1}
    >
      <header className="sc-hero">
        <span className="sc-eyebrow">
          SYMPTOM GUIDANCE · PRIVATE HISTORY
        </span>

        <h1>Symptom Checker</h1>

        <p>
          Answer a few questions, explore possible concerns and choose
          a doctor with a relevant specialty.
        </p>

      </header>

      <div className="sc-toolbar">
        <button type="button" onClick={startNew}>
          New assessment
        </button>

        <button type="button" onClick={openHistory}>
          History
        </button>
      </div>

      {error && (
        <div role="alert">
          <p>{error}</p>

          <button
            type="button"
            onClick={() => setReload((value) => value + 1)}
          >
            Retry loading
          </button>
        </div>
      )}

      {!catalog && !error && (
        <p role="status">Loading symptom questions…</p>
      )}

      {result ? (
        <Result
          key={result.id}
          assessment={result}
          historical={tab === 'history'}
        />
      ) : tab === 'history' ? (
        <History onOpen={setResult} />
      ) : (
        catalog && (
          <GuidedAssessment
            key={revision}
            catalog={catalog}
            onComplete={setResult}
          />
        )
      )}
    </main>
  );
}
