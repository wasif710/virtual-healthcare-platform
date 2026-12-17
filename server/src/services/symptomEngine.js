import { INTAKE_ONLY_SYMPTOMS } from '../constants/symptomCatalog.js';
export { SYMPTOMS } from '../constants/symptomCatalog.js';

export const RULE_VERSION = 'educational-1.1.0';

export const SOURCES = [
  {
    title: 'NHS: Breathing difficulty',
    url: 'https://www.nhs.uk/conditions/shortness-of-breath/',
  },
  {
    title: 'NHS: Stroke symptoms',
    url: 'https://www.nhs.uk/conditions/stroke/symptoms/',
  },
  {
    title: 'NHS: Anaphylaxis',
    url: 'https://www.nhs.uk/conditions/anaphylaxis/',
  },
  {
    title: 'NHS: Flu',
    url: 'https://www.nhs.uk/conditions/flu/',
  },
  {
    title: 'NHS: Common cold',
    url: 'https://www.nhs.uk/conditions/common-cold/',
  },
  {
    title: 'NHS: Diarrhoea and vomiting',
    url: 'https://www.nhs.uk/symptoms/diarrhoea-and-vomiting/',
  },
];

export const EMERGENCY = [
  [
    'breathing',
    'Severe breathing difficulty, choking, blue/grey lips, or unable to speak normally',
  ],
  [
    'chest',
    'Sudden chest pain, chest pressure/heaviness, or pain spreading to an arm, back, neck or jaw',
  ],
  [
    'stroke',
    'Sudden face droop, one-sided weakness or speech difficulty, even if it has stopped',
  ],
  [
    'swelling',
    'Sudden swelling of the tongue, mouth or throat, or difficulty swallowing',
  ],
  [
    'consciousness',
    'New confusion, collapse, or difficulty waking/responding normally',
  ],
  [
    'severePain',
    'Sudden severe headache or abdominal pain, or stiff neck with light sensitivity',
  ],
  [
    'bloodVomit',
    'Vomiting blood/coffee-ground material, green vomit, or possible poisoning',
  ],
].map(([code, label]) => ({ code, label }));

export const FOLLOW_UP = [
  {
    code: 'breathless',
    label: 'New or increased breathlessness, even if not severe?',
    when: [],
  },
  {
    code: 'worsening',
    label: 'Are symptoms worsening or making you feel very unwell?',
    when: [],
  },
  {
    code: 'risk',
    label:
      'Pregnant/recently gave birth, weakened immunity, or a long-term medical condition?',
    when: [],
  },
  {
    code: 'feverDays',
    label: 'Has the fever lasted more than 3 days?',
    when: ['fever'],
  },
  {
    code: 'coughBlood',
    label: 'Are you coughing up blood?',
    when: ['cough'],
  },
  {
    code: 'fluids',
    label: 'Unable to keep fluids down, or passing much less urine?',
    when: ['vomiting', 'diarrhoea'],
  },
  {
    code: 'bloodyStool',
    label: 'Blood in your diarrhoea or stool?',
    when: ['diarrhoea'],
  },
];

export function activeQuestions(symptoms) {
  return FOLLOW_UP.filter(
    (question) =>
      !question.when.length ||
      question.when.some((symptom) => symptoms.includes(symptom)),
  );
}

export const EMERGENCY_ACTION =
  'Seek emergency medical help now. Contact your local emergency service '
  + 'or nearest emergency department. Do not drive yourself. Do not wait '
  + 'to finish this form or book a routine appointment. '
  + 'This app does not dispatch an ambulance.';

