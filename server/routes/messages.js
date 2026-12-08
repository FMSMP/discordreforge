import { Router } from 'express';
import { q1, q, run } from '../db.js';
import { snowflake, now, mentionScan } from '../util.js';
import { publicUser } from '../auth.js';
import { P, basePermissions, channelPermissions, channelViewers, isOwner } from '../permissions.js';
import { toUsers, canViewChannel } from '../gateway.js';
import { upload, fileUrl, mediaKind } from '../uploads.js';

const router = Router();

const CHAT_TYPES = ['text', 'announcement', 'private', 'forum'];
const CHAT_TYPES_PLUS_THREADS = [...CHAT_TYPES, 'thread'];

function resolveChannel(req, res) {
  let ch = q1('SELECT * FROM channels WHERE id = ?', req.params.id || req.params.channelId);
  let kind = 'server';
  if (!ch) {
    const dm = q1('SELECT * FROM dm_channels WHERE id = ?', req.params.id || req.params.channelId);
    if (dm) {
      if (!q1('SELECT 1 FROM dm_members WHERE channel_id = ? AND user_id = ?', dm.id, req.user.id)) {
        res.status(403).json({ error: 'Not part of this conversation.' }); return null;
      }
      kind = 'dm'; ch = { ...dm, server_id: null, type: dm.type };
    }
  } else {
    if (!q1('SELECT 1 FROM members WHERE server_id = ? AND user_id = ?', ch.server_id, req.user.id)) {
      res.status(403).json({ error: 'Not a member of this server.' }); return null;
    }
  }
  if (!ch) { res.status(404).json({ error: 'Channel not found.' }); return null; }
  if (!canViewChannel(req.user.id, ch)) { res.status(403).json({ error: 'No access to this channel.' }); return null; }
  req.channel = ch; req.channelKind = kind;
  return ch;
}

function permsFor(req) {
  if (req.channelKind === 'dm') {
    return P.VIEW_CHANNELS | P.SEND_MESSAGES | P.EMBED_LINKS | P.ATTACH_FILES | P.ADD_REACTIONS | P.MENTION_EVERYONE | P.MANAGE_MESSAGES;
  }
  return channelPermissions(req.channel.server_id, req.channel.id, req.user.id);
}

function toViewers(channel, event, data, exceptUserId = null) {
  const ids = channel.server_id ? channelViewers(channel) : q('SELECT user_id FROM dm_members WHERE channel_id = ?', channel.id).map(r => r.user_id);
  toUsers(exceptUserId ? ids.filter(u => u !== exceptUserId) : ids, event, data);
}

function attachmentRows(messageId) {
  return q('SELECT * FROM attachments WHERE message_id = ? ORDER BY id', messageId)
    .map(a => ({ ...a, path: fileUrl(a.path) }));
}

function authorInfo(userId) {
  const u = q1('SELECT id, username, display_name, avatar, banner_color, status, custom_status, custom_status_emoji FROM users WHERE id = ?', userId);
  return publicUser(u);
}

export function messagePayload(m, viewerId) {
  const reply = m.reply_to_id ? q1('SELECT * FROM messages WHERE id = ?', m.reply_to_id) : null;
  const thread = m.id && q1('SELECT t.*, (SELECT COUNT(*) FROM messages WHERE thread_id = t.id) AS message_count FROM threads t WHERE t.parent_message_id = ?', m.id) || null;
  const reactions = q('SELECT emoji, COUNT(*) AS count, MAX(CASE WHEN user_id = ? THEN 1 ELSE 0 END) AS me FROM reactions WHERE message_id = ? GROUP BY emoji ORDER BY count DESC LIMIT 25', viewerId, m.id);
  return {
    id: m.id, channel_id: m.channel_id, thread_id: m.thread_id, kind: m.kind,
    author: authorInfo(m.author_id), content: m.content,
    reply_to: reply ? { id: reply.id, author: authorInfo(reply.author_id), content: reply.content.slice(0, 180), attachments: attachmentRows(reply.id).length > 0 } : null,
    edited_at: m.edited_at, pinned: !!m.pinned, created_at: m.created_at,
    attachments: attachmentRows(m.id),
    reactions,
    thread: thread ? { id: thread.id, name: thread.name, message_count: thread.message_count, archived: !!thread.archived } : null,
    mention_everyone: /(^|\s)@(everyone|here)(\s|$)/.test(m.content),
    mention_ids: mentionScan(m.content),
  };
}

