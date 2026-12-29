import { apiRequest } from './apiClient.js';

function queryString(values) {
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') {
      query.set(key, String(value));
    }
  }

  return query.toString();
}

export function getDoctorSchedule({ page = 1, signal } = {}) {
  return apiRequest(
    `/appointments/availability?${queryString({ page, limit: 20 })}`,
    { signal },
  );
}

export function publishSlots(slots) {
  return apiRequest('/appointments/availability', {
    method: 'POST',
    body: { slots },
  });
}

export function withdrawSlot(slotId) {
  return apiRequest(
    `/appointments/availability/${encodeURIComponent(slotId)}/withdraw`,
    { method: 'POST' },
  );
}

export function findDoctors({
  specialty = '',
  city = '',
  name = '',
  page = 1,
  signal,
} = {}) {
  return apiRequest(
    `/appointments/doctors?${queryString({
      specialty,
      city,
      name,
      page,
      limit: 20,
    })}`,
    { signal },
  );
}

export function getDoctorSlots(profileId, { page = 1, startsBefore, signal } = {}) {
  return apiRequest(
    `/appointments/doctors/${encodeURIComponent(profileId)}/slots?${queryString({
      page,
      limit: 20,
      startsBefore,
    })}`,
    { signal },
  );
}

export function bookSlot(slotId, reason) {
  return apiRequest(
    `/appointments/slots/${encodeURIComponent(slotId)}/book`,
    {
      method: 'POST',
      body: { reason },
    },
  );
}

export function getMyAppointments({ page = 1, status, from, through, signal } = {}) {
  return apiRequest(
    `/appointments/mine?${queryString({ page, limit: 20, status, from, through })}`,
    { signal },
  );
}

export function cancelBooking(slotId, bookingId, cancellationReason) {
  return apiRequest(
    `/appointments/slots/${encodeURIComponent(slotId)}/bookings/${encodeURIComponent(bookingId)}/cancel`,
    {
      method: 'POST',
      body: { cancellationReason },
    },
  );
}
export function reopenSlot(slotId) {
  return apiRequest(
    `/appointments/availability/${encodeURIComponent(slotId)}/reopen`,
    { method: 'POST' },
  );
}
