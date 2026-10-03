import DoctorProfile from '../models/DoctorProfile.js';

// Doctor access comes from an approved professional profile.
export async function resolveUserAccess(user) {
  const roles = ['user'];

  if (Array.isArray(user.roles) && user.roles.includes('admin')) {
    roles.push('admin');
  }

  const approvedProfile = await DoctorProfile.exists({
    user: user._id,
    status: 'approved',
  });

  if (approvedProfile) {
    roles.push('doctor');
  }

  return {
    ...user,
    roles,
  };
}