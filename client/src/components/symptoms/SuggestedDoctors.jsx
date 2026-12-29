import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { apiRequest } from '../../api/apiClient.js';
import DoctorBookingPanel from '../appointments/DoctorBookingPanel.jsx';
import { formatAppointmentTime, formatConsultationFee } from '../../utils/appointmentFormatters.js';
import { displayDoctorQualification } from '../../utils/doctorProfileDisplay.js';

export default function SuggestedDoctors({ assessmentId, level }) {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [specialty, setSpecialty] = useState('');
  const [selected, setSelected] = useState(null);
  useEffect(() => {
    if (level === 'emergency') return undefined;
    const controller = new AbortController();
    apiRequest(`/symptoms/${assessmentId}/doctors`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) { setState({ ...data, revision }); setError(''); }
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [assessmentId, level, revision]);
  if (level === 'emergency') return <Link className="sc-button" to="/emergency-help">Open Emergency Help</Link>;
  const ready = state?.revision === revision;
  const sameDay = level === 'urgent';
  const matchesSpecialty = (doctor) => !specialty || doctor.specialty === specialty;
  const doctors = ready ? state.doctors.filter(matchesSpecialty) : [];
  const laterDoctors = ready && sameDay ? (state.laterDoctors ?? []).filter(matchesSpecialty) : [];
  const withoutSlots = ready ? (state.withoutSlots ?? []).filter(matchesSpecialty).slice(0, 12) : [];
  function label(value) { return state?.specialties.find((item) => item.value === value)?.label || value; }
  return <section className="sc-save" aria-labelledby="suggested-title">
    <h3 id="suggested-title">Recommended doctors</h3>
    {ready && state.specialties.length > 0 && <p><strong>Suggested specialty</strong> · {state.specialties[0].label}</p>}
    <p>Matches use specialty and appointment availability. Earlier slots appear first within each specialty.</p>
    {sameDay && <p className="sc-muted">Today’s slots are shown first. If a suitable slot is unavailable today, contact a clinician today. Later appointments are listed for follow-up.</p>}
    <div className="sc-toolbar">
      <label>Specialty<select value={specialty} onChange={(event) => { setSpecialty(event.target.value); setSelected(null); }}><option value="">All relevant specialties</option>{state?.specialties.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <button type="button" onClick={() => { setError(''); setSelected(null); setRevision((old) => old + 1); }}>Refresh doctors</button>
    </div>
    {error ? <p role="alert">{error}</p> : !ready ? <p role="status">Finding matching doctors…</p> : <>
      {!doctors.length && <p>{sameDay ? <>No same-day slots match this selection. Contact a clinician directly today. <Link to="/emergency-help">Emergency help</Link> is available if needed.</>
        : <>No available doctors match this selection right now. Try another specialty or <Link to="/doctors">browse all doctors</Link>.</>}</p>}
      {[{ title: sameDay ? 'Available today' : 'Next available', list: doctors },
        { title: 'Next available after today', list: laterDoctors },
        { title: 'Matching profiles without slots', list: withoutSlots }].filter(({ list }) => list.length).map(({ title, list }) => <section key={title}>
      <h4>{title}</h4>
      <div className="sc-doctor-grid">{list.map((doctor) => <article className="sc-doctor" key={doctor.id}>
        <h5>{doctor.professionalName}</h5><p>{label(doctor.specialty)} · {doctor.city}</p>
        {doctor.qualification && <p>{displayDoctorQualification(doctor.qualification)}</p>}
        <p>{doctor.experienceYears} years of experience</p>
        {doctor.matchReason && <p><strong>Why this match</strong> · {doctor.matchReason}</p>}
        {doctor.nextSlot ? <>
          <p>{laterDoctors.includes(doctor) ? 'Later appointment' : 'Next available'}: {formatAppointmentTime(doctor.nextSlot.startsAt)} (Pakistan time)<br />{formatConsultationFee(doctor.nextSlot.feePkr)} · {doctor.nextSlot.mode === 'online' ? 'Online' : 'In person'}</p>
          <button type="button" onClick={() => setSelected(doctor)}>View slots & choose this doctor</button>
        </> : <p>No bookable slots published.</p>}
      </article>)}</div></section>)}
    </>}
    {selected && <DoctorBookingPanel key={selected.id} doctor={selected} startsBefore={laterDoctors.includes(selected) ? undefined : state.bookingBefore ?? undefined} />}
    <p className="sc-muted">To share these symptoms with your doctor, save them to My Health first, then select that case and give consent during booking.</p>
  </section>;
}