// ---------- list messages ----------
router.get('/channels/:id/messages', (req, res) => {
  if (!resolveChannel(req, res)) return;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const before = req.query.before;
  let rows;
  if (req.query.thread_id) {
    rows = before
      ? q('SELECT * FROM messages WHERE thread_id = ? AND id < ? ORDER BY id DESC LIMIT ?', req.query.thread_id, before, limit)
      : q('SELECT * FROM messages WHERE thread_id = ? ORDER BY id DESC LIMIT ?', req.query.thread_id, limit);
  } else {
    rows = before
      ? q('SELECT * FROM messages WHERE channel_id = ? AND thread_id IS NULL AND id < ? ORDER BY id DESC LIMIT ?', req.channel.id, before, limit)
      : q('SELECT * FROM messages WHERE channel_id = ? AND thread_id IS NULL ORDER BY id DESC LIMIT ?', req.channel.id, limit);
  }
  res.json({ messages: rows.map(m => messagePayload(m, req.user.id)).reverse() });
});

router.get('/channels/:id/members', (req, res) => {
  if (!resolveChannel(req, res)) return;
  if (req.channelKind === 'dm') {
    const members = q(`SELECT u.id, u.username, u.display_name, u.avatar, u.banner_color, u.status, u.custom_status, u.custom_status_emoji
      FROM dm_members d JOIN users u ON u.id = d.user_id WHERE d.channel_id = ?`, req.channel.id);
    return res.json({ members });
  }
  const members = q(`SELECT m.user_id, m.nickname, u.id, u.username, u.display_name, u.avatar, u.banner_color, u.status, u.custom_status, u.custom_status_emoji
    FROM members m JOIN users u ON u.id = m.user_id WHERE m.server_id = ?`, req.channel.server_id);
  res.json({ members });
});

// ---------- send message ----------
const msgUpload = upload.array('files', 10);

