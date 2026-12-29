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
    ['appetite-loss', 'Reduced appetite', ['bhook kam'], true],
    ['night-sweats', 'Sweating at night', ['raat ko paseena'], true],
    ['pale-skin', 'Skin looks paler than usual', ['peela pan', 'paleness'], true],
    ['weakness', 'General weakness', ['kamzori', 'low energy'], true],
    ['swelling', 'General body swelling', ['soojan', 'body edema'], true],
  ]),
  group('breathing', 'Breathing, nose & throat', [
    ['cough', 'Cough', ['khansi', 'khaansi']],
    ['nose', 'Runny or blocked nose', ['naak']],
    ['throat', 'Sore throat', ['gala']],
    ['hoarseness', 'Hoarse voice', ['awaaz'], true],
    ['sneezing', 'Sneezing', ['cheenk'], true],
    ['wheezing', 'Whistling sound when breathing', ['wheeze', 'saans mein seeti'], true],
    ['smell-taste-change', 'Reduced sense of smell or taste', ['smell loss', 'taste loss', 'zaiqa', 'khushboo'], true],
    ['sinus-pressure', 'Pressure around cheeks or forehead', ['sinus pressure', 'maathay mein dabao'], true],
    ['itchy-throat', 'Itchy throat or nose', ['galay mein khujli', 'naak mein khujli'], true],
    ['swallowing-difficulty', 'Difficulty swallowing', ['nigalne mein mushkil', 'dysphagia'], true],
  ]),
  group('heart', 'Heart & circulation', [
    ['palpitations', 'Palpitations or fast heartbeat', ['dil tez dharakna', 'racing heart', 'fluttering heartbeat'], true],
    ['chest-discomfort', 'Chest discomfort', ['seene mein takleef', 'chest tightness'], true],
  ]),
  group('mouth', 'Mouth & teeth', [
    ['mouth-ulcers', 'Mouth ulcers or sores', ['munh ke chalay', 'mouth sores'], true],
    ['toothache', 'Toothache', ['daant dard', 'dant dard'], true],
  ]),
  group('head', 'Head, eyes & ears', [
    ['headache', 'Headache', ['sar dard', 'sir dard']],
    ['dizziness', 'Dizziness', ['chakkar'], true],
    ['eye-irritation', 'Eye irritation', ['aankh'], true],
    ['ear-pain', 'Ear pain', ['kaan dard'], true],
    ['eye-watering', 'Watery eyes', ['aankhon se pani'], true],
    ['eye-discharge', 'Sticky discharge from the eye', ['aankh chipakna', 'eye crust'], true],
    ['blurred-vision', 'Blurry vision', ['dhundla nazar', 'blurred vision'], true],
    ['light-sensitivity', 'Light bothers my eyes', ['roshni se takleef', 'photophobia'], true],
    ['ear-pressure', 'Blocked ear or ear pressure', ['kaan band'], true],
    ['ear-ringing', 'Ringing or buzzing in the ear', ['tinnitus', 'kaan mein awaaz'], true],
  ]),
  group('digestive', 'Digestive', [
    ['vomiting', 'Vomiting', ['ulti']],
    ['diarrhoea', 'Diarrhoea', ['diarrhea', 'dast']],
    ['nausea', 'Nausea', ['matli'], true],
    ['constipation', 'Constipation', ['qabz'], true],
    ['abdominal-discomfort', 'Abdominal discomfort', ['pait dard', 'stomach ache'], true],
    ['bloating', 'Bloating', ['gas'], true],
    ['sour-taste', 'Sour taste or fluid coming up after meals', ['khatti dakar', 'regurgitation'], true],
    ['heartburn', 'Burning feeling after meals', ['heartburn', 'seene mein jalan'], true],
    ['bowel-cramps', 'Stomach cramps', ['pait mein maror'], true],
    ['early-fullness', 'Feeling full sooner than usual', ['jaldi pait bharna'], true],
  ]),
  group('skin-joints', 'Skin & hair', [
    ['rash', 'Rash', ['daane'], true],
    ['itching', 'Itching', ['khujli'], true],
    ['dry-skin', 'Dry, flaky or cracked skin', ['khushk jild'], true],
    ['hives', 'Raised itchy patches', ['hives', 'urticaria', 'ubhray daane'], true],
    ['acne', 'Pimples or blocked pores', ['acne', 'muhase'], true],
    ['hair-loss', 'More hair loss than usual', ['baal girna'], true],
    ['slow-healing', 'Cuts taking longer to heal', ['zakham dair se bharna'], true],
  ]),
  group('muscles-joints', 'Back, muscles & joints', [
    ['joint-pain', 'Joint pain', ['joron ka dard'], true],
    ['joint-swelling', 'Joint swelling', ['soojan'], true],
    ['joint-stiffness', 'Stiff joints', ['joron mein akran'], true],
    ['back-pain', 'Back pain', ['kamar dard', 'peeth dard'], true],
    ['neck-pain', 'Neck pain', ['gardan dard'], true],
    ['muscle-cramps', 'Muscle cramps', ['peshiyon mein khichao'], true],
    ['muscle-strain', 'Muscle pain after activity', ['pulled muscle', 'khichao'], true],
  ]),
  group('urinary', 'Urinary', [
    ['urinary-burning', 'Burning when passing urine', ['peshab mein jalan'], true],
    ['urinary-frequency', 'Passing urine more often', ['bar bar peshab'], true],
    ['urinary-urgency', 'Sudden urge to pass urine', ['urinary urgency'], true],
    ['cloudy-urine', 'Cloudy urine', ['dhundla peshab'], true],
    ['urinary-night', 'Passing urine more often at night', ['raat ko peshab', 'nocturia'], true],
    ['urinary-leakage', 'Leakage of urine', ['peshab leak', 'incontinence'], true],
  ]),
  group('energy-weight', 'Energy, thirst & weight', [
    ['excess-thirst', 'More thirsty than usual', ['zyada pyaas', 'excessive thirst'], true],
    ['weight-loss', 'Losing weight without trying', ['wazan kam hona', 'weight loss'], true],
    ['weight-gain', 'Unexpected weight gain', ['wazan barhna'], true],
    ['cold-sensitivity', 'Feeling colder than usual', ['zyada thand lagna'], true],
  ]),
  group('sleep-mood', 'Sleep & mood', [
    ['sleep-difficulty', 'Trouble sleeping', ['neend na aana', 'insomnia'], true],
    ['daytime-sleepiness', 'Sleepy during the day', ['din mein neend'], true],
    ['persistent-worry', 'Frequent worry or restlessness', ['ghabrahat', 'anxiety', 'bechaini'], true],
    ['low-mood', 'Low or sad mood', ['udaasi', 'depression'], true],
    ['loss-interest', 'Less interest in usual activities', ['dil na lagna'], true],
    ['concentration', 'Trouble concentrating', ['tawajjo mein mushkil'], true],
  ]),
  group('periods', 'Periods & pelvic symptoms', [
    ['period-cramps', 'Period cramps', ['mahwari ka dard', 'period pain'], true],
    ['irregular-periods', 'Irregular periods', ['beqaida mahwari'], true],
    ['heavy-periods', 'Periods heavier than usual', ['zyada bleeding', 'heavy periods'], true],
    ['pelvic-discomfort', 'Discomfort low in the pelvis', ['pelvic pain', 'nichlay pait ka dard'], true],
  ]),
  group('other', 'Other', [['other', 'Other / symptoms not listed', []]]),
];

