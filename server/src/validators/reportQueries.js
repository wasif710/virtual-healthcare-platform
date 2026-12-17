import { z } from 'zod';
import { AppError } from '../utils/AppError.js';

const page = z.string().regex(/^[1-9]\d{0,4}$/).default('1').transform(Number);
const doctorsSeenQuery = z.object({ page }).strict();
const doctorReportQuery = z.object({
  historyPage: page,
  patientPage: page,
  limit: z.string().regex(/^(?:[1-9]|[1-4]\d|50)$/).default('50').transform(Number),
  status: z.enum(['all', 'scheduled', 'in-progress', 'completed', 'no-show', 'cancelled']).default('all'),
  repeatOnly: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
}).strict();

export function parseReportQuery(query, type) {
  const result = (type === 'doctor' ? doctorReportQuery : doctorsSeenQuery).safeParse(query);
  if (!result.success) throw new AppError('Choose valid report filters.', 400);
  return result.data;
}
