import { randomInt } from 'node:crypto';
import { AppError } from '../utils/AppError.js';

const ZOOM_TOKEN_URL = 'https://zoom.us/oauth/token';
const ZOOM_API_BASE = 'https://api.zoom.us/v2';
const TOKEN_REFRESH_MARGIN_MS = 60_000;
let cachedToken = null;

export function zoomConfig() {
  const { ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET, ZOOM_HOST_USER_ID } = process.env;
  if (![ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET, ZOOM_HOST_USER_ID]
    .every((value) => typeof value === 'string' && value.trim())) {
    throw new AppError('Automatic Zoom meetings are not configured on the server.', 503);
  }
  return {
    accountId: ZOOM_ACCOUNT_ID.trim(),
    clientId: ZOOM_CLIENT_ID.trim(),
    clientSecret: ZOOM_CLIENT_SECRET.trim(),
    hostUserId: ZOOM_HOST_USER_ID.trim(),
  };
}

async function fetchJson(url, options, timeoutMessage, { allowNotFound = false } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (allowNotFound && response.status === 404) return null;
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      // Keep Zoom's response and credentials out of the API response/logs.
      console.error(`Zoom API request failed (${response.status}).`);
      throw new AppError('Zoom could not prepare this consultation. Please retry shortly.', 503);
    }
    return body;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error.name === 'AbortError') {
      throw new AppError(timeoutMessage, 503);
    }
    throw new AppError('Zoom could not be reached. Please retry shortly.', 503);
  } finally {
    clearTimeout(timer);
  }
}

async function accessToken(config) {
  if (cachedToken && cachedToken.expiresAt > Date.now() + TOKEN_REFRESH_MARGIN_MS) {
    return cachedToken.value;
  }

  const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
  const query = new URLSearchParams({
    grant_type: 'account_credentials',
    account_id: config.accountId,
  });
  const token = await fetchJson(
    `${ZOOM_TOKEN_URL}?${query}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    },
    'Zoom authorization timed out. Please retry shortly.',
  );

  if (typeof token?.access_token !== 'string' || !Number.isFinite(token.expires_in)) {
    cachedToken = null;
    throw new AppError('Zoom authorization returned an invalid response.', 503);
  }

  cachedToken = {
    value: token.access_token,
    expiresAt: Date.now() + token.expires_in * 1000,
  };
  return cachedToken.value;
}

async function zoomRequest(path, options = {}, responseOptions = {}) {
  const config = zoomConfig();
  const token = await accessToken(config);
  return fetchJson(
    `${ZOOM_API_BASE}${path}`,
    {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...options.headers,
      },
    },
    'Zoom meeting setup timed out. Please retry shortly.',
    responseOptions,
  );
}

function trustedJoinUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      (url.hostname === 'zoom.us' || url.hostname.endsWith('.zoom.us'));
  } catch {
    return false;
  }
}

export async function createZoomMeeting({ startsAt, durationMinutes = 30 }) {
  const config = zoomConfig();
  const start = new Date(startsAt);
  if (!Number.isFinite(start.getTime()) || start <= new Date()) {
    throw new AppError('A future appointment time is required for Zoom.', 400);
  }
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440) {
    throw new AppError('The Zoom meeting duration is invalid.', 400);
  }

  const password = String(randomInt(10_000_000, 100_000_000));
  const host = encodeURIComponent(config.hostUserId);
  const meeting = await zoomRequest(`/users/${host}/meetings`, {
    method: 'POST',
    body: JSON.stringify({
      topic: 'Virtual Healthcare Consultation',
      type: 2,
      start_time: start.toISOString(),
      duration: durationMinutes,
      timezone: 'Asia/Karachi',
      password,
      settings: {
        join_before_host: true,
        waiting_room: false,
        host_video: true,
        participant_video: true,
        auto_recording: 'none',
      },
    }),
  });

  if (!meeting?.id || !trustedJoinUrl(meeting.join_url)) {
    if (meeting?.id) void deleteZoomMeeting(meeting.id).catch(() => {});
    throw new AppError('Zoom returned incomplete meeting details.', 503);
  }

  // Both booked participants use this guest URL. Never store or return start_url.
  return {
    meetingId: String(meeting.id),
    joinUrl: meeting.join_url,
    createdAt: new Date(),
  };
}

export async function deleteZoomMeeting(meetingId) {
  if (typeof meetingId !== 'string' || !/^\d+$/.test(meetingId)) return;
  await zoomRequest(
    `/meetings/${encodeURIComponent(meetingId)}`,
    { method: 'DELETE' },
    { allowNotFound: true },
  );
}

export function resetZoomTokenForTests() {
  cachedToken = null;
}