router.post('/channels/:id/messages', msgUpload, (req, res) => {
  if (!resolveChannel(req, res)) return;
  const ch = req.channel;
  const base = q1('SELECT * FROM channels WHERE id = ?', ch.id);
  if (base && base.type === 'forum') return res.status(400).json({ error: 'Forum channels only accept thread posts.' });
  if (base && base.type === 'voice') return res.status(400).json({ error: 'Voice channels cannot contain messages.' });
  if (base && base.type === 'stage') return res.status(400).json({ error: 'Stage channels cannot contain messages.' });
  const perms = permsFor(req);
  if (!(perms & P.SEND_MESSAGES)) return res.status(403).json({ error: 'You do not have permission to send messages in this channel.' });
  if (!req.user.email_verified) return res.status(403).json({ error: 'Verify your email address before sending messages.', code: 'EMAIL_UNVERIFIED' });

  // timeout check (server channels)
  if (req.channelKind === 'server') {
    const me = q1('SELECT timeout_until FROM members WHERE server_id = ? AND user_id = ?', ch.server_id, req.user.id);
    if (me && me.timeout_until > now()) {
      return res.status(403).json({ error: 'You are timed out in this server.', timeout_until: me.timeout_until });
    }
  }

  let payload = {};
  try { payload = typeof req.body.payload === 'string' ? JSON.parse(req.body.payload) : (req.body.payload || req.body); } catch { /* ignore */ }
  const content = String(payload.content || '').slice(0, 4000);
  const reply_to_id = payload.reply_to_id || null;
  const files = req.files || [];
  if (!content.trim() && files.length === 0) return res.status(400).json({ error: 'Message cannot be empty.' });
  if (reply_to_id && !q1('SELECT 1 FROM messages WHERE id = ? AND channel_id = ?', reply_to_id, ch.id)) return res.status(400).json({ error: 'Reply target not found.' });

  // slowmode (server channels; mods with MANAGE_MESSAGES bypass)
  if (req.channelKind === 'server' && base && base.slowmode > 0 && !(perms & P.MANAGE_MESSAGES)) {
    const last = q1(`SELECT MAX(created_at) AS t FROM messages WHERE channel_id IN (SELECT id FROM channels WHERE id = ? UNION SELECT id FROM threads WHERE root_channel_id = ?) AND author_id = ?`, ch.id, ch.id, req.user.id);
    if (last?.t && now() - last.t < base.slowmode * 1000) {
      return res.status(429).json({ error: 'Slow mode is enabled.', retry_after: Math.ceil(base.slowmode - (now() - last.t) / 1000) });
    }
  }

  // stickers
  const stickerIds = Array.isArray(payload.sticker_ids) ? payload.sticker_ids.slice(0, 3) : [];

  const id = snowflake();
  run('INSERT INTO messages (id, channel_id, thread_id, author_id, content, reply_to_id, created_at) VALUES (?,?,?,?,?,?,?)',
    id, ch.id, payload.thread_id || null, req.user.id, content, reply_to_id, now());
  for (const f of files) {
    run('INSERT INTO attachments (id, message_id, filename, path, size, mime, kind) VALUES (?,?,?,?,?,?,?)',
      snowflake(), id, f.originalname.slice(0, 200), f.filename, f.size, f.mimetype, mediaKind(f.mimetype));
  }
  for (const sid of stickerIds) {
    const st = q1('SELECT * FROM stickers WHERE id = ?', sid);
    if (st && st.server_id === ch.server_id) {
      run('INSERT INTO attachments (id, message_id, filename, path, size, mime, kind) VALUES (?,?,?,?,?,?,?)',
        snowflake(), id, st.name, st.path, 0, 'image/png', 'sticker');
    }
  }
  if (payload.thread_id) run('UPDATE threads SET last_activity = ? WHERE id = ?', now(), payload.thread_id);

  // mentions -> increment unread mention counts (DMs: everyone except author)
  const mentioned = new Set(mentionScan(content));
  const viewers = ch.server_id ? channelViewers(ch) : q('SELECT user_id FROM dm_members WHERE channel_id = ?', ch.id).map(r => r.user_id);
  const isDm = !ch.server_id;
  const notify = viewers.filter(v => {
    if (v === req.user.id) return false;
    if (isDm) return true;
    if (/(@everyone|@here)(\s|$)/.test(content)) return true;
    return mentioned.has(v);
  });
  for (const uid of notify) {
    run(`INSERT INTO read_states (user_id, channel_id, last_read, mention_count, muted) VALUES (?,?,'',1,0)
         ON CONFLICT(user_id, channel_id) DO UPDATE SET mention_count = mention_count + 1`, uid, ch.id);
    toUsers([uid], 'READ_UPDATE', { channel_id: ch.id, mention_bump: true });
  }

  const m = q1('SELECT * FROM messages WHERE id = ?', id);
  const pl = messagePayload(m, null);
  toViewers(ch, 'MESSAGE_CREATE', { message: pl });
  res.json({ message: messagePayload(m, req.user.id) });
});

// ---------- edit / delete ----------
router.patch('/messages/:id', (req, res) => {
  const m = q1('SELECT * FROM messages WHERE id = ?', req.params.id);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  if (m.author_id !== req.user.id) return res.status(403).json({ error: 'You can only edit your own messages.' });
  const content = String((req.body || {}).content || '').slice(0, 4000);
  if (!content.trim()) return res.status(400).json({ error: 'Message cannot be empty.' });
  run('UPDATE messages SET content = ?, edited_at = ? WHERE id = ?', content, now(), m.id);
  const ch = q1('SELECT * FROM channels WHERE id = ?', m.channel_id) || q1('SELECT *, NULL AS server_id FROM dm_channels WHERE id = ?', m.channel_id);
  const pl = messagePayload(q1('SELECT * FROM messages WHERE id = ?', m.id), null);
  if (ch) toViewers(ch, 'MESSAGE_UPDATE', { message: pl });
  res.json({ message: messagePayload(q1('SELECT * FROM messages WHERE id = ?', m.id), req.user.id) });
});

