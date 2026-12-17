import { createPlan, findDoctorPlan, findPlanForBooking, listPlans, updateDoctorPlan } from './followUpStore.js';
import { findDoctorProfile } from './doctorProfileStore.js';
import { getConsultation } from './consultationService.js';
import { addConsultationIdentities } from './consultationIdentityService.js';
import { AppError } from '../utils/AppError.js';

function id(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) throw new AppError('Invalid record ID.', 400);
  return value.toLowerCase();
}
async function doctorAccess(user) {
  if (!user.roles?.includes('doctor') || !await findDoctorProfile({ userId: user._id, approved: true })) {
    throw new AppError('Approved doctor access is required.', 403);
  }
}
function view(plan) {
  return {
    id: plan._id.toString(), slotId: plan.slot.toString(), bookingId: plan.bookingId.toString(),
    doctorId: plan.doctor.toString(), patientId: plan.patient.toString(),
    consultationAt: plan.consultationAt, caseTitle: plan.caseTitle,
    reviewAt: plan.reviewAt, instructions: plan.instructions, status: plan.status,
    completionNote: plan.completionNote, finalizedAt: plan.finalizedAt, version: plan.version,
    createdAt: plan.createdAt,
  };
}
export async function createFollowUp(user, input) {
  await doctorAccess(user);
  const { record } = await getConsultation(user, input.slotId, input.bookingId);
  if (record.doctorId !== user._id.toString()) throw new AppError('Only the assigned doctor can plan follow-up care.', 403);
  if (record.status !== 'completed') throw new AppError('Complete this consultation before planning follow-up care.', 409);
  const reviewAt = new Date(input.reviewAt);
  if (reviewAt.getTime() <= Date.now()) throw new AppError('Choose a future review date.', 400);
  const filter = { slot: id(input.slotId), bookingId: id(input.bookingId) };
  // Same consultation has one plan. A lost response can be retried without duplicating it.
  const existing = await findPlanForBooking(filter.slot, filter.bookingId);
  if (existing) {
    if (existing.instructions !== input.instructions || existing.reviewAt.getTime() !== reviewAt.getTime()) {
      throw new AppError('A plan already exists. Open Follow-up Care to manage it.', 409);
    }
    return view(existing);
  }
  try {
    return view(await createPlan({ ...filter, doctor: user._id, patient: id(record.patientId),
      consultationAt: record.startsAt, caseTitle: record.sharedCase?.title || '', reviewAt,
      instructions: input.instructions,
      events: [{ action: 'created', actor: user._id, note: input.instructions, recordedAt: new Date() }],
    }));
  } catch (error) {
    if (error.code === 11000 || (error.code === '23505' && error.constraint === 'follow_up_unique_booking')) throw new AppError('A plan already exists. Refresh Follow-up Care.', 409);
    throw error;
  }
}
export async function listFollowUps(user, { perspective, status, page }) {
  if (perspective === 'doctor') await doctorAccess(user);
  const now = new Date();
  const { plans, total, planned, due, completed } = await listPlans(user._id, { perspective, status, page }, now);
  const records = await addConsultationIdentities(plans.map(view));
  return { records, summary: { planned, due, completed }, serverNow: now,
    pagination: { total, totalPages: Math.max(1, Math.ceil(total / 12)), page } };
}
export async function finalizeFollowUp(user, planId, input) {
  await doctorAccess(user);
  const planKey = id(planId);
  const existing = await findDoctorPlan(planKey, user._id);
  if (!existing) throw new AppError('Follow-up plan not found.', 404);
  if (existing.status !== 'planned') throw new AppError('This plan has already been finalized.', 409);
  const now = new Date();
  const editing = input.status === 'planned';
  const reviewAt = editing ? new Date(input.reviewAt) : null;
  if (editing && (!Number.isFinite(reviewAt.getTime()) || reviewAt <= now)) throw new AppError('Choose a future review date.', 400);
  const changes = editing
    ? { reviewAt, instructions: input.instructions }
    : { status: input.status, completionNote: input.note, finalizedAt: now };
  const event = {
    action: editing ? 'updated' : input.status,
    actor: user._id,
    note: editing ? `${reviewAt.toISOString()} · ${input.instructions}` : input.note,
    recordedAt: now,
  };
  const plan = await updateDoctorPlan(planKey, user._id, input.version, changes, event);
  if (!plan) throw new AppError('This plan changed. Refresh before trying again.', 409);
  return view(plan);
}
