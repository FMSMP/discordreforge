import { q1, run } from './db.js';
import { token, now, uuid } from './util.js';

const SESSION_COOKIE = 'reforge_sid';
const SESSION_DAYS = 30;

export function createSession(res, userId, device = '') {
  const id = token(32);
  run('INSERT INTO sessions (id, user_id, device, created_at, expires_at) VALUES (?,?,?,?,?)',
    id, userId, device, now(), now() + SESSION_DAYS * 86400000);
  // Cross-origin frontend (e.g. static site on GitHub Pages, API elsewhere):
  // set COOKIE_SAMESITE=none (+ HTTPS) so the browser still sends the session cookie.
  const cross = String(process.env.COOKIE_SAMESITE || '').toLowerCase() === 'none';
  res.cookie(SESSION_COOKIE, id, {
    httpOnly: true,
    sameSite: cross ? 'none' : 'lax',
    secure: cross,
    maxAge: SESSION_DAYS * 86400000,
    path: '/',
  });
  return id;
}

export function destroySession(req, res) {
  const sid = req.cookies?.[SESSION_COOKIE];
  if (sid) run('DELETE FROM sessions WHERE id = ?', sid);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function attachUser(req, _res, next) {
  req.user = null;
  const sid = req.cookies?.[SESSION_COOKIE];
  if (sid) {
    const row = q1(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > ? AND u.disabled = 0`, sid, now());
    if (row) req.user = row;
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
  next();
}

export function requireInstanceAdmin(req, res, next) {
  if (!req.user || !req.user.is_admin) return res.status(403).json({ error: 'Requires instance admin' });
  next();
}

// ---- simple failed-login limiter ----
const attempts = new Map(); // key -> {count, until}
export function loginBlocked(key) {
  const a = attempts.get(key);
  return a && a.until > now();
}
export function recordLoginFail(key) {
  const a = attempts.get(key) || { count: 0, until: 0 };
  a.count++;
  if (a.count >= 5) { a.until = now() + 15 * 60000; a.count = 0; }
  attempts.set(key, a);
}
export function clearLoginFails(key) { attempts.delete(key); }

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, username: u.username, display_name: u.display_name || u.username,
    avatar: u.avatar, banner_color: u.banner_color, bio: u.bio, pronouns: u.pronouns,
    status: u.status, custom_status: u.custom_status, custom_status_emoji: u.custom_status_emoji,
    created_at: u.created_at, email_verified: !!u.email_verified,
  };
}
export function selfUser(u) {
  return { ...publicUser(u), email: u.email, is_admin: !!u.is_admin, theme: u.theme, locale: u.locale };
}

export function newVerifyToken(userId, kind, ttlMinutes = 60 * 24) {
  const t = token(24);
  run('INSERT INTO auth_tokens (token, user_id, kind, expires_at) VALUES (?,?,?,?)',
    t, userId, kind, now() + ttlMinutes * 60000);
  return t;
}
