import { Router } from 'express';
import { q1, q, run, inTransaction } from '../db.js';
import { snowflake, now, uuid, inviteCode } from '../util.js';
import { publicUser } from '../auth.js';
import { P, DEFAULT_EVERYONE, basePermissions, channelPermissions, canModerate, channelViewers, isOwner } from '../permissions.js';
import { toUsers } from '../gateway.js';
import { upload, fileUrl, imageFileFilter, cleanupFile } from '../uploads.js';

const router = Router();
const prefixed = Router();
prefixed.use('/servers', router); // routes below are server-scoped: /servers/...

// ---------- helpers ----------
const can = (perm) => (req, res, next) => {
  const { server_id } = req.serverScope || {};
  const sid = req.params.serverId || req.params.id;
  if (!sid) return next();
  if (isOwner(sid, req.user.id) || (basePermissions(sid, req.user.id) & (P.ADMINISTRATOR | perm))) return next();
  res.status(403).json({ error: 'Missing permission.' });
};

function memberIds(serverId) {
  return q('SELECT user_id FROM members WHERE server_id = ?', serverId).map(r => r.user_id);
}
function audit(serverId, actorId, action, target = '', changes = {}) {
  run('INSERT INTO audit_logs (id, server_id, actor_id, action, target, changes, created_at) VALUES (?,?,?,?,?,?,?)',
    snowflake(), serverId, actorId, action, target, JSON.stringify(changes), now());
}
function serverPayload(s) {
  return { id: s.id, name: s.name, description: s.description, icon: s.icon, banner: s.banner, owner_id: s.owner_id, is_public: !!s.is_public, created_at: s.created_at };
}
function channelPayload(c) {
  return { id: c.id, server_id: c.server_id, category_id: c.category_id, name: c.name, type: c.type, topic: c.topic, position: c.position, slowmode: c.slowmode, created_at: c.created_at };
}
function requireMember(req, res, next) {
  const sid = req.params.serverId || req.params.id;
  const server = q1('SELECT * FROM servers WHERE id = ?', sid);
  if (!server) return res.status(404).json({ error: 'Server not found.' });
  if (!q1('SELECT 1 FROM members WHERE server_id = ? AND user_id = ?', sid, req.user.id)) return res.status(403).json({ error: 'Not a member of this server.' });
  req.server = server;
  next();
}
function toServer(serverId, event, data, exceptUserId = null) {
  const ids = memberIds(serverId).filter(u => u !== exceptUserId);
  toUsers(ids, event, data);
}
function sanitizeName(n, fallback) {
  const s = String(n || '').trim().replace(/\s+/g, '-').toLowerCase().replace(/[^a-z0-9\-_]/g, '');
  return s.slice(0, 90) || fallback;
}

// ---------- bootstrap payload ----------
router.get('/:serverId', requireMember, (req, res) => {
  const s = req.server;
  const me = q1('SELECT * FROM members WHERE server_id = ? AND user_id = ?', s.id, req.user.id);
  const myPerms = basePermissions(s.id, req.user.id);
  const canManage = s.owner_id === req.user.id || !!(myPerms & (P.MANAGE_CHANNELS | P.MANAGE_ROLES | P.ADMINISTRATOR));
  const allChannels = q('SELECT * FROM channels WHERE server_id = ? ORDER BY position', s.id);
  const visibleChannels = canManage ? allChannels : allChannels.filter(c => !!(channelPermissions(s.id, c.id, req.user.id) & P.VIEW_CHANNELS));
  res.json({
    server: serverPayload(s),
    my_member: { nickname: me.nickname, roles: q('SELECT role_id FROM role_members rm JOIN roles r ON r.id = rm.role_id WHERE r.server_id = ? AND rm.user_id = ?', s.id, req.user.id).map(r => r.role_id), timeout_until: me.timeout_until },
    categories: q('SELECT * FROM categories WHERE server_id = ? ORDER BY position', s.id),
    channels: visibleChannels.map(channelPayload),
    roles: q('SELECT * FROM roles WHERE server_id = ? ORDER BY position DESC', s.id).map(r => ({ ...r, permissions: Number(r.permissions) })),
    members: q(`SELECT m.user_id, m.nickname, m.timeout_until, m.joined_at, u.username, u.display_name, u.avatar, u.banner_color, u.status, u.custom_status, u.custom_status_emoji,
      (SELECT GROUP_CONCAT(rm.role_id) FROM role_members rm JOIN roles r2 ON r2.id = rm.role_id WHERE rm.user_id = m.user_id AND r2.server_id = ?) AS role_ids
      FROM members m JOIN users u ON u.id = m.user_id WHERE m.server_id = ?`, s.id, s.id).map(m => ({ ...m, role_ids: m.role_ids ? m.role_ids.split(',') : [] })),
    emojis: q('SELECT * FROM emojis WHERE server_id = ?', s.id).map(e => ({ ...e, path: fileUrl(e.path) })),
    stickers: q('SELECT * FROM stickers WHERE server_id = ?', s.id).map(e => ({ ...e, path: fileUrl(e.path) })),
    channel_acls: canManage ? q('SELECT * FROM channel_acl WHERE channel_id IN (SELECT id FROM channels WHERE server_id = ?)', s.id) : [],
    bans: q(`SELECT b.*, u.username, u.display_name, u.avatar FROM bans b JOIN users u ON u.id = b.user_id WHERE b.server_id = ?`, s.id),
  });
});