router.delete('/messages/:id', (req, res) => {
  const m = q1('SELECT * FROM messages WHERE id = ?', req.params.id);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  let allowed = m.author_id === req.user.id || req.user.is_admin === 1;
  const ch = q1('SELECT * FROM channels WHERE id = ?', m.channel_id);
  if (ch && ch.server_id) allowed = allowed || !!(channelPermissions(ch.server_id, ch.id, req.user.id) & P.MANAGE_MESSAGES);
  if (ch && !ch.server_id) allowed = true; // DM participants can delete (their own); author check above covers others
  if (!allowed) return res.status(403).json({ error: 'Missing permission.' });
  run('DELETE FROM messages WHERE id = ?', m.id);
  if (ch) toViewers(ch, 'MESSAGE_DELETE', { id: m.id, channel_id: m.channel_id, thread_id: m.thread_id });
  res.json({ ok: true });
});

// ---------- reactions ----------
router.put('/messages/:id/reactions/:emoji', (req, res) => {
  const m = q1('SELECT * FROM messages WHERE id = ?', req.params.id);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  const ch = q1('SELECT * FROM channels WHERE id = ?', m.channel_id);
  if (ch?.server_id) {
    const perms = channelPermissions(ch.server_id, ch.id, req.user.id);
    if (!(perms & P.ADD_REACTIONS)) return res.status(403).json({ error: 'Missing permission.' });
  }
  const emoji = decodeURIComponent(req.params.emoji).slice(0, 64);
  if (!emoji) return res.status(400).json({ error: 'Invalid emoji.' });
  run('INSERT OR IGNORE INTO reactions (message_id, user_id, emoji) VALUES (?,?,?)', m.id, req.user.id, emoji);
  if (ch) toViewers(ch, 'REACTION_UPDATE', { message_id: m.id, reactions: q('SELECT emoji, COUNT(*) AS count, MAX(CASE WHEN user_id = ? THEN 1 ELSE 0 END) AS me FROM reactions WHERE message_id = ? GROUP BY emoji ORDER BY count DESC', null, m.id) });
  res.json({ ok: true });
});

router.delete('/messages/:id/reactions/:emoji', (req, res) => {
  const m = q1('SELECT * FROM messages WHERE id = ?', req.params.id);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  const emoji = decodeURIComponent(req.params.emoji).slice(0, 64);
  run('DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?', m.id, req.user.id, emoji);
  const ch = q1('SELECT * FROM channels WHERE id = ?', m.channel_id);
  if (ch) toViewers(ch, 'REACTION_UPDATE', { message_id: m.id, reactions: q('SELECT emoji, COUNT(*) AS count, MAX(CASE WHEN user_id = ? THEN 1 ELSE 0 END) AS me FROM reactions WHERE message_id = ? GROUP BY emoji ORDER BY count DESC', null, m.id) });
  res.json({ ok: true });
});

router.get('/messages/:id/reactions/:emoji', (req, res) => {
  const emoji = decodeURIComponent(req.params.emoji);
  const users = q('SELECT u.id, u.username, u.display_name, u.avatar, u.banner_color FROM reactions r JOIN users u ON u.id = r.user_id WHERE r.message_id = ? AND r.emoji = ? LIMIT 100', req.params.id, emoji);
  res.json({ users });
});

