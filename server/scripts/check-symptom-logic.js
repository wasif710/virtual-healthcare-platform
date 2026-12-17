import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EMERGENCY,
  activeQuestions,
  evaluateSymptoms,
} from '../src/services/symptomEngine.js';

function input(symptoms = ['nose', 'throat']) {
  return {
    age: 30,
    days: 1,
    severity: 'mild',
    symptoms,

    flags: Object.fromEntries(
      EMERGENCY.map((question) => [question.code, 'no']),
    ),

    answers: Object.fromEntries(
      activeQuestions(symptoms).map((question) => [
        question.code,
        'no',
      ]),
    ),
  };
}

for (const flag of EMERGENCY) {
  test(`Emergency overrides patterns: ${flag.code}`, () => {
    const data = input();
    data.flags[flag.code] = 'yes';

    const result = evaluateSymptoms(data);

    assert.equal(result.level, 'emergency');
    assert.deepEqual(result.explanations, []);
  });
}

test('Unsure warning signs cannot return ordinary guidance', () => {
  const data = input();
  data.flags.stroke = 'unsure';

  assert.equal(evaluateSymptoms(data).level, 'urgent');
});

test('Children do not receive condition patterns', () => {
  const data = input();
  data.age = 12;

  assert.deepEqual(evaluateSymptoms(data).explanations, []);
});

test('Risk factors override a flu-like match', () => {
  const data = input(['fever', 'cough', 'aches']);
  data.answers.risk = 'yes';

  assert.equal(evaluateSymptoms(data).level, 'urgent');
});

test('Coughing blood overrides respiratory patterns', () => {
  const data = input(['cough']);
  data.answers.coughBlood = 'yes';

  assert.equal(evaluateSymptoms(data).level, 'emergency');
});

test('Vomiting duration boundary is enforced', () => {
  const data = input(['vomiting', 'diarrhoea']);

  data.days = 2;
  assert.equal(evaluateSymptoms(data).level, 'guidance');

  data.days = 3;
  assert.equal(evaluateSymptoms(data).level, 'urgent');
});

test('Unlisted symptoms suppress disease explanations', () => {
  const data = input(['other', 'nose', 'throat']);

  assert.deepEqual(evaluateSymptoms(data).explanations, []);
});

test('Matched pattern has transparent rule IDs and no probability', () => {
  const result = evaluateSymptoms(input());

  assert.ok(result.matchedRules.includes('pattern:cold-like'));
  assert.equal(result.confidence, undefined);
  assert.equal(result.probability, undefined);
});