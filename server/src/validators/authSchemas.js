import { z } from 'zod';

// Use the same email format for registration and login.
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Email address is required.')
  .max(254, 'Email address is too long.')
  .email('Enter a valid email address.');

// Do not trim passwords: spaces may be an intentional part of them.
const registrationPasswordSchema = z
  .string()
  .min(8, 'Password must contain at least 8 characters.')
  .max(17, 'Password cannot exceed 17 characters.');

const currentPassword = z.string().min(1, 'Password is required.').max(128, 'Password cannot exceed 128 characters.');
const mfaCode = z.string().trim().regex(/^(?:\d{6}|[a-fA-F0-9]{20})$/, 'Enter a six-digit authenticator code or a recovery code.');

export const profileSchema = z.object({ fullName: z.string().trim().min(2).max(100) }).strict();
export const mfaStartSchema = z.object({ password: currentPassword }).strict();
export const mfaConfirmSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/) }).strict();
export const mfaDisableSchema = z.object({ password: currentPassword, code: mfaCode }).strict();

export const recoverySchema = z.object({
  email: emailSchema,
  code: z.string().trim().regex(/^[a-f0-9]{20}$/i),
  password: registrationPasswordSchema,
}).strict();

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must contain at least 2 characters.')
      .max(100, 'Full name cannot exceed 100 characters.'),

    email: emailSchema,

    password: registrationPasswordSchema,

    confirmPassword: z
      .string()
      .min(1, 'Please confirm your password.')
      .max(17, 'Password confirmation is too long.'),
  })
  .strict()
  .refine(
    (data) => data.password === data.confirmPassword,
    {
      message: 'Passwords do not match.',
      path: ['confirmPassword'],
    },
  );

export const loginSchema = z
  .object({
    email: emailSchema,

    // Login checks credentials without imposing new registration rules.
    password: currentPassword,
    code: mfaCode.optional(),
  })
  .strict();
