import { Router } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';

import { symptomPresentation } from '../services/symptomPresentation.js';
import { getSymptomDoctors, recommendedSpecialties } from '../services/symptomDoctorService.js';

import { findAssessment, listAssessments, storeAssessment } from '../services/assessmentStore.js';

import { requireAuth } from '../middleware/authMiddleware.js';
import { csrfProtection } from '../middleware/csrfProtection.js';
import { validateRequest } from '../middleware/validateRequest.js';

import { AppError } from '../utils/AppError.js';
import { createOwnCase } from '../services/healthService.js';

import {
  SYMPTOMS,
  EMERGENCY,
  FOLLOW_UP,
  SOURCES,
  EMERGENCY_ACTION,
  RULE_VERSION,
  activeQuestions,
  evaluateSymptoms,
} from '../services/symptomEngine.js';

import { GUIDED_QUESTIONS, guidedQuestions, normalizeGuidedAnswers, hasEmergencyAnswer } from '../constants/symptomQuestionnaire.js';
import { SYMPTOM_CATEGORIES, SYMPTOM_DETAILS, SYMPTOM_TOPICS, describeSymptomDetails } from '../constants/symptomCatalog.js';

const router = Router();

router.use(requireAuth, csrfProtection);

const answer = z.enum(['yes', 'no', 'unsure']);

export const assessmentSchema = z
  .object({
    creationKey: z.string().uuid(),

    age: z.number().int().min(0).max(120),

    days: z.number().int().min(0).max(365),

    severity: z.enum(['mild', 'moderate', 'severe']),

    symptoms: z
      .array(z.enum(SYMPTOMS.map((symptom) => symptom.code)))
      .min(1)
      .max(SYMPTOMS.length)
      .refine(
        (items) => new Set(items).size === items.length,
        'Remove duplicates.',
      ),

    flags: z
      .object(
        Object.fromEntries(
          EMERGENCY.map((question) => [question.code, answer]),
        ),
      )
      .strict(),

    answers: z
      .object(
        Object.fromEntries(
          FOLLOW_UP.map((question) => [
            question.code,
            answer.optional(),
          ]),
        ),
      )
      .strict(),

    details: z.object(Object.fromEntries(GUIDED_QUESTIONS.map((question) => [question.code, z.enum(question.options.map((item) => item.value)).optional()]))).strict().optional(),
    symptomDetails: z.object(Object.fromEntries(SYMPTOM_DETAILS.map(({ key, options }) =>
      [key, z.enum(options).optional()]))).strict().optional(),
    careContext: z.enum(['none', 'cancer-concern', 'cancer-diagnosed']).optional(),
    consent: z.literal(true),
  })
  .strict()
  .superRefine((input, context) => {
    for (const { key, symptom } of SYMPTOM_DETAILS) {
      if (input.symptomDetails?.[key] && !input.symptoms.includes(symptom)) {
        context.addIssue({ code: 'custom', path: ['symptomDetails', key], message: 'Choose the matching symptom first.' });
      }
    }
    const active = activeQuestions(input.symptoms);
    const emergency = hasEmergencyAnswer(input);
    const normalized = normalizeGuidedAnswers(input);
    if (input.details) {
      const guided = guidedQuestions(input.symptoms, input.details);
      for (const [code, value] of Object.entries(input.answers)) {
        if (value !== normalized.answers[code]) context.addIssue({ code: 'custom', path: ['answers', code], message: 'Answer conflicts with the selected option.' });
      }
      for (const question of guided.filter(({ when }) => !when.includes('*'))) {
        if (!emergency && !input.details[question.code]) context.addIssue({ code: 'custom', path: ['details', question.code], message: 'Choose an option for this question.' });
      }
      for (const key of Object.keys(input.details)) {
        if (!guided.some((question) => question.code === key)) context.addIssue({ code: 'custom', path: ['details', key], message: 'Unexpected follow-up choice.' });
      }
    }

    for (const question of active) {
      if (!emergency && !normalized.answers[question.code]) {
        context.addIssue({
          code: 'custom',
          path: ['answers', question.code],
          message: 'Answer this follow-up question.',
        });
      }
    }

    for (const question of FOLLOW_UP) {
      if (
        !active.some((item) => item.code === question.code) &&
        input.answers[question.code]
      ) {
        context.addIssue({
          code: 'custom',
          path: ['answers', question.code],
          message: 'Unexpected follow-up answer.',
        });
      }
    }
  });

const limit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,

  keyGenerator: (req) => String(req.user._id),

  message: {
    success: false,
    message:
      'Too many submissions. Try again later. Do not delay urgent care.',
  },
});

function view(record) {
  return {
    id: String(record._id),
    input: record.input,
    result: { ...record.result, presentation: symptomPresentation(record.result, record.input) },
    recommendedSpecialty: record.result.level === 'emergency' ? null : recommendedSpecialties(record.input)[0] ?? null,
    createdAt: record.createdAt,
  };
}

