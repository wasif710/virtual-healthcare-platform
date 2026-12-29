import '../../styles/patient-workspace.css';
import { todayRange } from '../../utils/localDate.js';
import { VisitDocuments } from '../../components/health/VisitTimeline.jsx';
import WorkspaceHeader from '../../components/doctor/WorkspaceHeader.jsx';
import ConsultationChat from '../../components/appointments/ConsultationChat.jsx';
import { Stethoscope, CalendarDays } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import HistoryDateFilters from '../../components/reports/HistoryDateFilters.jsx';
import HistoryNavigation from '../../components/reports/HistoryNavigation.jsx';

import * as api from '../../api/consultationApi.js';
import { formatAppointmentTime } from '../../utils/appointmentFormatters.js';

import { consultationTiming } from '../../utils/consultationTiming.js';

import '../../styles/consultations.css';

const statusLabels = {
  scheduled: 'Scheduled',
  'in-progress': 'In progress',
  completed: 'Completed',
  'no-show': 'Consultation not started',
};

const fields = [
  { name: 'complaint', label: 'Presenting complaint', max: 2000 },
  { name: 'findings', label: 'Clinical findings', max: 4000 },
  { name: 'assessment', label: 'Assessment', max: 4000 },
  { name: 'advice', label: 'Advice and care plan', max: 4000 },
  { name: 'followUp', label: 'Follow-up plan', max: 2000 },
];

function DeviceCheck() {
  const [result, setResult] = useState('');
  const [checking, setChecking] = useState(false);
  async function check() {
    setChecking(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      stream.getTracks().forEach((track) => track.stop());
      setResult('Camera and microphone are accessible.');
    } catch {
      setResult('Camera or microphone unavailable. Check browser permissions and try again.');
    } finally {
      setChecking(false);
    }
  }
  return <div className="mt-3">
    <button type="button" disabled={checking} onClick={check} className="btn btn-outline-secondary">Check camera and microphone</button>
    {result && <p role="status">{result}</p>}
  </div>;
}

const blankSummary = {
  complaint: '',
  findings: '',
  assessment: '',
  advice: '',
  followUp: '',
  allergyReview: '',
};

function StatusBadge({ status }) {
  return (
    <span className={`consult-badge consult-badge--${status}`}>
      {statusLabels[status] || status}
    </span>
  );
}

function PriorityBadge({ priority }) {
  if (priority === 'emergency-warning') {
    return <span className="badge text-bg-danger ms-2">Emergency warning</span>;
  }

  if (priority === 'urgent') {
    return <span className="badge text-bg-warning ms-2">Priority review</span>;
  }

  return <span className="badge text-bg-light border ms-2">Standard review</span>;
}

const symptomLabels = {
  fever: 'Fever',
  cough: 'Cough',
  nose: 'Runny or blocked nose',
  throat: 'Sore throat',
  aches: 'Body aches',
  fatigue: 'Tiredness',
  headache: 'Headache',
  vomiting: 'Vomiting',
  diarrhoea: 'Diarrhoea',
  other: 'Other / unlisted symptoms',
};

const warningLabels = {
  breathing: 'Severe breathing difficulty',
  chest: 'Sudden chest pain or pressure',
  stroke: 'Possible stroke warning signs',
  swelling: 'Sudden mouth or throat swelling',
  consciousness: 'Confusion, collapse, or difficulty waking',
  severePain: 'Sudden severe pain',
  bloodVomit: 'Blood/green vomit or possible poisoning',
};

