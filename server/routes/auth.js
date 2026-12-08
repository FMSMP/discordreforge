import { Router } from 'express';
import { q1, q, run, inTransaction } from '../db.js';
import { snowflake, now, uuid, checkPassword, isValidUsername, isValidEmail } from '../util.js';
import { createSession, destroySession, loginBlocked, recordLoginFail, clearLoginFails, publicUser, selfUser, newVerifyToken } from '../auth.js';
import { sendMail, verifyEmailHtml, resetEmailHtml, mailConfigured } from '../mailer.js';

const router = Router();

// per-user resend cooldown (memory only; resets on restart)
const resendCooldowns = new Map(); // userId -> timestamp of last send
const RESEND_COOLDOWN_MS = 60_000;

function baseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL;
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}

router.post('/register', async (req, res) => {
  const { username, display_name, email, password } = req.body || {};
  if (!isValidUsername(username)) return res.status(400).json({ error: 'Username must be 3-20 chars: a-z, 0-9, dot or underscore.' });
  if (!isValidEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (q1('SELECT 1 FROM users WHERE username = ?', username)) return res.status(409).json({ error: 'That username is already taken.' });
  if (q1('SELECT 1 FROM users WHERE email = ?', email)) return res.status(409).json({ error: 'That email is already registered.' });

  const id = snowflake();
  const { hashPassword } = await import('../util.js');
  const isFirst = q1('SELECT COUNT(*) AS c FROM users').c === 0;
  run(
    `INSERT INTO users (id, username, display_name, email, password_hash, banner_color, status, email_verified, is_admin, created_at)
     VALUES (?,?,?,?,?,?, 'online', 0, ?, ?)`,
    id, username, (display_name || '').trim() || username, email, hashPassword(password), '#5865f2', isFirst ? 1 : 0, now());
  run('INSERT INTO user_settings (user_id, json) VALUES (?, ?)', id, '{}');

  const vt = newVerifyToken(id, 'verify');
  const link = `${baseUrl(req)}/verify-email?token=${vt}`;
  const mail = await sendMail(email, 'Verify your email — Discord Reforge', verifyEmailHtml(link));
  createSession(res, id, req.headers['user-agent'] || '');
  res.json({
    user: selfUser(q1('SELECT * FROM users WHERE id = ?', id)),
    verification_required: true,
    email_sent: mail.sent,
    ...(mailConfigured() ? {} : { verification_link: link, dev_note: 'SMTP is not configured in this sandbox, so the verification link is returned here instead of being emailed.' }),
  });
});

router.post('/login', (req, res) => {
  const { login, password } = req.body || {};
  if (typeof login !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Missing credentials.' });
  const key = `${req.ip}:${login.toLowerCase()}`;
  if (loginBlocked(key)) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const user = q1('SELECT * FROM users WHERE username = ? OR email = ?', login.toLowerCase(), login.toLowerCase());
  if (!user || !checkPassword(password, user.password_hash)) {
    recordLoginFail(key);
    return res.status(401).json({ error: 'Invalid login or password.' });
  }
  if (user.disabled) return res.status(403).json({ error: 'This account has been disabled.' });
  clearLoginFails(key);
  createSession(res, user.id, req.headers['user-agent'] || '');
  res.json({ user: selfUser(user), email_verified: !!user.email_verified });
});

router.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
  const settings = q1('SELECT json FROM user_settings WHERE user_id = ?', req.user.id);
  res.json({ user: selfUser(req.user), settings: JSON.parse(settings?.json || '{}') });
});

router.post('/verify-email', (req, res) => {
  const { token } = req.body || {};
  const row = token && q1(`SELECT * FROM auth_tokens WHERE token = ? AND kind = 'verify' AND expires_at > ?`, token, now());
  if (!row) return res.status(400).json({ error: 'This verification link is invalid or has expired.' });
  run(`UPDATE users SET email_verified = 1 WHERE id = ?`, row.user_id);
  run(`DELETE FROM auth_tokens WHERE token = ?`, token);
  res.json({ ok: true });
});

router.post('/resend-verification', async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
  if (req.user.email_verified) return res.json({ ok: true, already_verified: true });
  const last = resendCooldowns.get(req.user.id) || 0;
  const wait = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - last)) / 1000);
  if (wait > 0) return res.status(429).json({ error: `Please wait ${wait}s before requesting another email.`, retry_after: wait });
  resendCooldowns.set(req.user.id, Date.now());
  const vt = newVerifyToken(req.user.id, 'verify');
  const link = `${baseUrl(req)}/verify-email?token=${vt}`;
  const mail = await sendMail(req.user.email, 'Verify your email — Discord Reforge', verifyEmailHtml(link));
  res.json({ ok: true, email_sent: mail.sent, ...(mailConfigured() ? {} : { verification_link: link }) });
});

router.post('/forgot-password', async (req, res) => {
  const { email } = req.body || {};
  const user = isValidEmail(email || '') ? q1('SELECT * FROM users WHERE email = ?', email) : null;
  // Always answer the same way so accounts can't be enumerated.
  const generic = { ok: true, message: 'If that email is registered, a reset link has been sent.' };
  if (!user) return res.json(generic);
  const vt = newVerifyToken(user.id, 'reset', 60);
  const link = `${baseUrl(req)}/reset-password?token=${vt}`;
  await sendMail(user.email, 'Reset your password — Discord Reforge', resetEmailHtml(link));
  res.json({ ...generic, ...(mailConfigured() ? {} : { reset_link: link, dev_note: 'SMTP is not configured in this sandbox, so the reset link is returned here.' }) });
});

router.post('/reset-password', (req, res) => {
  const { token, password } = req.body || {};
  const row = token && q1(`SELECT * FROM auth_tokens WHERE token = ? AND kind = 'reset' AND expires_at > ?`, token, now());
  if (!row) return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
  if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  import('../util.js').then(({ hashPassword }) => {
    inTransaction(() => {
      run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), row.user_id);
      run('DELETE FROM sessions WHERE user_id = ?', row.user_id);
      run('DELETE FROM auth_tokens WHERE token = ?', token);
    });
    res.json({ ok: true });
  });
});

export default router;