// ---------- create / delete / edit ----------
router.post('/create', (req, res) => {
  const { name, description = '', is_public = false } = req.body || {};
  if (!name || String(name).trim().length < 2 || String(name).length > 100) return res.status(400).json({ error: 'Server name must be 2-100 characters.' });
  const sid = snowflake();
  inTransaction(() => {
    run('INSERT INTO servers (id, name, description, owner_id, is_public, created_at) VALUES (?,?,?,?,?,?)',
      sid, String(name).trim(), String(description).slice(0, 500), req.user.id, is_public ? 1 : 0, now());
    run(`INSERT INTO roles (id, server_id, name, color, position, permissions, is_everyone) VALUES (?,?,?, '', 0, ?, 1)`,
      sid, sid, '@everyone', DEFAULT_EVERYONE);
    run('INSERT INTO members (server_id, user_id, joined_at) VALUES (?,?,?)', sid, req.user.id, now());
    const catText = snowflake(), catVoice = snowflake();
    run('INSERT INTO categories (id, server_id, name, position) VALUES (?,?,?,?)', catText, sid, 'Text Channels', 0);
    run('INSERT INTO categories (id, server_id, name, position) VALUES (?,?,?,?)', catVoice, sid, 'Voice Channels', 1);
    run(`INSERT INTO channels (id, server_id, category_id, name, type, position, created_at) VALUES (?,?,?,?, 'text', 0, ?)`,
      snowflake(), sid, catText, 'general', now());
    run(`INSERT INTO channels (id, server_id, category_id, name, type, position, created_at) VALUES (?,?,?,?, 'voice', 0, ?)`,
      snowflake(), sid, catVoice, 'General', now());
  });
  audit(sid, req.user.id, 'SERVER_CREATE', sid, { name });
  res.json({ id: sid, server: serverPayload(q1('SELECT * FROM servers WHERE id = ?', sid)) });
});

router.patch('/:serverId', requireMember, (req, res) => {
  const s = req.server;
  if (!isOwner(s.id, req.user.id) && !(basePermissions(s.id, req.user.id) & P.MANAGE_SERVER)) return res.status(403).json({ error: 'Missing permission.' });
  const changes = {};
  const { name, description, is_public, owner_id } = req.body || {};
  if (name !== undefined) { if (String(name).trim().length < 2) return res.status(400).json({ error: 'Name too short.' }); run('UPDATE servers SET name = ? WHERE id = ?', String(name).trim(), s.id); changes.name = String(name).trim(); }
  if (description !== undefined) { run('UPDATE servers SET description = ? WHERE id = ?', String(description).slice(0, 500), s.id); changes.description = String(description).slice(0, 500); }
  if (is_public !== undefined) { run('UPDATE servers SET is_public = ? WHERE id = ?', is_public ? 1 : 0, s.id); changes.is_public = !!is_public; }
  if (owner_id !== undefined && isOwner(s.id, req.user.id)) {
    if (!q1('SELECT 1 FROM members WHERE server_id = ? AND user_id = ?', s.id, owner_id)) return res.status(400).json({ error: 'New owner must be a member.' });
    run('UPDATE servers SET owner_id = ? WHERE id = ?', owner_id, s.id); changes.owner_id = owner_id;
  }
  audit(s.id, req.user.id, 'SERVER_UPDATE', s.id, changes);
  toServer(s.id, 'SERVER_UPDATE', { server: serverPayload(q1('SELECT * FROM servers WHERE id = ?', s.id)) });
  res.json({ server: serverPayload(q1('SELECT * FROM servers WHERE id = ?', s.id)) });
});

// icon & banner upload (multipart)
const iconUpload = upload.single('icon');
const bannerUpload = upload.single('banner');

function manageServerGuard(req, res) {
  const s = req.server;
  return isOwner(s.id, req.user.id) || (basePermissions(s.id, req.user.id) & P.MANAGE_SERVER);
}

