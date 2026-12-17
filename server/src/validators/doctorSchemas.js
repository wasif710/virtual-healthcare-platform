import { z } from 'zod';
import { coordinatesSchema } from './locationSchema.js';
import { DOCTOR_SPECIALTY_VALUES } from '../constants/doctorSpecialties.js';

export const doctorApplicationSchema = z
  .object({
    professionalName: z
      .string()
      .trim()
      .min(2, 'Enter your professional name.')
      .max(100, 'Professional name cannot exceed 100 characters.'),

    registrationNumber: z
      .string()
      .trim()
      .toUpperCase()
      .min(2, 'Enter your medical registration number.')
      .max(60, 'Registration number is too long.')
      .regex(
        /^[A-Z0-9/-]+$/,
        'Use letters, numbers, hyphens or slashes.',
      ),

    specialty: z.enum(DOCTOR_SPECIALTY_VALUES, {
      error: 'Select a supported specialty.',
    }),

    qualification: z
      .string()
      .trim()
      .min(2, 'Enter your professional qualification.')
      .max(200, 'Qualification cannot exceed 200 characters.'),

    experienceYears: z
      .number()
      .int('Experience must be a whole number.')
      .min(0, 'Experience cannot be negative.')
      .max(70, 'Check the number of experience years.'),

    phone: z
      .string()
      .trim()
      .regex(
        /^\+?[0-9]{10,15}$/,
        'Enter 10–15 digits, optionally starting with +.',
      ),

    city: z
      .string()
      .trim()
      .min(2, 'Enter your city.')
      .max(100, 'City cannot exceed 100 characters.'),

    workplace: z
      .string()
      .trim()
      .max(200, 'Workplace cannot exceed 200 characters.')
      .default(''),

    biography: z
      .string()
      .trim()
      .min(30, 'Write at least 30 characters about your experience.')
      .max(1500, 'Biography cannot exceed 1500 characters.'),

    declarationAccepted: z.literal(true, {
      error: 'Confirm that the supplied information is accurate.',
    }),
  })
  .strict();

export const editProfessionalProfileSchema = doctorApplicationSchema
  .pick({ phone: true, city: true, workplace: true, biography: true })
  .extend({ version: z.number().int().min(1), visitPracticeLocation: coordinatesSchema.nullable().optional() });

export const doctorReviewSchema = z
  .object({
    applicationVersion: z
      .number()
      .int()
      .min(1),

    decision: z.enum(['approved', 'rejected']),

    feedback: z
      .string()
      .trim()
      .min(10, 'Provide at least 10 characters of applicant feedback.')
      .max(1000, 'Feedback cannot exceed 1000 characters.'),

    credentialsChecked: z.boolean(),

    verificationNotes: z
      .string()
      .trim()
      .max(2000, 'Verification notes cannot exceed 2000 characters.')
      .default(''),
  })
  .strict()
  .superRefine((data, context) => {
    if (data.decision !== 'approved') return;

    if (!data.credentialsChecked) {
      context.addIssue({
        code: 'custom',
        path: ['credentialsChecked'],
        message: 'Verify the credentials before approving.',
      });
    }

    if (data.verificationNotes.length < 10) {
      context.addIssue({
        code: 'custom',
        path: ['verificationNotes'],
        message: 'Record how the credentials were verified.',
      });
    }
  });
