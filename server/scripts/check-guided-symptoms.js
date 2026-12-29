import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessmentSchema } from '../src/routes/symptomRoutes.js';
import { EMERGENCY, evaluateSymptoms } from '../src/services/symptomEngine.js';
import { guidedQuestions, normalizeGuidedAnswers } from '../src/constants/symptomQuestionnaire.js';
import { describeSymptomDetails, SYMPTOM_CATEGORIES, SYMPTOM_TOPICS, SYMPTOMS } from '../src/constants/symptomCatalog.js';
function input(symptoms, details) {
  return { creationKey: '11111111-1111-4111-8111-111111111111', age: 25, days: 1, severity: 'mild', symptoms, details, flags: Object.fromEntries(EMERGENCY.map((item) => [item.code, 'no'])), answers: {}, consent: true };
}
function result(data) { const parsed = assessmentSchema.parse(data); return evaluateSymptoms({ ...parsed, ...normalizeGuidedAnswers(parsed) }); }
const ordinary = { breathing: 'normal', progress: 'same', risk: 'none' };
test('Condition shortcuts refer only to selectable symptoms and the expanded intake keeps safety checks', () => {
  for (const topic of SYMPTOM_TOPICS) {
    assert.ok(topic.symptoms.every((code) => SYMPTOMS.some((item) => item.code === code)));
  }
  const data = { ...input(['wheezing'], ordinary), symptomDetails: { wheezingTiming: 'At night' } };
  assert.ok(assessmentSchema.safeParse(data).success);
  assert.equal(result(data).matchedRules.some((code) => code.startsWith('pattern:')), false);
  assert.equal(result({ ...data, details: { ...ordinary, breathing: 'severe' } }).level, 'emergency');
});
test('Grouped catalog details belong to selected symptoms and preserve emergency evaluation', () => {
  const codes = SYMPTOM_CATEGORIES.flatMap(({ symptoms }) => symptoms.map(({ code }) => code));
  assert.equal(new Set(codes).size, SYMPTOMS.length);
  assert.ok(SYMPTOMS.find(({ code }) => code === 'cough').aliases.includes('khansi'));
  const data = input(['cough', 'nose', 'rash'], { ...ordinary, onset: 'gradual', coughKind: 'dry' });
  data.symptomDetails = { rashArea: 'Arms or legs' };
  const parsed = assessmentSchema.parse(data);
  assert.deepEqual(describeSymptomDetails(parsed.symptomDetails), [{ code: 'rashArea', question: 'Where is the rash?', answer: 'Arms or legs' }]);
  assert.ok(result(data).matchedRules.includes('pattern:cold-like'));
  assert.equal(result({ ...data, flags: { ...data.flags, chest: 'yes' } }).level, 'emergency');
  assert.equal(assessmentSchema.safeParse({ ...data, symptoms: ['cough', 'nose'] }).success, false);
  assert.equal(assessmentSchema.safeParse({ ...data, symptomDetails: { rashArea: 'Invented value' } }).success, false);
});
test('Ordinary cough option produces guidance instead of an emergency', () => {
  const data = input(['cough', 'nose'], { ...ordinary, onset: 'gradual', coughKind: 'dry' });
  assert.equal(result(data).level, 'guidance');
  assert.ok(result(data).matchedRules.includes('pattern:cold-like'));
});
test('Intake-only sneezing does not suppress an independently matched flu-like pattern', () => {
  const data = input(['fever', 'cough', 'aches', 'sneezing'], { ...ordinary, onset: 'gradual', coughKind: 'dry', feverDuration: 'short' });
  assert.ok(result(data).matchedRules.includes('pattern:flu-like'));
});
test('Cough, headache and a short fever use ordinary follow-ups unless a warning sign is reported', () => {
  const symptoms = ['cough', 'headache', 'fever'];
  const details = { ...ordinary, onset: 'gradual', coughKind: 'dry', feverDuration: 'short' };
  const data = input(symptoms, details);
  assert.ok(guidedQuestions(symptoms, details).some(({ code }) => code === 'feverDuration'));
  assert.equal(result(data).level, 'guidance');
  assert.equal(result({ ...data, flags: { ...data.flags, chest: 'yes' } }).level, 'emergency');
});
test('Hydration follow-up branches on the selected fluid option', () => {
  const symptoms = ['vomiting', 'diarrhoea'];
  assert.equal(guidedQuestions(symptoms, { fluidIntake: 'normal' }).some((item) => item.code === 'urine'), false);
  assert.equal(guidedQuestions(symptoms, { fluidIntake: 'smallSips' }).some((item) => item.code === 'urine'), true);
  assert.equal(guidedQuestions(['cough'], {}).some((item) => item.code === 'fluidIntake'), false);
});
test('Small sips with usual urine differ from reduced urine; unable to retain fluids stays urgent', () => {
  const details = { ...ordinary, fluidIntake: 'smallSips', urine: 'usual', bowelBlood: 'noBlood' };
  assert.equal(result(input(['vomiting', 'diarrhoea'], details)).level, 'guidance');
  assert.equal(result(input(['vomiting', 'diarrhoea'], { ...details, urine: 'less' })).level, 'urgent');
  assert.equal(result(input(['vomiting', 'diarrhoea'], { ...details, fluidIntake: 'cannotKeep' })).level, 'urgent');
});
test('Specific critical options allow early guidance without inventing skipped answers', () => {
  const blood = input(['cough'], { onset: 'sudden', coughKind: 'blood' });
  assert.equal(result(blood).level, 'emergency');
  assert.deepEqual(normalizeGuidedAnswers(blood).answers, { coughBlood: 'yes' });
  assert.equal(result(input(['other'], { breathing: 'severe' })).level, 'emergency');
  const warning = input(['vomiting'], {}); warning.flags.bloodVomit = 'yes';
  assert.equal(result(warning).level, 'emergency');
});
test('Noncritical incomplete questionnaires, invalid choices and inactive follow-ups are rejected', () => {
  assert.equal(assessmentSchema.safeParse(input(['cough'], { coughKind: 'dry' })).success, false);
  assert.equal(assessmentSchema.safeParse(input(['cough'], { ...ordinary, onset: 'gradual', coughKind: 'invented' })).success, false);
  assert.equal(assessmentSchema.safeParse(input(['vomiting'], { ...ordinary, fluidIntake: 'normal', urine: 'usual' })).success, false);
});
test('Categorical details cannot silently override contradictory legacy answers', () => {
  const data = input(['cough'], { ...ordinary, onset: 'gradual', coughKind: 'dry' });
  data.answers.coughBlood = 'yes';
  assert.equal(assessmentSchema.safeParse(data).success, false);
});
test('Legacy completed assessments still validate without categorical choices', () => {
  const data = input(['cough'], undefined);
  data.answers = { coughBlood: 'no', breathless: 'no', worsening: 'no', risk: 'no' };
  assert.equal(assessmentSchema.safeParse(data).success, true);
});
