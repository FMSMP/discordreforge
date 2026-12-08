import { Router } from 'express';
import { q1, q, run } from '../db.js';
import { snowflake, now } from '../util.js';
import { publicUser } from '../auth.js';
import { toUsers, presenceOf, friendIds, canViewChannel } from '../gateway.js';

const router = Router();

function pairKey(a, b) {
  return a < b ? [a, b] : [b, a];
}

function dmPayload(dm, meId) {
  const members = q(`SELECT u.id, u.username, u.display_name, u.avatar, u.banner_color, u.status, u.custom_status, u.custom_status_emoji
    FROM dm_members d JOIN users u ON u.id = d.user_id WHERE d.channel_id = ?`, dm.id).map(u => ({ ...u, presence: presenceOf(u.id) }));
  const other = members.find(m => m.id !== meId);
  const last = q1('SELECT * FROM messages WHERE channel_id = ? AND thread_id IS NULL ORDER BY id DESC LIMIT 1', dm.id);
  const rs = q1('SELECT * FROM read_states WHERE user_id = ? AND channel_id = ?', meId, dm.id);
  const myRead = BigInt(rs?.last_read || '0');
  const unread = last ? (BigInt(last.id) > myRead) : false;
  return {
    id: dm.id, type: dm.type, name: dm.name, icon: dm.icon, owner_id: dm.owner_id,
    recipients: members, display_name: dm.type === 'dm' ? (other?.display_name || other?.username || 'Unknown') : (dm.name || 'Group'),
    last_message: last ? { id: last.id, content: last.content, author_id: last.author_id, created_at: last.created_at } : null,
    last_read: rs?.last_read || '', unread, mention_count: rs?.mention_count || 0, created_at: dm.created_at,
  };
}

// ---------- DM / group channels ----------
router.get('/users/@me/servers', (req, res) => {
  const servers = q(`SELECT s.id, s.name, s.icon, s.banner, s.owner_id, s.is_public, s.created_at FROM members m JOIN servers s ON s.id = m.server_id WHERE m.user_id = ? ORDER BY s.created_at`, req.user.id);
  res.json({ servers });
});

router.get('/users/@me/channels', (req, res) => {
  const dms = q(`SELECT d.* FROM dm_channels d JOIN dm_members m ON m.channel_id = d.id WHERE m.user_id = ? ORDER BY d.created_at DESC`, req.user.id);
  res.json({ channels: dms.map(d => dmPayload(d, req.user.id)) });
});

router.post('/users/@me/channels', (req, res) => {
  const { recipient_ids = [], name = '', type = 'dm' } = req.body || {};
  if (type === 'dm') {
    const other = recipient_ids[0];
    if (!other || other === req.user.id) return res.status(400).json({ error: 'Pick someone to message.' });
    const target = q1('SELECT * FROM users WHERE id = ?', other);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    if (q1('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?', other, req.user.id)) return res.status(403).json({ error: 'This user is not receiving your messages.' });
    // dedupe existing 1:1 dm
    const existing = q(
      `SELECT d.id FROM dm_channels d
       JOIN dm_members a ON a.channel_id = d.id AND a.user_id = ?
       JOIN dm_members b ON b.channel_id = d.id AND b.user_id = ?
       WHERE d.type = 'dm'
       AND (SELECT COUNT(*) FROM dm_members WHERE channel_id = d.id) = 2`, req.user.id, other);
    if (existing.length) return res.json({ channel: dmPayload(q1('SELECT * FROM dm_channels WHERE id = ?', existing[0].id), req.user.id) });
    const id = snowflake();
    run('INSERT INTO dm_channels (id, type, created_at) VALUES (?, ?, ?)', id, 'dm', now());
    run('INSERT INTO dm_members (channel_id, user_id) VALUES (?,?)', id, req.user.id);
    run('INSERT INTO dm_members (channel_id, user_id) VALUES (?,?)', id, other);
    return res.json({ channel: dmPayload(q1('SELECT * FROM dm_channels WHERE id = ?', id), req.user.id) });
  }
  // group
  if (recipient_ids.length < 1) return res.status(400).json({ error: 'A group needs at least one member.' });
  const id = snowflake();
  run('INSERT INTO dm_channels (id, type, name, owner_id, created_at) VALUES (?,?,?,?,?)', id, 'group', String(name).slice(0, 100), req.user.id, now());
  run('INSERT INTO dm_members (channel_id, user_id) VALUES (?,?)', id, req.user.id);
  for (const rid of recipient_ids.slice(0, 24)) {
    if (rid !== req.user.id && q1('SELECT 1 FROM users WHERE id = ?', rid)) {
      if (q1('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?', rid, req.user.id)) continue;
      run('INSERT OR IGNORE INTO dm_members (channel_id, user_id) VALUES (?,?)', id, rid);
    }
  }
  const members = q('SELECT user_id FROM dm_members WHERE channel_id = ?', id).map(r => r.user_id);
  toUsers(members, 'DM_UPDATE', { channel: dmPayload(q1('SELECT * FROM dm_channels WHERE id = ?', id), req.user.id) });
  res.json({ channel: dmPayload(q1('SELECT * FROM dm_channels WHERE id = ?', id), req.user.id) });
});