export const SYMPTOMS = SYMPTOM_CATEGORIES.flatMap(({ symptoms }) => symptoms);
export const INTAKE_ONLY_SYMPTOMS = new Set(SYMPTOMS.filter(({ intakeOnly }) => intakeOnly).map(({ code }) => code));

// Topic names help patients find symptoms. Only selected symptom codes are submitted.
export const SYMPTOM_TOPICS = [
  ['Allergic rhinitis / hay fever', ['nasal allergy', 'naak ki allergy'], ['sneezing', 'nose', 'eye-watering', 'eye-irritation', 'itchy-throat']],
  ['Anaemia', ['anemia', 'khoon ki kami'], ['fatigue', 'pale-skin', 'headache']],
  ['Anxiety', ['ghabrahat'], ['persistent-worry', 'sleep-difficulty', 'concentration', 'dizziness']],
  ['Asthma', ['dama'], ['wheezing', 'cough']],
  ['Dental pain', ['tooth pain', 'daant dard'], ['toothache']],
  ['Common cold', ['sardi', 'zukam'], ['nose', 'sneezing', 'throat', 'cough', 'hoarseness']],
  ['Conjunctivitis / pink eye', ['aankh ka infection'], ['eye-irritation', 'eye-watering', 'eye-discharge']],
  ['COVID-19', ['covid19', 'coronavirus', 'corona'], ['fever', 'chills', 'throat', 'cough', 'fatigue', 'smell-taste-change']],
  ['Dengue', ['dengue fever'], ['fever', 'headache', 'aches', 'rash', 'nausea', 'vomiting', 'joint-pain']],
  ['Depression / low mood', ['udaasi'], ['low-mood', 'loss-interest', 'sleep-difficulty', 'appetite-loss', 'concentration']],
  ['Eczema', ['dermatitis'], ['dry-skin', 'itching', 'rash']],
  ['Food poisoning / stomach bug', ['gastroenteritis', 'pait ka infection'], ['vomiting', 'diarrhoea', 'nausea', 'bowel-cramps', 'fever']],
  ['Heartburn / acid reflux', ['gerd', 'gord', 'acidity'], ['heartburn', 'sour-taste', 'bloating', 'hoarseness']],
  ['Hepatitis', ['jigar ka infection'], ['fatigue', 'appetite-loss', 'nausea', 'vomiting', 'abdominal-discomfort']],
  ['Influenza / flu', ['flu'], ['fever', 'aches', 'fatigue', 'cough', 'throat', 'headache']],
  ['Joint pain and muscle strain', ['sprain', 'arthritis'], ['joint-pain', 'joint-swelling', 'joint-stiffness', 'back-pain', 'muscle-strain']],
  ['Malaria', ['malaria fever'], ['fever', 'headache', 'chills']],
  ['Migraine', ['aadha sar dard'], ['headache', 'nausea', 'vomiting', 'light-sensitivity']],
  ['Period pain', ['mahwari ka dard'], ['period-cramps', 'pelvic-discomfort', 'back-pain']],
  ['Sinusitis', ['sinus infection'], ['sinus-pressure', 'nose', 'smell-taste-change', 'headache', 'ear-pressure']],
  ['Type 2 diabetes', ['sugar', 'diabetes'], ['excess-thirst', 'urinary-frequency', 'fatigue', 'weight-loss', 'blurred-vision', 'slow-healing']],
  ['Typhoid fever', ['typhoid', 'miyadi bukhar'], ['fever', 'headache', 'appetite-loss', 'constipation', 'diarrhoea', 'abdominal-discomfort']],
  ['Underactive thyroid', ['hypothyroidism', 'thyroid'], ['fatigue', 'cold-sensitivity', 'weight-gain', 'constipation', 'dry-skin', 'hair-loss', 'irregular-periods']],
  ['Urinary tract infection (UTI)', ['uti', 'peshab ka infection'], ['urinary-burning', 'urinary-frequency', 'urinary-urgency', 'cloudy-urine', 'urinary-night']],
].map(([label, aliases, symptoms]) => ({ label, aliases, symptoms }));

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
  detail('wheezing', 'wheezingTiming', 'When do you notice the whistling?', ['During activity', 'At rest', 'At night', 'At different times']),
  detail('eye-discharge', 'eyeDischargeSide', 'Which eye is affected?', ['Left', 'Right', 'Both']),
  detail('heartburn', 'heartburnTiming', 'When do you notice the burning?', ['After eating', 'When lying down', 'At other times']),
  detail('back-pain', 'backPainArea', 'Where do you feel the pain?', ['Lower back', 'Middle back', 'Upper back', 'More than one area']),
  detail('sleep-difficulty', 'sleepPattern', 'What is difficult about sleeping?', ['Falling asleep', 'Staying asleep', 'Waking too early', 'More than one of these']),
  detail('heavy-periods', 'periodFlowPattern', 'When did you notice heavier bleeding?', ['This period only', 'During recent periods']),
  detail('palpitations', 'palpitationsPattern', 'When do you notice the fast or fluttering heartbeat?', ['At rest', 'During activity', 'Comes and goes']),
  detail('swelling', 'swellingArea', 'Where is the swelling?', ['Face or hands', 'Legs or feet', 'Several areas']),
  detail('mouth-ulcers', 'mouthUlcerCount', 'How many mouth sores have you noticed?', ['One', 'A few', 'Several']),
  detail('toothache', 'toothachePattern', 'What best describes the tooth pain?', ['Constant', 'Triggered by hot or cold', 'When chewing']),
  detail('chest-discomfort', 'chestDiscomfortPattern', 'How does the chest discomfort feel?', ['Pressure or heaviness', 'Sharp pain', 'Burning', 'Other']),
];
export const SYMPTOM_DETAILS = [...specificDetails, ...SYMPTOMS.filter(({ code }) =>
  code !== 'other' && !specificDetails.some(({ symptom }) => symptom === code))
  .map(({ code, label }) => detail(code, code + '-pattern', label + ' pattern', ['Constant', 'Comes and goes', 'Only noticed once']))];

export function describeSymptomDetails(details = {}) {
  return SYMPTOM_DETAILS.filter(({ key }) => details[key]).map(({ key, label }) => ({ code: key, question: label, answer: details[key] }));
}