router.post('/:serverId/icon', requireMember, (req, res) => {
  if (!manageServerGuard(req, res)) return res.status(403).json({ error: 'Missing permission.' });
  iconUpload(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed.' });
    if (!req.file) return res.status(400).json({ error: 'No image uploaded.' });
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(req.file.mimetype)) { cleanupFile(req.file.path); return res.status(400).json({ error: 'Only PNG, JPEG, WebP or GIF images are allowed.' }); }
    const old = q1('SELECT icon FROM servers WHERE id = ?', req.server.id)?.icon;
    run('UPDATE servers SET icon = ? WHERE id = ?', req.file.filename, req.server.id);
    if (old) cleanupFile(old);
    toServer(req.server.id, 'SERVER_UPDATE', { server: serverPayload(q1('SELECT * FROM servers WHERE id = ?', req.server.id)) });
    res.json({ icon: fileUrl(req.file.filename) });
  });
});

router.post('/:serverId/banner', requireMember, (req, res) => {
  if (!manageServerGuard(req, res)) return res.status(403).json({ error: 'Missing permission.' });
  bannerUpload(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Upload failed.' });
    if (!req.file) return res.status(400).json({ error: 'No image uploaded.' });
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(req.file.mimetype)) { cleanupFile(req.file.path); return res.status(400).json({ error: 'Only PNG, JPEG, WebP or GIF images are allowed.' }); }
    const old = q1('SELECT banner FROM servers WHERE id = ?', req.server.id)?.banner;
    run('UPDATE servers SET banner = ? WHERE id = ?', req.file.filename, req.server.id);
    if (old) cleanupFile(old);
    toServer(req.server.id, 'SERVER_UPDATE', { server: serverPayload(q1('SELECT * FROM servers WHERE id = ?', req.server.id)) });
    res.json({ banner: fileUrl(req.file.filename) });
  });
});

router.delete('/:serverId', requireMember, (req, res) => {
  const s = req.server;
  if (s.owner_id !== req.user.id) return res.status(403).json({ error: 'Only the server owner can delete a server.' });
  const memberList = memberIds(s.id);
  inTransaction(() => {
    run('DELETE FROM servers WHERE id = ?', s.id);
    run('DELETE FROM messages WHERE channel_id IN (SELECT id FROM channels WHERE server_id = ?)', s.id);
    run('DELETE FROM channels WHERE server_id = ?', s.id);
    run('DELETE FROM categories WHERE server_id = ?', s.id);
    run('DELETE FROM roles WHERE server_id = ?', s.id);
    run('DELETE FROM members WHERE server_id = ?', s.id);
    run('DELETE FROM invites WHERE server_id = ?', s.id);
    run('DELETE FROM emojis WHERE server_id = ?', s.id);
    run('DELETE FROM stickers WHERE server_id = ?', s.id);
    run('DELETE FROM bans WHERE server_id = ?', s.id);
    run('DELETE FROM audit_logs WHERE server_id = ?', s.id);
    run('DELETE FROM read_states WHERE channel_id IN (SELECT id FROM channels WHERE server_id = ?)', s.id);
  });
  toUsers(memberList, 'SERVER_DELETE', { server_id: s.id });
  res.json({ ok: true });
});

router.post('/:serverId/leave', requireMember, (req, res) => {
  const s = req.server;
  if (s.owner_id === req.user.id) return res.status(400).json({ error: 'The owner must delete the server or transfer ownership first.' });
  run('DELETE FROM members WHERE server_id = ? AND user_id = ?', s.id, req.user.id);
  run('DELETE FROM role_members WHERE user_id = ? AND role_id IN (SELECT id FROM roles WHERE server_id = ?)', req.user.id, s.id);
  toServer(s.id, 'MEMBER_REMOVE', { server_id: s.id, user_id: req.user.id });
  res.json({ ok: true });
});

// ---------- members & moderation ----------
router.get('/:serverId/members', requireMember, (req, res) => {
  res.json({ members: q(`SELECT m.user_id, m.nickname, m.timeout_until, u.username, u.display_name, u.avatar, u.banner_color, u.status, u.custom_status, u.custom_status_emoji FROM members m JOIN users u ON u.id = m.user_id WHERE m.server_id = ?`, req.server.id) });
});

router.get('/:serverId/member/:userId', requireMember, (req, res) => {
  const m = q1(`SELECT m.user_id, m.nickname, m.timeout_until, m.joined_at, u.username, u.display_name, u.avatar, u.banner_color, u.bio, u.pronouns, u.status, u.custom_status, u.custom_status_emoji, u.created_at FROM members m JOIN users u ON u.id = m.user_id WHERE m.server_id = ? AND m.user_id = ?`, req.server.id, req.params.userId);
  if (!m) return res.status(404).json({ error: 'Member not found.' });
  res.json({ member: m, roles: q('SELECT r.* FROM role_members rm JOIN roles r ON r.id = rm.role_id WHERE rm.user_id = ? AND r.server_id = ? ORDER BY r.position DESC', req.params.userId, req.server.id).map(r => ({ ...r, permissions: Number(r.permissions) })) });
});