router.get('/catalog', (req, res) => {
  return res.json({
    success: true,
    data: {
      symptoms: SYMPTOMS,
      categories: SYMPTOM_CATEGORIES,
      topics: SYMPTOM_TOPICS,
      symptomDetails: SYMPTOM_DETAILS,
      emergency: EMERGENCY,
      followUp: FOLLOW_UP,
      questionnaire: GUIDED_QUESTIONS,
      sources: SOURCES,
      emergencyAction: EMERGENCY_ACTION,
      ruleVersion: RULE_VERSION,
    },
  });
});

router.post(
  '/',
  limit,
  validateRequest(assessmentSchema),
  async (req, res) => {
    const body = req.validatedBody;
    const normalized = normalizeGuidedAnswers(body);

    // Canonical ordering makes retries independent of checkbox order.
    const input = {
      age: body.age,
      days: body.days,
      severity: body.severity,
      symptoms: [...body.symptoms].sort(),

      flags: Object.fromEntries(
        EMERGENCY.map((question) => [
          question.code,
          normalized.flags[question.code],
        ]),
      ),

      answers: Object.fromEntries(
        activeQuestions(body.symptoms).filter((question) => normalized.answers[question.code]).map((question) => [
          question.code,
          normalized.answers[question.code],
        ]),
      ),
    };

    // Preserve categorical choices for history and consent-based doctor review.
    if (body.details) input.details = Object.fromEntries(GUIDED_QUESTIONS.filter((question) => body.details[question.code]).map((question) => [question.code, body.details[question.code]]));
    if (body.symptomDetails && Object.keys(body.symptomDetails).length) {
      input.symptomDetails = Object.fromEntries(SYMPTOM_DETAILS.filter(({ key }) => body.symptomDetails[key])
        .map(({ key }) => [key, body.symptomDetails[key]]));
    }

    if (body.careContext !== undefined) input.careContext = body.careContext;

    const fingerprint = createHash('sha256')
      .update(JSON.stringify(input))
      .digest('hex');

    const record = await storeAssessment(req.user._id, {
      creationKey: body.creationKey, input, fingerprint, result: evaluateSymptoms(input), caseCreationKey: randomUUID(),
    });

    if (!record || record.fingerprint !== fingerprint) {
      throw new AppError(
        'This submission key has different answers. Start a new assessment.',
        409,
      );
    }

    return res.json({
      success: true,
      data: {
        assessment: view(record),
      },
    });
  },
);

router.get('/', async (req, res) => {
  const parsed = z.coerce
    .number()
    .int()
    .min(1)
    .max(10000)
    .safeParse(req.query.page ?? 1);

  if (!parsed.success) {
    throw new AppError('Invalid page.', 400);
  }

  const page = parsed.data;
  const { records, total } = await listAssessments(req.user._id, page);

  return res.json({
    success: true,
    data: {
      assessments: records.map(view),
      pagination: {
        page,
        totalPages: Math.ceil(total / 10),
      },
    },
  });
});

router.get('/:id/doctors', async (req, res) => {
  const data = await getSymptomDoctors(req.user._id, req.params.id);
  return res.json({ success: true, data });
});

router.post(
  '/:id/health-case',
  limit,
  validateRequest(
    z.object({
      confirmed: z.literal(true),
    }).strict(),
  ),
  async (req, res) => {
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) {
      throw new AppError('Invalid assessment.', 400);
    }

    const record = await findAssessment(req.user._id, req.params.id);

    if (!record) {
      throw new AppError('Assessment not found.', 404);
    }

    const labels = record.input.symptoms.map(
      (code) =>
        SYMPTOMS.find((symptom) => symptom.code === code)?.label ?? code,
    );

    const choices = GUIDED_QUESTIONS.filter((question) => record.input.details?.[question.code]).map((question) => `${question.label} ${question.options.find((option) => option.value === record.input.details[question.code])?.label}`);

    // A server-stored key makes repeated saves idempotent.
    const details = await createOwnCase(req.user._id, {
      creationKey: record.caseCreationKey,
      title: 'Self-reported symptom assessment',
      concernType: 'symptoms',
      symptomsStartedOn: '',

      description: [
        'Self-reported symptoms; not a clinician diagnosis.',
        `Symptoms: ${labels.join(', ')}.`,
        `Duration: ${record.input.days} day(s). Severity: ${record.input.severity}.`,
        ...choices,
        ...describeSymptomDetails(record.input.symptomDetails).map(({ question, answer }) => question + ' ' + answer),
        ...(record.input.careContext && record.input.careContext !== 'none' ? [`Reported care context: ${symptomPresentation(record.result, record.input).contextLabel}.`] : []),
        `Recorded assessment: ${record.result.assessedAt}.`,
        `Educational guidance: ${record.result.title}.`,
        `Reasons: ${record.result.reasons.join(' ')}`,
        'This record was saved with the patient’s confirmation. Clinical review is required.',
      ].join('\n'),
    });

    return res.json({
      success: true,
      data: details,
    });
  },
);

export default router;