// Educational rule system, not a clinically validated triage tool.
// Priority: emergency -> uncertainty/risk -> symptom patterns.
export function evaluateSymptoms(input) {
  const reasons = [];
  const matchedRules = [];

  function add(code, message) {
    matchedRules.push(code);
    reasons.push(message);
  }

  const base = {
    ruleVersion: RULE_VERSION,
    assessedAt: new Date().toISOString(),
    sources: SOURCES,
  };

  for (const flag of EMERGENCY) {
    if (input.flags[flag.code] === 'yes') {
      add(`emergency:${flag.code}`, flag.label);
    }
  }

  if (input.answers.coughBlood === 'yes') {
    add('emergency:coughBlood', 'Coughing up blood was reported.');
  }

  if (reasons.length) {
    return {
      ...base,
      level: 'emergency',
      title: 'Get emergency help now',
      action: EMERGENCY_ACTION,
      reasons,
      matchedRules,
      explanations: [],
    };
  }

  if (EMERGENCY.some((flag) => input.flags[flag.code] !== 'no')) {
    add(
      'uncertain:warning-signs',
      'An emergency warning sign could not be confidently ruled out.',
    );
  }

  if (input.age < 18) {
    add(
      'scope:child',
      'Children need individual assessment by a qualified clinician.',
    );
  }

  if (input.age >= 65) {
    add(
      'risk:older-adult',
      'Older adults need individual clinical advice for these symptoms.',
    );
  }

  for (const question of activeQuestions(input.symptoms)) {
    if (input.answers[question.code] === 'yes') {
      add(
        `follow-up:${question.code}`,
        question.label.replace(/\?$/, ''),
      );
    } else if (input.answers[question.code] !== 'no') {
      add(
        `uncertain:${question.code}`,
        `Uncertain answer: ${question.label}`,
      );
    }
  }

  if (input.severity === 'severe') {
    add('severity:severe', 'Symptoms were described as severe.');
  }

  if (input.symptoms.includes('vomiting') && input.days > 2) {
    add(
      'duration:vomiting',
      'Vomiting has lasted more than 2 days.',
    );
  }

  if (input.symptoms.includes('diarrhoea') && input.days > 7) {
    add(
      'duration:diarrhoea',
      'Diarrhoea has lasted more than 7 days.',
    );
  }

  if (input.days > 7) {
    add(
      'duration:persistent',
      'Persistent symptoms need a clinician assessment.',
    );
  }

  if (reasons.length) {
    return {
      ...base,
      level: 'urgent',
      title: 'Contact a clinician today',
      action:
        'Seek same-day medical advice. If symptoms are severe, rapidly '
        + 'worsening, or any emergency sign is present, seek emergency '
        + 'help now. Do not wait for a routine booking.',
      reasons,
      matchedRules,
      explanations: [],
    };
  }

  const has = (symptom) => input.symptoms.includes(symptom);
  const explanations = [];

  if (!has('other') && !input.symptoms.some((symptom) => INTAKE_ONLY_SYMPTOMS.has(symptom))) {
    if (
      has('fever') &&
      (has('cough') || has('throat')) &&
      (has('aches') || has('fatigue'))
    ) {
      explanations.push(
        'Some symptoms overlap with a flu-like respiratory illness. '
        + 'Other infections can look similar; this does not identify a virus.',
      );

      add(
        'pattern:flu-like',
        'Fever, respiratory symptoms and body aches/tiredness were selected.',
      );
    } else if (has('nose') && (has('throat') || has('cough'))) {
      explanations.push(
        'Some symptoms overlap with a cold-like respiratory illness. '
        + 'Symptoms alone cannot confirm the cause.',
      );

      add(
        'pattern:cold-like',
        'Nose symptoms with a sore throat or cough were selected.',
      );
    }

    if (has('vomiting') && has('diarrhoea')) {
      explanations.push(
        'Vomiting with diarrhoea can occur with a stomach infection '
        + 'or food-related illness. Other causes remain possible.',
      );

      add(
        'pattern:digestive',
        'Vomiting and diarrhoea were selected together.',
      );
    }
  }

  if (!explanations.length) {
    add(
      'scope:no-pattern',
      'A clinician needs to assess this symptom combination to identify the cause.',
    );
  }

  return {
    ...base,
    level: 'guidance',
    title: 'Clinical advice may still be needed',
    action:
      'These answers cannot establish that you are safe or rule out '
      + 'serious illness. Contact a clinician if concerned, if symptoms '
      + 'persist, or if they worsen. Seek immediate help for any new '
      + 'emergency sign.',
    reasons,
    matchedRules,
    explanations,
  };
}