router.patch('/:serverId/member/:userId', requireMember, (req, res) => {
  const { nickname } = req.body || {};
  const self = req.params.userId === req.user.id;
  if (!self && !(basePermissions(req.server.id, req.user.id) & P.MANAGE_NICKNAMES)) return res.status(403).json({ error: 'Missing permission.' });
  run('UPDATE members SET nickname = ? WHERE server_id = ? AND user_id = ?', String(nickname || '').slice(0, 32), req.server.id, req.params.userId);
  toServer(req.server.id, 'MEMBER_UPDATE', { server_id: req.server.id, user_id: req.params.userId, nickname: String(nickname || '') });
  res.json({ ok: true });
});

router.post('/:serverId/kick/:userId', requireMember, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & P.KICK_MEMBERS) || !canModerate(s, req.user.id, req.params.userId)) return res.status(403).json({ error: 'Missing permission.' });
  if (!q1('SELECT 1 FROM members WHERE server_id = ? AND user_id = ?', s.id, req.params.userId)) return res.status(404).json({ error: 'Not a member.' });
  run('DELETE FROM members WHERE server_id = ? AND user_id = ?', s.id, req.params.userId);
  run('DELETE FROM role_members WHERE user_id = ? AND role_id IN (SELECT id FROM roles WHERE server_id = ?)', req.params.userId, s.id);
  audit(s.id, req.user.id, 'MEMBER_KICK', req.params.userId, {});
  toServer(s.id, 'MEMBER_REMOVE', { server_id: s.id, user_id: req.params.userId });
  toUsers([req.params.userId], 'SERVER_MEMBERSHIP_END', { server_id: s.id });
  res.json({ ok: true });
});

router.post('/:serverId/ban/:userId', requireMember, (req, res) => {
  const s = req.server;
  const { reason = '' } = req.body || {};
  if (!(basePermissions(s.id, req.user.id) & P.BAN_MEMBERS) || !canModerate(s, req.user.id, req.params.userId)) return res.status(403).json({ error: 'Missing permission.' });
  run('INSERT OR IGNORE INTO bans (id, server_id, user_id, reason, actor_id, created_at) VALUES (?,?,?,?,?,?)',
    snowflake(), s.id, req.params.userId, String(reason).slice(0, 500), req.user.id, now());
  run('DELETE FROM members WHERE server_id = ? AND user_id = ?', s.id, req.params.userId);
  run('DELETE FROM role_members WHERE user_id = ? AND role_id IN (SELECT id FROM roles WHERE server_id = ?)', req.params.userId, s.id);
  audit(s.id, req.user.id, 'MEMBER_BAN', req.params.userId, { reason });
  toServer(s.id, 'MEMBER_REMOVE', { server_id: s.id, user_id: req.params.userId });
  toUsers([req.params.userId], 'SERVER_MEMBERSHIP_END', { server_id: s.id });
  res.json({ ok: true });
});

router.delete('/:serverId/ban/:userId', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & P.BAN_MEMBERS)) return res.status(403).json({ error: 'Missing permission.' });
  run('DELETE FROM bans WHERE server_id = ? AND user_id = ?', req.server.id, req.params.userId);
  audit(req.server.id, req.user.id, 'MEMBER_UNBAN', req.params.userId, {});
  res.json({ ok: true });
});

router.post('/:serverId/timeout/:userId', requireMember, (req, res) => {
  const s = req.server;
  const { minutes = 0 } = req.body || {};
  if (!(basePermissions(s.id, req.user.id) & P.MOD_TIMEOUT) || !canModerate(s, req.user.id, req.params.userId)) return res.status(403).json({ error: 'Missing permission.' });
  const until = minutes > 0 ? now() + minutes * 60000 : 0;
  run('UPDATE members SET timeout_until = ? WHERE server_id = ? AND user_id = ?', until, s.id, req.params.userId);
  audit(s.id, req.user.id, 'MEMBER_TIMEOUT', req.params.userId, { minutes, until });
  toServer(s.id, 'MEMBER_UPDATE', { server_id: s.id, user_id: req.params.userId, timeout_until: until });
  res.json({ timeout_until: until });
});

// ---------- roles ----------
function rolePayload(r) { return { ...r, permissions: Number(r.permissions) }; }

