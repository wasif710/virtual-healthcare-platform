const API_BASE = '/api/auth';

export class ApiError extends Error {
  constructor(message, status = 0, errors = null, code = null) {
    super(message);

    this.name = 'ApiError';
    this.status = status;
    this.errors = errors;
    this.code = code;
  }
}

async function sendRequest(
  path,
  { method = 'GET', body, csrfToken } = {},
) {
  const headers = {
    Accept: 'application/json',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  let response;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      credentials: 'include',
      cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    // Never automatically repeat a request that may have changed data.
    throw new ApiError(
      'Could not confirm the server response. Check your connection ' +
        'and account status before trying again.',
    );
  }

  let result;

  try {
    result = await response.json();
  } catch {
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

  return result;
}

async function getCsrfToken() {
  const result = await sendRequest('/csrf-token');
  const token = result.data?.csrfToken;

  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    throw new ApiError(
      'Could not prepare a secure request. Please refresh the page.',
    );
  }

  return token;
}

async function submitRequest(path, body) {
  // Fetch the current token in case another tab changed the session.
  const csrfToken = await getCsrfToken();

  return sendRequest(path, {
    method: 'POST',
    body,
    csrfToken,
  });
}

export const authApi = {
  async register({ fullName, email, password, confirmPassword }) {
    const result = await submitRequest('/register', {
      fullName,
      email,
      password,
      confirmPassword,
    });

    return result.data.user;
  },

  async login({ email, password }) {
    const result = await submitRequest('/login', {
      email,
      password,
    });

    return result.data.user;
  },

  async getCurrentUser() {
    const result = await sendRequest('/me');

    return result.data.user;
  },

  async logout() {
    await submitRequest('/logout');
  },
};