router.patch('/channels/:id/group', (req, res) => {
  const dm = q1(`SELECT d.* FROM dm_channels d JOIN dm_members m ON m.channel_id = d.id WHERE d.id = ? AND m.user_id = ? AND d.type = 'group'`, req.params.id, req.user.id);
  if (!dm) return res.status(404).json({ error: 'Group not found.' });
  const { name } = req.body || {};
  run('UPDATE dm_channels SET name = ? WHERE id = ?', String(name || '').slice(0, 100), dm.id);
  const members = q('SELECT user_id FROM dm_members WHERE channel_id = ?', dm.id).map(r => r.user_id);
  toUsers(members, 'DM_UPDATE', { channel: dmPayload(q1('SELECT * FROM dm_channels WHERE id = ?', dm.id), req.user.id) });
  res.json({ channel: dmPayload(q1('SELECT * FROM dm_channels WHERE id = ?', dm.id), req.user.id) });
});

router.post('/channels/:id/group-members', (req, res) => {
  const dm = q1(`SELECT d.* FROM dm_channels d JOIN dm_members m ON m.channel_id = d.id WHERE d.id = ? AND m.user_id = ? AND d.type = 'group'`, req.params.id, req.user.id);
  if (!dm) return res.status(404).json({ error: 'Group not found.' });
  const { user_ids = [] } = req.body || {};
  for (const uid of user_ids.slice(0, 10)) {
    if (!q1('SELECT 1 FROM users WHERE id = ?', uid)) continue;
    if (q1('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?', uid, req.user.id)) continue;
    run('INSERT OR IGNORE INTO dm_members (channel_id, user_id) VALUES (?,?)', dm.id, uid);
  }
  const members = q('SELECT user_id FROM dm_members WHERE channel_id = ?', dm.id).map(r => r.user_id);
  toUsers(members, 'DM_UPDATE', { channel: dmPayload(q1('SELECT * FROM dm_channels WHERE id = ?', dm.id), req.user.id) });
  res.json({ ok: true });
});

router.post('/channels/:id/group-leave', (req, res) => {
  const dm = q1(`SELECT d.* FROM dm_channels d JOIN dm_members m ON m.channel_id = d.id WHERE d.id = ? AND m.user_id = ? AND d.type = 'group'`, req.params.id, req.user.id);
  if (!dm) return res.status(404).json({ error: 'Group not found.' });
  run('DELETE FROM dm_members WHERE channel_id = ? AND user_id = ?', dm.id, req.user.id);
  const members = q('SELECT user_id FROM dm_members WHERE channel_id = ?', dm.id).map(r => r.user_id);
  if (members.length === 0) run('DELETE FROM dm_channels WHERE id = ?', dm.id);
  else toUsers(members, 'DM_UPDATE', { channel: dmPayload(q1('SELECT * FROM dm_channels WHERE id = ?', dm.id), req.user.id) });
  res.json({ ok: true });
});

// ---------- friends ----------
function friendEntry(pair, meId) {
  const otherId = pair.user_low === meId ? pair.user_high : pair.user_low;
  const u = q1('SELECT * FROM users WHERE id = ?', otherId);
  return {
    user: publicUser(u), presence: presenceOf(otherId),
    state: pair.state, incoming: pair.requester_id !== meId,
  };
}

router.get('/users/@me/friends', (req, res) => {
  const pairs = q('SELECT * FROM friend_pairs WHERE user_low = ? OR user_high = ?', req.user.id, req.user.id);
  res.json({ friends: pairs.map(p => friendEntry(p, req.user.id)) });
});