// ---------- pins ----------
router.put('/messages/:id/pin', (req, res) => {
  const m = q1('SELECT * FROM messages WHERE id = ?', req.params.id);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  const ch = q1('SELECT * FROM channels WHERE id = ?', m.channel_id);
  let allowed = req.user.is_admin === 1;
  if (ch?.server_id) allowed = allowed || !!(channelPermissions(ch.server_id, ch.id, req.user.id) & P.MANAGE_MESSAGES);
  if (!ch?.server_id) allowed = true;
  if (!allowed) return res.status(403).json({ error: 'Missing permission.' });
  run('UPDATE messages SET pinned = 1 WHERE id = ?', m.id);
  if (ch) toViewers(ch, 'MESSAGE_UPDATE', { message: messagePayload(q1('SELECT * FROM messages WHERE id = ?', m.id), null) });
  res.json({ ok: true });
});
router.delete('/messages/:id/pin', (req, res) => {
  const m = q1('SELECT * FROM messages WHERE id = ?', req.params.id);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  const ch = q1('SELECT * FROM channels WHERE id = ?', m.channel_id);
  let allowed = req.user.is_admin === 1;
  if (ch?.server_id) allowed = allowed || !!(channelPermissions(ch.server_id, ch.id, req.user.id) & P.MANAGE_MESSAGES);
  if (!ch?.server_id) allowed = true;
  if (!allowed) return res.status(403).json({ error: 'Missing permission.' });
  run('UPDATE messages SET pinned = 0 WHERE id = ?', m.id);
  if (ch) toViewers(ch, 'MESSAGE_UPDATE', { message: messagePayload(q1('SELECT * FROM messages WHERE id = ?', m.id), null) });
  res.json({ ok: true });
});
router.get('/channels/:id/pins', (req, res) => {
  if (!resolveChannel(req, res)) return;
  const rows = q('SELECT * FROM messages WHERE channel_id = ? AND pinned = 1 AND thread_id IS NULL ORDER BY created_at DESC LIMIT 50', req.channel.id);
  res.json({ messages: rows.map(m => messagePayload(m, req.user.id)) });
});

// ---------- threads ----------
router.post('/messages/:id/thread', (req, res) => {
  const m = q1('SELECT * FROM messages WHERE id = ?', req.params.id);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  const ch = q1('SELECT * FROM channels WHERE id = ?', m.channel_id);
  if (!ch) return res.status(404).json({ error: 'Channel not found.' });
  const perms = ch.server_id ? channelPermissions(ch.server_id, ch.id, req.user.id) : (P.CREATE_THREADS | P.MANAGE_THREADS);
  if (!(perms & P.CREATE_THREADS)) return res.status(403).json({ error: 'Missing permission.' });
  const existing = q1('SELECT * FROM threads WHERE parent_message_id = ?', m.id);
  if (existing) return res.json({ thread: existing });
  const id = snowflake();
  const name = String((req.body || {}).name || m.content.slice(0, 60) || 'Thread').slice(0, 100);
  run('INSERT INTO threads (id, root_channel_id, name, parent_message_id, created_by, created_at, last_activity) VALUES (?,?,?,?,?,?,?)',
    id, ch.id, name, m.id, req.user.id, now(), now());
  toViewers(ch, 'THREAD_UPDATE', { channel_id: ch.id });
  res.json({ thread: q1('SELECT * FROM threads WHERE id = ?', id) });
});

router.post('/channels/:id/threads', (req, res) => {
  if (!resolveChannel(req, res)) return;
  const ch = req.channel;
  const perms = req.channelKind === 'dm' ? P.CREATE_THREADS : channelPermissions(ch.server_id, ch.id, req.user.id);
  if (!(perms & P.CREATE_THREADS)) return res.status(403).json({ error: 'Missing permission.' });
  if (!['forum', 'text', 'announcement', 'private'].includes(ch.type)) return res.status(400).json({ error: 'Threads can only be created in text or forum channels.' });
  const { name, content = '' } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Thread name is required.' });
  const id = snowflake();
  const mid = snowflake();
  run('INSERT INTO threads (id, root_channel_id, name, parent_message_id, created_by, created_at, last_activity) VALUES (?,?,?,NULL,?,?,?)',
    id, ch.id, String(name).slice(0, 100), req.user.id, now(), now());
  run('INSERT INTO messages (id, channel_id, thread_id, author_id, content, created_at) VALUES (?,?,?,?,?,?)',
    mid, ch.id, id, req.user.id, String(content).slice(0, 4000), now());
  toViewers(ch, 'THREAD_UPDATE', { channel_id: ch.id });
  res.json({ thread: q1('SELECT * FROM threads WHERE id = ?', id) });
});

