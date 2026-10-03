import { randomBytes, timingSafeEqual } from 'node:crypto';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

// Also used after login regenerates the session.
export function rotateCsrfToken(req) {
  if (!req.session) {
    throw new Error('Session middleware must run before CSRF protection.');
  }

  const token = randomBytes(32).toString('hex');
  req.session.csrfToken = token;

  return token;
}

// The frontend requests a token before submitting an auth form.
export function getCsrfToken(req, res, next) {
  res.set('Cache-Control', 'no-store');

  if (!req.session) {
    return next(
      new Error('Session middleware must run before CSRF protection.'),
    );
  }

  const token = req.session.csrfToken || rotateCsrfToken(req);

  // Persist the session before returning its token.
  return req.session.save((error) => {
    if (error) {
      return next(error);
    }

    return res.status(200).json({
      success: true,
      data: {
        csrfToken: token,
      },
    });
  });
}

export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  res.set('Cache-Control', 'no-store');

  const allowedOrigin =
    process.env.CLIENT_ORIGIN || 'http://localhost:5173';

  // State-changing browser requests must come from our frontend.
  if (req.get('Origin') !== allowedOrigin) {
    return res.status(403).json({
      success: false,
      code: 'ORIGIN_NOT_ALLOWED',
      message: 'This request origin is not allowed.',
    });
  }

  const submittedToken = req.get('X-CSRF-Token');
  const storedToken = req.session?.csrfToken;

  const tokensHaveValidFormat =
    typeof submittedToken === 'string' &&
    typeof storedToken === 'string' &&
    TOKEN_PATTERN.test(submittedToken) &&
    TOKEN_PATTERN.test(storedToken);

  if (!tokensHaveValidFormat) {
    return res.status(403).json({
      success: false,
      code: 'CSRF_TOKEN_INVALID',
      message: 'Please refresh the page and try again.',
    });
  }

  const tokensMatch = timingSafeEqual(
    Buffer.from(submittedToken, 'hex'),
    Buffer.from(storedToken, 'hex'),
  );

  if (!tokensMatch) {
    return res.status(403).json({
      success: false,
      code: 'CSRF_TOKEN_INVALID',
      message: 'Please refresh the page and try again.',
    });
  }

  return next();
}