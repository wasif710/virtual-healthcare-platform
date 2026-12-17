import { closeHealthCase, createHealthCase, findHealthCase, findHealthProfile, listHealthCases, writeHealthProfile } from './healthStore.js';
import { AppError } from '../utils/AppError.js';

function validateCaseId(caseId) {
  if (!/^[a-f0-9]{24}$/i.test(caseId)) {
    throw new AppError('Invalid health case ID.', 400);
  }
}

function toProfile(profile) {
  if (!profile) return null;

  return {
    id: profile._id.toString(),
    dateOfBirth: profile.dateOfBirth,
    bloodGroup: profile.bloodGroup,
    allergyStatus: profile.allergyStatus,
    allergies: profile.allergies,
    currentMedications: profile.currentMedications,
    existingConditions: profile.existingConditions,
    emergencyContact: {
      name: profile.emergencyContact?.name || '',
      relationship: profile.emergencyContact?.relationship || '',
      phone: profile.emergencyContact?.phone || '',
    },
    informationSource: profile.informationSource,
    version: profile.version,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

function toCase(record) {
  return {
    id: record._id.toString(),
    title: record.title,
    description: record.description,
    concernType: record.concernType,
    symptomsStartedOn: record.symptomsStartedOn,
    status: record.status,
    clinicalStatus: record.clinicalStatus,
    informationSource: record.informationSource,
    closedAt: record.closedAt,
    closureReason: record.closureReason,
    version: record.version,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function getOwnProfile(userId) {
  const profile = await findHealthProfile(userId);

  return { profile: toProfile(profile) };
}

export async function saveOwnProfile(userId, input) {
  const details = {
    dateOfBirth: input.dateOfBirth,
    bloodGroup: input.bloodGroup,
    allergyStatus: input.allergyStatus,
    allergies: input.allergies,
    currentMedications: input.currentMedications,
    existingConditions: input.existingConditions,
    emergencyContact: {
      name: input.emergencyContact.name,
      relationship: input.emergencyContact.relationship,
      phone: input.emergencyContact.phone,
    },
  };

  const profile = await writeHealthProfile(userId, details, input.version);
  if (!profile) {
    throw new AppError(input.version === 0
      ? 'Your health profile already exists. Refresh before editing it.'
      : 'Your health profile changed or is unavailable. Refresh before saving again.', 409);
  }
  return { created: input.version === 0, profile: toProfile(profile) };
}

function sameCaseInput(record, input) {
  return (
    record.title === input.title &&
    record.description === input.description &&
    record.concernType === input.concernType &&
    record.symptomsStartedOn === input.symptomsStartedOn
  );
}

export async function createOwnCase(userId, input) {
  const { record, created } = await createHealthCase(userId, input);
  if (!record || !sameCaseInput(record, input)) {
    throw new AppError('This submission key was already used for different details. Start a new case.', 409);
  }
  return { created, healthCase: toCase(record) };
}

export async function listOwnCases(userId, { status, page, limit }) {
  const { records, total, activeCaseCount } = await listHealthCases(userId, { status, page, limit });

  return {
    cases: records.map(toCase),
    patientStatus: activeCaseCount > 0 ? 'active' : 'inactive',
    activeCaseCount,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getOwnCase(userId, caseId) {
  validateCaseId(caseId);

  const record = await findHealthCase(userId, caseId);

  if (!record) {
    throw new AppError('Health case not found.', 404);
  }

  return { healthCase: toCase(record) };
}

export async function closeOwnCase(userId, caseId, input) {
  validateCaseId(caseId);

  const record = await closeHealthCase(userId, caseId, input);

  if (record) {
    return { healthCase: toCase(record) };
  }

  const current = await findHealthCase(userId, caseId);

  if (!current) {
    throw new AppError('Health case not found.', 404);
  }

  // A retry after a lost response should not duplicate the action.
  if (
    current.status === 'closed' &&
    current.version === input.version + 1 &&
    current.closureReason === input.closureReason
  ) {
    return { healthCase: toCase(current) };
  }

  if (current.clinicalStatus === 'active') {
    throw new AppError(
      'This case has an active clinical assessment. Ask your treating doctor to review it before closure.',
      409,
    );
  }

  throw new AppError(
    'This case changed or was already closed. Refresh before trying again.',
    409,
  );
}