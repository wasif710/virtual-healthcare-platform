import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const API_URL = 'http://localhost:5000/api/auth';
const CLIENT_ORIGIN = 'http://localhost:5173';

const testEmail =
  `auth-check-${randomBytes(8).toString('hex')}@example.test`;

const testPassword = randomBytes(24).toString('hex');

let cookie = '';
let csrfToken = '';

async function request(
  path,
  {
    method = 'GET',
    body,
    token = csrfToken,
    requestCookie = cookie,
    origin = CLIENT_ORIGIN,
  } = {},
) {
  const headers = {
    Origin: origin,
  };

  if (requestCookie) {
    headers.Cookie = requestCookie;
  }

  if (token) {
    headers['X-CSRF-Token'] = token;
  }

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });

  for (const value of response.headers.getSetCookie()) {
    const cookiePair = value.split(';')[0];

    if (cookiePair.startsWith('vh.sid=')) {
      cookie = cookiePair;
    }
  }

  return {
    status: response.status,
    data: await response.json(),
  };
}

function expectStatus(result, expected, label) {
  assert.equal(
    result.status,
    expected,
    `${label}: expected ${expected}, received ${result.status}. ` +
      `${result.data.message || ''}`,
  );

  console.log(`PASS: ${label}`);
}

async function runChecks() {
  let result = await request('/me');
  expectStatus(result, 401, 'Profile requires login');

  result = await request('/csrf-token');
  expectStatus(result, 200, 'CSRF token endpoint');

  csrfToken = result.data.data?.csrfToken;
  assert.match(csrfToken, /^[a-f0-9]{64}$/);
  assert.ok(cookie.startsWith('vh.sid='));

  result = await request('/login', {
    method: 'POST',
    token: '',
    body: {
      email: testEmail,
      password: testPassword,
    },
  });
  expectStatus(result, 403, 'Missing CSRF token is rejected');

  result = await request('/login', {
    method: 'POST',
    origin: 'https://untrusted.example',
    body: {
      email: testEmail,
      password: testPassword,
    },
  });
  expectStatus(result, 403, 'Untrusted origin is rejected');

  const registration = {
    fullName: 'Authentication Test User',
    email: testEmail,
    password: testPassword,
    confirmPassword: testPassword,
  };

  result = await request('/register', {
    method: 'POST',
    body: {
      ...registration,
      roles: ['admin'],
    },
  });
  expectStatus(result, 400, 'Public role assignment is rejected');

  result = await request('/register', {
    method: 'POST',
    body: registration,
  });
  expectStatus(result, 201, 'User registration');

  assert.deepEqual(result.data.data.user.roles, ['user']);
  assert.equal('passwordHash' in result.data.data.user, false);

  result = await request('/register', {
    method: 'POST',
    body: registration,
  });
  expectStatus(result, 409, 'Duplicate email is rejected');

  result = await request('/login', {
    method: 'POST',
    body: {
      email: testEmail,
      password: 'Deliberately-incorrect-password',
    },
  });
  expectStatus(result, 401, 'Wrong password is rejected');

  const previousCookie = cookie;
  const previousToken = csrfToken;

  result = await request('/login', {
    method: 'POST',
    body: {
      email: testEmail,
      password: testPassword,
    },
  });
  expectStatus(result, 200, 'Correct credentials allow login');

  csrfToken = result.data.data.csrfToken;

  assert.notEqual(cookie, previousCookie);
  assert.notEqual(csrfToken, previousToken);
  assert.match(csrfToken, /^[a-f0-9]{64}$/);
  console.log('PASS: Login rotates session and CSRF token');

  result = await request('/me');
  expectStatus(result, 200, 'Logged-in profile is accessible');

  assert.equal(result.data.data.user.email, testEmail);
  assert.deepEqual(result.data.data.user.roles, ['user']);
  assert.equal('passwordHash' in result.data.data.user, false);
  assert.equal('sessionVersion' in result.data.data.user, false);
  console.log('PASS: Profile excludes private authentication fields');

  const loggedInCookie = cookie;

  result = await request('/logout', {
    method: 'POST',
  });
  expectStatus(result, 200, 'Logout');

  result = await request('/me');
  expectStatus(result, 401, 'Profile is blocked after logout');

  result = await request('/me', {
    requestCookie: loggedInCookie,
  });
  expectStatus(result, 401, 'Logged-out session cannot be reused');

  console.log('\nAll authentication checks passed.');
  console.log(`Fictional test account retained: ${testEmail}`);
}

runChecks().catch((error) => {
  console.error(`\nFAIL: ${error.message}`);

  if (error.cause) {
    console.error('Connection error details:');
    console.dir(error.cause, { depth: 4 });
  }

  process.exitCode = 1;
});