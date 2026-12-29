import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight, ClipboardCheck, HeartPulse } from 'lucide-react';
import { apiRequest } from '../../api/apiClient.js';
import AssessmentSteps from './AssessmentSteps.jsx';
import SymptomPicker from './SymptomPicker.jsx';

const inlineQuestionCodes = ['coughKind', 'feverDuration'];

function relevantQuestions(catalog, form) {
  return catalog.questionnaire.filter((question) =>
    (!question.when.length || question.when.includes('*') || question.when.some((code) => form.symptoms.includes(code))) &&
    (!question.showWhen || question.showWhen.values.includes(form.details[question.showWhen.code])));
}
export default function GuidedAssessment({ catalog, onComplete }) {
  const [form, setForm] = useState({ age: '', days: '', severity: '', symptoms: [], details: {}, symptomDetails: {}, careContext: 'none' });
  const [answeredInPicker, setAnsweredInPicker] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [warningAnswer, setWarningAnswer] = useState('');
  const [step, setStep] = useState(0);
  const [review, setReview] = useState(false);
  const [consent, setConsent] = useState(false);
  const [creationKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const heading = useRef(null);
  useEffect(() => { if (step > 0 || review) heading.current?.focus(); }, [step, review]);
  const activeQuestions = relevantQuestions(catalog, form);
  const questions = activeQuestions.filter(({ code, when }) => !answeredInPicker.includes(code) && !when.includes('*'));
  const symptomQuestions = activeQuestions.filter(({ when }) => when.includes('*'));
  const phaseTwoSections = catalog.symptoms.filter(({ code }) => form.symptoms.includes(code));
  const phaseTwoCount = questions.length + (phaseTwoSections.length ? 1 : 0);
  // Step 1 contains symptom-wise sections, then individual follow-up questions.
  const safetyStep = questions.length + 2;
  const isSafetyCheck = step === safetyStep;
  const question = questions[step - 2];
  const flags = Object.fromEntries(catalog.emergency.map(({ code }) =>
    [code, warningAnswer === 'unsure' ? 'unsure' : warnings.includes(code) ? 'yes' : 'no']));
  const hasCriticalAnswer = ((isSafetyCheck || review) && Object.values(flags).includes('yes')) ||
    form.details.coughKind === 'blood' || form.details.breathing === 'severe';
  const stage = review || isSafetyCheck ? 3 : step === 0 ? 1 : 2;

  function editFrom(index) {
    setError('');
    setConsent(false);
    setReview(false);
    setStep(index);
  }
  function prune(next) {
    const active = relevantQuestions(catalog, next);
    return {
      ...next,
      details: Object.fromEntries(Object.entries(next.details).filter(([code, value]) => value && active.some((item) => item.code === code))),
      symptomDetails: Object.fromEntries(catalog.symptomDetails.filter(({ key, symptom }) => next.symptomDetails[key] && next.symptoms.includes(symptom))
        .map(({ key }) => [key, next.symptomDetails[key]])),
    };
  }
  function toggle(code) {
    setForm((old) => prune({ ...old, symptoms: old.symptoms.includes(code) ? old.symptoms.filter((item) => item !== code) : [...old.symptoms, code] }));
  }
  function setAnswer(collection, key, value) {
    setForm((old) => prune({ ...old, [collection]: { ...old[collection], [key]: value } }));
  }
  function chooseWarning(code) {
    setError('');
    setWarnings((old) => old.includes(code) ? old.filter((item) => item !== code) : [...old, code]);
  }
  async function submit(event) {
    event.preventDefault();
    if (lock.current) return;
    if (step === 0 && !form.symptoms.length) { setError('Select at least one symptom.'); return; }
    if (isSafetyCheck && (!warningAnswer || (warningAnswer === 'yes' && warnings.length === 0))) {
      setError(warningAnswer === 'yes' ? 'Select the warning sign that applies, or change your answer above.' : 'Choose an answer for the safety check.');
      return;
    }
    setError('');
    if (!review) {
      if (step === 0) setAnsweredInPicker(inlineQuestionCodes.filter((code) => form.details[code]));
      if (isSafetyCheck) setReview(true);
      else setStep((old) => old + 1);
      return;
    }
    if (!consent) { setError('Please confirm before saving your assessment.'); return; }
    lock.current = true; setBusy(true);
    try {
      const data = await apiRequest('/symptoms', { method: 'POST', body: { ...form, age: Number(form.age), days: Number(form.days), flags, answers: {}, creationKey, consent } });
      onComplete(data.assessment);
    } catch (failure) {
      setError(failure.message);
      if (!failure.status || failure.status >= 500 || failure.status === 409) setUncertain(true);
    } finally { lock.current = false; setBusy(false); }
  }
  const title = review ? 'Review your answers' : step === 0 ? 'What is bothering you?' : isSafetyCheck ? 'Final safety check' : step === 1 && phaseTwoSections.length ? 'Questions about your symptoms' : question?.label;
  return <form className="sc-card sc-guided" onSubmit={submit}>
    <AssessmentSteps current={stage} />
    <div className="sc-step-heading"><span className="sc-eyebrow">{!review && step > 0 && !isSafetyCheck ? `Follow-up ${step} of ${phaseTwoCount}` : `Stage ${stage} of 4`}</span><span>{review ? <ClipboardCheck size={20} aria-hidden="true" /> : <HeartPulse size={20} aria-hidden="true" />}</span></div>
    <h2 ref={heading} tabIndex={-1}>{title}</h2>
    {step === 0 && !review && <p>Select your symptoms and add any details you know.</p>}
    {isSafetyCheck && !review && <p>Before reviewing your answers, tell us if you are also experiencing any of these warning signs.</p>}
    {hasCriticalAnswer && <div className="sc-care-next" role="alert"><strong>These signs need immediate medical attention.</strong><p>Contact your local emergency service or nearest emergency department now.</p><Link to="/emergency-help">Open Emergency Help</Link></div>}
    {error && <p className="sc-error" role="alert">{error}</p>}
    {uncertain && <p role="status">Your answers are locked because the response was uncertain. Retry the same assessment or check History.</p>}
    <fieldset disabled={busy || uncertain}>
      <legend className="visually-hidden">{title}</legend>
      {review ? <>
        <div className="sc-review-summary"><p>Age <strong>{form.age}</strong></p><p>Duration <strong>{form.days} day(s)</strong></p><p>Severity <strong>{form.severity}</strong></p></div>
        {form.careContext !== 'none' && <p><strong>Additional care context:</strong> {form.careContext === 'cancer-diagnosed' ? 'I have an existing cancer diagnosis' : 'I want to discuss a cancer-related concern'}. This is self-reported.</p>}
        <p><strong>Your symptoms:</strong> {catalog.symptoms.filter((item) => form.symptoms.includes(item.code)).map((item) => item.label).join(', ')}</p>
        <div className="sc-toolbar">
          <button type="button" onClick={() => editFrom(0)}>Edit symptoms</button>
          <button type="button" onClick={() => editFrom(1)}>Edit follow-up answers</button>
          <button type="button" onClick={() => editFrom(safetyStep)}>Edit safety answers</button>
        </div>
        <details><summary>Review selected options</summary><ul><li>Warning signs: {warningAnswer === 'no' ? 'None reported' : warningAnswer === 'unsure' ? 'Not sure' : catalog.emergency.filter((item) => warnings.includes(item.code)).map((item) => item.label).join('; ')}</li>{activeQuestions.filter((item) => form.details[item.code]).map((item) => <li key={item.code}>{item.label} <strong>{item.options.find((choice) => choice.value === form.details[item.code])?.label}</strong></li>)}
          {catalog.symptomDetails.filter(({ key }) => form.symptomDetails[key]).map(({ key, label }) =>
            <li key={key}>{label} <strong>{form.symptomDetails[key]}</strong></li>)}
        </ul></details>
        <label className="sc-check"><input type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>I agree to save these answers in my private assessment history. A doctor must evaluate any possible concern.</span></label>
      </> : step === 0 ? <>
        <SymptomPicker catalog={catalog} form={form} inlineQuestionCodes={inlineQuestionCodes} onToggle={toggle}
          onDetail={(key, value) => setAnswer('symptomDetails', key, value)}
          onGuidedAnswer={(key, value) => setAnswer('details', key, value)} />
        <div className="sc-fields">
          <label>Age in years<input type="number" required min="0" max="120" step="1" value={form.age} onChange={(event) => setForm({ ...form, age: event.target.value })} /></label>
          <label>Duration in days (0 = today)<input type="number" required min="0" max="365" step="1" value={form.days} onChange={(event) => setForm({ ...form, days: event.target.value })} /></label>
          <label>How much do symptoms affect you?<select required value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value })}><option value="">Choose an option</option><option value="mild">Mild — usual activities mostly possible</option><option value="moderate">Moderate — some activities affected</option><option value="severe">Severe — usual activities very difficult</option></select></label>
        </div>
        <label className="sc-context-field">Additional care context (optional)<select value={form.careContext} onChange={(event) => setForm({ ...form, careContext: event.target.value })}><option value="none">No additional concern</option><option value="cancer-concern">I want to discuss a cancer-related concern</option><option value="cancer-diagnosed">I have an existing cancer diagnosis</option></select><small>This helps suggest a specialty; it does not diagnose cancer or replace your treating team.</small></label>
      </> : isSafetyCheck ? <>
        {warningAnswer !== 'yes' && <ul>{catalog.emergency.map(({ code, label }) => <li key={code}>{label}</li>)}</ul>}
        <div className="sc-options">
          {[['no', 'No, none of these'], ['unsure', 'I am not sure'], ['yes', 'Yes, one or more']].map(([value, label]) =>
            <label key={value} className={`sc-option${warningAnswer === value ? ' is-selected' : ''}`}>
              <input type="radio" name="warning-answer" value={value} checked={warningAnswer === value} onChange={() => {
                setWarningAnswer(value);
                setWarnings([]);
                setError('');
              }} />
              <strong>{label}</strong>
            </label>)}
        </div>
        {warningAnswer === 'yes' && <fieldset className="sc-options sc-warning-options">
          <legend>Select the warning signs you are experiencing</legend>
          {catalog.emergency.map(({ code, label }) => <label key={code} className={`sc-option${warnings.includes(code) ? ' is-selected' : ''}`}>
            <input type="checkbox" checked={warnings.includes(code)} onChange={() => chooseWarning(code)} />
            <span><strong>{label}</strong></span>
          </label>)}
        </fieldset>}
      </> : step === 1 && phaseTwoSections.length ? <div className="sc-symptom-followups">
        {phaseTwoSections.map((symptom) => <section className="sc-symptom-followup" key={symptom.code}>
          <h3>{symptom.label}</h3>
        </section>)}
        <section className="sc-symptom-followup sc-shared-followups" aria-label="Questions for all selected symptoms">
          <h3>For all selected symptoms</h3>
          {symptomQuestions.map((item) => <label className="sc-context-field" key={item.code}>{item.label}
            <select value={form.details[item.code] ?? ''} onChange={(event) => setAnswer('details', item.code, event.target.value)}>
              <option value="">Choose an answer</option>{item.options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>)}
        </section>
      </div> : <div className="sc-options" key={question?.code}>
        {question.options.map((choice) => <label className={`sc-option${form.details[question.code] === choice.value ? ' is-selected' : ''}`} key={choice.value}><input type="radio" name={question.code} required value={choice.value} checked={form.details[question.code] === choice.value} onChange={() => setForm((old) => prune({ ...old, details: { ...old.details, [question.code]: choice.value } }))} /><span><strong>{choice.label}</strong>{choice.description && <small>{choice.description}</small>}</span></label>)}
      </div>}
    </fieldset>
    <div className="sc-toolbar sc-wizard-actions">
      {(step > 0 || review) && <button type="button" className="sc-back" disabled={busy || uncertain} onClick={() => { setError(''); if (review) setReview(false); else setStep((old) => old - 1); }}><ChevronLeft size={18} aria-hidden="true" />Back</button>}
      <button type="submit" disabled={busy}>{busy ? 'Preparing guidance…' : uncertain ? 'Retry same assessment' : review ? 'See assessment guidance' : 'Continue'}<ChevronRight size={18} aria-hidden="true" /></button>
    </div>
  </form>;
}
