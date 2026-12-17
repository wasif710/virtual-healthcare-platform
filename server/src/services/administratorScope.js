// Administrator accounts use the management workspace, including dual-role records.
export function administratorRequestAllowed(user, method, originalUrl, query = {}) {
  if (!user.roles?.includes('admin')) return true;
  const path = originalUrl.split('?')[0].replace(/\/+$/, '');
  if (path.startsWith('/api/auth/') || path === '/api/admin' || path.startsWith('/api/admin/')) return true;
  if (method === 'GET' && path === '/api/disease-map') return true;
  if (path === '/api/wellness' || /^\/api\/wellness\/[a-f0-9]{24}$/i.test(path)) {
    return method === 'GET' ? query.scope === 'admin' : ['POST', 'PUT'].includes(method);
  }
  if (method === 'GET' && path === '/api/care/home-visits') return query.scope === 'admin';
  if (method === 'GET' && path === '/api/emergencies') return query.scope === 'admin';
  return method === 'POST' && /^\/api\/emergencies\/[a-f0-9]{24}\/action$/i.test(path);
}