router.post('/:serverId/roles', requireMember, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & P.MANAGE_ROLES)) return res.status(403).json({ error: 'Missing permission.' });
  const { name = 'New role', color = '', permissions = 0, hoist = false, mentionable = true } = req.body || {};
  const maxPos = q1('SELECT COALESCE(MAX(position), 0) AS p FROM roles WHERE server_id = ?', s.id).p;
  const id = snowflake();
  run('INSERT INTO roles (id, server_id, name, color, position, permissions, hoist, mentionable) VALUES (?,?,?,?,?,?,?,?)',
    id, s.id, String(name).slice(0, 60), String(color), maxPos + 1, Number(permissions) | 0, hoist ? 1 : 0, mentionable ? 1 : 0);
  audit(s.id, req.user.id, 'ROLE_CREATE', id, { name });
  toServer(s.id, 'ROLE_UPDATE', { server_id: s.id, roles: q('SELECT * FROM roles WHERE server_id = ? ORDER BY position DESC', s.id).map(rolePayload) });
  res.json({ role: rolePayload(q1('SELECT * FROM roles WHERE id = ?', id)) });
});

router.patch('/:serverId/roles/:roleId', requireMember, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & P.MANAGE_ROLES)) return res.status(403).json({ error: 'Missing permission.' });
  const role = q1('SELECT * FROM roles WHERE id = ? AND server_id = ?', req.params.roleId, s.id);
  if (!role) return res.status(404).json({ error: 'Role not found.' });
  if (role.is_everyone) return res.status(400).json({ error: 'The @everyone role cannot be renamed or repositioned here.' });
  const { name, color, permissions, hoist, mentionable, position } = req.body || {};
  const cur = basePermissions(s.id, req.user.id);
  if (permissions !== undefined && Number(permissions) & (P.ADMINISTRATOR | P.MANAGE_ROLES | P.MANAGE_SERVER | P.KICK_MEMBERS | P.BAN_MEMBERS)) {
    if (!(cur & P.ADMINISTRATOR) && !(highestPos(s.id, req.user.id) > role.position)) return res.status(403).json({ error: 'You cannot grant permissions above your role hierarchy.' });
  }
  run(`UPDATE roles SET name = COALESCE(?, name), color = COALESCE(?, color), permissions = COALESCE(?, permissions), hoist = COALESCE(?, hoist), mentionable = COALESCE(?, mentionable), position = COALESCE(?, position) WHERE id = ?`,
    name !== undefined ? String(name).slice(0, 60) : null,
    color !== undefined ? String(color) : null,
    permissions !== undefined ? Number(permissions) | 0 : null,
    hoist !== undefined ? (hoist ? 1 : 0) : null,
    mentionable !== undefined ? (mentionable ? 1 : 0) : null,
    position !== undefined ? Number(position) : null,
    role.id);
  audit(s.id, req.user.id, 'ROLE_UPDATE', role.id, { name, color, permissions });
  toServer(s.id, 'ROLE_UPDATE', { server_id: s.id, roles: q('SELECT * FROM roles WHERE server_id = ? ORDER BY position DESC', s.id).map(rolePayload) });
  res.json({ role: rolePayload(q1('SELECT * FROM roles WHERE id = ?', role.id)) });
});

function highestPos(serverId, userId) {
  const r = q1(`SELECT COALESCE(MAX(r.position), -1) AS p FROM role_members rm JOIN roles r ON r.id = rm.role_id WHERE r.server_id = ? AND rm.user_id = ?`, serverId, userId);
  return r.p;
}

router.delete('/:serverId/roles/:roleId', requireMember, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & P.MANAGE_ROLES)) return res.status(403).json({ error: 'Missing permission.' });
  const role = q1('SELECT * FROM roles WHERE id = ? AND server_id = ?', req.params.roleId, s.id);
  if (!role || role.is_everyone) return res.status(400).json({ error: 'Role not found or protected.' });
  run('DELETE FROM roles WHERE id = ?', role.id);
  audit(s.id, req.user.id, 'ROLE_DELETE', role.id, { name: role.name });
  toServer(s.id, 'ROLE_UPDATE', { server_id: s.id, roles: q('SELECT * FROM roles WHERE server_id = ? ORDER BY position DESC', s.id).map(rolePayload) });
  res.json({ ok: true });
});

