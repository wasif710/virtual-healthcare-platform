import { apiRequest } from './apiClient.js';

export function getHealthProfile({ signal } = {}) {
  return apiRequest('/my-health/profile', { signal });
}

export function saveHealthProfile(profile) {
  return apiRequest('/my-health/profile', {
    method: 'PUT',
    body: profile,
  });
}

export function getHealthCases({
  status = 'all',
  page = 1,
  signal,
} = {}) {
  const query = new URLSearchParams({
    status,
    page: String(page),
    limit: '10',
  });

  return apiRequest(`/my-health/cases?${query}`, { signal });
}

export function createHealthCase(healthCase) {
  return apiRequest('/my-health/cases', {
    method: 'POST',
    body: healthCase,
  });
}

export function closeHealthCase(caseId, details) {
  return apiRequest(
    `/my-health/cases/${encodeURIComponent(caseId)}/close`,
    {
      method: 'POST',
      body: details,
    },
  );
}