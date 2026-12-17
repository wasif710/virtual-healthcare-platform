export class ApiError extends Error {
  constructor(message, status = 0, errors = null, code = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
    this.code = code;
  }
}

async function send(path, { method = 'GET', body, token, signal } = {}) {
  const timeout = AbortSignal.timeout(20000);
  const headers = { Accept: 'application/json' };
  const binary = body instanceof Blob;

  if (body !== undefined) {
    headers['Content-Type'] = binary ? body.type : 'application/json';
  }

  if (token) {
    headers['X-CSRF-Token'] = token;
  }

  let response;

  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: 'include',
      cache: 'no-store',
      body: binary || body === undefined ? body : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;

    throw new ApiError(
      'Could not confirm the server response. Refresh the page ' +
        'to check the result before submitting again.',
    );
  }

  let result;

  try {
    result = await response.json();
  } catch {
    if (response.status >= 500) {
      throw new ApiError('The API is temporarily unavailable. Please try again shortly.', response.status);
    }
    throw new ApiError(
      'The server returned an unexpected response. Please try again later.',
      response.status,
    );
  }

  if (!response.ok) {
    throw new ApiError(
      result.message || 'The request could not be completed.',
      response.status,
      result.errors || null,
      result.code || null,
    );
  }

  if (result.success !== true) {
    throw new ApiError(
      'The server returned an unexpected response.',
      response.status,
    );
  }

  return result.data;
}

export async function apiRequest(
  path,
  { method = 'GET', body, signal } = {},
) {
  const requestMethod = method.toUpperCase();

  if (['GET', 'HEAD', 'OPTIONS'].includes(requestMethod)) {
    return send(path, { method: requestMethod, signal });
  }

  const tokenData = await send('/auth/csrf-token', { signal });
  const token = tokenData?.csrfToken;

  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    throw new ApiError(
      'Could not prepare a secure request. Please refresh the page.',
    );
  }

  // Do not automatically repeat requests that may change data.
  return send(path, {
    method: requestMethod,
    body,
    token,
    signal,
  });
}
