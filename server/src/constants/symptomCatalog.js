const group = (code, label, items) => ({
  code, label,
  symptoms: items.map(([code, label, aliases, intakeOnly = false]) => ({ code, label, aliases, intakeOnly })),
});

export const SYMPTOM_CATEGORIES = [
  group('general', 'Fever & general', [
    ['fever', 'Fever / feeling feverish', ['bukhar']],
    ['aches', 'Body aches', ['badan dard']],
    ['fatigue', 'Tiredness', ['thakan']],
    ['chills', 'Chills', ['kapkapi'], true],
  ]),
  group('breathing', 'Breathing, nose & throat', [
    ['cough', 'Cough', ['khansi', 'khaansi']],
    ['nose', 'Runny or blocked nose', ['naak']],
    ['throat', 'Sore throat', ['gala']],
    ['hoarseness', 'Hoarse voice', ['awaaz'], true],
    ['sneezing', 'Sneezing', ['cheenk'], true],
  ]),
  group('head', 'Head, eyes & ears', [
    ['headache', 'Headache', ['sar dard', 'sir dard']],
    ['dizziness', 'Dizziness', ['chakkar'], true],
    ['eye-irritation', 'Eye irritation', ['aankh'], true],
    ['ear-pain', 'Ear pain', ['kaan dard'], true],
  ]),
  group('digestive', 'Digestive', [
    ['vomiting', 'Vomiting', ['ulti']],
    ['diarrhoea', 'Diarrhoea', ['diarrhea', 'dast']],
    ['nausea', 'Nausea', ['matli'], true],
    ['constipation', 'Constipation', ['qabz'], true],
    ['abdominal-discomfort', 'Abdominal discomfort', ['pait dard', 'stomach ache'], true],
    ['bloating', 'Bloating', ['gas'], true],
  ]),
  group('skin-joints', 'Skin & joints', [
    ['rash', 'Rash', ['daane'], true],
    ['itching', 'Itching', ['khujli'], true],
    ['joint-pain', 'Joint pain', ['joron ka dard'], true],
    ['joint-swelling', 'Joint swelling', ['soojan'], true],
  ]),
  group('urinary', 'Urinary', [
    ['urinary-burning', 'Burning when passing urine', ['peshab mein jalan'], true],
    ['urinary-frequency', 'Passing urine more often', ['bar bar peshab'], true],
    ['urinary-urgency', 'Sudden urge to pass urine', ['urinary urgency'], true],
  ]),
  group('other', 'Other', [['other', 'Other / symptoms not listed', []]]),
];

export const SYMPTOMS = SYMPTOM_CATEGORIES.flatMap(({ symptoms }) => symptoms);
export const INTAKE_ONLY_SYMPTOMS = new Set(SYMPTOMS.filter(({ intakeOnly }) => intakeOnly).map(({ code }) => code));

const detail = (symptom, key, label, options) => ({ symptom, key, label, options: [...options, 'Not sure'] });
const specificDetails = [
  detail('fever', 'feverMeasurement', 'How did you notice the fever?', ['Measured with a thermometer', 'Felt feverish']),
  detail('cough', 'coughTiming', 'When is the cough more noticeable?', ['During the day', 'At night', 'Throughout the day']),
  detail('headache', 'headacheLocation', 'Where do you feel the headache?', ['One side', 'Both sides', 'Back of the head', 'Around the eyes']),
  detail('headache', 'headacheSensitivity', 'What else have you noticed?', ['Light sensitivity', 'Sound sensitivity', 'Both', 'Neither']),
  detail('nose', 'noseSymptom', 'What are you experiencing?', ['Runny nose', 'Blocked nose', 'Both']),
  detail('abdominal-discomfort', 'abdomenLocation', 'Where is the discomfort?', ['Upper abdomen', 'Lower abdomen', 'All over']),
  detail('rash', 'rashArea', 'Where is the rash?', ['Face or neck', 'Trunk', 'Arms or legs', 'Multiple areas']),
  detail('joint-pain', 'jointArea', 'Which area is affected?', ['Hands or wrists', 'Knees or hips', 'Shoulders', 'Multiple joints']),
  detail('ear-pain', 'earHearing', 'Has your hearing changed?', ['Yes', 'No']),
];
export const SYMPTOM_DETAILS = [...specificDetails, ...SYMPTOMS.filter(({ code }) =>
  code !== 'other' && !specificDetails.some(({ symptom }) => symptom === code))
  .map(({ code, label }) => detail(code, code + '-pattern', label + ' pattern', ['Constant', 'Comes and goes', 'Only noticed once']))];

export function describeSymptomDetails(details = {}) {
  return SYMPTOM_DETAILS.filter(({ key }) => details[key]).map(({ key, label }) => ({ code: key, question: label, answer: details[key] }));
}
