import { getConsultation } from './consultationService.js';
import { AppError } from '../utils/AppError.js';

export async function requireCompletedCare(user, slotId, bookingId) {
  const { record } = await getConsultation(user, slotId, bookingId);
  if (record.doctorId !== String(user._id)) throw new AppError('Only the treating doctor can document this care.', 403);
  if (record.status !== 'completed') throw new AppError('Complete the consultation before documenting this care.', 409);
}
