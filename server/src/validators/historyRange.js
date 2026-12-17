import { z } from 'zod';
import { AppError } from '../utils/AppError.js';

const dateInput = z.iso.date().refine((value) => /^[1-9]/.test(value)).optional();
const range = z.object({ from: dateInput, through: dateInput });

export function parseHistoryRange({ from, through }) {
  if (!range.safeParse({ from, through }).success || (from && through && from > through)) {
    throw new AppError('Choose a valid date range. The end date must be on or after the start date.', 400);
  }
  const start = (day) => day ? new Date(`${day}T00:00:00+05:00`) : null;
  return { startsFrom: start(from), startsBefore: through ? new Date(start(through).getTime() + 86400000) : null };
}
