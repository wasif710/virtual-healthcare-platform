import { findHealthCase } from './healthStore.js';
import { AppError } from '../utils/AppError.js';

export async function prepareSharedCase(userId, caseId) {
  if (!caseId) return null;

  const record = await findHealthCase(userId, caseId, { open: true });

  if (!record) {
    throw new AppError('Choose an open health case belonging to your account.', 404);
  }

  // This is a historical snapshot, not permission to browse other records.
  // Later case changes do not silently replace the shared information.
  return {
    caseId: record._id,
    version: record.version,
    title: record.title,
    description: record.description,
    concernType: record.concernType,
    symptomsStartedOn: record.symptomsStartedOn,
    clinicalStatus: record.clinicalStatus,
    sharedAt: new Date(),
  };
}
