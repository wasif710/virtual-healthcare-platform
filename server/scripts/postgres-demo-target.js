export function validateDemoDatabase(connectionString, environment) {
  const url = new URL(connectionString);
  const database = url.pathname.slice(1);
  if (environment === 'production' || !['postgresql:', 'postgres:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      !/^vhp_demo_[a-z0-9_]{1,48}$/.test(database) || url.search || url.hash) {
    throw new Error('Use an isolated local PostgreSQL database named vhp_demo_<label>.');
  }
  return database;
}
