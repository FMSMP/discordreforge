import { q1, q } from './db.js';

export const P = {
  ADMINISTRATOR: 1 << 0,
  MANAGE_SERVER: 1 << 1,
  MANAGE_ROLES: 1 << 2,
  MANAGE_CHANNELS: 1 << 3,
  KICK_MEMBERS: 1 << 4,
  BAN_MEMBERS: 1 << 5,
  MOD_TIMEOUT: 1 << 6,
  MANAGE_MESSAGES: 1 << 7,
  VIEW_CHANNELS: 1 << 8,
  SEND_MESSAGES: 1 << 9,
  EMBED_LINKS: 1 << 10,
  ATTACH_FILES: 1 << 11,
  ADD_REACTIONS: 1 << 12,
  MENTION_EVERYONE: 1 << 13,
  CREATE_INVITES: 1 << 14,
  CONNECT: 1 << 15,
  SPEAK: 1 << 16,
  STREAM: 1 << 17,
  MUTE_MEMBERS: 1 << 18,
  DEAFEN_MEMBERS: 1 << 19,
  MANAGE_NICKNAMES: 1 << 20,
  MANAGE_EMOJIS: 1 << 21,
  VIEW_AUDIT_LOG: 1 << 22,
  MANAGE_THREADS: 1 << 23,
  CREATE_THREADS: 1 << 24,
  SEND_IN_THREADS: 1 << 25,
};

export const DEFAULT_EVERYONE =
  P.VIEW_CHANNELS | P.SEND_MESSAGES | P.EMBED_LINKS | P.ATTACH_FILES | P.ADD_REACTIONS |
  P.CREATE_INVITES | P.CONNECT | P.SPEAK | P.STREAM | P.CREATE_THREADS | P.SEND_IN_THREADS;

export const OWNER_ALL = Object.values(P).reduce((a, b) => a | b, 0);

export const PERM_NAMES = Object.fromEntries(Object.entries(P).map(([k, v]) => [v, k]));

export function isOwner(serverId, userId) {
  const s = q1('SELECT owner_id FROM servers WHERE id = ?', serverId);
  return s && s.owner_id === userId;
}

/** Server-level base permissions (no channel overwrites). */
export function basePermissions(serverId, userId) {
  if (isOwner(serverId, userId)) return OWNER_ALL;
  const everyone = q1('SELECT permissions FROM roles WHERE server_id = ? AND is_everyone = 1', serverId);
  let perms = everyone ? Number(everyone.permissions) : DEFAULT_EVERYONE;
  const roles = q(
    `SELECT r.permissions FROM role_members rm JOIN roles r ON r.id = rm.role_id
     WHERE r.server_id = ? AND rm.user_id = ?`, serverId, userId);
  for (const r of roles) perms |= Number(r.permissions);
  if (perms & P.ADMINISTRATOR) return OWNER_ALL;
  return perms;
}

export function memberRoleIds(serverId, userId) {
  return q(
    `SELECT rm.role_id FROM role_members rm JOIN roles r ON r.id = rm.role_id
     WHERE r.server_id = ? AND rm.user_id = ?`, serverId, userId).map(r => r.role_id);
}

/** Final permissions inside a channel, applying ACL overwrites. */
export function channelPermissions(serverId, channelId, userId) {
  const base = basePermissions(serverId, userId);
  if (base === OWNER_ALL) return OWNER_ALL;
  const ch = q1('SELECT type FROM channels WHERE id = ?', channelId);
  const isPrivate = ch?.type === 'private';
  const myRoles = new Set(memberRoleIds(serverId, userId));
  const everyoneRole = q1('SELECT id FROM roles WHERE server_id = ? AND is_everyone = 1', serverId);
  if (everyoneRole) myRoles.add(everyoneRole.id);
  const rows = q('SELECT target_type, target_id, allow, deny FROM channel_acl WHERE channel_id = ?', channelId);
  // Private channels: nobody gets VIEW_CHANNELS unless an ACL explicitly grants it.
  let perms = base;
  if (isPrivate) perms &= ~P.VIEW_CHANNELS;
  // role-level
  for (const r of rows) {
    if (r.target_type === 'role' && (myRoles.has(r.target_id))) perms = (perms & ~r.deny) | r.allow;
  }
  // member-level
  for (const r of rows) {
    if (r.target_type === 'member' && r.target_id === userId) perms = (perms & ~r.deny) | r.allow;
  }
  return perms;
}

/** Users allowed to view a channel (for private channel event routing). */
export function channelViewers(channel) {
  const srv = q1('SELECT owner_id FROM servers WHERE id = ?', channel.server_id);
  if (channel.type !== 'private') {
    return q('SELECT user_id FROM members WHERE server_id = ?', channel.server_id).map(r => r.user_id);
  }
  const memberIds = q('SELECT user_id FROM members WHERE server_id = ?', channel.server_id).map(r => r.user_id);
  const out = memberIds.filter(uid =>
    srv.owner_id === uid || (channelPermissions(channel.server_id, channel.id, uid) & P.VIEW_CHANNELS));
  return out;
}

export function highestRolePosition(serverId, userId) {
  const roles = q(
    `SELECT r.position FROM role_members rm JOIN roles r ON r.id = rm.role_id
     WHERE r.server_id = ? AND rm.user_id = ? ORDER BY r.position DESC LIMIT 1`, serverId, userId);
  return roles.length ? roles[0].position : -1;
}

/** Can actor moderate target (kick/ban/timeout/role edit)? */
export function canModerate(server, actorId, targetId) {
  if (actorId === targetId) return false;
  if (server.owner_id === actorId) return true;
  if (server.owner_id === targetId) return false;
  const a = basePermissions(server.id, actorId);
  if (!(a & (P.KICK_MEMBERS | P.BAN_MEMBERS | P.MOD_TIMEOUT | P.MANAGE_ROLES))) return false;
  return highestRolePosition(server.id, actorId) > highestRolePosition(server.id, targetId);
}
