export function actionLabel(record) {
  if (/\/users\/[^/]+\/access$/.test(record.target)) return 'Account access change';
  if (/\/doctor-applications\/[^/]+\/review$/.test(record.target)) return 'Doctor application review';
  if (/\/home-visits\/[^/]+\/escalation$/.test(record.target)) return 'Home visit escalation';
  if (record.action === 'wellness.editorial') return record.method === 'POST' ? 'Save article draft' : 'Update wellness article';
  if (record.action === 'emergency.simulation') return 'Update dispatch request';
  return actions[record.action] || record.action;
}
const actions = { 'administrator.management': 'Administrator management', 'wellness.editorial': 'Wellness editorial action', 'emergency.simulation': 'Dispatch request action' };
