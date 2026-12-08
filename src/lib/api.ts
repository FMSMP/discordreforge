export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, data: any) {
    super(data?.error || `Request failed (${status})`);
    this.status = status;
    this.data = data;
  }
}

// ---------- server base URL ----------
// The frontend normally talks to its own origin. When deployed as a static site
// (GitHub Pages, CDN, Iran-hosted static hosting) the API can live on another
// origin: the user sets it once and it is remembered in localStorage.
const SERVER_URL_KEY = 'reforge_server_url';

export function getServerUrl(): string {
  try { return (localStorage.getItem(SERVER_URL_KEY) || '').trim().replace(/\/+$/, ''); } catch { return ''; }
}

export function setServerUrl(url: string) {
  try {
    const clean = (url || '').trim().replace(/\/+$/, '').replace(/\/api$/, '');
    if (clean) localStorage.setItem(SERVER_URL_KEY, clean);
    else localStorage.removeItem(SERVER_URL_KEY);
  } catch { /* ignore */ }
}

export const serverBase = () => getServerUrl();

/** Make a server-relative path (e.g. /uploads/x.png) absolute against the configured API origin. */
export function absUrl(path: string | null | undefined): string {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/.test(path)) return path;
  return `${getServerUrl()}${path}`;
}

export async function api<T = any>(a: string, b?: string, c?: unknown): Promise<T> {
  // supports api(path) / api(path, method) / api(method, path, body)
  let path = a, method = 'GET', body = c;
  if (typeof b === 'string' && b.startsWith('/')) { method = a.toUpperCase(); path = b; }
  else if (typeof b === 'string') { method = b.toUpperCase(); path = a; }
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`${getServerUrl()}/api${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, { error: 'Cannot reach the server. Check your internet connection or the server address in settings.' });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

export async function apiForm<T = any>(method: string, path: string, form: FormData): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${getServerUrl()}/api${path}`, { method, credentials: 'include', body: form });
  } catch {
    throw new ApiError(0, { error: 'Cannot reach the server. Check your internet connection or the server address in settings.' });
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

// ---------- types ----------
export interface User {
  id: string;
  username: string;
  display_name: string;
  avatar: string | null;
  banner_color: string | null;
  bio?: string;
  pronouns?: string;
  status?: string;
  custom_status?: string;
  custom_status_emoji?: string;
  created_at?: number;
  email_verified?: boolean;
  email?: string;
  is_admin?: boolean;
  disabled?: boolean;
  theme?: string;
  locale?: string;
}
export interface SelfUser extends User {
  email: string;
  is_admin: boolean;
}
export interface Member {
  user_id: string;
  nickname: string;
  timeout_until?: number;
  joined_at?: number;
  username: string;
  display_name: string;
  avatar: string | null;
  banner_color: string | null;
  status?: string;
  custom_status?: string;
  custom_status_emoji?: string;
  role_ids?: string[];
}
export interface Role {
  id: string;
  server_id: string;
  name: string;
  color: string;
  position: number;
  permissions: number;
  hoist: number;
  mentionable: number;
  is_everyone: number;
}
export interface Channel {
  id: string;
  server_id: string;
  category_id: string | null;
  name: string;
  type: 'text' | 'voice' | 'announcement' | 'forum' | 'stage' | 'private';
  topic: string;
  position: number;
  slowmode: number;
  created_at: number;
}
export interface Category {
  id: string;
  server_id: string;
  name: string;
  position: number;
}
export interface Server {
  id: string;
  name: string;
  description: string;
  icon: string | null;
  banner: string | null;
  owner_id: string;
  is_public: boolean;
  created_at: number;
}
export interface Attachment {
  id: string;
  filename: string;
  path: string;
  size: number;
  mime: string;
  kind: 'image' | 'video' | 'file' | 'sticker';
}
export interface Reaction {
  emoji: string;
  count: number;
  me: number;
}
export interface Message {
  id: string;
  channel_id: string;
  thread_id?: string | null;
  kind: string;
  author: User;
  content: string;
  reply_to?: { id: string; author: User; content: string; attachments: boolean } | null;
  edited_at?: number | null;
  pinned?: boolean;
  created_at: number;
  attachments: Attachment[];
  reactions: Reaction[];
  thread?: { id: string; name: string; message_count: number; archived: boolean } | null;
  mention_everyone?: boolean;
  mention_ids?: string[];
  channel_name?: string;
}
export interface ServerData {
  server: Server;
  my_member: { nickname: string; roles: string[]; timeout_until: number };
  categories: Category[];
  channels: Channel[];
  roles: Role[];
  members: Member[];
  emojis: { id: string; server_id: string; name: string; path: string }[];
  stickers: { id: string; server_id: string; name: string; path: string }[];
  channel_acls: { channel_id: string; target_type: string; target_id: string; allow: number; deny: number }[];
  bans: { id: string; user_id: string; username: string; display_name: string; avatar: string; reason: string }[];
}
export interface DMChannel {
  id: string;
  type: 'dm' | 'group';
  name: string;
  display_name: string;
  icon: string | null;
  owner_id?: string;
  recipients: User[];
  last_message: { id: string; content: string; author_id: string; created_at: number } | null;
  last_read: string;
  unread: boolean;
  mention_count: number;
}
export interface FriendEntry {
  user: User;
  presence: string;
  state: 'accepted' | 'pending';
  incoming: boolean;
}
export interface ReadState {
  channel_id: string;
  last_read: string;
  mention_count: number;
  muted: number;
}

export const avatarUrl = (u: { avatar: string | null }) => (u?.avatar ? absUrl(`/uploads/${u.avatar}`) : null);
export const mediaUrl = (p: string) => absUrl(`/uploads/${p.replace(/^\/uploads\//, '')}`);

/** Rewrite absolute links returned by the API so they open on the current page origin
 *  (keeps the frontend self-contained when it runs on a different origin than the API). */
export function fixLink(url: string): string {
  try {
    const u = new URL(url, location.origin);
    u.protocol = location.protocol;
    u.host = location.host;
    return u.toString();
  } catch { return url; }
}

export const DEFAULT_PERMS = {
  ADMINISTRATOR: 1 << 0, MANAGE_SERVER: 1 << 1, MANAGE_ROLES: 1 << 2, MANAGE_CHANNELS: 1 << 3,
  KICK_MEMBERS: 1 << 4, BAN_MEMBERS: 1 << 5, MOD_TIMEOUT: 1 << 6, MANAGE_MESSAGES: 1 << 7,
  VIEW_CHANNELS: 1 << 8, SEND_MESSAGES: 1 << 9, EMBED_LINKS: 1 << 10, ATTACH_FILES: 1 << 11,
  ADD_REACTIONS: 1 << 12, MENTION_EVERYONE: 1 << 13, CREATE_INVITES: 1 << 14, CONNECT: 1 << 15,
  SPEAK: 1 << 16, STREAM: 1 << 17, MUTE_MEMBERS: 1 << 18, DEAFEN_MEMBERS: 1 << 19,
  MANAGE_NICKNAMES: 1 << 20, MANAGE_EMOJIS: 1 << 21, VIEW_AUDIT_LOG: 1 << 22, MANAGE_THREADS: 1 << 23,
  CREATE_THREADS: 1 << 24, SEND_IN_THREADS: 1 << 25,
};
export const EVERYONE_DEFAULT =
  DEFAULT_PERMS.VIEW_CHANNELS | DEFAULT_PERMS.SEND_MESSAGES | DEFAULT_PERMS.EMBED_LINKS |
  DEFAULT_PERMS.ATTACH_FILES | DEFAULT_PERMS.ADD_REACTIONS | DEFAULT_PERMS.CREATE_INVITES |
  DEFAULT_PERMS.CONNECT | DEFAULT_PERMS.SPEAK | DEFAULT_PERMS.STREAM | DEFAULT_PERMS.CREATE_THREADS |
  DEFAULT_PERMS.SEND_IN_THREADS;

/** Compute the current user's channel permissions client-side (mirrors server logic) for UI gating. */
export function channelPerms(sd: ServerData | undefined, channelId: string, userId: string): number {
  if (!sd) return 0;
  if (sd.server.owner_id === userId) return 0x3ffffff;
  const everyone = sd.roles.find(r => r.is_everyone);
  let perms = everyone ? everyone.permissions : EVERYONE_DEFAULT;
  const myRoles = sd.roles.filter(r => sd.my_member.roles.includes(r.id));
  for (const r of myRoles) perms |= r.permissions;
  if (perms & DEFAULT_PERMS.ADMINISTRATOR) return 0x3ffffff;
  const myRoleSet = new Set(myRoles.map(r => r.id));
  if (everyone) myRoleSet.add(everyone.id);
  const acls = (sd.channel_acls || []).filter(a => a.channel_id === channelId);
  const ch = sd.channels.find(c => c.id === channelId);
  if (ch?.type === 'private') perms &= ~DEFAULT_PERMS.VIEW_CHANNELS;
  for (const a of acls) if (a.target_type === 'role' && myRoleSet.has(a.target_id)) perms = (perms & ~a.deny) | a.allow;
  for (const a of acls) if (a.target_type === 'member' && a.target_id === userId) perms = (perms & ~a.deny) | a.allow;
  return perms;
}
