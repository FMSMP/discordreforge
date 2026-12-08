import { Router } from 'express';
import { q1, q, run } from '../db.js';
import { publicUser } from '../auth.js';

const router = Router();

router.get('/stats', (req, res) => {
  res.json({
    users: q1('SELECT COUNT(*) AS c FROM users').c,
    servers: q1('SELECT COUNT(*) AS c FROM servers').c,
    channels: q1('SELECT COUNT(*) AS c FROM channels').c,
    messages: q1('SELECT COUNT(*) AS c FROM messages').c,
    invites: q1('SELECT COUNT(*) AS c FROM invites').c,
    reports_open: q1(`SELECT COUNT(*) AS c FROM reports WHERE status = 'open'`).c,
  });
});

router.get('/users', (req, res) => {
  const qstr = String(req.query.q || '').trim().toLowerCase();
  let rows = q('SELECT * FROM users ORDER BY created_at DESC LIMIT 200');
  if (qstr) rows = rows.filter(u => u.username.toLowerCase().includes(qstr) || u.email.toLowerCase().includes(qstr));
  res.json({ users: rows.map(u => ({ ...publicUser(u), email: u.email, is_admin: !!u.is_admin, disabled: !!u.disabled })) });
});

router.post('/users/:userId/disable', (req, res) => {
  const { disabled } = req.body || {};
  if (req.params.userId === req.user.id) return res.status(400).json({ error: "You can't disable your own account." });
  run('UPDATE users SET disabled = ? WHERE id = ?', disabled ? 1 : 0, req.params.userId);
  if (disabled) run('DELETE FROM sessions WHERE user_id = ?', req.params.userId);
  res.json({ ok: true });
});

router.get('/reports', (req, res) => {
  const rows = q(
    `SELECT r.*, u.username AS reporter_name, u.display_name AS reporter_display
     FROM reports r JOIN users u ON u.id = r.reporter_id ORDER BY r.created_at DESC LIMIT 200`);
  res.json({ reports: rows });
});

router.post('/reports/:id/resolve', (req, res) => {
  const { status } = req.body || {};
  if (!['resolved', 'dismissed', 'open'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
  run('UPDATE reports SET status = ? WHERE id = ?', status, req.params.id);
  res.json({ ok: true });
});

// instance admin can delete any message (moderation tool)
router.delete('/messages/:id', (req, res) => {
  const m = q1('SELECT * FROM messages WHERE id = ?', req.params.id);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  run('DELETE FROM messages WHERE id = ?', m.id);
  res.json({ ok: true });
});

export default router;