router.post('/users/@me/friends', (req, res) => {
  const { username, user_id } = req.body || {};
  let target = null;
  if (user_id) target = q1('SELECT * FROM users WHERE id = ?', user_id);
  else if (username) target = q1('SELECT * FROM users WHERE username = ?', String(username).replace(/^@/, '').toLowerCase());
  if (!target) return res.status(404).json({ error: 'No user with that username was found.' });
  if (target.id === req.user.id) return res.status(400).json({ error: "You can't add yourself." });
  if (q1('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?', target.id, req.user.id)) return res.status(403).json({ error: 'Unable to send a request to this user.' });
  if (q1('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?', req.user.id, target.id)) return res.status(400).json({ error: 'You blocked this user. Unblock them first.' });
  const [low, high] = pairKey(req.user.id, target.id);
  const existing = q1('SELECT * FROM friend_pairs WHERE user_low = ? AND user_high = ?', low, high);
  if (existing) {
    if (existing.state === 'accepted') return res.status(400).json({ error: 'You are already friends.' });
    if (existing.requester_id === req.user.id) return res.status(400).json({ error: 'Request already sent.' });
    // mutual request -> accept
    run(`UPDATE friend_pairs SET state = 'accepted' WHERE user_low = ? AND user_high = ?`, low, high);
    toUsers([req.user.id, target.id], 'FRIEND_UPDATE', {});
    return res.json({ ok: true, state: 'accepted' });
  }
  run(`INSERT INTO friend_pairs (user_low, user_high, state, requester_id) VALUES (?, ?, 'pending', ?)`, low, high, req.user.id);
  toUsers([target.id], 'FRIEND_REQUEST', { from: publicUser(q1('SELECT * FROM users WHERE id = ?', req.user.id)) });
  res.json({ ok: true, state: 'pending_out' });
});

router.put('/users/@me/friends/:userId/accept', (req, res) => {
  const [low, high] = pairKey(req.user.id, req.params.userId);
  const pair = q1('SELECT * FROM friend_pairs WHERE user_low = ? AND user_high = ?', low, high);
  if (!pair || pair.state !== 'pending' || pair.requester_id === req.user.id) return res.status(400).json({ error: 'No pending request from this user.' });
  run(`UPDATE friend_pairs SET state = 'accepted' WHERE user_low = ? AND user_high = ?`, low, high);
  toUsers([req.user.id, req.params.userId], 'FRIEND_UPDATE', {});
  res.json({ ok: true });
});

router.delete('/users/@me/friends/:userId', (req, res) => {
  const [low, high] = pairKey(req.user.id, req.params.userId);
  const pair = q1('SELECT * FROM friend_pairs WHERE user_low = ? AND user_high = ?', low, high);
  if (!pair) return res.status(404).json({ error: 'Not friends.' });
  run('DELETE FROM friend_pairs WHERE user_low = ? AND user_high = ?', low, high);
  toUsers([req.user.id, req.params.userId], 'FRIEND_UPDATE', {});
  res.json({ ok: true });
});

// ---------- blocks ----------
router.get('/users/@me/blocks', (req, res) => {
  const rows = q('SELECT b.blocked_id, u.username, u.display_name, u.avatar FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ?', req.user.id);
  res.json({ blocks: rows });
});
router.post('/users/@me/blocks/:userId', (req, res) => {
  if (req.params.userId === req.user.id) return res.status(400).json({ error: "You can't block yourself." });
  run('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id) VALUES (?,?)', req.user.id, req.params.userId);
  const [low, high] = pairKey(req.user.id, req.params.userId);
  run('DELETE FROM friend_pairs WHERE user_low = ? AND user_high = ?', low, high);
  toUsers([req.user.id, req.params.userId], 'FRIEND_UPDATE', {});
  res.json({ ok: true });
});
router.delete('/users/@me/blocks/:userId', (req, res) => {
  run('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?', req.user.id, req.params.userId);
  res.json({ ok: true });
});

// ---------- mutuals for profile popouts ----------
router.get('/users/:userId/mutuals', (req, res) => {
  const other = req.params.userId;
  const myServers = q('SELECT server_id FROM members WHERE user_id = ?', req.user.id).map(r => r.server_id);
  const shared = myServers.filter(sid => q1('SELECT 1 FROM members WHERE server_id = ? AND user_id = ?', sid, other));
  const servers = shared.map(sid => q1('SELECT id, name, icon FROM servers WHERE id = ?', sid));
  const myFriends = new Set(friendIds(req.user.id));
  const mutualFriends = friendIds(other).filter(f => myFriends.has(f)).map(f => publicUser(q1('SELECT * FROM users WHERE id = ?', f)));
  res.json({ servers, friends: mutualFriends });
});

export default router;
