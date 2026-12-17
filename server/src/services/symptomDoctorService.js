import { findAssessment } from './assessmentStore.js';
import { discoverDoctors } from './doctorProfileStore.js';
import { nextBookableSlots } from './appointmentStore.js';
import { BOOKING_NOTICE_MS } from '../constants/appointmentRules.js';
import { DOCTOR_SPECIALTIES } from '../constants/doctorSpecialties.js';
import { AppError } from '../utils/AppError.js';

const pakistanDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit',
});
const matchReasons = {
  pediatrics: 'Age under 18', oncology: 'Self-reported cancer-related care context',
  gastroenterology: 'Vomiting or diarrhoea selected', pulmonology: 'Cough selected',
  ent: 'Nose or throat symptoms selected',
};

function endOfPakistanDay(now) {
  const date = new Date(`${pakistanDate.format(now)}T00:00:00+05:00`);
  return new Date(date.getTime() + 24 * 60 * 60 * 1000);
}

// Navigation suggestions, not diagnoses or a clinical quality score.
// Specialty scopes: NHS respiratory medicine and gastroenterology services.
export function specialtyOptions(input) {
  if (input.age < 18) return ['pediatrics', 'family-medicine', 'general-medicine'];
  const options = [];
  if (['cancer-concern', 'cancer-diagnosed'].includes(input.careContext)) options.push('oncology');
  if (input.symptoms.some((code) => ['vomiting', 'diarrhoea'].includes(code))) options.push('gastroenterology');
  if (input.symptoms.includes('cough')) options.push('pulmonology');
  if (input.symptoms.some((code) => ['nose', 'throat'].includes(code))) options.push('ent');
  return [...options, 'general-medicine', 'family-medicine', 'internal-medicine'];
}

export function recommendedSpecialties(input) {
  return specialtyOptions(input).map((value) => DOCTOR_SPECIALTIES.find((item) => item.value === value)).filter(Boolean);
}

export async function getSymptomDoctors(userId, assessmentId, { now = new Date() } = {}) {
  if (!/^[a-f0-9]{24}$/i.test(assessmentId)) throw new AppError('Invalid assessment.', 400);
  const assessment = await findAssessment(userId, assessmentId);
  if (!assessment) throw new AppError('Assessment not found.', 404);
  if (assessment.result.level === 'emergency') return { doctors: [], specialties: [], emergency: true };
  const values = specialtyOptions(assessment.input);
  const { records } = await discoverDoctors({ specialties: values, excludeUser: userId });
  const bookingBefore = assessment.result.level === 'urgent' ? endOfPakistanDay(now) : null;
  const availability = await nextBookableSlots(records.map(({ id }) => id), new Date(now.getTime() + BOOKING_NOTICE_MS));
  const matches = records.filter(({ id }) => availability.has(id))
    .map((doctor) => ({ ...doctor, nextSlot: availability.get(doctor.id),
      matchReason: matchReasons[doctor.specialty] ?? 'General clinical review' }))
    .sort((a, b) => values.indexOf(a.specialty) - values.indexOf(b.specialty) || a.nextSlot.startsAt - b.nextSlot.startsAt);
  const doctors = matches.filter(({ nextSlot }) => !bookingBefore || nextSlot.startsAt < bookingBefore).slice(0, 12);
  const laterDoctors = bookingBefore ? matches.filter(({ nextSlot }) => nextSlot.startsAt >= bookingBefore).slice(0, 12) : [];
  const specialties = recommendedSpecialties(assessment.input);
  return { doctors, laterDoctors, emergency: false, bookingBefore, specialties };
}
