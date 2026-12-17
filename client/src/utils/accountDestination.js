export function defaultAccountPath(user) {
  if (user?.roles?.includes('admin')) return '/admin';
  if (user?.roles?.includes('doctor')) return '/doctor/dashboard';
  return '/account';
}
export function loginDestination(user, returnTo) {
  // Only known local account routes, with role checks; no external redirect.
  if (typeof returnTo === 'string' && !/[\\\s]/.test(returnTo)) {
    const path = returnTo.split(/[?#]/)[0];
    const personal = ['/account', '/my-health', '/doctors', '/appointments', '/doctors-seen', '/prescriptions', '/laboratory', '/payments', '/payment-history', '/insurance', '/consultations', '/home-visits', '/follow-ups', '/emergencies', '/wellness', '/disease-map', '/symptom-checker', '/doctor/application'];
    const doctor = ['/doctor/dashboard', '/doctor/reports', '/doctor/prescriptions', '/doctor/laboratory', '/doctor/availability', '/doctor/consultations', '/doctor/case-reviews', '/doctor/home-visits', '/doctor/follow-ups'];
    const admin = ['/admin', '/admin/doctor-applications', '/admin/home-visits', '/admin/emergencies', '/admin/wellness', '/admin/users', '/admin/audit', '/admin/reports', '/admin/insurance', '/admin/payment-reviews', '/admin/pharmacy-requests', '/admin/heatmap', '/admin/account'];
    if (user?.roles?.includes('admin')) return admin.includes(path) ? returnTo : '/admin';
    if (personal.includes(path) || (user?.roles?.includes('doctor') && doctor.includes(path)) || (user?.roles?.includes('admin') && admin.includes(path))) return returnTo;
  }
  return defaultAccountPath(user);
}
