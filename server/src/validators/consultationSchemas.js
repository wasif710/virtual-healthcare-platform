import { z } from 'zod';

export const startConsultationSchema = z.object({
  version: z.number().int().min(1),
}).strict();

export const completeConsultationSchema = z.object({
  version: z.number().int().min(1),
  summary: z.object({
    complaint: z.string().trim().min(10).max(2000),
    findings: z.string().trim().min(10).max(4000),
    assessment: z.string().trim().min(10).max(4000),
    advice: z.string().trim().min(10).max(4000),
    followUp: z.string().trim().min(10).max(2000),
    allergyReview: z.string().trim().min(3).max(1000).optional(),
  }).strict(),
}).strict();

export const noShowSchema = z.object({
  version: z.number().int().min(1),
  reason: z.string().trim().min(10).max(500),
}).strict();

export const consultationMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000).refine((body) => !body.includes('\0'), 'Message contains an unsupported character.'),
  clientMessageId: z.uuid(),
}).strict();