router.put('/:serverId/roles/:roleId/members/:userId', requireMember, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & P.MANAGE_ROLES) || !q1('SELECT 1 FROM members WHERE server_id = ? AND user_id = ?', s.id, req.params.userId)) return res.status(403).json({ error: 'Missing permission.' });
  run('INSERT OR IGNORE INTO role_members (role_id, user_id) VALUES (?,?)', req.params.roleId, req.params.userId);
  audit(s.id, req.user.id, 'ROLE_ASSIGN', req.params.userId, { role_id: req.params.roleId });
  toServer(s.id, 'MEMBER_UPDATE', { server_id: s.id, user_id: req.params.userId, roles: q('SELECT rm.role_id FROM role_members rm JOIN roles r ON r.id = rm.role_id WHERE rm.user_id = ? AND r.server_id = ?', req.params.userId, s.id).map(r => r.role_id) });
  res.json({ ok: true });
});
router.delete('/:serverId/roles/:roleId/members/:userId', requireMember, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & P.MANAGE_ROLES)) return res.status(403).json({ error: 'Missing permission.' });
  run('DELETE FROM role_members WHERE role_id = ? AND user_id = ?', req.params.roleId, req.params.userId);
  audit(s.id, req.user.id, 'ROLE_UNASSIGN', req.params.userId, { role_id: req.params.roleId });
  toServer(s.id, 'MEMBER_UPDATE', { server_id: s.id, user_id: req.params.userId, roles: q('SELECT rm.role_id FROM role_members rm JOIN roles r ON r.id = rm.role_id WHERE rm.user_id = ? AND r.server_id = ?', req.params.userId, s.id).map(r => r.role_id) });
  res.json({ ok: true });
});

// ---------- categories & channels ----------
router.post('/:serverId/categories', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & P.MANAGE_CHANNELS)) return res.status(403).json({ error: 'Missing permission.' });
  const { name } = req.body || {};
  const pos = q1('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM categories WHERE server_id = ?', req.server.id).p;
  const id = snowflake();
  run('INSERT INTO categories (id, server_id, name, position) VALUES (?,?,?,?)', id, req.server.id, String(name || 'New Category').slice(0, 90), pos);
  const cat = q1('SELECT * FROM categories WHERE id = ?', id);
  toServer(req.server.id, 'CATEGORY_CREATE', { server_id: req.server.id, category: cat });
  res.json({ category: cat });
});
router.patch('/:serverId/categories/:catId', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & P.MANAGE_CHANNELS)) return res.status(403).json({ error: 'Missing permission.' });
  const { name, position } = req.body || {};
  run('UPDATE categories SET name = COALESCE(?, name), position = COALESCE(?, position) WHERE id = ? AND server_id = ?',
    name !== undefined ? String(name).slice(0, 90) : null, position !== undefined ? Number(position) : null, req.params.catId, req.server.id);
  const cat = q1('SELECT * FROM categories WHERE id = ?', req.params.catId);
  toServer(req.server.id, 'CATEGORY_UPDATE', { server_id: req.server.id, category: cat });
  res.json({ category: cat });
});
router.delete('/:serverId/categories/:catId', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & P.MANAGE_CHANNELS)) return res.status(403).json({ error: 'Missing permission.' });
  run('DELETE FROM categories WHERE id = ? AND server_id = ?', req.params.catId, req.server.id);
  toServer(req.server.id, 'CATEGORY_DELETE', { server_id: req.server.id, category_id: req.params.catId });
  res.json({ ok: true });
});

const CHANNEL_TYPES = ['text', 'voice', 'announcement', 'forum', 'stage', 'private'];
router.post('/:serverId/channels', requireMember, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & P.MANAGE_CHANNELS)) return res.status(403).json({ error: 'Missing permission.' });
  const { name, type = 'text', category_id = null, topic = '', slowmode = 0 } = req.body || {};
  if (!CHANNEL_TYPES.includes(type)) return res.status(400).json({ error: 'Invalid channel type.' });
  if (category_id && !q1('SELECT 1 FROM categories WHERE id = ? AND server_id = ?', category_id, s.id)) return res.status(400).json({ error: 'Invalid category.' });
  const id = snowflake();
  const pos = q1("SELECT COALESCE(MAX(position), -1) + 1 AS p FROM channels WHERE server_id = ? AND COALESCE(category_id, '') = COALESCE(?, '')", s.id, category_id).p;
  run('INSERT INTO channels (id, server_id, category_id, name, type, topic, position, slowmode, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    id, s.id, category_id, sanitizeName(name, 'channel'), type, String(topic).slice(0, 500), pos, Math.max(0, Math.min(3600, Number(slowmode) | 0)), now());
  const ch = q1('SELECT * FROM channels WHERE id = ?', id);
  const audience = type === 'private' ? channelViewers(ch) : memberIds(s.id);
  toUsers(audience, 'CHANNEL_CREATE', { server_id: s.id, channel: channelPayload(ch) });
  audit(s.id, req.user.id, 'CHANNEL_CREATE', id, { name: ch.name, type });
  res.json({ channel: channelPayload(ch) });
});

