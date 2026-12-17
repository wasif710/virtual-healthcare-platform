import { findAccountsByIds } from './accountStore.js';
import { doctorIdentities } from './doctorProfileStore.js';

export async function addConsultationIdentities(records) {
  if (records.length === 0) return [];

  const patientIds = [
    ...new Set(records.map((record) => String(record.patientId))),
  ];

  const doctorIds = [
    ...new Set(records.map((record) => String(record.doctorId))),
  ];

  const [patients, doctors] = await Promise.all([
    findAccountsByIds(patientIds),

    doctorIdentities(doctorIds, { byUser: true }),
  ]);

  return records.map((record) => ({
    ...record,

    patient: {
      id: record.patientId,
      fullName:
        patients.get(String(record.patientId))?.fullName ||
        'Patient account unavailable',
    },

    doctor: {
      id: record.doctorId,
      professionalName:
        doctors.get(String(record.doctorId))?.professionalName ||
        'Doctor profile unavailable',
    },
  }));
}