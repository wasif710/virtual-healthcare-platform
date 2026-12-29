const DEVELOPMENT_CLIENT_ORIGINS = Object.freeze([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://vhp.localhost:5173',
]);

export function allowedClientOrigins({ nodeEnv = process.env.NODE_ENV, configuredOrigin = process.env.CLIENT_ORIGIN } = {}) {
  if (nodeEnv === 'development') return DEVELOPMENT_CLIENT_ORIGINS;
  return [configuredOrigin || 'http://localhost:5173'];
}

export function isAllowedClientOrigin(origin, options) {
  return allowedClientOrigins(options).includes(origin);
}
