import crypto from 'node:crypto';
import { config } from './config.js';

/**
 * Admin sessions are stateless HMAC tokens: no server-side session table, and a
 * forged token cannot be produced without ADMIN_SECRET. This is deliberately
 * simple - the console is a single-operator tool, not a multi-tenant IAM.
 */

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export function signAdminToken({ ttlMs = config.admin.tokenTtlMs } = {}) {
  const payload = JSON.stringify({ sub: 'admin', iat: Date.now(), exp: Date.now() + ttlMs });
  const body = b64url(payload);
  const sig = crypto.createHmac('sha256', config.admin.secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyAdminToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;

  const expected = crypto.createHmac('sha256', config.admin.secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function checkPasscode(input) {
  const expected = String(config.admin.passcode || '');
  const given = String(input || '');
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/* -------------------------------------------------------------------------- */
/* Tiny in-memory rate limiter (per process)                                   */
/* -------------------------------------------------------------------------- */

const buckets = new Map();

export function rateLimit(key, { max, windowMs }) {
  const now = Date.now();
  const entry = buckets.get(key);

  if (!entry || now > entry.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: max - 1, retryAfterMs: 0 };
  }

  entry.count += 1;
  if (entry.count > max) {
    return { allowed: false, remaining: 0, retryAfterMs: entry.resetAt - now };
  }
  return { allowed: true, remaining: max - entry.count, retryAfterMs: 0 };
}

// Opportunistic cleanup so the map cannot grow without bound.
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets) {
    if (now > entry.resetAt) buckets.delete(key);
  }
}, 10 * 60 * 1000).unref();
