import { apiRequest } from './apiClient.js';

// Load the specialties supported by the server.
export async function getSpecialties({ signal } = {}) {
  const data = await apiRequest('/doctors/specialties', { signal });

  return data.specialties;
}

// Load the signed-in user's own application.
export async function getMyApplication({ signal } = {}) {
  const data = await apiRequest('/doctors/application', { signal });

  return data.application;
}

// Submit a new application or resubmit a rejected application.
export async function submitApplication(details) {
  const data = await apiRequest('/doctors/application', {
    method: 'POST',
    body: details,
  });

  return data.application;
}

// Administrator access is checked by the backend.
export async function getApplications({
  status = 'pending',
  page = 1,
  signal,
} = {}) {
  const query = new URLSearchParams({
    status,
    page: String(page),
    limit: '20',
  });

  return apiRequest(`/admin/doctor-applications?${query.toString()}`, {
    signal,
  });
}

// Include the application version to prevent reviewing an outdated submission.
export async function reviewApplication(applicationId, review) {
  const data = await apiRequest(
    `/admin/doctor-applications/${encodeURIComponent(applicationId)}/review`,
    {
      method: 'POST',
      body: review,
    },
  );

  return data.application;
}