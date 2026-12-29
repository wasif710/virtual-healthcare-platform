// Multiple-choice intake. Values are mapped to the established triage rules on
// the server; categorical labels are not disease predictions.
const option = (value, label, answer, description = '') => ({ value, label, answer, description });
export const GUIDED_QUESTIONS = [
  { code: 'symptomDuration', label: 'How long have you had this symptom?', when: ['*'], options: [option('today', 'Started today', null), option('fewDays', 'A few days', null), option('weekPlus', 'A week or longer', null), option('unsure', 'I am not sure', null)] },
  { code: 'symptomChange', label: 'How has this symptom changed?', when: ['*'], options: [option('improving', 'Getting better', null), option('same', 'About the same', null), option('worsening', 'Getting worse', null), option('unsure', 'I am not sure', null)] },
  { code: 'onset', label: 'How did these symptoms begin?', when: ['fever', 'cough', 'nose', 'throat'], options: [
    option('sudden', 'Within a few hours', null, 'The symptoms came on quickly.'),
    option('gradual', 'Gradually over a day or two', null, 'The symptoms built up over time.'),
    option('unsure', 'I am not sure', null),
  ] },
  { code: 'coughKind', answerCode: 'coughBlood', label: 'Which best describes your cough?', when: ['cough'], options: [
    option('dry', 'Dry cough', 'no', 'Little or no mucus.'),
    option('mucus', 'Cough with mucus', 'no', 'No blood in the mucus.'),
    option('blood', 'Coughing up blood', 'yes', 'Blood or blood-streaked mucus.'),
    option('unsure', 'I am not sure', 'unsure'),
  ] },
  { code: 'fluidIntake', answerCode: 'fluids', label: 'How are you managing fluids?', when: ['vomiting', 'diarrhoea'], options: [
    option('normal', 'Drinking normally', 'no', 'Keeping fluids down and passing urine as usual.'),
    option('smallSips', 'Only small sips', 'no', 'Drinking less than usual or unsure about hydration.'),
    option('cannotKeep', 'Cannot keep fluids down', 'yes', 'Drinks come back up with vomiting.'),
    option('reducedUrine', 'Passing less urine', 'yes', 'Much less urine than usual.'),
    option('unsure', 'I am not sure', 'unsure'),
  ] },
  { code: 'urine', answerCode: 'fluids', label: 'Compared with usual, how much urine are you passing?', when: ['vomiting', 'diarrhoea'], showWhen: { code: 'fluidIntake', values: ['smallSips', 'cannotKeep', 'reducedUrine', 'unsure'] }, options: [
    option('usual', 'About the usual amount', 'no'),
    option('less', 'Much less than usual', 'yes'),
    option('none', 'Little or none', 'yes'),
    option('unsure', 'I am not sure', 'unsure'),
  ] },
  { code: 'bowelBlood', answerCode: 'bloodyStool', label: 'What have you noticed in your diarrhoea or stool?', when: ['diarrhoea'], options: [
    option('noBlood', 'No visible blood', 'no'),
    option('blood', 'Visible blood', 'yes'),
    option('unsure', 'I cannot tell', 'unsure'),
  ] },
  { code: 'feverDuration', answerCode: 'feverDays', label: 'How long has the fever lasted?', when: ['fever'], options: [
    option('short', 'Up to 3 days', 'no'),
    option('long', 'More than 3 days', 'yes'),
    option('unsure', 'I am not sure', 'unsure'),
  ] },
  { code: 'breathing', answerCode: 'breathless', label: 'How is your breathing now?', when: [], options: [
    option('normal', 'Comfortable, as usual', 'no'),
    option('breathless', 'More breathless than usual', 'yes', 'Still able to speak normally.'),
    option('severe', 'Severe difficulty or unable to speak normally', 'yes'),
    option('unsure', 'I am not sure', 'unsure'),
  ] },
  { code: 'progress', answerCode: 'worsening', label: 'How are your symptoms changing?', when: [], options: [
    option('improving', 'Getting better', 'no'),
    option('same', 'About the same', 'no'),
    option('worse', 'Getting worse', 'yes'),
    option('veryUnwell', 'I feel very unwell', 'yes'),
    option('unsure', 'I am not sure', 'unsure'),
  ] },
  { code: 'risk', answerCode: 'risk', label: 'Which of these applies to you?', when: [], options: [
    option('none', 'None of these', 'no'),
    option('pregnancy', 'Pregnant or recently gave birth', 'yes'),
    option('longTerm', 'A long-term medical condition', 'yes'),
    option('immunity', 'A weakened immune system', 'yes'),
    option('unsure', 'I am not sure', 'unsure'),
  ] },
];
export function guidedQuestions(symptoms, details = {}) {
  return GUIDED_QUESTIONS.filter((question) =>
    (!question.when.length || question.when.includes('*') || question.when.some((code) => symptoms.includes(code))) &&
    (!question.showWhen || question.showWhen.values.includes(details[question.showWhen.code])));
}
export function normalizeGuidedAnswers(input) {
  if (!input.details) return { flags: input.flags, answers: input.answers };
  const answers = {};
  const flags = { ...input.flags };
  const priority = { no: 0, unsure: 1, yes: 2 };
  for (const question of guidedQuestions(input.symptoms, input.details)) {
    const selected = question.options.find((item) => item.value === input.details[question.code]);
    if (selected?.answer && question.answerCode) {
      const previous = answers[question.answerCode];
      if (!previous || priority[selected.answer] > priority[previous]) answers[question.answerCode] = selected.answer;
    }
  }
  if (input.details.breathing === 'severe') flags.breathing = 'yes';
  return { flags, answers };
}
export function hasEmergencyAnswer(input) {
  const normalized = normalizeGuidedAnswers(input);
  return Object.values(normalized.flags).includes('yes') || normalized.answers.coughBlood === 'yes';
}
