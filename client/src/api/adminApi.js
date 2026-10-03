import { apiRequest, ApiError } from './apiClient.js';

const accountCountFields = [
  'total',
  'active',
  'suspended',
  'unclassified',
  'doctors',
  'administrators',
];

export async function getAdminOverview({ signal } = {}) {
  const data = await apiRequest('/admin/overview', { signal });
  const accounts = data?.accounts;

  const hasValidCounts =
    accounts &&
    accountCountFields.every(
      (field) =>
        Number.isSafeInteger(accounts[field]) && accounts[field] >= 0,
    );

  if (!hasValidCounts) {
    throw new ApiError(
      'The server returned an incomplete account overview. Please refresh and try again.',
    );
  }

  return accounts;
}