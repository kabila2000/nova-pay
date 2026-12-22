import crypto from 'node:crypto';
import db, { now } from './db.js';

const SESSION_TTL_DAYS = 30;

const scrypt = (password, salt) => crypto.scryptSync(password, salt, 64).toString('hex');

export function hashPassword(password, salt) {
  return scrypt(password, salt);
}

export function verifyPassword(password, salt, expectedHash) {
  if (typeof password !== 'string') return false;
  let actual;
  try {
    actual = Buffer.from(scrypt(password, salt), 'hex');
  } catch {
    return false;
  }
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?,?,?,?)').run(
    token, userId, now(), expiresAt
  );
  return token;
}

export function destroySession(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function parseCookies(req) {
  const header = req.headers.cookie;
  if (!header) return {};
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function getSessionToken(req) {
  return parseCookies(req).sid || null;
}

export function getUserForToken(token) {
  if (!token) return null;
  return (
    db
      .prepare(
        `SELECT u.id, u.name, u.email, u.created_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ? AND s.expires_at > ?`
      )
      .get(token, now()) || null
  );
}

export function setSessionCookie(res, token) {
  const maxAge = SESSION_TTL_DAYS * 86_400;
  res.append('Set-Cookie', `sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`);
}

export function clearSessionCookie(res) {
  res.append('Set-Cookie', 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

export function requireAuth(req, res, next) {
  const user = getUserForToken(getSessionToken(req));
  if (!user) return res.status(401).json({ error: 'Not signed in.' });
  req.user = user;
  next();
}
