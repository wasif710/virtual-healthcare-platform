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
  .min(12, 'Password must contain at least 12 characters.')
  .max(128, 'Password cannot exceed 128 characters.');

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
      .max(128, 'Password confirmation is too long.'),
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
    password: z
      .string()
      .min(1, 'Password is required.')
      .max(128, 'Password cannot exceed 128 characters.'),
  })
  .strict();