import { apiRequest } from './apiClient.js';

const basePath = '/appointments/consultations';

function recordPath(slotId, bookingId) {
  return `${basePath}/${encodeURIComponent(slotId)}/${encodeURIComponent(bookingId)}`;
}

export function getConsultations({
  perspective = 'patient',
  status = 'all',
  page = 1,
  from,
  through,
  signal,
} = {}) {
  const query = new URLSearchParams({
    perspective,
    status,
    page: String(page),
    limit: '12',
  });
  if (from) query.set('from', from);
  if (through) query.set('through', through);

  return apiRequest(`${basePath}/mine?${query}`, { signal });
}

export function getConsultation(slotId, bookingId, { signal } = {}) {
  return apiRequest(recordPath(slotId, bookingId), { signal });
}

export function getConsultationMessages(slotId, bookingId, { before, signal } = {}) {
  const query = before ? `?${new URLSearchParams({ before })}` : '';
  return apiRequest(`${recordPath(slotId, bookingId)}/messages${query}`, { signal });
}

export function sendConsultationMessage(slotId, bookingId, body) {
  return apiRequest(`${recordPath(slotId, bookingId)}/messages`, { method: 'POST', body });
}

export function startConsultation(slotId, bookingId, version) {
  return apiRequest(`${recordPath(slotId, bookingId)}/start`, {
    method: 'POST',
    body: { version },
  });
}

export function completeConsultation(
  slotId,
  bookingId,
  version,
  summary,
) {
  return apiRequest(`${recordPath(slotId, bookingId)}/complete`, {
    method: 'POST',
    body: { version, summary },
  });
}

export function markConsultationNoShow(
  slotId,
  bookingId,
  version,
  reason,
) {
  return apiRequest(`${recordPath(slotId, bookingId)}/no-show`, {
    method: 'POST',
    body: { version, reason },
  });
}

export function bookConsultation(slotId, {
  reason,
  caseId,
  shareCase = false,
}) {
  return apiRequest(
    `/appointments/slots/${encodeURIComponent(slotId)}/book`,
    {
      method: 'POST',
      body: {
        reason,
        shareCase,
        ...(caseId ? { caseId } : {}),
      },
    },
  );
}
