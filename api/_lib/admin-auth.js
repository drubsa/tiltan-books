// Admin session + request guards (no dependencies). Cookie = base64url(payload).base64url(HMAC-SHA256).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { send } from './http.js';

export const COOKIE = 'tiltan_admin';
const TTL_MS = 12 * 60 * 60 * 1000;
const b64u = (b) => Buffer.from(b).toString('base64url');
const sha = (s) => createHash('sha256').update(String(s)).digest();

export const adminConfigured = () => Boolean(process.env.ADMIN_PASSWORD);

/** Constant-time, length-independent password check. */
export function passwordOk(candidate) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof candidate !== 'string') return false;
  return timingSafeEqual(sha(candidate), sha(expected));
}

function signingKey() {
  if (process.env.ADMIN_SESSION_SECRET) return process.env.ADMIN_SESSION_SECRET;
  // Derived from the password: changing the password invalidates every session.
  return createHmac('sha256', String(process.env.ADMIN_PASSWORD || '')).update('tiltan-admin-session-key-v1').digest();
}
const mac = (data) => createHmac('sha256', signingKey()).update(data).digest();

export function makeToken(now = Date.now()) {
  const payload = b64u(JSON.stringify({ exp: now + TTL_MS }));
  return `${payload}.${b64u(mac(payload))}`;
}

export function verifyToken(token) {
  if (typeof token !== 'string' || !adminConfigured()) return false;
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra !== undefined) return false;
  let given;
  try { given = Buffer.from(sig, 'base64url'); } catch { return false; }
  const want = mac(payload);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof exp === 'number' && exp > Date.now();
  } catch { return false; }
}

function cookieOf(req, name) {
  const raw = req.headers?.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

const hostOf = (req) => String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim().toLowerCase();
const isLocal = (req) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(hostOf(req));

export function sessionCookie(req, token, maxAgeSec = TTL_MS / 1000) {
  const secure = isLocal(req) && String(req.headers?.['x-forwarded-proto'] || 'http') !== 'https' ? '' : '; Secure';
  return `${COOKIE}=${token}; Path=/; HttpOnly${secure}; SameSite=Strict; Max-Age=${maxAgeSec}`;
}

export function adminHeaders(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export const isAuthed = (req) => adminConfigured() && verifyToken(cookieOf(req, COOKIE));

/** CSRF defence for state-changing requests: Origin must equal our host. */
export function sameOrigin(req) {
  const origin = req.headers?.origin;
  if (!origin) return false;
  try { return new URL(origin).host.toLowerCase() === hostOf(req); } catch { return false; }
}

/** Returns true when the request may proceed; otherwise replies and returns false. */
export function guard(req, res, { mutating = false } = {}) {
  adminHeaders(res);
  if (!adminConfigured()) { send(res, 503, { error: 'admin_not_configured' }); return false; }
  if (!isAuthed(req)) { send(res, 401, { error: 'unauthorized' }); return false; }
  if (mutating && !sameOrigin(req)) { send(res, 403, { error: 'bad_origin' }); return false; }
  return true;
}

// Best-effort per-instance brute-force limiter.
const fails = new Map();
const WINDOW = 15 * 60 * 1000;
const MAX_FAILS = 8;
export const clientIp = (req) => String(req.headers?.['x-vercel-forwarded-for'] || req.headers?.['x-real-ip'] || req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
export function rateLimited(ip) {
  const now = Date.now();
  const list = (fails.get(ip) || []).filter((t) => now - t < WINDOW);
  fails.set(ip, list);
  if (fails.size > 5000) for (const [k, v] of fails) if (!v.some((t) => now - t < WINDOW)) fails.delete(k);
  return list.length >= MAX_FAILS;
}
export const recordFailure = (ip) => { const l = fails.get(ip) || []; l.push(Date.now()); fails.set(ip, l); };
export const clearFailures = (ip) => fails.delete(ip);
