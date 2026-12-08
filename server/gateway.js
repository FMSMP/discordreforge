import { WebSocketServer } from 'ws';
import { parseCookies } from './util.js';
import { q1, q, run } from './db.js';
import { publicUser } from './auth.js';
import { channelPermissions, channelViewers, P } from './permissions.js';

export const clients = new Set();          // conn objects
const socketsByUser = new Map();           // userId -> Set<ws>
export const voiceRooms = new Map();       // channelId -> Map<userId, voiceState>

export function initGateway(server) {
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      const user = sessionUserFromCookie(req.headers.cookie);
      if (!user) { ws.close(4001, 'unauthorized'); return; }
      setupConnection(ws, user);
    });
  });
  setInterval(() => {
    for (const c of clients) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false; c.ws.ping();
    }
  }, 30000);
  return wss;
}

function sessionUserFromCookie(cookieHeader) {
  const sid = parseCookies(cookieHeader)['reforge_sid'];
  if (!sid) return null;
  return q1(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > ? AND u.disabled = 0`, sid, Date.now()) || null;
}

function setupConnection(ws, user) {
  const conn = { ws, user, alive: true, voice: null };
  clients.add(conn);
  if (!socketsByUser.has(user.id)) socketsByUser.set(user.id, new Set());
  socketsByUser.get(user.id).add(ws);
  ws.on('pong', () => { conn.alive = true; });
  ws.on('message', (raw) => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    try { handleOp(conn, msg); } catch (e) { console.error('[ws] op error', e); }
  });
  ws.on('close', () => {
    clients.delete(conn);
    socketsByUser.get(user.id)?.delete(ws);
    if (conn.voice) leaveVoice(conn, conn.voice.channelId);
    const remaining = socketsByUser.get(user.id);
    if (!remaining || remaining.size === 0) {
      socketsByUser.delete(user.id);
      broadcastPresence(user.id, 'offline');
    }
  });

  const me = q1('SELECT * FROM users WHERE id = ?', user.id);
  const servers = userServers(user.id);
  const friends = friendIds(user.id);
  const relevant = new Set([user.id, ...friends]);
  for (const s of servers) for (const m of q('SELECT user_id FROM members WHERE server_id = ?', s)) relevant.add(m.user_id);
  const presences = [...relevant].map((uid) => ({ user_id: uid, status: presenceOf(uid) }));
  send(ws, 'READY', { user: publicUser(me), servers, friends, presences, voice_rooms: serializeRooms() });
  broadcastPresence(user.id, presenceOf(user.id));
}

function handleOp(conn, msg) {
  const { user } = conn;
  switch (msg.op) {
    case 'PRESENCE': {
      const st = ['online', 'idle', 'dnd', 'invisible'].includes(msg.status) ? msg.status : 'online';
      run('UPDATE users SET status = ? WHERE id = ?', st, user.id);
      user.status = st;
      broadcastPresence(user.id, presenceOf(user.id));
      break;
    }
    case 'TYPING': {
      const ch = q1('SELECT * FROM channels WHERE id = ?', msg.channel_id);
      if (!ch || !canViewChannel(user.id, ch)) break;
      toUsers(channelViewers(ch).filter(u => u !== user.id), 'TYPING_START', {
        channel_id: ch.id, user_id: user.id, display_name: user.display_name || user.username, at: Date.now(),
      });
      break;
    }
    case 'READ': {
      if (!msg.channel_id) break;
      run(`INSERT INTO read_states (user_id, channel_id, last_read, mention_count, muted) VALUES (?,?,?,?,0)
         ON CONFLICT(user_id, channel_id) DO UPDATE SET last_read = excluded.last_read, mention_count = 0`,
        user.id, msg.channel_id, String(msg.message_id || ''));
      toUsers([user.id], 'READ_UPDATE', { channel_id: msg.channel_id, last_read: String(msg.message_id || '') });
      break;
    }
    case 'VOICE_JOIN': {
      let ch = q1('SELECT * FROM channels WHERE id = ?', msg.channel_id);
      if (!ch) {
        const dm = q1('SELECT * FROM dm_channels WHERE id = ?', msg.channel_id);
        if (dm && q1('SELECT 1 FROM dm_members WHERE channel_id = ? AND user_id = ?', dm.id, user.id)) {
          ch = { id: dm.id, server_id: null, type: 'voice' };
        }
      }
      if (!ch || !['voice', 'stage'].includes(ch.type) || !canViewChannel(user.id, ch)) break;
      if (conn.voice) leaveVoice(conn, conn.voice.channelId);
      conn.voice = {
        channelId: ch.id, self_mute: !!msg.self_mute, self_deaf: !!msg.self_deaf,
        self_video: !!msg.self_video, self_stream: !!msg.self_stream,
      };
      const room = voiceRooms.get(ch.id) || new Map();
      const peers = [...room.keys()].map(uid => ({ user_id: uid, state: room.get(uid) }));
      send(conn.ws, 'VOICE_ROOM', { channel_id: ch.id, room: peers });
      room.set(user.id, { ...conn.voice, user_id: user.id });
      voiceRooms.set(ch.id, room);
      toUsers([...room.keys()].filter(u => u !== user.id), 'VOICE_PEER_JOIN', { channel_id: ch.id, user_id: user.id, state: room.get(user.id) });
      broadcastVoiceStates(ch.id);
      break;
    }
    case 'VOICE_UPDATE': {
      if (!conn.voice) break;
      Object.assign(conn.voice, {
        self_mute: !!msg.self_mute, self_deaf: !!msg.self_deaf,
        self_video: !!msg.self_video, self_stream: !!msg.self_stream,
      });
      const room = voiceRooms.get(conn.voice.channelId);
      if (room) { room.set(user.id, { ...conn.voice, user_id: user.id }); broadcastVoiceStates(conn.voice.channelId); }
      break;
    }
    case 'VOICE_LEAVE': leaveVoice(conn, msg.channel_id || conn.voice?.channelId); break;
    case 'VOICE_SIGNAL': {
      if (!conn.voice || !msg.to_user) break;
      toUsers([msg.to_user], 'VOICE_SIGNAL', { from_user: user.id, data: msg.data, channel_id: conn.voice.channelId });
      break;
    }
    case 'PING': send(conn.ws, 'PONG', { at: Date.now() }); break;
  }
}

function leaveVoice(conn, channelId) {
  if (!channelId) return;
  const room = voiceRooms.get(channelId);
  if (room) {
    room.delete(conn.user.id);
    toUsers([...room.keys()], 'VOICE_PEER_LEAVE', { channel_id: channelId, user_id: conn.user.id });
    if (room.size === 0) voiceRooms.delete(channelId);
    broadcastVoiceStates(channelId);
  }
  conn.voice = null;
  send(conn.ws, 'VOICE_LEFT', { channel_id: channelId });
}

function broadcastVoiceStates(channelId) {
  const room = voiceRooms.get(channelId);
  if (!room) return;
  toUsers([...room.keys()], 'VOICE_STATES', { channel_id: channelId, states: [...room.values()] });
}

export function serializeRooms() {
  const out = {};
  for (const [chId, room] of voiceRooms) out[chId] = [...room.values()];
  return out;
}

export function presenceOf(userId) {
  const online = socketsByUser.has(userId);
  const u = q1('SELECT status FROM users WHERE id = ?', userId);
  const st = u?.status || 'online';
  if (st === 'invisible') return 'offline';
  return online ? st : 'offline';
}

export function broadcastPresence(userId, status) {
  const audience = new Set([userId, ...friendIds(userId)]);
  for (const s of userServers(userId)) {
    for (const m of q('SELECT user_id FROM members WHERE server_id = ?', s)) audience.add(m.user_id);
  }
  toUsers([...audience], 'PRESENCE_UPDATE', { user_id: userId, status });
}

export function userServers(userId) {
  return q('SELECT server_id FROM members WHERE user_id = ?', userId).map(r => r.server_id);
}

export function friendIds(userId) {
  return q(
    `SELECT CASE WHEN user_low = ? THEN user_high ELSE user_low END AS fid
     FROM friend_pairs WHERE user_low = ? OR user_high = ?`,
    userId, userId, userId).map(r => r.fid);
}

export function canViewChannel(userId, ch) {
  if (!ch) return false;
  if (ch.server_id) {
    const member = q1('SELECT 1 FROM members WHERE server_id = ? AND user_id = ?', ch.server_id, userId);
    if (!member) return false;
    return !!(channelPermissions(ch.server_id, ch.id, userId) & P.VIEW_CHANNELS);
  }
  return !!q1('SELECT 1 FROM dm_members WHERE channel_id = ? AND user_id = ?', ch.id, userId);
}

export function send(ws, event, data) {
  if (ws.readyState === 1) ws.send(JSON.stringify({ t: event, d: data }));
}
export function toUsers(userIds, event, data) {
  const set = new Set(userIds);
  for (const c of clients) if (set.has(c.user.id)) send(c.ws, event, data);
}
export function broadcast(event, data, exceptUserId = null) {
  for (const c of clients) { if (exceptUserId && c.user.id === exceptUserId) continue; send(c.ws, event, data); }
}