router.patch('/:serverId/channels/:channelId', requireMember, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & P.MANAGE_CHANNELS)) return res.status(403).json({ error: 'Missing permission.' });
  const ch = q1('SELECT * FROM channels WHERE id = ? AND server_id = ?', req.params.channelId, s.id);
  if (!ch) return res.status(404).json({ error: 'Channel not found.' });
  const { name, topic, slowmode, category_id, position } = req.body || {};
  run(`UPDATE channels SET name = COALESCE(?, name), topic = COALESCE(?, topic), slowmode = COALESCE(?, slowmode), category_id = COALESCE(?, category_id), position = COALESCE(?, position) WHERE id = ?`,
    name !== undefined ? sanitizeName(name, ch.name) : null,
    topic !== undefined ? String(topic).slice(0, 500) : null,
    slowmode !== undefined ? Math.max(0, Math.min(3600, Number(slowmode) | 0)) : null,
    category_id !== undefined ? category_id : null,
    position !== undefined ? Number(position) : null,
    ch.id);
  const updated = q1('SELECT * FROM channels WHERE id = ?', ch.id);
  toServer(s.id, 'CHANNEL_UPDATE', { server_id: s.id, channel: channelPayload(updated) });
  audit(s.id, req.user.id, 'CHANNEL_UPDATE', ch.id, { name, topic, slowmode });
  res.json({ channel: channelPayload(updated) });
});

router.delete('/:serverId/channels/:channelId', requireMember, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & P.MANAGE_CHANNELS)) return res.status(403).json({ error: 'Missing permission.' });
  const ch = q1('SELECT * FROM channels WHERE id = ? AND server_id = ?', req.params.channelId, s.id);
  if (!ch) return res.status(404).json({ error: 'Channel not found.' });
  inTransaction(() => {
    run('DELETE FROM messages WHERE channel_id = ?', ch.id);
    run('DELETE FROM channels WHERE id = ?', ch.id);
  });
  toServer(s.id, 'CHANNEL_DELETE', { server_id: s.id, channel_id: ch.id });
  audit(s.id, req.user.id, 'CHANNEL_DELETE', ch.id, { name: ch.name });
  res.json({ ok: true });
});

// channel permissions (ACL)
router.put('/:serverId/channels/:channelId/acl', requireMember, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & (P.MANAGE_CHANNELS | P.MANAGE_ROLES))) return res.status(403).json({ error: 'Missing permission.' });
  const ch = q1('SELECT * FROM channels WHERE id = ? AND server_id = ?', req.params.channelId, s.id);
  if (!ch) return res.status(404).json({ error: 'Channel not found.' });
  const { target_type, target_id, allow = 0, deny = 0 } = req.body || {};
  if (!['role', 'member'].includes(target_type) || !target_id) return res.status(400).json({ error: 'Invalid ACL target.' });
  run(`INSERT INTO channel_acl (channel_id, target_type, target_id, allow, deny) VALUES (?,?,?,?,?)
       ON CONFLICT(channel_id, target_type, target_id) DO UPDATE SET allow = excluded.allow, deny = excluded.deny`,
    ch.id, target_type, target_id, Number(allow) | 0, Number(deny) | 0);
  audit(s.id, req.user.id, 'CHANNEL_ACL_UPDATE', ch.id, { target_type, target_id });
  toServer(s.id, 'CHANNEL_ACL_UPDATE', { server_id: s.id, channel_id: ch.id });
  res.json({ ok: true });
});
router.delete('/:serverId/channels/:channelId/acl/:targetType/:targetId', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & (P.MANAGE_CHANNELS | P.MANAGE_ROLES))) return res.status(403).json({ error: 'Missing permission.' });
  run('DELETE FROM channel_acl WHERE channel_id = ? AND target_type = ? AND target_id = ?', req.params.channelId, req.params.targetType, req.params.targetId);
  toServer(req.server.id, 'CHANNEL_ACL_UPDATE', { server_id: req.server.id, channel_id: req.params.channelId });
  res.json({ ok: true });
});

// reorder channels via drag & drop
router.put('/:serverId/channel-positions', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & P.MANAGE_CHANNELS)) return res.status(403).json({ error: 'Missing permission.' });
  const { channels = [], categories = [] } = req.body || {};
  inTransaction(() => {
    for (const c of channels) run('UPDATE channels SET position = ?, category_id = ? WHERE id = ? AND server_id = ?', c.position, c.category_id ?? null, c.id, req.server.id);
    for (const c of categories) run('UPDATE categories SET position = ? WHERE id = ? AND server_id = ?', c.position, c.id, req.server.id);
  });
  toServer(req.server.id, 'SERVER_SYNC', { server_id: req.server.id });
  res.json({ ok: true });
});

