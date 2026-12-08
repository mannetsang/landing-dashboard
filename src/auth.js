'use strict';
// Password gate + HMAC-signed session cookie (no server-side session store needed).
const crypto = require('crypto');

const COOKIE = 'shp_session';
const MAX_AGE_S = (Number(process.env.SESSION_HOURS) || 12) * 3600;
const password = () => process.env.APP_PASSWORD || '';
// Key derived from the password (or an explicit SESSION_SECRET): rotating the password logs everyone out.
const key = () => crypto.createHmac('sha256', process.env.SESSION_SECRET || password()).update('shp-landing-dashboard/session/v1').digest();

const b64u = (b) => Buffer.from(b).toString('base64url');
const sign = (payload) => crypto.createHmac('sha256', key()).update(payload).digest('base64url');

function issue() {
  const payload = b64u(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + MAX_AGE_S, n: crypto.randomBytes(8).toString('hex') }));
  return `${payload}.${sign(payload)}`;
}

function verify(token) {
  if (!token || !password()) return false;
  const [payload, sig] = String(token).split('.');
  if (!payload || !sig) return false;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now() / 1000; } catch { return false; }
}

function checkPassword(input) {
  const pw = password();
  if (!pw) return false;
  const a = crypto.createHash('sha256').update(String(input || '')).digest();
  const b = crypto.createHash('sha256').update(pw).digest();
  return crypto.timingSafeEqual(a, b);
}

function readCookie(req) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return decodeURIComponent(v.join('='));
  }
  return '';
}

function setCookie(req, res, value, maxAge) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.append('Set-Cookie', `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
}

// Simple per-IP brute-force throttle: 8 failures per 15 minutes.
const fails = new Map();
function throttled(ip) {
  const f = fails.get(ip);
  if (!f) return false;
  if (Date.now() - f.first > 15 * 60 * 1000) { fails.delete(ip); return false; }
  return f.count >= 8;
}
function noteFail(ip) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.first > 15 * 60 * 1000) fails.set(ip, { first: Date.now(), count: 1 });
  else f.count++;
}

const isAuthed = (req) => verify(readCookie(req));

module.exports = { issue, verify, checkPassword, readCookie, setCookie, isAuthed, throttled, noteFail, MAX_AGE_S, configured: () => !!password() };