router.get('/channels/:id/threads', (req, res) => {
  if (!resolveChannel(req, res)) return;
  const rows = q(`SELECT t.*, (SELECT COUNT(*) FROM messages WHERE thread_id = t.id) AS message_count, u.username AS creator_name, u.display_name AS creator_display
    FROM threads t JOIN users u ON u.id = t.created_by WHERE t.root_channel_id = ? AND t.archived = 0 ORDER BY t.last_activity DESC`, req.channel.id);
  res.json({ threads: rows });
});

router.get('/threads/:id/messages', (req, res) => {
  const t = q1('SELECT * FROM threads WHERE id = ?', req.params.id);
  if (!t) return res.status(404).json({ error: 'Thread not found.' });
  req.params.id = t.root_channel_id;
  if (!resolveChannel(req, res)) return;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const rows = q('SELECT * FROM messages WHERE thread_id = ? ORDER BY id DESC LIMIT ?', t.id, limit);
  res.json({ thread: t, messages: rows.map(m => messagePayload(m, req.user.id)).reverse() });
});

router.patch('/threads/:id', (req, res) => {
  const t = q1('SELECT * FROM threads WHERE id = ?', req.params.id);
  if (!t) return res.status(404).json({ error: 'Thread not found.' });
  const ch = q1('SELECT * FROM channels WHERE id = ?', t.root_channel_id);
  const perms = ch?.server_id ? channelPermissions(ch.server_id, ch.id, req.user.id) : P.MANAGE_THREADS;
  const isCreator = t.created_by === req.user.id;
  if (!(perms & P.MANAGE_THREADS) && !isCreator) return res.status(403).json({ error: 'Missing permission.' });
  const { name, archived } = req.body || {};
  run('UPDATE threads SET name = COALESCE(?, name), archived = COALESCE(?, archived) WHERE id = ?',
    name !== undefined ? String(name).slice(0, 100) : null, archived !== undefined ? (archived ? 1 : 0) : null, t.id);
  if (ch) toViewers(ch, 'THREAD_UPDATE', { channel_id: ch.id });
  res.json({ thread: q1('SELECT * FROM threads WHERE id = ?', t.id) });
});

// ---------- search ----------
router.get('/channels/:id/search', (req, res) => {
  if (!resolveChannel(req, res)) return;
  const qstr = `%${String(req.query.q || '').trim().slice(0, 100)}%`;
  const rows = q(`SELECT * FROM messages WHERE channel_id = ? AND thread_id IS NULL AND content LIKE ? ORDER BY id DESC LIMIT 25`, req.channel.id, qstr);
  res.json({ results: rows.map(m => messagePayload(m, req.user.id)) });
});

router.get('/servers/:serverId/search', (req, res) => {
  const sid = req.params.serverId;
  if (!q1('SELECT 1 FROM members WHERE server_id = ? AND user_id = ?', sid, req.user.id)) return res.status(403).json({ error: 'Not a member.' });
  const qstr = `%${String(req.query.q || '').trim().slice(0, 100)}%`;
  const channels = q('SELECT * FROM channels WHERE server_id = ?', sid);
  const visible = channels.filter(c => canViewChannel(req.user.id, c)).map(c => c.id);
  if (!visible.length) return res.json({ results: [] });
  const placeholders = visible.map(() => '?').join(',');
  const rows = q(`SELECT * FROM messages WHERE thread_id IS NULL AND channel_id IN (${placeholders}) AND content LIKE ? ORDER BY id DESC LIMIT 50`, ...visible, qstr);
  const results = rows.map(m => {
    const ch = channels.find(c => c.id === m.channel_id);
    return { ...messagePayload(m, req.user.id), channel_name: ch?.name };
  });
  res.json({ results });
});

// ---------- read states & mutes ----------
router.get('/read-states', (req, res) => {
  const rows = q('SELECT * FROM read_states WHERE user_id = ?', req.user.id);
  res.json({ states: rows });
});
router.put('/read-states/:channelId', (req, res) => {
  const { muted } = req.body || {};
  run(`INSERT INTO read_states (user_id, channel_id, last_read, mention_count, muted) VALUES (?,?,'',0,?)
       ON CONFLICT(user_id, channel_id) DO UPDATE SET muted = excluded.muted`,
    req.user.id, req.params.channelId, muted ? 1 : 0);
  res.json({ ok: true });
});

export default router;