// ---------- invites ----------
router.post('/:serverId/invites', requireMember, (req, res) => {
  const s = req.server;
  const perms = basePermissions(s.id, req.user.id);
  if (!(perms & P.CREATE_INVITES)) return res.status(403).json({ error: 'Missing permission.' });
  const { channel_id = null, max_uses = 0, max_age = 0 } = req.body || {};
  const code = inviteCode();
  run('INSERT INTO invites (code, server_id, channel_id, inviter_id, max_uses, max_age, created_at) VALUES (?,?,?,?,?,?,?)',
    code, s.id, channel_id, req.user.id, Math.max(0, Number(max_uses) | 0), Math.max(0, Number(max_age) | 0), now());
  res.json({ invite: { code, server_id: s.id, channel_id, inviter_id: req.user.id, max_uses, max_age, created_at: now() } });
});

router.get('/:serverId/invites', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & P.MANAGE_SERVER)) return res.status(403).json({ error: 'Missing permission.' });
  res.json({ invites: q('SELECT i.*, u.username AS inviter_name FROM invites i JOIN users u ON u.id = i.inviter_id WHERE i.server_id = ?', req.server.id) });
});

router.delete('/:serverId/invites/:code', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & P.MANAGE_SERVER)) return res.status(403).json({ error: 'Missing permission.' });
  run('DELETE FROM invites WHERE code = ? AND server_id = ?', req.params.code, req.server.id);
  res.json({ ok: true });
});

// ---------- emojis & stickers ----------
const emojiUpload = upload.single('image');
router.post('/:serverId/emojis', requireMember, emojiUpload, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & P.MANAGE_EMOJIS)) return res.status(403).json({ error: 'Missing permission.' });
  if (!req.file) return res.status(400).json({ error: 'No image uploaded.' });
  const name = sanitizeName(req.body.name, 'emoji').slice(0, 30);
  const id = snowflake();
  run('INSERT INTO emojis (id, server_id, name, path, creator_id, created_at) VALUES (?,?,?,?,?,?)', id, s.id, name, req.file.filename, req.user.id, now());
  audit(s.id, req.user.id, 'EMOJI_CREATE', id, { name });
  toServer(s.id, 'EMOJI_UPDATE', { server_id: s.id });
  res.json({ emoji: { id, server_id: s.id, name, path: fileUrl(req.file.filename) } });
});
router.delete('/:serverId/emojis/:emojiId', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & P.MANAGE_EMOJIS)) return res.status(403).json({ error: 'Missing permission.' });
  run('DELETE FROM emojis WHERE id = ? AND server_id = ?', req.params.emojiId, req.server.id);
  toServer(req.server.id, 'EMOJI_UPDATE', { server_id: req.server.id });
  res.json({ ok: true });
});
router.post('/:serverId/stickers', requireMember, emojiUpload, (req, res) => {
  const s = req.server;
  if (!(basePermissions(s.id, req.user.id) & P.MANAGE_EMOJIS)) return res.status(403).json({ error: 'Missing permission.' });
  if (!req.file) return res.status(400).json({ error: 'No image uploaded.' });
  const name = sanitizeName(req.body.name, 'sticker').slice(0, 30);
  const id = snowflake();
  run('INSERT INTO stickers (id, server_id, name, path, creator_id, created_at) VALUES (?,?,?,?,?,?)', id, s.id, name, req.file.filename, req.user.id, now());
  toServer(s.id, 'EMOJI_UPDATE', { server_id: s.id });
  res.json({ sticker: { id, server_id: s.id, name, path: fileUrl(req.file.filename) } });
});
router.delete('/:serverId/stickers/:stickerId', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & P.MANAGE_EMOJIS)) return res.status(403).json({ error: 'Missing permission.' });
  run('DELETE FROM stickers WHERE id = ? AND server_id = ?', req.params.stickerId, req.server.id);
  toServer(req.server.id, 'EMOJI_UPDATE', { server_id: req.server.id });
  res.json({ ok: true });
});

// ---------- audit log ----------
router.get('/:serverId/audit-logs', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & (P.VIEW_AUDIT_LOG | P.ADMINISTRATOR | P.MANAGE_SERVER))) return res.status(403).json({ error: 'Missing permission.' });
  const logs = q(
    `SELECT a.*, u.username AS actor_username, u.display_name AS actor_name, u.avatar AS actor_avatar
     FROM audit_logs a JOIN users u ON u.id = a.actor_id WHERE a.server_id = ? ORDER BY a.created_at DESC LIMIT 100`,
    req.server.id).map(l => ({ ...l, changes: JSON.parse(l.changes || '{}') }));
  res.json({ logs });
});

// ---------- bans list ----------
router.get('/:serverId/bans', requireMember, (req, res) => {
  if (!(basePermissions(req.server.id, req.user.id) & P.BAN_MEMBERS)) return res.status(403).json({ error: 'Missing permission.' });
  res.json({ bans: q(`SELECT b.*, u.username, u.display_name, u.avatar FROM bans b JOIN users u ON u.id = b.user_id WHERE b.server_id = ?`, req.server.id) });
});

export default prefixed;
