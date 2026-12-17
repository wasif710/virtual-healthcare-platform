import { finishAdminAttempt, recordAdminAttempt } from '../services/adminAuditStore.js';
import { AppError } from '../utils/AppError.js';

export function auditAdministratorAction(action) {
  return async (req, res, next) => {
    if (!req.user?.roles?.includes('admin') || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    let entryId;
    try {
      // Persist the attempt before allowing mutation. No clinical text or request body is copied.
      entryId = await recordAdminAttempt({ actor: req.user._id, actorName: req.user.fullName,
        action, target: req.originalUrl.split('?')[0], method: req.method });
    } catch {
      return next(new AppError('The audit record could not be saved. Please retry this action later.', 503));
    }
    res.once('finish', () => {
      // Unconfirmed remains visible if completion logging fails or the process exits.
      finishAdminAttempt(entryId, res.statusCode).catch(() => {});
    });
    return next();
  };
}
