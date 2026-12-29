import { accountCounts, changeAccountStatus, listAccounts } from './accountStore.js';
import { doctorIdentities, doctorStatusCounts } from './doctorProfileStore.js';
import { homeVisitStateCounts, updateVisitEscalation } from './homeVisitStore.js';
import { countSimulatedRequestsByStatus } from './emergencyStore.js';
import { countArticlesByStatus } from './wellnessStore.js';
import { consultationStateCounts } from './appointmentStore.js';
import { countUnconfirmedAudits, readAuditPage } from './adminAuditStore.js';
import { AppError } from '../utils/AppError.js';
function id(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/i.test(value)) throw new AppError('Invalid record ID.', 400);
  return value.toLowerCase();
}
function requireAdmin(user) {
  if (!user.roles?.includes('admin')) throw new AppError('Administrator access required.', 403);
}
function publicUser(user, approved = false) {
  return { id: user._id.toString(), fullName: user.fullName, email: user.email,
    accountStatus: ['active', 'suspended'].includes(user.accountStatus) ? user.accountStatus : 'unclassified',
    administrator: user.roles?.includes('admin') || false, doctor: user.roles?.includes('doctor') || false, approvedDoctor: approved,
    ...(user.seededTestAccount && { seededTestAccount: true }),
    accessVersion: user.accessVersion || 0, createdAt: user.createdAt, lastLoginAt: user.lastLoginAt };
}
export async function listManagedUsers(user, { status, search, page, role, sort }) {
  requireAdmin(user);
  const { records, total } = await listAccounts({ status, search, page, role, sort });
  const approved = await doctorIdentities(records.map((record) => record._id), { byUser: true, approved: true });
  return { records: records.map((record) => publicUser(record, approved.has(record._id.toString()))), pagination: { total, page, totalPages: Math.max(1, Math.ceil(total / 12)) } };
}
export async function updateUserAccess(user, targetId, input) {
  requireAdmin(user);
  const target = id(targetId);
  if (target.toString() === user._id.toString()) throw new AppError('You cannot change your own access.', 403);
  const updated = await changeAccountStatus(target, user._id, input);
  return publicUser(updated);
}
export async function setVisitEscalation(user, visitId, input) {
  requireAdmin(user);
  const record = await updateVisitEscalation(id(visitId), user._id, input);
  if (!record) throw new AppError('Visit unavailable or changed. Refresh before another update.', 409);
  return record;
}
export async function getSystemReport(user) {
  requireAdmin(user);
  const [accounts, applications, home, emergency, articles, consultations, auditUnconfirmed] = await Promise.all([
    accountCounts().then((rows) => Object.fromEntries(rows.map(({ status, count }) => [status, count]))),
    doctorStatusCounts(), homeVisitStateCounts(), countSimulatedRequestsByStatus(), countArticlesByStatus(),
    consultationStateCounts(), countUnconfirmedAudits(),
  ]);
  return { generatedAt: new Date(), accounts, applications, ...home, emergency, articles, consultations, auditUnconfirmed };
}
export async function listAudit(user, { outcome, page, action, date }) {
  requireAdmin(user);
  return readAuditPage({ outcome, page, action, date });
}
