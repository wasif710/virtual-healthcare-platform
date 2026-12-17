// Reporting categories, not automated medical diagnoses.
// Extend this controlled catalogue when additional diseases are required.

export const DISEASES = [
  { code: 'dengue', name: 'Dengue', color: '#e11d48' },
  { code: 'malaria', name: 'Malaria', color: '#ea580c' },
  { code: 'typhoid', name: 'Typhoid', color: '#7c3aed' },
  { code: 'hepatitis', name: 'Hepatitis', color: '#1f2937' },
  { code: 'influenza', name: 'Influenza', color: '#0284c7' },
  { code: 'covid19', name: 'COVID-19', color: '#0d9488' },
];

// Approximate city centres; never patient/home coordinates.
export const CITIES = [
  { code: 'abbottabad', name: 'Abbottabad', lat: 34.1688, lng: 73.2215 },
  { code: 'islamabad', name: 'Islamabad', lat: 33.6844, lng: 73.0479 },
  { code: 'rawalpindi', name: 'Rawalpindi', lat: 33.5651, lng: 73.0169 },
  { code: 'gujrat', name: 'Gujrat', lat: 32.5731, lng: 74.1005 },
  { code: 'lahore', name: 'Lahore', lat: 31.5204, lng: 74.3587 },
  { code: 'karachi', name: 'Karachi', lat: 24.8607, lng: 67.0011 },
  { code: 'peshawar', name: 'Peshawar', lat: 34.0151, lng: 71.5249 },
  { code: 'quetta', name: 'Quetta', lat: 30.1798, lng: 66.975 },
  { code: 'faisalabad', name: 'Faisalabad', lat: 31.4504, lng: 73.135 },
  { code: 'multan', name: 'Multan', lat: 30.1575, lng: 71.5249 },
  { code: 'sialkot', name: 'Sialkot', lat: 32.4945, lng: 74.5229 },
  { code: 'gujranwala', name: 'Gujranwala', lat: 32.1877, lng: 74.1945 },
];

export const MINIMUM_PUBLIC_COUNT = 3;

export function pakistanMonth(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
  }).format(date);
}