function AssessmentReport({ triage, compact = false }) {
  if (!triage) {
    return compact ? null : (
      <section className="consult-subsection mt-4">
        <h3 className="h5">Symptom assessment</h3>
        <p className="consult-note mb-0">
          No symptom assessment was linked to the health case shared for this booking.
        </p>
      </section>
    );
  }

  const presentation = triage.presentation || { tone: triage.level, title: triage.title, action: triage.action };
  const emergency = triage.level === 'emergency';
  const urgent = triage.level === 'urgent';
  const boxClass = emergency
    ? 'alert alert-danger'
    : presentation.tone === 'urgent'
      ? 'alert alert-warning'
      : 'alert alert-info';

  if (compact) {
    return (
      <div className={`${boxClass} mt-3 mb-0`}>
        <strong>{presentation.title}</strong>
        <p className="small mb-0 mt-1">{presentation.action}</p>
      </div>
    );
  }

  const reportedWarnings = Object.entries(triage.input?.flags || {})
    .filter(([, value]) => value === 'yes' || value === 'unsure')
    .map(([code, value]) => `${warningLabels[code] || code} (${value})`);

  const followUpAnswers = Object.entries(triage.input?.answers || {})
    .filter(([, value]) => value === 'yes' || value === 'unsure')
    .map(([code, value]) => `${code}: ${value}`);

  return (
    <section className="consult-subsection mt-4">
      <h3 className="h5">Shared symptom assessment</h3>
      <p className="small text-secondary">
        Patient-reported guidance. Confirm the history with the patient and make
        the final clinical decision.
      </p>

      <div className={boxClass} role={emergency ? 'alert' : 'status'}>
        <div className="d-flex align-items-center flex-wrap gap-2">
          <strong>{presentation.title}</strong>
          {presentation.tone === 'review' ? <span className="badge text-bg-info ms-2">{urgent ? 'Clinical review' : presentation.category === 'review' ? 'Specialist review' : 'Routine review'}</span> : <PriorityBadge
            priority={
              emergency ? 'emergency-warning' : urgent ? 'urgent' : 'standard'
            }
          />}
        </div>
        <p className="mb-0 mt-2">{presentation.action}</p>
        {emergency && (
          <p className="small mt-2 mb-0">
            This warning needs emergency-care guidance; the patient should not
            wait for a routine appointment.
          </p>
        )}
      </div>

      {triage.selectedOptions?.length > 0 && <details className="mb-3"><summary>Selected follow-up answers</summary><dl className="consult-metadata">{triage.selectedOptions.map((option) => <Fragment key={option.code}><dt>{option.question}</dt><dd>{option.answer}</dd></Fragment>)}</dl></details>}
      {presentation.contextLabel && <p className="consult-note"><strong>Patient-reported context:</strong> {presentation.contextLabel}. Confirm the history with the patient; this is not a generated diagnosis.</p>}
      <dl className="consult-metadata">
        <dt>Severity reported</dt>
        <dd>{triage.input?.severity || 'Not available'}</dd>
        <dt>Duration reported</dt>
        <dd>
          {Number.isFinite(triage.input?.days)
            ? `${triage.input.days} day(s)`
            : 'Not available'}
        </dd>
        <dt>Age entered</dt>
        <dd>
          {Number.isFinite(triage.input?.age)
            ? triage.input.age
            : 'Not available'}
        </dd>
        <dt>Symptoms selected</dt>
        <dd>
          {(triage.input?.symptoms || [])
            .map((code) => symptomLabels[code] || code)
            .join(', ') || 'None recorded'}
        </dd>
      </dl>

      {reportedWarnings.length > 0 && (
        <div>
          <h4 className="h6">Warning signs reported</h4>
          <ul>
            {reportedWarnings.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {followUpAnswers.length > 0 && (
        <div>
          <h4 className="h6">Follow-up answers marked yes or unsure</h4>
          <ul>
            {followUpAnswers.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {triage.reasons?.length > 0 && (
        <div>
          <h4 className="h6">Reasons shown by the rule set</h4>
          <ul>
            {triage.reasons.map((reason, index) => (
              <li key={`${triage.matchedRules?.[index] || 'reason'}-${index}`}>
                {reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="small text-secondary mb-0">
        Assessment version {triage.ruleVersion || 'unavailable'} ·{' '}
        {triage.assessedAt
          ? formatAppointmentTime(triage.assessedAt)
          : 'time unavailable'}
      </p>
    </section>
  );
}

function QueueSummary({ summary }) {
  if (!summary) return null;

  return (
    <section className="consult-card mb-4" aria-label="Doctor priority queue summary">
      <h2 className="h5">Doctor priority queue</h2>
      <p className="small text-secondary">
        Shared rule-based assessments are shown first by urgency; scheduled time
        and booking time break ties. Review the report and make the clinical decision yourself.
      </p>
      <div className="d-flex flex-wrap gap-3">
        <span>
          <strong>{summary.emergencyWarnings}</strong> emergency warning(s)
        </span>
        <span>
          <strong>{summary.urgent}</strong> priority review(s)
        </span>
        <span>
          <strong>{summary.standard}</strong> standard review(s)
        </span>
        <span>
          <strong>{summary.total}</strong> scheduled consultation(s)
        </span>
      </div>
      <p className="small text-secondary mt-3 mb-0">
        Emergency warnings require emergency-care guidance and must not wait for
        a routine appointment.
      </p>
    </section>
  );
}

function ParticipantNames({ record }) {
  return (
    <dl className="consult-metadata mt-3">
      <dt>Patient</dt>
      <dd>{record.patient?.fullName || 'Patient name unavailable'}</dd>

      <dt>Doctor</dt>
      <dd>{record.doctor?.professionalName || 'Doctor name unavailable'}</dd>
    </dl>
  );
}

function Details({ item, perspective, onBack }) {
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [mustRefresh, setMustRefresh] = useState(false);
  const [summary, setSummary] = useState({ ...blankSummary });
  const [reviewed, setReviewed] = useState(false);
  const [absenceOpen, setAbsenceOpen] = useState(false);
  const [absenceReason, setAbsenceReason] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const submittingRef = useRef(false);
  const clockRef = useRef(null);
  const detailHeading = useRef(null);
  const isDoctor = perspective === 'doctor';

  useEffect(() => { detailHeading.current?.focus(); }, []);

  const hasDraft =
    isDoctor &&
    ((record?.status === 'in-progress' &&
      Object.values(summary).some((value) => value.trim())) ||
      (record?.status === 'scheduled' && Boolean(absenceReason.trim())));

  useEffect(() => {
    if (!hasDraft && !busy) return undefined;

    function warnBeforeLeaving(event) {
      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener('beforeunload', warnBeforeLeaving);

    return () => {
      window.removeEventListener('beforeunload', warnBeforeLeaving);
    };
  }, [hasDraft, busy]);

  useEffect(() => {
    function tick() {
      const clock = clockRef.current;
      setNow(clock ? clock.serverTime + performance.now() - clock.receivedAt : Date.now());
    }
    const timer = window.setInterval(tick, 250);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const data = await api.getConsultation(item.slotId, item.bookingId, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const serverTime = Date.parse(data.record.serverNow);
        if (Number.isFinite(serverTime)) {
          clockRef.current = { serverTime, receivedAt: performance.now() };
          setNow(serverTime);
        }
        setRecord(data.record);
        setLoadError('');
        setActionError('');
        setMustRefresh(false);
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(error.message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [item.slotId, item.bookingId, reload]);

  useEffect(() => {
    const shouldRefresh = record?.status === 'scheduled' || (!isDoctor && record?.status === 'in-progress');
    if (!shouldRefresh || hasDraft || mustRefresh) return undefined;
    const timer = window.setInterval(() => {
      if (!submittingRef.current) setReload((value) => value + 1);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [record?.status, hasDraft, mustRefresh, isDoctor]);

  function refresh() {
    if (submittingRef.current) return;

    setLoading(true);
    setLoadError('');
    setNotice('');
    setReload((value) => value + 1);
  }

  function back() {
    if (busy) return;

    if (
      !hasDraft ||
      window.confirm('Discard the unsaved draft and return to the list?')
    ) {
      onBack();
    }
  }

  async function act(action, payload) {
    if (
      submittingRef.current ||
      !record ||
      loading ||
      loadError ||
      mustRefresh
    ) {
      return;
    }

    submittingRef.current = true;
    setBusy(true);
    setActionError('');
    setNotice('');

    try {
      let data;

      if (action === 'start') {
        data = await api.startConsultation(
          record.slotId,
          record.bookingId,
          record.version,
        );
      } else if (action === 'complete') {
        data = await api.completeConsultation(
          record.slotId,
          record.bookingId,
          record.version,
          payload,
        );
      } else {
        data = await api.markConsultationNoShow(
          record.slotId,
          record.bookingId,
          record.version,
          payload,
        );
      }

      // Mutation responses contain current clinical data.
      // Keep names obtained from the authorized detail response.
      setRecord((previous) => ({
        ...previous,
        ...data.record,
      }));

      setAbsenceOpen(false);
      setNotice(
        action === 'start'
          ? 'Consultation started.'
          : action === 'complete'
            ? 'Consultation completed. The patient can view the summary.'
            : 'Consultation recorded as not started.',
      );
    } catch (error) {
      setActionError(error.message || 'The action could not be confirmed.');

      if (!error.status || error.status === 409 || error.status >= 500) {
        setMustRefresh(true);
      }
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  function complete(event) {
    event.preventDefault();

    const cleaned = Object.fromEntries(
      fields.map((field) => [field.name, summary[field.name].trim()]),
    );

    const invalid = fields.find(
      (field) => cleaned[field.name].length < 10,
    );

    if (invalid) {
      setActionError(`${invalid.label} needs at least 10 characters.`);
      return;
    }

    if (!reviewed) {
      setActionError('Confirm that you reviewed the summary.');
      return;
    }

    const allergyReview = summary.allergyReview.trim();
    if (allergyReview) cleaned.allergyReview = allergyReview;
    void act('complete', cleaned);
  }

  function markAbsent(event) {
    event.preventDefault();

    if (absenceReason.trim().length < 10) {
      setActionError('Enter a reason of at least 10 characters.');
      return;
    }

    void act('no-show', absenceReason.trim());
  }

  const disabled = busy || loading || Boolean(loadError) || mustRefresh;

  const { canStart, canMarkAbsent, canJoinZoom } = consultationTiming(record, now);

  return (
    <>
      <button
        type="button"
        className="btn btn-outline-secondary mb-3"
        disabled={busy}
        onClick={back}
      >
        Back to consultations
      </button>

      <section className="consult-card" aria-busy={loading || busy}>
        <div className="consult-heading">
          <h2 className="h4 mb-0" ref={detailHeading} tabIndex={-1}>Consultation details</h2>
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            disabled={busy || loading}
            onClick={refresh}
          >
            Refresh status
          </button>
        </div>

        {loading && <p role="status">Loading current details…</p>}

        {loadError && (
          <p className="alert alert-danger" role="alert">
            {loadError}
          </p>
        )}

        {actionError && (
          <div className="alert alert-danger" role="alert">
            {actionError}
            {mustRefresh && (
              <p className="mt-2 mb-0">
                Refresh status before another action. Draft text stays in this
                open form.
              </p>
            )}
          </div>
        )}

        {notice && (
          <p className="alert alert-success" role="status">
            {notice}
          </p>
        )}

        {record && (
          <>
            <StatusBadge status={record.status} />
            {record.status === 'scheduled' && Date.parse(record.startsAt) > Date.parse(record.serverNow) && Date.parse(record.startsAt) - Date.parse(record.serverNow) <= 86400000 && (
              <p className="small mt-2" role="status">Reminder: this consultation is within the next 24 hours.</p>
            )}
            <ParticipantNames record={record} />

            <p className="mb-1">
              <strong>{formatAppointmentTime(record.startsAt)}</strong>
            </p>
            <p className="text-secondary small">
              {record.mode === 'online' ? 'Online' : 'In person'}
              {' · Pakistan time'}
            </p>

            {record.mode === 'online' &&
              canJoinZoom &&
              ['scheduled', 'in-progress'].includes(record.status) && (
                <section
                  className="consult-subsection mt-4"
                  aria-label="Video consultation"
                >
                  <h3 className="h5">Your Zoom consultation</h3>
                  <p className="small text-secondary">
                    This private meeting was created automatically for this
                    confirmed appointment.
                  </p>
                  <a
                    className="vh-button vh-button--primary"
                    href={record.zoomJoinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Join or rejoin Zoom
                  </a>
                  <p className="small text-secondary mt-2 mb-0">
                    Zoom opens in a new tab or the Zoom app. Only share this
                    link with the other booked participant.
                  </p>
                </section>
              )}

            {record.mode === 'online' &&
              record.status === 'scheduled' &&
              !canJoinZoom && (
                <p className="consult-note mt-3">
                  {canMarkAbsent
                    ? record.doctorMarksNoShow ? 'The start window has ended. The assigned doctor can record a no-show.' : 'The start window has ended. Refresh to check the consultation status.'
                    : isDoctor ? 'Select Start consultation when ready to unlock Zoom for both participants.' : 'Waiting for doctor. Join Zoom becomes available here when your doctor starts the consultation.'}
                </p>
              )}

            {record.mode === 'online' && record.status === 'scheduled' && <DeviceCheck />}

            {record.mode === 'online' && ['in-progress', 'completed'].includes(record.status) && (
              <ConsultationChat record={record} />
            )}

            <h3 className="h6 mt-4">Reason for consultation</h3>
            <p className="consult-prose">{record.reason}</p>

            {record.sharedCase ? (
              <section className="consult-shared-case">
                <p className="small text-secondary">
                  Health case shared at booking
                </p>

                <h3 className="h6">{record.sharedCase.title}</h3>
                <p className="consult-prose">
                  {record.sharedCase.description}
                </p>

                <dl className="consult-metadata">
                  <dt>Concern type</dt>
                  <dd>{record.sharedCase.concernType}</dd>

                  <dt>Clinical status when shared</dt>
                  <dd>{record.sharedCase.clinicalStatusAtSharing}</dd>

                  {record.sharedCase.symptomsStartedOn && (
                    <>
                      <dt>Symptoms started</dt>
                      <dd>{record.sharedCase.symptomsStartedOn}</dd>
                    </>
                  )}
                </dl>

                <p className="small text-secondary mb-0">
                  This is the booking-time copy, not the current editable health
                  case.
                </p>
              </section>
            ) : (
              <p className="consult-note">
                No health case was attached to this booking.
              </p>
            )}

            {isDoctor && <AssessmentReport triage={record.triage} />}

            {record.status === 'completed' && (
              <section className="consult-subsection">
                <h3 className="h5">Consultation summary</h3>
                {record.consultation.summary?.allergyReview && <div className="consult-summary-section">
                  <h4 className="h6">Allergies · Reviewed by doctor</h4>
                  <p className="consult-prose">{record.consultation.summary.allergyReview}</p>
                </div>}

                <p className="small text-secondary">
                  Completed{' '}
                  {formatAppointmentTime(record.consultation.completedAt)}
                </p>

                {fields.map((field) => (
                  <div key={field.name} className="consult-summary-section">
                    <h4 className="h6">{field.label}</h4>
                    <p className="consult-prose">
                      {record.consultation.summary?.[field.name] ||
                        'Not recorded'}
                    </p>
                  </div>
                ))}

                <p className="consult-note">
                  Consultation completion does not automatically close the
                  health case or mark the condition resolved.
                </p>
              </section>
            )}

            {record.status === 'no-show' && (
              <section className="consult-subsection">
                <h3 className="h6">Consultation timing record</h3>
                <p className="consult-prose">
                  {record.consultation.noShowReason}
                </p>
              </section>
            )}

            {!isDoctor &&
              ['scheduled', 'in-progress'].includes(record.status) && (
                <p className="consult-note mt-4">
                  The doctor&apos;s final summary will appear here after the
                  consultation is completed. Refresh to check its status.
                </p>
              )}

            {isDoctor && record.status === 'scheduled' && (
              <section className="consult-subsection">
                <h3 className="h5">Doctor actions</h3>
                <p className="small text-secondary">
                  {record.doctorMarksNoShow
                    ? 'Start when ready. After the no-show cutoff you can record an unstarted consultation as a no-show.'
                    : 'Start when ready. An unstarted consultation is automatically recorded as not started after the cutoff.'}
                </p>

                <div className="consult-actions">
                  <button
                    type="button"
                    className="vh-button vh-button--primary"
                    disabled={disabled || !canStart}
                    onClick={() => void act('start')}
                  >
                    {busy ? 'Saving…' : 'Start consultation'}
                  </button>

                  <button
                    type="button"
                    className="btn btn-outline-danger"
                    disabled={disabled || !canMarkAbsent}
                    onClick={() => setAbsenceOpen((value) => !value)}
                  >
                    Record consultation not started
                  </button>
                </div>

                {absenceOpen && (
                  <form onSubmit={markAbsent} className="mt-4">
                    <fieldset disabled={disabled}>
                      <label htmlFor="absence-reason" className="form-label">
                        Reason the consultation was not started
                      </label>
                      <textarea
                        id="absence-reason"
                        className="form-control"
                        rows={3}
                        required
                        minLength={10}
                        maxLength={500}
                        value={absenceReason}
                        onChange={(event) => setAbsenceReason(event.target.value)}
                      />
                      <p className="form-text">
                        This records that the consultation was not started within the allowed window.
                      </p>
                      <button
                        type="submit"
                        className="btn btn-outline-danger mt-2"
                      >
                        Confirm not started
                      </button>
                    </fieldset>
                  </form>
                )}
              </section>
            )}

            {!isDoctor && record.status === 'completed' && <section className="consult-subsection mt-4">
              <h3 className="h5">After your visit</h3>
              <VisitDocuments bookingId={record.bookingId} />
            </section>}

            {isDoctor && record.status === 'completed' && (
              <section className="workspace-info mt-4">
                <h3 className="h6">Continue the care plan</h3>
                <div className="d-flex flex-wrap gap-2">
                  <Link className="vh-button vh-button--outline" to={`/doctor/prescriptions?slotId=${record.slotId}&bookingId=${record.bookingId}`}>Draft prescription</Link>
                  <Link className="vh-button vh-button--outline" to={`/doctor/laboratory?slotId=${record.slotId}&bookingId=${record.bookingId}`}>Order a lab test</Link>
                  <Link className="vh-button vh-button--outline" to={`/doctor/follow-ups?slotId=${record.slotId}&bookingId=${record.bookingId}`}>Plan follow-up</Link>
                </div>
              </section>
            )}
            {isDoctor && record.status === 'in-progress' && (
              <form onSubmit={complete} className="consult-subsection">
                <h3 className="h5">Record consultation summary</h3>

                <p className="small text-secondary">
                  All fields are required. Drafts are not saved automatically.
                  Complete the summary before navigating to another page.
                </p>

                <fieldset disabled={disabled}>
                  {fields.map((field) => (
                    <div key={field.name} className="mb-3">
                      <label
                        htmlFor={`summary-${field.name}`}
                        className="form-label"
                      >
                        {field.label}
                      </label>
                      <textarea
                        id={`summary-${field.name}`}
                        className="form-control"
                        rows={4}
                        required
                        minLength={10}
                        maxLength={field.max}
                        value={summary[field.name]}
                        onChange={(event) => {
                          const value = event.target.value;
                          setSummary((previous) => ({
                            ...previous,
                            [field.name]: value,
                          }));
                          setReviewed(false);
                        }}
                      />
                    </div>
                  ))}

                  <label className="form-label mt-3 d-block">Allergy review (optional)
                    <textarea className="form-control" maxLength={1000} minLength={3} value={summary.allergyReview}
                      onChange={(event) => setSummary((previous) => ({ ...previous, allergyReview: event.target.value }))} />
                  </label>
                  <div className="form-check mb-3">
                    <input
                      id="summary-reviewed"
                      className="form-check-input"
                      type="checkbox"
                      required
                      checked={reviewed}
                      onChange={(event) => setReviewed(event.target.checked)}
                    />
                    <label
                      htmlFor="summary-reviewed"
                      className="form-check-label"
                    >
                      I reviewed the summary. Saving completes this
                      consultation and shares the summary with the patient.
                      This screen cannot edit a finalized summary.
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="vh-button vh-button--primary"
                    disabled={!reviewed}
                  >
                    {busy ? 'Saving…' : 'Complete consultation'}
                  </button>
                </fieldset>
              </form>
            )}
          </>
        )}
      </section>
    </>
  );
}

function RecordList({ perspective, status, page, onPage, onOpen, from, through }) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    records: [],
    total: 0,
    totalPages: 1,
    queueSummary: null,
  });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const data = await api.getConsultations({
          perspective,
          status,
          page,
          from,
          through,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const totalPages = Math.max(1, data.pagination.totalPages);

        if (page > totalPages) {
          onPage(totalPages);
          return;
        }

        setState({
          loading: false,
          error: '',
          records: data.records,
          total: data.pagination.total,
          totalPages,
          queueSummary: data.queueSummary || null,
        });
      } catch (error) {
        if (controller.signal.aborted) return;

        setState({
          loading: false,
          error: error.message,
          records: [],
          total: 0,
          totalPages: 1,
        });
      }
    }

    void load();
    return () => controller.abort();
  }, [perspective, status, page, onPage, from, through]);

  if (state.loading) {
    return <p role="status">Loading consultations…</p>;
  }

  if (state.error) {
    return (
      <p className="alert alert-danger" role="alert">
        {state.error} Use Refresh list to try again.
      </p>
    );
  }

  return (
    <>
      {perspective === 'doctor' && status === 'scheduled' && (
        <QueueSummary summary={state.queueSummary} />
      )}

      <p className="workspace-note">{state.total} consultations match this filter · Times shown in Pakistan time</p>

      {state.records.length === 0 && (
        <div className="consult-card">
          <h2 className="h5">No consultations found</h2>
          <p className="mb-0">
            Try another filter.
            {perspective === 'patient' && (
              <>
                {' '}
                You can <Link to="/doctors">book a doctor</Link> to begin.
              </>
            )}
          </p>
        </div>
      )}

      <div className="consult-doctors">
        {state.records.map((record) => (
          <article key={record.bookingId} className="consult-card">
            <StatusBadge status={record.status} />
            {record.status === 'scheduled' && Date.parse(record.startsAt) > Date.parse(record.serverNow) && Date.parse(record.startsAt) - Date.parse(record.serverNow) <= 86400000 && (
              <p className="small mt-2" role="status">Reminder: this consultation is within the next 24 hours.</p>
            )}
            {perspective === 'doctor' && (
              <PriorityBadge priority={record.priority || 'standard'} />
            )}

            <h2 className="h5 mt-3">
              {perspective === 'doctor'
                ? record.patient?.fullName || 'Patient name unavailable'
                : record.doctor?.professionalName || 'Doctor name unavailable'}
            </h2>

            <p className="consult-scheduled-time"><CalendarDays size={17} aria-hidden="true" />{formatAppointmentTime(record.startsAt)}</p>
            {perspective === 'doctor' && record.doctorMarksNoShow &&
              record.status === 'scheduled' && Date.parse(record.serverNow) > Date.parse(record.startCutoffAt) && (
                <p className="small text-secondary">No-show review available</p>
              )}
            <p className="small text-secondary">
              {record.mode === 'online' ? 'Online' : 'In person'}
              {' · '}
              {record.hasSharedCase
                ? 'Health case attached'
                : 'Booking reason available'}
            </p>

            <button
              type="button"
              className="vh-button vh-button--outline"
              onClick={() => onOpen(record)}
            >
              {perspective === 'doctor'
                ? 'Open consultation'
                : 'View details and summary'}
            </button>
          </article>
        ))}
      </div>

      {state.totalPages > 1 && (
        <nav className="consult-pagination" aria-label="Consultation pages">
          <button
            type="button"
            className="btn btn-outline-secondary"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
          >
            Previous
          </button>

          <span>
            Page {page} of {state.totalPages}
          </span>

          <button
            type="button"
            className="btn btn-outline-secondary"
            disabled={page >= state.totalPages}
            onClick={() => onPage(page + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </>
  );
}

export default function ConsultationsPage({ perspective = 'patient' }) {
  const [status, setStatus] = useState(
    perspective === 'doctor' ? 'scheduled' : 'all',
  );
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [dates, setDates] = useState(() => perspective === 'doctor' ? { from: '', through: '' } : todayRange());
  const [params, setParams] = useSearchParams();
  const slotId = params.get('slotId');
  const bookingId = params.get('bookingId');
  const validId = /^[a-f0-9]{24}$/i;
  const selected = validId.test(slotId ?? '') && validId.test(bookingId ?? '') ? { slotId, bookingId } : null;

  const isDoctor = perspective === 'doctor';
  const title = isDoctor ? 'Patient consultations' : 'My Consultations';

  useEffect(() => {
    document.title = `${title} | Virtual Healthcare`;
  }, [title]);

  return (
    <main
      id="main-content"
      className={`account-page${isDoctor ? ' doctor-workspace' : ' patient-workspace'}`}
      tabIndex={-1}
      aria-labelledby="consultations-title"
    >
      <div className="vh-container">
        {isDoctor ? <WorkspaceHeader id="consultations-title" title={title} description="Open assigned consultations, review shared cases and record outcomes." icon={Stethoscope} /> : (
        <header className="account-page__header">
          <div>
            <p className="account-page__eyebrow">
              {isDoctor ? 'Professional workspace' : 'Personal care'}
            </p>
            <h1 id="consultations-title">{title}</h1>
            <p className="account-page__description">
              {isDoctor
                ? 'Review upcoming consultations in priority order. Shared symptom reports are decision-support information, not diagnoses.'
                : 'View your consultations and the summaries saved by your doctors.'}
            </p>
          </div>
        </header>
        )}

        {!isDoctor && <HistoryNavigation />}

        {selected ? (
          <Details
            key={selected.bookingId}
            item={selected}
            perspective={perspective}
            onBack={() => {
              setParams({}, { replace: true });
              setReload((value) => value + 1);
            }}
          />
        ) : (
          <>
            <div className="consult-toolbar">
              <div>
                <label htmlFor="consultation-filter" className="form-label">
                  Consultation status
                </label>
                <select
                  id="consultation-filter"
                  className="form-select"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">All consultations</option>
                  {Object.entries(statusLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <HistoryDateFilters {...dates} resetRange={isDoctor ? undefined : todayRange} onApply={(range) => {
                setDates(range);
                setPage(1);
              }} />

              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => setReload((value) => value + 1)}
              >
                Refresh list
              </button>
            </div>

            <RecordList
              key={`${perspective}-${status}-${page}-${reload}-${dates.from}-${dates.through}`}
              perspective={perspective}
              status={status}
              page={page}
              onPage={setPage}
              {...dates}
              onOpen={(record) => setParams({ slotId: record.slotId, bookingId: record.bookingId })}
            />
          </>
        )}
      </div>
    </main>
  );
}
