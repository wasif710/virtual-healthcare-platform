export const DOCTOR_SPECIALTIES = [
  { value: 'general-medicine', label: 'General Medicine' },
  { value: 'family-medicine', label: 'Family Medicine' },
  { value: 'internal-medicine', label: 'Internal Medicine' },
  { value: 'cardiology', label: 'Cardiology' },
  { value: 'oncology', label: 'Oncology' },
  { value: 'dermatology', label: 'Dermatology' },
  { value: 'endocrinology', label: 'Endocrinology' },
  { value: 'gastroenterology', label: 'Gastroenterology' },
  { value: 'neurology', label: 'Neurology' },
  { value: 'nephrology', label: 'Nephrology' },
  { value: 'pulmonology', label: 'Pulmonology' },
  { value: 'pediatrics', label: 'Pediatrics' },
  { value: 'psychiatry', label: 'Psychiatry' },
  {
    value: 'obstetrics-gynecology',
    label: 'Obstetrics and Gynecology',
  },
  { value: 'orthopedics', label: 'Orthopedics' },
  { value: 'ophthalmology', label: 'Ophthalmology' },
  { value: 'ent', label: 'Ear, Nose and Throat' },
  { value: 'urology', label: 'Urology' },
  { value: 'general-surgery', label: 'General Surgery' },
  { value: 'rheumatology', label: 'Rheumatology' },
  { value: 'dentistry', label: 'Dentistry' },
];

export const DOCTOR_SPECIALTY_VALUES =
  DOCTOR_SPECIALTIES.map((specialty) => specialty.value);
