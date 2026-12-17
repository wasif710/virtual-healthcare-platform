import Safepay from '@sfpy/node-core';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '../utils/AppError.js';

const sandbox = 'https://sandbox.api.getsafepay.com';
const trackerFormat = /^track_[a-zA-Z0-9-]{8,80}$/;

function setting(name) {
  const value = process.env[name]?.trim();
  return value && !/[<>]/.test(value) && !/^your[-_]/i.test(value) ? value : '';
}

export function sandboxConfigured() {
  return Boolean(setting('SAFEPAY_SANDBOX_API_KEY') && setting('SAFEPAY_SANDBOX_SECRET_KEY'));
}

async function request(path, { method = 'GET', body } = {}) {
  if (!sandboxConfigured()) throw new AppError('Safepay Sandbox is not configured.', 503);
  try {
    const response = await fetch(sandbox + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { 'X-SFPY-MERCHANT-SECRET': setting('SAFEPAY_SANDBOX_SECRET_KEY'), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.ok) return (await response.json()).data;
    console.error(`Safepay Sandbox request failed (${response.status}).`);
  } catch {
    console.error('Safepay Sandbox request did not return a usable response.');
  }
  throw new AppError('Safepay Sandbox is unavailable. Try again shortly.', 503);
}

function verifyTracker(tracker, payment, merchantKey) {
  const amount = tracker?.purchase_totals?.quote_amount;
  const validAmount = Number.isSafeInteger(amount?.amount) ||
    (typeof amount?.amount === 'string' && /^\d+$/.test(amount.amount));
  if (typeof tracker?.token !== 'string' || !trackerFormat.test(tracker.token) || tracker.environment !== 'sandbox' ||
      merchantKey !== setting('SAFEPAY_SANDBOX_API_KEY') || amount?.currency !== payment.currency || !validAmount ||
      Number(amount.amount) !== payment.amountMinor || (payment.tracker && payment.tracker !== tracker.token) ||
      typeof tracker.state !== 'string') {
    throw new AppError('Safepay returned a different payment. No status was changed.', 502);
  }
  return tracker;
}

export async function createSandboxTracker(payment) {
  const data = await request('/order/payments/v3/', {
    method: 'POST',
    body: { merchant_api_key: setting('SAFEPAY_SANDBOX_API_KEY'), currency: 'PKR', amount: payment.amountMinor,
      intent: 'CYBERSOURCE', mode: 'payment', entry_mode: 'raw', include_fees: false,
      metadata: { order_id: payment.id, source: 'vph' } },
  });
  return verifyTracker(data?.tracker, { ...payment, currency: 'PKR' }, data?.tracker?.client);
}

export async function sandboxCheckoutUrl(payment) {
  const tbt = await request('/client/passport/v1/token', { method: 'POST' });
  if (typeof tbt !== 'string' || !tbt) throw new AppError('Safepay could not start checkout.', 502);
  const returnUrl = new URL('/payments', process.env.CLIENT_ORIGIN || 'http://localhost:5173');
  returnUrl.searchParams.set(payment.visitId ? 'visitId' : 'bookingId', payment.visitId ?? payment.bookingId);
  returnUrl.searchParams.set('checkout', 'returned');
  const cancelled = new URL(returnUrl);
  cancelled.searchParams.set('checkout', 'cancelled');
  return Safepay.checkout.createCheckoutUrl({
    env: 'sandbox', tbt, tracker: payment.tracker, source: 'hosted', order_id: payment.id,
    redirect_url: returnUrl.href, cancel_url: cancelled.href,
  });
}

export async function readSandboxTracker(payment) {
  const data = await request('/reporter/api/v1/payments/' + encodeURIComponent(payment.tracker));
  return verifyTracker(data, payment, data?.client?.api_key);
}

export function sandboxWebhook(raw, signature) {
  const secret = setting('SAFEPAY_SANDBOX_WEBHOOK_SECRET');
  if (!secret || !sandboxConfigured()) throw new AppError('Safepay webhook is not configured.', 503);
  if (!Buffer.isBuffer(raw) || typeof signature !== 'string' || !/^[a-f0-9]{128}$/i.test(signature)) {
    throw new AppError('Safepay webhook signature is invalid.', 400);
  }
  const expected = createHmac('sha512', secret).update(raw).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) throw new AppError('Safepay webhook signature is invalid.', 400);
  let event;
  try { event = JSON.parse(raw); } catch { throw new AppError('Safepay webhook data is invalid.', 400); }
  if (!event || event.merchant_api_key !== setting('SAFEPAY_SANDBOX_API_KEY') ||
      !trackerFormat.test(event.data?.tracker ?? '') || !/^evt_[a-zA-Z0-9-]{8,100}$/.test(event.token ?? '')) {
    throw new AppError('Safepay webhook data is invalid.', 400);
  }
  return event;
}
