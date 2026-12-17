import { z } from 'zod';

const pakistanDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Karachi',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function todayInPakistan() {
  const parts = pakistanDateFormatter.formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function validDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00Z`);

  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

const pastDateSchema = z
  .string()
  .max(10)
  .refine(
    (value) =>
      value === '' ||
      (
        validDateOnly(value) &&
        value >= '1900-01-01' &&
        value <= todayInPakistan()
      ),
    {
      message: 'Enter a valid date from 1900 through today, or leave it empty.',
    },
  );

const healthListSchema = z
  .array(z.string().trim().min(2).max(200))
  .max(30)
  .refine(
    (items) =>
      new Set(items.map((item) => item.toLowerCase())).size ===
      items.length,
    {
      message: 'Remove duplicate entries.',
    },
  );

const emergencyContactSchema = z
  .object({
    name: z.string().trim().max(100),
    relationship: z.string().trim().max(50),
    phone: z
      .string()
      .trim()
      .max(20)
      .refine(
        (value) => value === '' || /^\+?[0-9]{10,15}$/.test(value),
        {
          message: 'Enter 10 to 15 digits, optionally starting with +.',
        },
      ),
  })
  .strict()
  .superRefine((contact, context) => {
    const anyProvided =
      contact.name !== '' ||
      contact.relationship !== '' ||
      contact.phone !== '';

    if (!anyProvided) return;

    if (contact.name.length < 2) {
      context.addIssue({
        code: 'custom',
        path: ['name'],
        message: 'Enter the emergency contact name.',
      });
    }

    if (contact.relationship.length < 2) {
      context.addIssue({
        code: 'custom',
        path: ['relationship'],
        message: 'Enter your relationship to this contact.',
      });
    }

    if (!contact.phone) {
      context.addIssue({
        code: 'custom',
        path: ['phone'],
        message: 'Enter the emergency contact phone number.',
      });
    }
  });

export const saveHealthProfileSchema = z
  .object({
    // Zero means the user is creating their profile for the first time.
    version: z.number().int().min(0),

    dateOfBirth: pastDateSchema,

    bloodGroup: z.enum([
      'unknown',
      'A+',
      'A-',
      'B+',
      'B-',
      'AB+',
      'AB-',
      'O+',
      'O-',
    ]),

    allergyStatus: z.enum(['unknown', 'none-known', 'reported']),
    allergies: healthListSchema,
    currentMedications: healthListSchema,
    existingConditions: healthListSchema,
    emergencyContact: emergencyContactSchema,
  })
  .strict()
  .superRefine((profile, context) => {
    if (
      profile.allergyStatus === 'reported' &&
      profile.allergies.length === 0
    ) {
      context.addIssue({
        code: 'custom',
        path: ['allergies'],
        message: 'List at least one reported allergy.',
      });
    }

    if (
      profile.allergyStatus !== 'reported' &&
      profile.allergies.length > 0
    ) {
      context.addIssue({
        code: 'custom',
        path: ['allergyStatus'],
        message: 'Select reported allergies when allergy entries are present.',
      });
    }
  });

export const createHealthCaseSchema = z
  .object({
    creationKey: z.string().uuid(),
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().min(10).max(3000),
    concernType: z.enum(['symptoms', 'checkup', 'follow-up', 'other']),
    symptomsStartedOn: pastDateSchema,
  })
  .strict();

export const closeHealthCaseSchema = z
  .object({
    version: z.number().int().min(1),
    closureReason: z.string().trim().min(10).max(500),
  })
  .strict();