import User from '../models/User.js';
import {
  SESSION_COOKIE_NAME,
  getSessionCookieOptions,
} from '../config/session.js';

// Remove an invalid session and its browser cookie.
function rejectSession(req, res, next, statusCode, message) {
  function sendResponse() {
    res.clearCookie(
      SESSION_COOKIE_NAME,
      getSessionCookieOptions(),
    );

    return res.status(statusCode).json({
      success: false,
      message,
    });
  }

  if (!req.session) {
    return sendResponse();
  }

  return req.session.destroy((error) => {
    if (error) {
      return next(error);
    }

    return sendResponse();
  });
}

export async function requireAuth(req, res, next) {
  // Prevent browsers from caching private API responses.
  res.set('Cache-Control', 'no-store');

  const userId = req.session?.userId;
  const sessionVersion = req.session?.sessionVersion;

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: 'Please log in to continue.',
    });
  }

  if (
    typeof userId !== 'string' ||
    !/^[a-f0-9]{24}$/i.test(userId) ||
    !Number.isInteger(sessionVersion)
  ) {
    return rejectSession(
      req,
      res,
      next,
      401,
      'Your session is invalid. Please log in again.',
    );
  }

  // Read current permissions from MongoDB, not from client input.
  const user = await User.findById(userId)
    .select('+sessionVersion');

  if (!user) {
    return rejectSession(
      req,
      res,
      next,
      401,
      'Your session is no longer valid. Please log in again.',
    );
  }

  if (user.accountStatus !== 'active') {
    return rejectSession(
      req,
      res,
      next,
      403,
      'Your account is suspended. Please contact support.',
    );
  }

  if (user.sessionVersion !== sessionVersion) {
    return rejectSession(
      req,
      res,
      next,
      401,
      'Your session has expired. Please log in again.',
    );
  }

  // Controllers receive the authenticated database user.
  req.user = user;

  return next();
}

export function requireRoles(...allowedRoles) {
  if (allowedRoles.length === 0) {
    throw new Error('At least one allowed role is required.');
  }

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Please log in to continue.',
      });
    }

    const hasPermission = allowedRoles.some((role) =>
      req.user.roles.includes(role),
    );

    if (!hasPermission) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to perform this action.',
      });
    }

    return next();
  };
}