import { Router } from 'express';
import { q1, q, run, inTransaction } from '../db.js';
import { now, checkPassword, hashPassword, isValidEmail } from '../util.js';
import { publicUser, selfUser } from '../auth.js';
import { toUsers } from '../gateway.js';
import { upload, fileUrl, cleanupFile } from '../uploads.js';
import { sendMail, verifyEmailHtml } from '../mailer.js';
import { newVerifyToken } from '../auth.js';

const router = Router();

function baseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL;
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}

// ---------- profile popout ----------
router.get('/users/:userId/profile', (req, res) => {
  const u = q1('SELECT * FROM users WHERE id = ?', req.params.userId);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const servers = q(`SELECT s.id, s.name, s.icon FROM members m JOIN servers s ON s.id = m.server_id WHERE m.user_id = ?`, u.id);
  res.json({ user: publicUser(u), servers, member_since: u.created_at });
});

// ---------- edit own account ----------
router.patch('/users/@me', (req, res) => {
  const me = req.user;
  const { display_name, bio, pronouns, banner_color, theme, locale, status, custom_status, custom_status_emoji } = req.body || {};
  const updates = {};
  if (display_name !== undefined) { run('UPDATE users SET display_name = ? WHERE id = ?', String(display_name).slice(0, 32) || me.username, me.id); updates.display_name = String(display_name).slice(0, 32) || me.username; }
  if (bio !== undefined) { run('UPDATE users SET bio = ? WHERE id = ?', String(bio).slice(0, 400), me.id); updates.bio = String(bio).slice(0, 400); }
  if (pronouns !== undefined) { run('UPDATE users SET pronouns = ? WHERE id = ?', String(pronouns).slice(0, 40), me.id); updates.pronouns = String(pronouns).slice(0, 40); }
  if (banner_color !== undefined) { run('UPDATE users SET banner_color = ? WHERE id = ?', String(banner_color).slice(0, 20), me.id); updates.banner_color = String(banner_color).slice(0, 20); }
  if (theme !== undefined) { run('UPDATE users SET theme = ? WHERE id = ?', theme === 'light' ? 'light' : 'dark', me.id); updates.theme = theme === 'light' ? 'light' : 'dark'; }
  if (locale !== undefined) { run('UPDATE users SET locale = ? WHERE id = ?', String(locale).slice(0, 10), me.id); updates.locale = String(locale).slice(0, 10); }
  if (status !== undefined) { if (['online', 'idle', 'dnd', 'invisible'].includes(status)) { run('UPDATE users SET status = ? WHERE id = ?', status, me.id); updates.status = status; } }
  if (custom_status !== undefined) { run('UPDATE users SET custom_status = ? WHERE id = ?', String(custom_status).slice(0, 128), me.id); updates.custom_status = String(custom_status).slice(0, 128); }
  if (custom_status_emoji !== undefined) { run('UPDATE users SET custom_status_emoji = ? WHERE id = ?', String(custom_status_emoji).slice(0, 16), me.id); updates.custom_status_emoji = String(custom_status_emoji).slice(0, 16); }

  // notify audience (friends + shared servers) about profile/custom status changes
  const friends = q('SELECT user_low AS f FROM friend_pairs WHERE user_high = ? UNION SELECT user_high AS f FROM friend_pairs WHERE user_low = ?', me.id, me.id).map(r => r.f);
  const shared = q(`SELECT DISTINCT m2.user_id AS f FROM members m1 JOIN members m2 ON m2.server_id = m1.server_id WHERE m1.user_id = ?`, me.id).map(r => r.f);
  toUsers([...new Set([me.id, ...friends, ...shared])], 'USER_UPDATE', { user: publicUser(q1('SELECT * FROM users WHERE id = ?', me.id)) });

  const fresh = q1('SELECT * FROM users WHERE id = ?', me.id);
  const settings = q1('SELECT json FROM user_settings WHERE user_id = ?', me.id);
  res.json({ user: selfUser(fresh), settings: JSON.parse(settings?.json || '{}') });
});

router.post('/users/@me/avatar', (req, res) => {
  upload.single('avatar')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed.' });
    if (!req.file) return res.status(400).json({ error: 'No image uploaded.' });
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(req.file.mimetype)) {
      cleanupFile(req.file.path);
      return res.status(400).json({ error: 'Only PNG, JPEG, WebP or GIF images are allowed.' });
    }
    const old = q1('SELECT avatar FROM users WHERE id = ?', req.user.id)?.avatar;
    run('UPDATE users SET avatar = ? WHERE id = ?', req.file.filename, req.user.id);
    if (old) cleanupFile(old);
    const fresh = q1('SELECT * FROM users WHERE id = ?', req.user.id);
    res.json({ user: selfUser(fresh), avatar: fileUrl(req.file.filename) });
  });
});

router.post('/users/@me/password', (req, res) => {
  const { current_password, new_password } = req.body || {};
  const me = q1('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!checkPassword(current_password || '', me.password_hash)) return res.status(403).json({ error: 'Current password is incorrect.' });
  if (typeof new_password !== 'string' || new_password.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(new_password), me.id);
  res.json({ ok: true });
});

router.post('/users/@me/email', async (req, res) => {
  const { password, email } = req.body || {};
  const me = q1('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!checkPassword(password || '', me.password_hash)) return res.status(403).json({ error: 'Password is incorrect.' });
  if (!isValidEmail(email || '')) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (q1('SELECT 1 FROM users WHERE email = ? AND id != ?', email, me.id)) return res.status(409).json({ error: 'That email is already in use.' });
  run('UPDATE users SET email = ?, email_verified = 0 WHERE id = ?', email, me.id);
  const vt = newVerifyToken(me.id, 'verify');
  const link = `${baseUrl(req)}/verify-email?token=${vt}`;
  const mail = await sendMail(email, 'Verify your new email — Discord Reforge', verifyEmailHtml(link));
  res.json({ ok: true, email_sent: mail.sent, ...(process.env.SMTP_URL ? {} : { verification_link: link }) });
});

router.post('/users/@me/settings', (req, res) => {
  const json = JSON.stringify(req.body || {});
  run(`INSERT INTO user_settings (user_id, json) VALUES (?, ?)
       ON CONFLICT(user_id) DO UPDATE SET json = excluded.json`, req.user.id, json);
  res.json({ ok: true, settings: req.body });
});

router.get('/users/@me/sessions', (req, res) => {
  const rows = q('SELECT id, device, created_at, expires_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC', req.user.id, now());
  res.json({ sessions: rows });
});
router.post('/users/@me/sessions/revoke-others', (req, res) => {
  run('DELETE FROM sessions WHERE user_id = ? AND id != ?', req.user.id, req.sessionId || '');
  res.json({ ok: true });
});

router.post('/users/@me/delete', (req, res) => {
  const { password } = req.body || {};
  const me = q1('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!checkPassword(password || '', me.password_hash)) return res.status(403).json({ error: 'Password is incorrect.' });
  // scrub identity, keep data structure integrity
  run(`UPDATE messages SET content = '' WHERE author_id = ?`, me.id);
  inTransaction(() => {
    run('DELETE FROM users WHERE id = ?', me.id);
  });
  res.clearCookie('reforge_sid', { path: '/' });
  res.json({ ok: true });
});

export default router;
