import { Router } from 'express';
import { q1, q, run } from '../db.js';
import { now } from '../util.js';
import { toUsers } from '../gateway.js';
import { requireAuth } from '../auth.js';

const router = Router();

// ---------- server discovery ----------
router.get('/discovery', (req, res) => {
  const qstr = String(req.query.q || '').trim().slice(0, 60);
  const rows = q(
    `SELECT s.id, s.name, s.description, s.icon, s.banner,
            (SELECT COUNT(*) FROM members WHERE server_id = s.id) AS member_count
     FROM servers s WHERE s.is_public = 1
     ORDER BY member_count DESC, s.created_at DESC LIMIT 60`);
  const filtered = qstr
    ? rows.filter(r => r.name.toLowerCase().includes(qstr.toLowerCase()) || (r.description || '').toLowerCase().includes(qstr.toLowerCase()))
    : rows;
  res.json({ servers: filtered });
});

router.post('/discovery/:serverId/join', requireAuth, (req, res) => {
  const s = q1('SELECT * FROM servers WHERE id = ? AND is_public = 1', req.params.serverId);
  if (!s) return res.status(404).json({ error: 'Server not found or not public.' });
  if (q1('SELECT 1 FROM members WHERE server_id = ? AND user_id = ?', s.id, req.user.id)) return res.json({ server_id: s.id, already_member: true });
  run('INSERT INTO members (server_id, user_id, joined_at) VALUES (?,?,?)', s.id, req.user.id, now());
  toUsers(q('SELECT user_id FROM members WHERE server_id = ?', s.id).map(r => r.user_id),
    'MEMBER_ADD', { server_id: s.id, user_id: req.user.id });
  res.json({ server_id: s.id });
});

// ---------- invites ----------
router.get('/invites/:code', (req, res) => {
  const inv = q1('SELECT * FROM invites WHERE code = ?', req.params.code);
  if (!inv) return res.status(404).json({ error: 'Invite is invalid or has expired.' });
  if (inv.max_age > 0 && now() > inv.created_at + inv.max_age * 1000) return res.status(404).json({ error: 'Invite is invalid or has expired.' });
  if (inv.max_uses > 0 && inv.uses >= inv.max_uses) return res.status(404).json({ error: 'Invite is invalid or has expired.' });
  const s = q1('SELECT id, name, description, icon, banner, is_public FROM servers WHERE id = ?', inv.server_id);
  if (!s) return res.status(404).json({ error: 'Invite is invalid or has expired.' });
  const member_count = q1('SELECT COUNT(*) AS c FROM members WHERE server_id = ?', s.id).c;
  const channel = inv.channel_id ? q1('SELECT name, type FROM channels WHERE id = ?', inv.channel_id) : null;
  res.json({ invite: { code: inv.code, server: s, member_count, channel, inviter_id: inv.inviter_id, already_member: !!q1('SELECT 1 FROM members WHERE server_id = ? AND user_id = ?', s.id, req.user.id) } });
});

router.post('/invites/:code/join', requireAuth, (req, res) => {
  const inv = q1('SELECT * FROM invites WHERE code = ?', req.params.code);
  if (!inv) return res.status(404).json({ error: 'Invite is invalid or has expired.' });
  if (inv.max_age > 0 && now() > inv.created_at + inv.max_age * 1000) return res.status(404).json({ error: 'Invite is invalid or has expired.' });
  if (inv.max_uses > 0 && inv.uses >= inv.max_uses) return res.status(404).json({ error: 'Invite is invalid or has expired.' });
  const s = q1('SELECT * FROM servers WHERE id = ?', inv.server_id);
  if (!s) return res.status(404).json({ error: 'Invite is invalid or has expired.' });
  if (q1('SELECT 1 FROM bans WHERE server_id = ? AND user_id = ?', s.id, req.user.id)) return res.status(403).json({ error: 'You are banned from this server.' });
  if (q1('SELECT 1 FROM members WHERE server_id = ? AND user_id = ?', s.id, req.user.id)) return res.json({ server_id: s.id, already_member: true });
  run('INSERT INTO members (server_id, user_id, joined_at) VALUES (?,?,?)', s.id, req.user.id, now());
  run('UPDATE invites SET uses = uses + 1 WHERE code = ?', inv.code);
  toUsers(q('SELECT user_id FROM members WHERE server_id = ?', s.id).map(r => r.user_id),
    'MEMBER_ADD', { server_id: s.id, user_id: req.user.id });
  res.json({ server_id: s.id });
});

// ---------- reports ----------
router.post('/reports', requireAuth, (req, res) => {
  const { target_type, target_id, reason } = req.body || {};
  if (!['message', 'user', 'server'].includes(target_type) || !target_id || !reason) return res.status(400).json({ error: 'Missing report fields.' });
  run('INSERT INTO reports (id, reporter_id, target_type, target_id, reason, created_at) VALUES (?,?,?,?,?,?)',
    Date.now().toString(36) + Math.random().toString(36).slice(2, 8), req.user.id, target_type, String(target_id), String(reason).slice(0, 500), now());
  res.json({ ok: true });
});

export default router;
