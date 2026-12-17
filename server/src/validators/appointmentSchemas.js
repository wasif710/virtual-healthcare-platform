import { z } from 'zod';

import {
  BOOKING_NOTICE_MS,
  CONSULTATION_MODES,
  MAX_CONSULTATION_FEE_PKR,
  MAX_SLOTS_PER_REQUEST,
  PUBLISH_WINDOW_MS,
  SLOT_START_INCREMENT_MS,
} from '../constants/appointmentRules.js';

const slotInputSchema = z
  .object({
    startsAt: z.string().datetime({ offset: true }),

    mode: z.enum(CONSULTATION_MODES),

    feePkr: z
      .number()
      .int()
      .min(0)
      .max(MAX_CONSULTATION_FEE_PKR),

    clinicAddress: z.string().trim().max(300).default(''),
  })
  .strict()
  .superRefine((slot, context) => {
    const startsAt = Date.parse(slot.startsAt);

    // Invalid date strings are already rejected by the field schema.
    if (!Number.isFinite(startsAt)) return;

    if (startsAt % SLOT_START_INCREMENT_MS !== 0) {
      context.addIssue({
        code: 'custom',
        path: ['startsAt'],
        message: 'Choose a start time in 5-minute increments.',
      });
    }

    const now = Date.now();

    if (startsAt < now + BOOKING_NOTICE_MS) {
      context.addIssue({
        code: 'custom',
        path: ['startsAt'],
        message: 'Publish a slot at least 5 minutes in the future.',
      });
    }

    if (startsAt > now + PUBLISH_WINDOW_MS) {
      context.addIssue({
        code: 'custom',
        path: ['startsAt'],
        message: 'Slots can be published up to 60 days ahead.',
      });
    }

    if (slot.mode === 'in-person' && slot.clinicAddress.length < 10) {
      context.addIssue({
        code: 'custom',
        path: ['clinicAddress'],
        message: 'Provide a complete clinic address of at least 10 characters.',
      });
    }

    if (slot.mode === 'online' && slot.clinicAddress !== '') {
      context.addIssue({
        code: 'custom',
        path: ['clinicAddress'],
        message: 'Leave the clinic address empty for online consultations.',
      });
    }
  });

export const publishSlotsSchema = z
  .object({
    slots: z
      .array(slotInputSchema)
      .min(1)
      .max(MAX_SLOTS_PER_REQUEST),
  })
  .strict()
  .superRefine((input, context) => {
    const seenTimes = new Set();

    input.slots.forEach((slot, index) => {
      const time = Date.parse(slot.startsAt);

      if (!Number.isFinite(time)) return;

      if (seenTimes.has(time)) {
        context.addIssue({
          code: 'custom',
          path: ['slots', index, 'startsAt'],
          message: 'The same start time cannot be submitted twice.',
        });
      }

      seenTimes.add(time);
    });
  });

export const bookAppointmentSchema = z
  .object({
    reason: z.string().trim().min(10).max(1000),
    caseId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
    shareCase: z.boolean().default(false),
  })
  .strict()
  .superRefine((input, context) => {
    if (Boolean(input.caseId) !== input.shareCase) {
      context.addIssue({
        code: 'custom',
        path: ['caseId'],
        message: 'Select a case and confirm sharing it with the booked doctor.',
      });
    }
  });

export const cancelAppointmentSchema = z
  .object({
    cancellationReason: z.string().trim().min(10).max(500),
  })
  .strict();