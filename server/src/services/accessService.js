import { findDoctorProfile } from './doctorProfileStore.js';

// Doctor access comes from an approved professional profile.
export async function resolveUserAccess(user) {
  const roles = ['user'];

  if (Array.isArray(user.roles) && user.roles.includes('admin')) {
    roles.push('admin');
  }

  const approvedProfile = await findDoctorProfile({ userId: user._id, approved: true });

  if (approvedProfile) {
    roles.push('doctor');
  }

  return {
    ...user,
    roles,
  };
}