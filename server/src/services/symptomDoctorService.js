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
  neurology: 'Headache or neurological symptom selected', dermatology: 'Skin or hair symptom selected',
  urology: 'Urinary symptom selected', cardiology: 'Heart or circulation symptom selected',
  orthopedics: 'Joint, muscle or back symptom selected', rheumatology: 'Joint symptom selected',
  dentistry: 'Tooth or mouth symptom selected', psychiatry: 'Mental wellbeing symptom selected',
  'obstetrics-gynecology': 'Period or pelvic symptom selected', ophthalmology: 'Eye symptom selected',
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
  if (input.symptoms.includes('headache') || input.symptoms.includes('dizziness')) options.push('neurology');
  if (input.symptoms.some((code) => ['rash', 'itching', 'dry-skin', 'hives', 'acne', 'hair-loss'].includes(code))) options.push('dermatology');
  if (input.symptoms.some((code) => code.startsWith('urinary-') || code === 'cloudy-urine')) options.push('urology');
  if (input.symptoms.some((code) => ['palpitations', 'chest-discomfort'].includes(code))) options.push('cardiology');
  if (input.symptoms.some((code) => ['joint-pain', 'joint-swelling', 'joint-stiffness', 'back-pain', 'neck-pain', 'muscle-strain'].includes(code))) options.push('orthopedics', 'rheumatology');
  if (input.symptoms.includes('toothache') || input.symptoms.includes('mouth-ulcers')) options.push('dentistry');
  if (input.symptoms.some((code) => ['persistent-worry', 'low-mood', 'loss-interest', 'sleep-difficulty'].includes(code))) options.push('psychiatry');
  if (input.symptoms.some((code) => ['period-cramps', 'irregular-periods', 'heavy-periods', 'pelvic-discomfort'].includes(code))) options.push('obstetrics-gynecology');
  if (input.symptoms.some((code) => ['eye-irritation', 'eye-watering', 'eye-discharge', 'blurred-vision', 'light-sensitivity'].includes(code))) options.push('ophthalmology');
  return [...new Set([...options, 'general-medicine', 'family-medicine', 'internal-medicine'])];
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
  const bySpecialty = (a, b) => values.indexOf(a.specialty) - values.indexOf(b.specialty);
  const profiles = records.map((doctor) => ({ ...doctor, nextSlot: availability.get(doctor.id) ?? null,
    matchReason: matchReasons[doctor.specialty] ?? 'General clinical review' }));
  const matches = profiles.filter(({ nextSlot }) => nextSlot)
    .sort((a, b) => bySpecialty(a, b) || a.nextSlot.startsAt - b.nextSlot.startsAt);
  const withoutSlots = profiles.filter(({ nextSlot }) => !nextSlot).sort(bySpecialty);
  const doctors = matches.filter(({ nextSlot }) => !bookingBefore || nextSlot.startsAt < bookingBefore).slice(0, 12);
  const laterDoctors = bookingBefore ? matches.filter(({ nextSlot }) => nextSlot.startsAt >= bookingBefore).slice(0, 12) : [];
  const specialties = recommendedSpecialties(assessment.input);
  return { doctors, laterDoctors, withoutSlots, emergency: false, bookingBefore, specialties };
}
