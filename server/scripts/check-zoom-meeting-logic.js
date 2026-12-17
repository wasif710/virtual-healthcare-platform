import test from 'node:test';
import assert from 'node:assert/strict';
import { createZoomMeeting, resetZoomTokenForTests } from '../src/services/zoomMeetingService.js';

const originalFetch = globalThis.fetch;
const originalEnv = { ...process.env };
const fixedTime = new Date(Date.now() + 60 * 60 * 1000);

function setZoomEnv() {
  process.env.ZOOM_ACCOUNT_ID = 'account-test';
  process.env.ZOOM_CLIENT_ID = 'client-test';
  process.env.ZOOM_CLIENT_SECRET = 'secret-test';
  process.env.ZOOM_HOST_USER_ID = 'host@example.test';
}

test('creates a unique scheduled Zoom meeting with guest join-before-host settings', async () => {
  setZoomEnv();
  resetZoomTokenForTests();
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    if (String(url).startsWith('https://zoom.us/oauth/token')) {
      return Response.json({ access_token: 'temporary-test-token', expires_in: 3600 });
    }
    return Response.json({
      id: 12345678901,
      join_url: 'https://us05web.zoom.us/j/12345678901?pwd=test',
      start_url: 'https://zoom.us/sensitive-host-link',
    });
  };

  const meeting = await createZoomMeeting({ startsAt: fixedTime, durationMinutes: 30 });
  assert.equal(meeting.meetingId, '12345678901');
  assert.equal(meeting.joinUrl, 'https://us05web.zoom.us/j/12345678901?pwd=test');
  assert.equal('startUrl' in meeting, false);
  assert.equal(calls.length, 2);
  const createCall = calls[1];
  assert.match(createCall.url, /\/users\/host%40example\.test\/meetings$/);
  const body = JSON.parse(createCall.options.body);
  assert.equal(body.topic, 'Virtual Healthcare Consultation');
  assert.equal(body.type, 2);
  assert.equal(body.duration, 30);
  assert.equal(body.timezone, 'Asia/Karachi');
  assert.equal(body.settings.join_before_host, true);
  assert.equal(body.settings.waiting_room, false);
  assert.equal(body.settings.auto_recording, 'none');
  assert.match(body.password, /^\d{8}$/);
});

test('does not issue a Zoom request when the meeting time is not in the future', async () => {
  setZoomEnv();
  resetZoomTokenForTests();
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return Response.json({}); };
  await assert.rejects(
    createZoomMeeting({ startsAt: new Date(Date.now() - 60_000) }),
    { status: 400 },
  );
  assert.equal(calls, 0);
});

test('fails closed when server Zoom credentials are missing', async () => {
  delete process.env.ZOOM_ACCOUNT_ID;
  delete process.env.ZOOM_CLIENT_ID;
  delete process.env.ZOOM_CLIENT_SECRET;
  delete process.env.ZOOM_HOST_USER_ID;
  resetZoomTokenForTests();
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return Response.json({}); };
  await assert.rejects(createZoomMeeting({ startsAt: fixedTime }), { status: 503 });
  assert.equal(calls, 0);
});

test.after(() => {
  globalThis.fetch = originalFetch;
  for (const name of Object.keys(process.env)) {
    if (!(name in originalEnv)) delete process.env[name];
  }
  Object.assign(process.env, originalEnv);
  resetZoomTokenForTests();
});
