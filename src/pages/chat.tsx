import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { api, apiForm, channelPerms, DEFAULT_PERMS, type Channel, type DMChannel, type Message, type ServerData, type SelfUser } from '../lib/api';
import { parseAppPath } from '../lib/nav';
import { useStore } from '../store';
import { gateway } from '../lib/gateway';
import { voice } from '../lib/voice';
import { Avatar, Button, Icon, Modal, Tooltip, useContextMenu, formatTime, isTouchDevice, toast } from '../components/ui';
import { renderContent } from '../lib/markdown';
import { EMOJI_GROUPS, QUICK_REACTIONS } from '../lib/emoji';
import { MemberListPanel } from './members';

// ---------------- shared helpers ----------------
export type ChatContext =
  | { kind: 'server'; channel: Channel; sd: ServerData; serverId: string; user: SelfUser }
  | { kind: 'dm'; channel: DMChannel; dm: DMChannel; serverId: string; user: SelfUser };

export function useChannelContext(): ChatContext | null {
  const location = useLocation();
  const { serverId, channelId, dmId } = parseAppPath(location.pathname);
  const sd = useStore((s) => s.serverData[serverId || '']);
  const dmChannels = useStore((s) => s.dmChannels);
  const user = useStore((s) => s.user)!;

  if (serverId && sd) {
    const channel = sd.channels.find((c) => c.id === (channelId || pickDefaultChannel(sd)));
    if (!channel) return null;
    return { kind: 'server', channel, sd, serverId, user };
  }
  const dm = dmChannels.find((d) => d.id === dmId);
  if (!dm) return null;
  return { kind: 'dm', channel: dm, dm, serverId: '', user };
}

function pickDefaultChannel(sd: { channels: Channel[] }): string | null {
  const sorted = [...sd.channels].sort((a, b) => a.position - b.position);
  const text = sorted.find((c) => c.type === 'text' || c.type === 'announcement' || c.type === 'forum');
  return text?.id || sorted[0]?.id || null;
}

export async function loadMessagesIntoStore(key: string, opts: { before?: string } = {}) {
  const st = useStore.getState();
  void st;
  const channelId = key;
  const query = opts.before ? `?before=${opts.before}&limit=50` : '?limit=50';
  try {
    const res = await api<{ messages: Message[] }>(`/channels/${channelId}/messages${query}`);
    useStore.setState((s) => ({
      messages: { ...s.messages, [channelId]: [...(opts.before ? s.messages[channelId] || [] : []), ...res.messages, ...(opts.before ? [] : s.messages[channelId] || [])].filter(uniqueById) },
      messagesLoaded: { ...s.messagesLoaded, [channelId]: true },
      messagesHasMore: { ...s.messagesHasMore, [channelId]: res.messages.length === 50 },
    }));
  } catch {
    useStore.setState((s) => ({ messagesLoaded: { ...s.messagesLoaded, [channelId]: true } }));
  }
}
function uniqueById(m: Message, i: number, arr: Message[]) {
  return arr.findIndex((x) => x.id === m.id) === i;
}

export async function loadThreadMessagesIntoStore(threadId: string) {
  try {
    const res = await api<{ messages: Message[] }>(`/channels/x/messages?thread_id=${threadId}&limit=50`);
    // fetch via thread endpoint instead (returns same shape)
    void res;
  } catch { /* ignore */ }
  const res = await api<{ messages: Message[] }>(`/threads/${threadId}/messages`);
  useStore.setState((s) => ({
    messages: { ...s.messages, [threadId]: res.messages },
    messagesLoaded: { ...s.messagesLoaded, [threadId]: true },
    messagesHasMore: { ...s.messagesHasMore, [threadId]: res.messages.length === 50 },
  }));
}

// ---------------- emoji picker ----------------
export function EmojiPicker({ onSelect, onClose, serverEmojis }: { onSelect: (emoji: string) => void; onClose: () => void; serverEmojis: { id: string; name: string; path: string }[] }) {
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [onClose]);
  const [group, setGroup] = useState(0);

  return (
    <div ref={ref} className="animate-sheet fixed inset-x-0 bottom-0 z-40 flex h-[46dvh] w-full flex-col rounded-t-[16px] border border-black/40 bg-modal-alt pb-[env(safe-area-inset-bottom,0px)] shadow-2xl sm:absolute sm:bottom-12 sm:right-2 sm:h-[320px] sm:w-[340px] sm:animate-pop sm:rounded-[8px] sm:pb-0">
      <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-white/20 sm:hidden" />
      <div className="border-b border-black/20 p-2.5">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search emoji"
          className="w-full rounded bg-tertiary px-2.5 py-2 min-h-[36px] text-[14px] text-txt outline-none placeholder:text-txt-faint"
        />
      </div>
      <div className="scroll-y min-h-0 flex-1 p-1.5">
        {!query && (
          <div className="px-1.5 pb-1 text-[12px] font-bold uppercase text-txt-muted">{EMOJI_GROUPS[group].name}</div>
        )}
        <div className="grid grid-cols-9 gap-0.5 sm:grid-cols-8">
          {(query
            ? [...serverEmojis.map((e) => ({ custom: e, emoji: null as string | null })), ...EMOJI_GROUPS[0].emojis.map((e) => ({ custom: null, emoji: e }))]
            : [...serverEmojis.map((e) => ({ custom: e, emoji: null as string | null })), ...EMOJI_GROUPS[group].emojis.map((e) => ({ custom: null, emoji: e }))]
          ).map((item, i) => (
            <button
              key={i}
              className="flex h-9 w-9 items-center justify-center rounded text-[22px] leading-none hover:bg-hover"
              title={item.custom ? `:${item.custom.name}:` : item.emoji}
              onClick={() => { onSelect(item.custom ? `:${item.custom.name}:${item.custom.id}` : item.emoji!); }}
            >
              {item.custom ? <img src={item.custom.path} className="h-6 w-6" alt={item.custom.name} /> : item.emoji}
            </button>
          ))}
        </div>
      </div>
      {!query && (
        <div className="flex justify-around border-t border-black/20 px-1 py-1.5">
          {EMOJI_GROUPS.map((g, i) => (
            <button
              key={g.name}
              className={`rounded px-1.5 py-0.5 text-[18px] leading-none ${i === group ? 'bg-hover' : 'opacity-50 hover:opacity-100'}`}
              title={g.name}
              onClick={() => setGroup(i)}
            >
              {g.icon}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------- attachment rendering ----------------
function AttachmentView({ att, onImageClick }: { att: Message['attachments'][number]; onImageClick: (url: string) => void }) {
  if (att.kind === 'image' || att.kind === 'sticker') {
    return (
      <img
        src={att.path}
        alt={att.filename}
        onClick={() => onImageClick(att.path)}
        loading="lazy"
        className="mt-1 max-h-[350px] max-w-full cursor-zoom-in rounded-[6px] object-contain sm:max-w-[420px]"
        style={att.kind === 'sticker' ? { maxHeight: 160 } : undefined}
      />
    );
  }
  if (att.kind === 'video') {
    return <video src={att.path} controls className="mt-1 max-h-[350px] max-w-full rounded-[6px] sm:max-w-[420px]" />;
  }
  return (
    <a href={att.path} target="_blank" rel="noreferrer" className="mt-1 flex w-[300px] max-w-full items-center gap-3 rounded-[6px] border border-black/30 bg-[#2b2d31] p-3 hover:border-black/10">
      <div className="flex h-9 w-9 items-center justify-center rounded bg-[#1e1f22] text-txt-faint"><Icon name="download" size={18} /></div>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] text-link">{att.filename}</span>
        <span className="block text-[11px] text-txt-faint">{Math.ceil(att.size / 1024)} KB</span>
      </span>
      <Icon name="download" size={18} className="text-txt-faint" />
    </a>
  );
}

// ---------------- message row ----------------
function authorColor(sd: any, userId: string): string | undefined {
  if (!sd) return undefined;
  const member = sd.members.find((m: any) => m.user_id === userId);
  if (!member?.role_ids?.length) return undefined;
  const colored = sd.roles
    .filter((r: any) => r.color && member.role_ids.includes(r.id))
    .sort((a: any, b: any) => b.position - a.position);
  return colored[0]?.color || undefined;
}

function MessageRow({ msg, prev, compact, onReply, onOpenThread, onImageClick, inThread, context }: {
  msg: Message;
  prev?: Message;
  compact?: boolean;
  onReply: (m: Message) => void;
  onOpenThread?: (m: Message) => void;
  onImageClick: (url: string) => void;
  inThread?: boolean;
  context: { kind: 'server' | 'dm'; channel: Channel | DMChannel; serverId?: string };
}) {
  const user = useStore((s) => s.user)!;
  const sd = useStore((s) => s.serverData[context.serverId || '']);
  const serverEmojis = sd?.emojis || [];
  const emojisByName = useMemo(() => Object.fromEntries(serverEmojis.map((e) => [`${e.name}:${e.id}`, e.path])), [serverEmojis]);
  const usersById = useMemo(() => Object.fromEntries((sd?.members || []).map((m) => [m.user_id, { display_name: m.display_name || m.username, username: m.username }])), [sd]);
  const ctx = useContextMenu();
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(msg.content);
  const [showEmoji, setShowEmoji] = useState(false);
  const [mentionMe, setMentionMe] = useState(false);
  const color = authorColor(sd, msg.author.id);

  useEffect(() => {
    const me = user.id;
    setMentionMe(!!msg.mention_everyone || !!msg.mention_ids?.includes(me));
  }, [msg, user.id]);

  const isAuthor = msg.author.id === user.id;
  const grouped = !inThread && prev && prev.author.id === msg.author.id &&
    new Date(prev.created_at).toDateString() === new Date(msg.created_at).toDateString() &&
    msg.created_at - prev.created_at < 7 * 60 * 1000 && !msg.reply_to && msg.kind === 'default' && prev.kind === 'default';

  const canManage = context.kind === 'dm' || !!(channelPerms(sd, (context.channel as Channel).id, user.id) & DEFAULT_PERMS.MANAGE_MESSAGES);
  const canReact = context.kind === 'dm' || !!(channelPerms(sd, (context.channel as Channel).id, user.id) & DEFAULT_PERMS.ADD_REACTIONS);

  const sendTyping = () => gateway.send('TYPING', { channel_id: (context.channel as Channel).id });

  const toggleReaction = async (emoji: string) => {
    const mine = msg.reactions.find((r) => r.emoji === emoji)?.me;
    if (mine) await api('DELETE', `/messages/${msg.id}/reactions/${encodeURIComponent(emoji)}`);
    else await api('PUT', `/messages/${msg.id}/reactions/${encodeURIComponent(emoji)}`);
  };

  const saveEdit = async () => {
    if (!editText.trim()) return;
    await api('PATCH', `/messages/${msg.id}`, { content: editText });
    setEditing(false);
  };

  const messageMenu = [
    { label: 'Add Reaction', icon: 'emoji', onClick: () => setShowEmoji(true) },
    { label: 'Reply', icon: 'reply', onClick: () => onReply(msg) },
    ...(onOpenThread && !inThread ? [{ label: msg.thread ? 'Open Thread' : 'Create Thread', icon: 'thread', onClick: () => onOpenThread(msg) }] : []),
    ...(canManage && !inThread ? [{ label: msg.pinned ? 'Unpin Message' : 'Pin Message', icon: 'pin', onClick: () => api('PUT', `/messages/${msg.id}/pin`, {}), disabled: false }] : []),
    { separator: true },
    { label: 'Copy Text', onClick: () => navigator.clipboard.writeText(msg.content) },
    { label: 'Copy Message ID', onClick: () => navigator.clipboard.writeText(msg.id) },
    ...(isAuthor ? [{ label: 'Edit Message', icon: 'edit', onClick: () => { setEditText(msg.content); setEditing(true); } }] : []),
    ...((isAuthor || canManage) ? [{ label: 'Delete Message', icon: 'trash', danger: true, onClick: async () => { if (confirm('Delete this message?')) await api('DELETE', `/messages/${msg.id}`); } }] : []),
    { separator: true },
    { label: 'Report Message', icon: 'flag', danger: true, onClick: async () => {
      const reason = prompt('Why are you reporting this message?');
      if (reason) await api('/reports', 'POST', { target_type: 'message', target_id: msg.id, reason });
    } },
  ];

  if (msg.kind !== 'default') {
    return (
      <div className="px-2 py-0.5 pl-[56px] text-[14px] text-txt-faint sm:pl-[76px]">
        <span className="font-semibold text-txt-muted">{msg.author.display_name}</span> {msg.content}
      </div>
    );
  }

  return (
    <div
      className={`message-row group relative hover:bg-[#2e3035] ${mentionMe ? 'bg-[#5865f2]/10 border-l-2 border-brand' : ''} ${grouped ? '' : 'mt-[17px]'}`}
      onContextMenu={(e) => ctx.open(e, messageMenu)}
      onMouseEnter={sendTyping === undefined ? undefined : undefined}
    >
      {msg.reply_to && (
        <div className="ml-[40px] mb-1 flex items-center gap-1 text-[13px] text-txt-muted sm:ml-[52px]">
          <svg width="16" height="16" viewBox="0 0 16 16" className="mr-[-4px] mt-1.5"><path d="M4.5 1L1 4.5 4.5 8v-2.2c3.6 0 6 1.2 7.4 3.9.2-3.5-2-6.8-7.4-7.3V1Z" fill="currentColor" /></svg>
          <Avatar user={msg.reply_to.author} size={16} />
          <span className="font-semibold text-txt-muted">{msg.reply_to.author.display_name}</span>
          <span className="truncate opacity-80">{msg.reply_to.content || (msg.reply_to.attachments ? 'Click to see attachment' : '')}</span>
        </div>
      )}
      <div className={`flex gap-2 px-2 sm:gap-4 sm:px-4 ${compact ? 'py-0.5' : grouped ? 'py-0' : 'py-0.5'}`}>
        <div className="w-8 shrink-0 pt-0.5 sm:w-10">
          {grouped ? (
            <span className="hidden select-none text-[11px] text-txt-faint group-hover:inline-block">{new Date(msg.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
          ) : (
            <Avatar user={msg.author} size={isTouchDevice ? 32 : 40} className="cursor-pointer" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          {!grouped && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="cursor-pointer text-[15px] font-semibold hover:underline" style={{ color: color || (context.kind === 'dm' ? '#f2f3f5' : undefined) }}>
                {msg.author.display_name}
              </span>
              {context.kind === 'dm' && msg.author.id !== user.id && null}
              <span className="text-[11px] text-txt-faint">{formatTime(msg.created_at)}</span>
              {msg.pinned && <Tooltip label="Pinned"><Icon name="pin" size={12} className="text-txt-faint" /></Tooltip>}
            </div>
          )}
          {editing ? (
            <div className="mt-1">
              <textarea
                autoFocus
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); }
                  if (e.key === 'Escape') setEditing(false);
                }}
                className="w-full resize-none rounded bg-tertiary px-3 py-2 text-[15px] text-txt outline-none"
                rows={2}
              />
              <div className="mt-1 text-[12px] text-txt-faint">escape to <b onClick={() => setEditing(false)} className="cursor-pointer text-link">cancel</b> • enter to <b onClick={saveEdit} className="cursor-pointer text-link">save</b></div>
            </div>
          ) : (
            <div className={`text-[15px] leading-[1.375rem] ${mentionMe ? 'text-txt-head' : 'text-txt'}`}>
              {renderContent(msg.content, { usersById, emojisByName, mentionMe: mentionMe })}
            </div>
          )}
          {msg.attachments.map((att) => <AttachmentView key={att.id} att={att} onImageClick={onImageClick} />)}
          {msg.thread && !inThread && (
            <button
              className="mt-1.5 flex items-center gap-2 rounded-[4px] bg-[#3d4048] px-3 py-2 text-left hover:bg-[#4a4d55]"
              onClick={() => onOpenThread?.(msg)}
            >
              <Icon name="thread" size={18} className="text-txt-muted" />
              <span className="text-[14px] font-semibold text-link">{msg.thread.name}</span>
              <span className="text-[13px] text-txt-muted">{msg.thread.message_count} messages</span>
              <span className="ml-2 text-[13px] text-link hover:underline">{msg.thread.archived ? 'Archived' : 'Open thread'}</span>
            </button>
          )}
          {msg.reactions.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {msg.reactions.map((r) => (
                <button
                  key={r.emoji}
                  onClick={() => toggleReaction(r.emoji)}
                  className={`flex h-[22px] items-center gap-1 rounded-[8px] border px-1.5 text-[14px] ${r.me ? 'border-brand bg-brand/20' : 'border-transparent bg-[#2b2d31] hover:border-[#4a4d55]'}`}
                  title={r.emoji}
                >
                  {r.emoji.startsWith(':') && serverEmojis.length ? (
                    (() => {
                      const m = r.emoji.match(/:([a-z0-9_]+):(\d+)/i);
                      const url = m && emojisByName[`${m[1]}:${m[2]}`];
                      return url ? <img src={url} className="h-4 w-4" alt={r.emoji} /> : r.emoji;
                    })()
                  ) : r.emoji}
                  <span className={`text-[13px] font-semibold ${r.me ? 'text-[#c9cdfb]' : 'text-txt-muted'}`}>{r.count}</span>
                </button>
              ))}
              {canReact && (
                <div className="relative">
                  <button
                    className="flex h-[22px] w-[30px] items-center justify-center rounded-[8px] bg-[#2b2d31] text-txt-faint opacity-0 hover:text-txt group-hover:opacity-100"
                    onClick={() => setShowEmoji((v) => !v)}
                    title="Add reaction"
                  >
                    <Icon name="emoji" size={16} />
                  </button>
                  {showEmoji && <EmojiPicker serverEmojis={serverEmojis} onClose={() => setShowEmoji(false)} onSelect={(e) => { toggleReaction(e); setShowEmoji(false); }} />}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {/* hover action toolbar */}
      <div className="message-hover-actions absolute -top-4 right-4 z-10 flex rounded-[8px] border border-black/20 bg-modal-alt shadow-md">
        {QUICK_REACTIONS.slice(0, 3).map((e) => (
          <Tooltip key={e} label={`React ${e}`}>
            <button className="p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={() => toggleReaction(e)}>
              <span className="text-[18px] leading-none">{e}</span>
            </button>
          </Tooltip>
        ))}
        <Tooltip label="Add Reaction"><button className="p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={() => setShowEmoji((v) => !v)}><Icon name="emoji" size={18} /></button></Tooltip>
        {showEmoji && <EmojiPicker serverEmojis={serverEmojis} onClose={() => setShowEmoji(false)} onSelect={(e) => { toggleReaction(e); setShowEmoji(false); }} />}
        <Tooltip label="Reply"><button className="p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={() => onReply(msg)}><Icon name="reply" size={18} /></button></Tooltip>
        {onOpenThread && !inThread && (
          <Tooltip label={msg.thread ? 'View Thread' : 'Create Thread'}>
            <button className="p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={() => onOpenThread(msg)}><Icon name="thread" size={18} /></button>
          </Tooltip>
        )}
        <Tooltip label="More">
          <button className="p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={(e) => ctx.open(e, messageMenu)}><Icon name="menu" size={18} /></button>
        </Tooltip>
      </div>
    </div>
  );
}

// date divider row
function DateDivider({ ts }: { ts: number }) {
  const d = new Date(ts);
  const today = new Date().toDateString() === d.toDateString();
  const label = today ? 'Today' : d.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
  return (
    <div className="mx-4 mt-4 flex items-center gap-2 first:mt-0">
      <div className="h-px flex-1 bg-white/10" />
      <span className="rounded bg-[#2b2d31] px-1 text-[11px] font-semibold text-txt-faint">{label}</span>
      <div className="h-px flex-1 bg-white/10" />
    </div>
  );
}

// ---------------- Top nav ----------------
export function TopNav({ context, onSearch, onPins, onToggleMembers }: {
  context: NonNullable<ReturnType<typeof useChannelContext>>;
  onSearch: () => void;
  onPins: () => void;
  onToggleMembers: () => void;
}) {
  const navigate = useNavigate();
  const user = useStore((s) => s.user)!;
  const voiceState = useStore((s) => s.voice);
  const presence = useStore((s) => s.presence);
  const mobileNavOpen = useStore((s) => s.mobileNavOpen);

  const MenuButton = (
    <Tooltip label="Open navigation" side="bottom">
      <button
        className="-ml-1 rounded p-1.5 text-txt-muted hover:bg-hover hover:text-txt md:hidden"
        onClick={() => useStore.setState({ mobileNavOpen: !mobileNavOpen })}
        aria-label="Open navigation"
      >
        <Icon name="menu" size={22} />
      </button>
    </Tooltip>
  );

  if (context.kind === 'dm') {
    const dm = context.dm;
    const other = dm.recipients.find((r) => r.id !== user.id) || dm.recipients[0];
    const inCall = voiceState.channelId === dm.id;
    return (
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-black/20 px-4 shadow-sm">
        {MenuButton}
        {dm.type === 'dm' ? (
          <>
            <Avatar user={other} size={26} showStatus status={presence[other?.id || '']} />
            <span className="truncate text-[16px] font-semibold text-txt-head">{dm.display_name}</span>
            {other?.custom_status && <span className="hidden min-w-0 truncate text-[13px] text-txt-muted lg:inline"> — {other.custom_status}</span>}
          </>
        ) : (
          <>
            <Icon name="people" size={22} className="text-txt-faint" />
            <span className="truncate text-[16px] font-semibold text-txt-head">{dm.display_name || 'Group'}</span>
            <span className="hidden text-[13px] text-txt-muted sm:inline">{dm.recipients.length} members</span>
          </>
        )}
        <div className="flex-1" />
        <Tooltip label={inCall ? 'Disconnect call' : 'Start voice call'} side="bottom">
          <button className={`rounded p-1.5 hover:bg-hover ${inCall ? 'text-green' : 'text-txt-muted hover:text-txt'}`} onClick={() => inCall ? voice.leave() : voice.join(dm.id)}>
            <Icon name={inCall ? 'phoneOff' : 'phone'} size={20} />
          </button>
        </Tooltip>
        <Tooltip label="Start video call" side="bottom">
          <button className="rounded p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={async () => { await voice.join(dm.id); await voice.toggleCamera(); }}>
            <Icon name="video" size={20} />
          </button>
        </Tooltip>
        <Tooltip label="Pinned messages" side="bottom">
          <button className="rounded p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={onPins}><Icon name="pin" size={20} /></button>
        </Tooltip>
        {dm.type === 'group' && (
          <Tooltip label="Show member list" side="bottom">
            <button className="rounded p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={onToggleMembers}><Icon name="members" size={20} /></button>
          </Tooltip>
        )}
        <Tooltip label="Search" side="bottom">
          <button className="rounded p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={onSearch}><Icon name="search" size={20} /></button>
        </Tooltip>
        <button className="ml-1 hidden items-center rounded bg-tertiary px-2 py-1 text-[14px] text-txt-muted md:flex" onClick={() => navigate('/channels/@me')}>
          <Icon name="x" size={16} />
        </button>
      </div>
    );
  }

  const ch = context.channel as Channel;
  const membersOpen = useStore((s) => s.memberListOpen);
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-black/20 px-4 shadow-sm">
      {MenuButton}
      <Icon name={ch.type === 'voice' ? 'volume' : ch.type === 'announcement' ? 'megaphone' : ch.type === 'forum' ? 'forum' : ch.type === 'private' ? 'lock' : 'hash'} size={24} className="shrink-0 text-txt-faint" />
      <span className="truncate text-[16px] font-semibold text-txt-head">{ch.name}</span>
      {ch.topic && (
        <>
          <div className="mx-2 hidden h-6 w-px bg-white/10 sm:block" />
          <span className="hidden min-w-0 truncate text-[14px] text-txt-muted lg:block">{ch.topic}</span>
        </>
      )}
      <div className="flex-1" />
      <Tooltip label="Pinned messages" side="bottom">
        <button className="rounded p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={onPins}><Icon name="pin" size={20} /></button>
      </Tooltip>
      <Tooltip label="Show member list" side="bottom">
        <button className={`rounded p-1.5 hover:bg-hover ${membersOpen ? 'text-txt' : 'text-txt-muted hover:text-txt'}`} onClick={onToggleMembers}><Icon name="members" size={20} /></button>
      </Tooltip>
      <button className="ml-1 hidden items-center gap-1.5 rounded bg-tertiary px-2 py-1 text-[14px] text-txt-muted hover:bg-active md:flex" onClick={onSearch}>
        <span className="w-[120px] text-left">Search</span>
        <Icon name="search" size={14} />
      </button>
    </div>
  );
}

// ---------------- Composer ----------------
function Composer({ context, replyTo, onCancelReply, threadId }: {
  context: NonNullable<ReturnType<typeof useChannelContext>>;
  replyTo: Message | null;
  onCancelReply: () => void;
  threadId?: string;
}) {
  const user = useStore((s) => s.user)!;
  const sd = useStore((s) => s.serverData[context.kind === 'server' ? context.serverId! : '']);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [mentionPopup, setMentionPopup] = useState<{ users: any[]; start: number } | null>(null);
  const [error, setError] = useState('');
  const [slowLeft, setSlowLeft] = useState(0);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);
  const channel = context.channel as Channel;

  const perms = context.kind === 'dm' ? DEFAULT_PERMS.SEND_MESSAGES | DEFAULT_PERMS.ATTACH_FILES : channelPerms(sd, channel.id, user.id);
  const canSend = !!(perms & DEFAULT_PERMS.SEND_MESSAGES);
  const canAttach = !!(perms & DEFAULT_PERMS.ATTACH_FILES);
  const slowmode = context.kind === 'server' ? channel.slowmode : 0;
  const isMod = !!(perms & DEFAULT_PERMS.MANAGE_MESSAGES);
  const timedOut = context.kind === 'server' && (sd?.my_member?.timeout_until || 0) > Date.now();
  const unverified = !user.email_verified;

  // slowmode countdown
  useEffect(() => {
    if (!slowmode || isMod) return;
    const t = setInterval(() => {
      // find my last message in store
      const list = useStore.getState().messages[channel.id] || [];
      const mine = [...list].reverse().find((m) => m.author.id === user.id);
      const wait = mine ? Math.ceil(slowmode - (Date.now() - mine.created_at) / 1000) : 0;
      setSlowLeft(Math.max(0, wait));
    }, 1000);
    return () => clearInterval(t);
  }, [slowmode, isMod, channel.id, user.id]);

  const onTextChange = (v: string) => {
    setText(v);
    // typing indicator
    const now = Date.now();
    if (now - lastTyping.current > 6000) {
      lastTyping.current = now;
      gateway.send('TYPING', { channel_id: threadId ? channel.id : channel.id });
    }
    // mention autocomplete
    const caret = taRef.current?.selectionStart ?? v.length;
    const m = v.slice(0, caret).match(/@([a-z0-9._]{0,20})$/i);
    if (m) {
      const q = m[1].toLowerCase();
      const members = context.kind === 'server'
        ? (sd?.members || []).filter((u) => u.display_name.toLowerCase().includes(q) || u.username.includes(q)).slice(0, 8)
        : (context.dm.recipients.filter((u) => u.id !== user.id && (u.display_name.toLowerCase().includes(q))).slice(0, 8));
      setMentionPopup(members.length ? { users: members, start: caret - m[0].length } : null);
    } else setMentionPopup(null);
  };

  const completeMention = (u: any) => {
    const caret = taRef.current?.selectionStart ?? text.length;
    const before = text.slice(0, mentionPopup!.start);
    const after = text.slice(caret);
    const next = `${before}<@${u.user_id || u.id}>${after}`;
    setText(next);
    setMentionPopup(null);
    taRef.current?.focus();
  };

  const insertAtCursor = (ins: string) => {
    const caret = taRef.current?.selectionStart ?? text.length;
    setText(text.slice(0, caret) + ins + text.slice(caret));
    taRef.current?.focus();
  };

  const submit = async () => {
    setError('');
    if (!canSend || timedOut || unverified) return;
    if (!text.trim() && files.length === 0) return;
    const payload: any = { content: text };
    if (replyTo) payload.reply_to_id = replyTo.id;
    try {
      let res;
      if (threadId) {
        if (files.length) {
          const fd = new FormData();
          files.forEach((f) => fd.append('files', f));
          fd.append('payload', JSON.stringify(payload));
          // thread messages go through the channel endpoint with thread_id
          payload.thread_id = threadId;
          fd.set('payload', JSON.stringify(payload));
          res = await apiForm('POST', `/channels/${channel.id}/messages`, fd);
        } else {
          payload.thread_id = threadId;
          res = await api('POST', `/channels/${channel.id}/messages`, { payload });
        }
      } else if (files.length) {
        const fd = new FormData();
        files.forEach((f) => fd.append('files', f));
        fd.append('payload', JSON.stringify(payload));
        res = await apiForm('POST', `/channels/${channel.id}/messages`, fd);
      } else {
        res = await api('POST', `/channels/${channel.id}/messages`, { payload });
      }
      setText('');
      setFiles([]);
      onCancelReply();
      setMentionPopup(null);
      // optimistic insert handled via MESSAGE_CREATE broadcast; but our own socket gets it too — dedupe by id in store
    } catch (e: any) {
      setError(e.message || 'Failed to send');
      if (e?.data?.retry_after) setSlowLeft(e.data.retry_after);
    }
  };

  const stickerList = sd?.stickers || [];
  const canSubmitNow = !!text.trim() || files.length > 0;

  if (!canSend) {
    return (
      <div className="px-4 pb-4 sm:pb-6">
        <div className="rounded-[8px] bg-[#2b2d31] px-4 py-3 text-[15px] text-txt-muted">
          {timedOut
            ? `You are timed out until ${new Date(sd!.my_member.timeout_until).toLocaleTimeString()}.`
            : context.kind === 'server' && channel.type === 'private'
              ? 'You do not have permission to send messages in this channel.'
              : 'You do not have permission to send messages in this channel.'}
        </div>
      </div>
    );
  }

  return (
    <div className="relative shrink-0 px-2 pb-3 sm:px-4 sm:pb-6">
      {/* reply banner */}
      {replyTo && (
        <div className="flex items-center justify-between rounded-t-[8px] bg-[#2b2d31] px-4 py-2 text-[14px] text-txt-muted">
          <span>
            Replying to <b className="text-txt-head">{replyTo.author.display_name}</b>
          </span>
          <button onClick={onCancelReply} className="text-txt-muted hover:text-txt"><Icon name="x" size={16} /></button>
        </div>
      )}
      {/* mention popup */}
      {mentionPopup && (
        <div className="absolute bottom-full left-4 z-30 mb-1 w-[320px] max-w-[calc(100vw-32px)] rounded-[8px] border border-black/40 bg-modal-alt py-2 shadow-2xl">
          <div className="px-3 pb-1 text-[12px] font-bold uppercase text-txt-muted">Members</div>
          {mentionPopup.users.map((u) => (
            <button key={u.user_id || u.id} className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-hover" onClick={() => completeMention(u)}>
              <Avatar user={u} size={24} />
              <span className="flex-1 truncate text-[15px] text-txt">{u.nickname || u.display_name || u.username}</span>
              <span className="truncate text-[13px] text-txt-faint">{u.username}</span>
            </button>
          ))}
        </div>
      )}
      {/* main composer box */}
      <div className={`relative flex items-end gap-2 rounded-[8px] bg-input px-2 sm:gap-3 sm:px-4 ${replyTo ? 'rounded-t-none' : ''}`} style={{ background: 'var(--bg-input)' }}>
        {canAttach && (
          <Tooltip label="Upload a file">
            <button className="flex h-[44px] items-center text-txt-muted hover:text-txt" onClick={() => fileRef.current?.click()} aria-label="Upload a file">
              <Icon name="plusCircle" size={22} />
            </button>
          </Tooltip>
        )}
        <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => { setFiles([...(e.target.files || [])]); e.target.value = ''; }} />
        <textarea
          ref={taRef}
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter newlines (mobile users tap the send button).
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (mentionPopup) completeMention(mentionPopup.users[0]);
              else submit();
            }
            if (e.key === 'Escape') { onCancelReply(); setMentionPopup(null); }
          }}
          rows={Math.min(6, Math.max(1, (text.match(/\n/g) || []).length + 1))}
          placeholder={unverified ? `Verify your email to message in ${context.kind === 'dm' ? 'this conversation' : '#'+channel.name}` : timedOut ? 'You are timed out.' : slowLeft > 0 ? `Slow mode: wait ${slowLeft}s` : `Message ${context.kind === 'dm' ? '@' + (context.dm.display_name) : '#' + channel.name}`}
          disabled={!!slowLeft && !isMod || timedOut || unverified}
          className="min-h-[44px] max-h-[160px] flex-1 resize-none bg-transparent py-[11px] text-[15px] text-txt outline-none placeholder:text-txt-faint disabled:cursor-not-allowed"
        />
        {stickerList.length > 0 && (
          <Tooltip label="Stickers">
            <button className="hidden h-[44px] items-center text-txt-muted hover:text-txt sm:flex" onClick={() => { setShowStickers((v) => !v); setShowEmoji(false); }}>
              <Icon name="sticker" size={22} />
            </button>
          </Tooltip>
        )}
        <Tooltip label="Emoji">
          <button className="flex h-[44px] items-center text-txt-muted hover:text-txt" onClick={() => { setShowEmoji((v) => !v); setShowStickers(false); }} aria-label="Emoji">
            <Icon name="emoji" size={22} />
          </button>
        </Tooltip>
        {/* send button — always visible on touch, appears when ready on desktop */}
        <Tooltip label="Send">
          <button
            aria-label="Send message"
            className={`mb-[5px] flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-all ${canSubmitNow && !unverified && !timedOut ? 'bg-brand text-white hover:bg-brand-hover active:scale-95' : 'bg-transparent text-txt-muted'}`}
            onClick={() => { if (mentionPopup) completeMention(mentionPopup.users[0]); else submit(); }}
          >
            <Icon name="send" size={19} />
          </button>
        </Tooltip>
        {showEmoji && (
          <EmojiPicker serverEmojis={sd?.emojis || []} onClose={() => setShowEmoji(false)} onSelect={(e) => { insertAtCursor(e + ' '); setShowEmoji(false); }} />
        )}
        {showStickers && (
          <div className="animate-sheet fixed inset-x-0 bottom-0 z-40 max-h-[46dvh] overflow-y-auto rounded-t-[16px] border border-black/40 bg-modal-alt p-2 pb-[env(safe-area-inset-bottom,0px)] shadow-2xl sm:absolute sm:bottom-12 sm:right-2 sm:h-[320px] sm:max-h-[320px] sm:w-[340px] sm:animate-pop sm:rounded-[8px] sm:pb-2">
            <div className="grid grid-cols-3 gap-2">
              {stickerList.map((s) => (
                <button key={s.id} className="rounded p-2 hover:bg-hover" title={s.name} onClick={async () => {
                  setShowStickers(false);
                  await api('POST', `/channels/${channel.id}/messages`, { payload: { content: '', sticker_ids: [s.id], ...(threadId ? { thread_id: threadId } : {}) } });
                }}>
                  <img src={s.path} className="h-full w-full object-contain" alt={s.name} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {/* file chips */}
      {files.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-2">
          {files.map((f, i) => (
            <div key={i} className="flex items-center gap-2 rounded bg-[#2b2d31] px-2.5 py-1.5 text-[13px] text-txt">
              <Icon name="file" size={14} className="text-txt-faint" />
              <span className="max-w-[160px] truncate">{f.name}</span>
              <button onClick={() => setFiles(files.filter((_, j) => j !== i))}><Icon name="x" size={12} /></button>
            </div>
          ))}
        </div>
      )}
      {error && <div className="pt-1 text-[13px] text-red">{error}</div>}
    </div>
  );
}

// ---------------- Thread panel ----------------
function ThreadPanel({ rootContext, parentMessage, onClose }: {
  rootContext: NonNullable<ReturnType<typeof useChannelContext>>;
  parentMessage: Message;
  onClose: () => void;
}) {
  const thread = parentMessage.thread;
  const [threadId, setThreadId] = useState<string | null>(thread?.id || null);
  const messages = useStore((s) => s.messages[threadId || '']) || null;
  const loaded = useStore((s) => s.messagesLoaded[threadId || '']);
  const sd = useStore((s) => s.serverData[rootContext.serverId || '']);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [creating, setCreating] = useState(!thread?.id);
  const [threadName, setThreadName] = useState('');

  useEffect(() => {
    if (!threadId) return;
    loadThreadMessagesIntoStore(threadId);
    const off = gateway.on('MESSAGE_CREATE', (d: any) => {
      if (d.message.thread_id === threadId) {
        useStore.setState((s) => {
          const list = s.messages[threadId] || [];
          if (list.some((m) => m.id === d.message.id)) return {};
          return { messages: { ...s.messages, [threadId]: [...list, d.message] } };
        });
      }
    });
    return () => { off(); };
  }, [threadId]);

  useEffect(() => {
    if (messages && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages?.length]);

  const createThread = async () => {
    if (!threadName.trim()) return;
    const res = await api<{ thread: { id: string } }>(`/messages/${parentMessage.id}/thread`, 'POST', { name: threadName });
    setThreadId(res.thread.id);
    setCreating(false);
  };

  return (
    <div className="fixed inset-0 z-40 flex w-full flex-col bg-chat sm:static sm:w-[420px] sm:shrink-0 sm:border-l sm:border-black/20">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-black/20 px-4 shadow-sm">
        <Icon name="thread" size={20} className="text-txt-faint" />
        <span className="flex-1 truncate text-[15px] font-semibold text-txt-head">{thread?.name || 'New Thread'}</span>
        <span className="text-[13px] text-txt-muted">{messages?.length || 0} messages</span>
        <button className="p-1 text-txt-muted hover:text-txt" onClick={onClose}><Icon name="x" size={18} /></button>
      </div>
      <div className="border-b border-black/10 bg-[#2b2d31]/60 px-4 py-2 text-[13px] text-txt-muted">
        <b className="text-txt">{parentMessage.author.display_name}</b> — {parentMessage.content.slice(0, 120) || 'Thread starter'}
      </div>
      {creating ? (
        <div className="flex flex-1 flex-col justify-center gap-4 p-6">
          <div className="text-center text-[15px] text-txt">Give your thread a name to continue the conversation.</div>
          <input
            autoFocus
            value={threadName}
            onChange={(e) => setThreadName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && createThread()}
            placeholder="Thread name"
            className="rounded bg-tertiary px-3 py-2.5 text-[15px] text-txt outline-none"
          />
          <Button onClick={createThread} disabled={!threadName.trim()}>Create Thread</Button>
        </div>
      ) : (
        <>
          <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto py-3">
            {(messages || []).map((m, i) => (
              <MessageRow key={m.id} msg={m} prev={i > 0 ? messages![i - 1] : undefined} onReply={setReplyTo} onImageClick={() => {}} inThread context={rootContext} />
            ))}
            {(messages || []).length === 0 && <div className="p-4 text-[14px] text-txt-faint">No messages yet.</div>}
          </div>
          <Composer context={rootContext} replyTo={replyTo} onCancelReply={() => setReplyTo(null)} threadId={threadId!} />
        </>
      )}
      {sd === null && null}
    </div>
  );
}

// ---------------- Search panel ----------------
function SearchPanel({ context, onClose }: { context: NonNullable<ReturnType<typeof useChannelContext>>; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Message[] | null>(null);
  const [busy, setBusy] = useState(false);
  const doSearch = async () => {
    if (!query.trim()) return;
    setBusy(true);
    try {
      if (context.kind === 'server') {
        const res = await api<{ results: Message[] }>(`/servers/${context.serverId}/search?q=${encodeURIComponent(query)}`);
        setResults(res.results);
      } else {
        const res = await api<{ results: Message[] }>(`/channels/${context.dm.id}/search?q=${encodeURIComponent(query)}`);
        setResults(res.results);
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-40 flex w-full flex-col bg-chat sm:static sm:w-[420px] sm:shrink-0 sm:border-l sm:border-black/20">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-black/20 px-4">
        <Icon name="search" size={18} className="text-txt-faint" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && doSearch()}
          placeholder="Search messages"
          className="flex-1 bg-transparent text-[15px] text-txt outline-none placeholder:text-txt-faint"
        />
        <button className="p-1 text-txt-muted hover:text-txt" onClick={onClose}><Icon name="x" size={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {busy && <div className="p-4 text-[14px] text-txt-muted">Searching…</div>}
        {results?.map((m) => (
          <div key={m.id} className="border-b border-black/10 px-4 py-3 hover:bg-hover/50">
            <div className="flex items-center gap-2">
              <Avatar user={m.author} size={22} />
              <span className="text-[14px] font-semibold text-txt">{m.author.display_name}</span>
              <span className="text-[11px] text-txt-faint">{formatTime(m.created_at)}</span>
            </div>
            <div className="mt-1 text-[14px] text-txt-muted">{m.content}</div>
            {m.channel_name && <div className="mt-1 text-[12px] text-txt-faint">in #{m.channel_name}</div>}
          </div>
        ))}
        {results && results.length === 0 && !busy && <div className="p-4 text-[14px] text-txt-muted">No results found.</div>}
        {!results && !busy && <div className="p-4 text-[14px] text-txt-faint">Type a query and press Enter to search messages.</div>}
      </div>
    </div>
  );
}

// ---------------- Pins panel ----------------
function PinsPanel({ context, onClose }: { context: NonNullable<ReturnType<typeof useChannelContext>>; onClose: () => void }) {
  const [pins, setPins] = useState<Message[] | null>(null);
  useEffect(() => {
    const cid = context.kind === 'server' ? (context.channel as Channel).id : context.dm.id;
    api<{ messages: Message[] }>(`/channels/${cid}/pins`).then((r) => setPins(r.messages));
  }, [context]);
  return (
    <div className="fixed inset-0 z-40 flex w-full flex-col bg-chat sm:static sm:w-[420px] sm:shrink-0 sm:border-l sm:border-black/20">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-black/20 px-4 shadow-sm">
        <span className="text-[15px] font-semibold text-txt-head">Pinned Messages</span>
        <button className="p-1 text-txt-muted hover:text-txt" onClick={onClose}><Icon name="x" size={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {pins?.map((m) => (
          <div key={m.id} className="border-b border-black/10 px-4 py-3">
            <div className="flex items-center gap-2">
              <Avatar user={m.author} size={26} />
              <span className="text-[14px] font-semibold text-txt">{m.author.display_name}</span>
              <span className="text-[11px] text-txt-faint">{formatTime(m.created_at)}</span>
            </div>
            <div className="mt-1 text-[14px] text-txt-muted">{m.content}</div>
            {m.attachments.map((a) => <img key={a.id} src={a.path} className="mt-1 max-h-[200px] rounded" alt={a.filename} />)}
          </div>
        ))}
        {pins && pins.length === 0 && (
          <div className="flex flex-col items-center gap-2 p-8 text-center text-[14px] text-txt-muted">
            <Icon name="pin" size={36} className="text-txt-faint" />
            Nothing pinned here… yet.
          </div>
        )}
        {!pins && <div className="p-4 text-[14px] text-txt-muted">Loading…</div>}
      </div>
    </div>
  );
}

// ---------------- Forum channel view ----------------
function ForumView({ context, onOpenThread }: { context: NonNullable<ReturnType<typeof useChannelContext>>; onOpenThread: (threadId: string) => void }) {
  const channel = context.channel as Channel;
  const user = useStore((s) => s.user)!;
  const sd = useStore((s) => s.serverData[context.serverId!]);
  const threadRevision = useStore((s) => s.threadRevisions[channel.id] || 0);
  const [threads, setThreads] = useState<any[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState('');
  const [content, setContent] = useState('');

  const canPost = !!(channelPerms(sd, channel.id, user.id) & DEFAULT_PERMS.CREATE_THREADS);

  const load = useCallback(() => {
    api<{ threads: any[] }>(`/channels/${channel.id}/threads`).then((r) => setThreads(r.threads));
  }, [channel.id]);

  useEffect(() => { load(); }, [load, threadRevision]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-black/20 px-4 shadow-sm">
        <Icon name="forum" size={22} className="text-txt-faint" />
        <span className="text-[16px] font-semibold text-txt-head">{channel.name}</span>
        <div className="mx-2 h-6 w-px bg-white/10" />
        <span className="truncate text-[14px] text-txt-muted">{channel.topic}</span>
        <div className="flex-1" />
        {canPost && <Button onClick={() => setShowNew(true)}>New Post</Button>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {threads.map((t) => (
            <button
              key={t.id}
              className="rounded-[6px] bg-[#2b2d31] p-4 text-left transition-transform hover:-translate-y-0.5 hover:bg-[#33363b]"
              onClick={() => onOpenThread(t.id)}
            >
              <div className="flex items-center gap-2">
                <Icon name="forum" size={16} className="text-txt-faint" />
                <span className="flex-1 truncate text-[15px] font-semibold text-txt-head">{t.name}</span>
              </div>
              <div className="mt-2 flex items-center gap-2 text-[13px] text-txt-muted">
                <Icon name="thread" size={14} /> {t.message_count} messages
              </div>
              <div className="mt-1 text-[12px] text-txt-faint">
                by {t.creator_display || t.creator_name} · {formatTime(t.last_activity)}
              </div>
            </button>
          ))}
        </div>
        {threads.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <Icon name="forum" size={48} className="text-txt-faint" />
            <div className="text-[17px] font-semibold text-txt-head">No posts yet</div>
            <div className="text-[15px] text-txt-muted">Be the first to start a discussion!</div>
            {canPost && <Button onClick={() => setShowNew(true)}>Create Post</Button>}
          </div>
        )}
      </div>
      <Modal open={showNew} onClose={() => setShowNew(false)} title="Create post" size="sm">
        <div className="p-4">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Post title"
            className="mb-3 w-full rounded bg-tertiary px-3 py-2.5 text-[15px] font-semibold text-txt outline-none placeholder:text-txt-faint"
            autoFocus
          />
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Say something about your post (optional)"
            rows={4}
            className="w-full resize-none rounded bg-tertiary px-3 py-2.5 text-[15px] text-txt outline-none placeholder:text-txt-faint"
          />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowNew(false)}>Cancel</Button>
            <Button disabled={!name.trim()} onClick={async () => {
              const res = await api<{ thread: { id: string } }>(`/channels/${channel.id}/threads`, 'POST', { name, content });
              setShowNew(false);
              load();
              onOpenThread(res.thread.id);
            }}>Post</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------- Voice call overlay (voice/stage channel body) ----------------
function VoiceStageView({ context }: { context: NonNullable<ReturnType<typeof useChannelContext>> }) {
  const channel = context.channel as Channel;
  const voiceState = useStore((s) => s.voice);
  const sd = useStore((s) => s.serverData[context.serverId!]);
  const remoteStreams = useStore((s) => s.remoteStreams);
  const voiceVideos = useStore((s) => s.voiceVideos);
  const localVideo = useStore((s) => s.localVideo);
  const speaking = useStore((s) => s.speaking);
  const voiceStatesByChannel = useStore((s) => s.voiceStatesByChannel);
  const states = voiceStatesByChannel[channel.id] || [];
  const user = useStore((s) => s.user)!;
  const connected = voiceState.channelId === channel.id;

  const members = states.map((v) => sd?.members.find((m) => m.user_id === v.user_id)).filter(Boolean) as any[];

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#18191c]">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-black/20 px-4">
        <Icon name="volume" size={22} className="text-txt-faint" />
        <span className="text-[16px] font-semibold text-txt-head">{channel.name}</span>
        <span className="text-[13px] text-txt-muted">{channel.type === 'stage' ? 'Stage channel' : 'Voice channel'}</span>
        <div className="flex-1" />
        {connected && (
          <Button variant="danger" size="sm" onClick={() => voice.leave()}>Disconnect</Button>
        )}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fit,minmax(160px,1fr))] content-start gap-2 overflow-y-auto p-3 sm:grid-cols-[repeat(auto-fit,minmax(220px,1fr))] sm:gap-3 sm:p-6">
        {connected && !voiceState.self_video && (
          <div className="flex aspect-video flex-col items-center justify-center gap-2 rounded-[8px] bg-[#232428]">
            <div className={speaking[user.id] ? 'speaking-ring' : ''}>
              <Avatar user={user} size={72} />
            </div>
            <span className="text-[15px] font-medium text-txt">{user.display_name}</span>
            {voiceState.self_mute && <span className="text-[12px] text-txt-faint">Muted</span>}
          </div>
        )}
        {connected && localVideo && (
          <div className="relative aspect-video overflow-hidden rounded-[8px] bg-[#232428]">
            <LocalVideoView stream={localVideo} />
            <span className="absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[12px] text-white">{user.display_name}</span>
          </div>
        )}
        {members.map((m) => {
          const stream = remoteStreams[m.user_id];
          const video = voiceVideos[m.user_id];
          return (
            <div key={m.user_id} className="relative flex aspect-video flex-col items-center justify-center gap-2 rounded-[8px] bg-[#232428]">
              {video ? (
                <RemoteVideoView stream={video} />
              ) : (
                <div className={speaking[m.user_id] ? 'speaking-ring' : ''}>
                  <Avatar user={m} size={72} />
                </div>
              )}
              <span className="text-[15px] font-medium text-txt">{m.nickname || m.display_name}</span>
              {stream?.getVideoTracks().length ? <span className="absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-green">video</span> : null}
            </div>
          );
        })}
        {!connected && (
          <div className="col-span-full flex flex-col items-center justify-center gap-3 py-16">
            <Icon name="volume" size={56} className="text-txt-faint" />
            <div className="text-[17px] font-semibold text-txt-head">{channel.name}</div>
            <div className="text-[15px] text-txt-muted">{members.length} people are here. Join to start talking.</div>
            <Button size="lg" onClick={() => voice.join(channel.id)}>Join Voice</Button>
          </div>
        )}
      </div>
      {connected && (
        <div className="safe-bottom flex items-center justify-center gap-2 border-t border-black/20 bg-[#1c1d21] py-3 sm:gap-3 sm:py-4">
          <Tooltip label={voiceState.self_mute ? 'Unmute' : 'Mute'}>
            <button className={`rounded-full p-3.5 ${voiceState.self_mute ? 'bg-red text-white' : 'bg-[#2b2d31] text-txt'}`} onClick={() => voice.updateState({ self_mute: !voiceState.self_mute })}>
              <Icon name={voiceState.self_mute ? 'micOff' : 'mic'} size={20} />
            </button>
          </Tooltip>
          <Tooltip label={voiceState.self_deaf ? 'Undeafen' : 'Deafen'}>
            <button className={`rounded-full p-3.5 ${voiceState.self_deaf ? 'bg-red text-white' : 'bg-[#2b2d31] text-txt'}`} onClick={() => voice.updateState({ self_deaf: !voiceState.self_deaf, ...( !voiceState.self_deaf ? { self_mute: true } : {}) })}>
              <Icon name={voiceState.self_deaf ? 'headphonesOff' : 'headphones'} size={20} />
            </button>
          </Tooltip>
          <Tooltip label={voiceState.self_video ? 'Turn off camera' : 'Turn on camera'}>
            <button className={`rounded-full p-3.5 ${voiceState.self_video ? 'bg-brand text-white' : 'bg-[#2b2d31] text-txt'}`} onClick={() => voice.toggleCamera()}>
              <Icon name={voiceState.self_video ? 'video' : 'videoOff'} size={20} />
            </button>
          </Tooltip>
          <Tooltip label={voiceState.self_stream ? 'Stop sharing' : 'Share screen'}>
            <button className={`rounded-full p-3.5 ${voiceState.self_stream ? 'bg-brand text-white' : 'bg-[#2b2d31] text-txt'}`} onClick={() => voice.toggleScreen()}>
              <Icon name="screen" size={20} />
            </button>
          </Tooltip>
        </div>
      )}
    </div>
  );
}

function RemoteVideoView({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline className="h-full w-full object-cover" />;
}
function LocalVideoView({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted className="h-full w-full scale-x-[-1] object-cover" />;
}

// ---------------- Group video call view (DM) ----------------
function DMCallView({ dm }: { dm: DMChannel }) {
  const remoteStreams = useStore((s) => s.remoteStreams);
  const voiceVideos = useStore((s) => s.voiceVideos);
  const localVideo = useStore((s) => s.localVideo);
  const voiceState = useStore((s) => s.voice);
  const speaking = useStore((s) => s.speaking);
  const user = useStore((s) => s.user)!;
  const inCall = voiceState.channelId === dm.id;

  if (!inCall) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-[#18191c]">
        <Icon name="video" size={48} className="text-txt-faint" />
        <div className="text-[17px] font-semibold text-txt-head">Start a call with {dm.display_name}</div>
        <div className="flex gap-3">
          <Button size="lg" onClick={() => voice.join(dm.id)}>
            <span className="flex items-center gap-2"><Icon name="phoneOff" size={18} className="rotate-[135deg]" /> Voice</span>
          </Button>
          <Button size="lg" onClick={async () => { await voice.join(dm.id); await voice.toggleCamera(); }}>
            <span className="flex items-center gap-2"><Icon name="video" size={18} /> Video</span>
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col bg-[#18191c]">
      <div className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fit,minmax(240px,1fr))] content-center gap-3 p-6">
        <div className="relative flex aspect-video flex-col items-center justify-center gap-2 rounded-[8px] bg-[#232428]">
          {localVideo ? <LocalVideoView stream={localVideo} /> : (
            <>
              <div className={speaking[user.id] ? 'speaking-ring' : ''}><Avatar user={user} size={72} /></div>
              <span className="text-[15px] text-txt">{user.display_name}</span>
            </>
          )}
        </div>
        {dm.recipients.filter((r) => r.id !== user.id).map((m) => {
          const video = voiceVideos[m.id];
          const stream = remoteStreams[m.id];
          return (
            <div key={m.id} className="relative flex aspect-video flex-col items-center justify-center gap-2 rounded-[8px] bg-[#232428]">
              {video ? <RemoteVideoView stream={video} /> : (
                <>
                  <div className={speaking[m.id] ? 'speaking-ring' : ''}><Avatar user={m} size={72} /></div>
                  <span className="text-[15px] text-txt">{m.display_name}</span>
                </>
              )}
              {stream ? null : <span className="text-[12px] text-txt-faint">connecting…</span>}
            </div>
          );
        })}
      </div>
      <div className="safe-bottom flex items-center justify-center gap-2 border-t border-black/20 bg-[#1c1d21] py-3 sm:gap-3 sm:py-4">
        <button className={`rounded-full p-3.5 ${voiceState.self_mute ? 'bg-red text-white' : 'bg-[#2b2d31] text-txt'}`} onClick={() => voice.updateState({ self_mute: !voiceState.self_mute })}><Icon name={voiceState.self_mute ? 'micOff' : 'mic'} size={20} /></button>
        <button className={`rounded-full p-3.5 ${voiceState.self_video ? 'bg-brand text-white' : 'bg-[#2b2d31] text-txt'}`} onClick={() => voice.toggleCamera()}><Icon name={voiceState.self_video ? 'video' : 'videoOff'} size={20} /></button>
        <button className={`rounded-full p-3.5 ${voiceState.self_stream ? 'bg-brand text-white' : 'bg-[#2b2d31] text-txt'}`} onClick={() => voice.toggleScreen()}><Icon name="screen" size={20} /></button>
        <button className="rounded-full bg-red p-3.5 text-white" onClick={() => voice.leave()} aria-label="Hang up"><Icon name="phoneOff" size={20} /></button>
      </div>
    </div>
  );
}


// ---------------- Message list ----------------
function MessageList({ context, onReply, onOpenThread }: {
  context: NonNullable<ReturnType<typeof useChannelContext>>;
  onReply: (m: Message) => void;
  onOpenThread?: (m: Message) => void;
}) {
  const channel = context.kind === 'server' ? (context.channel as Channel) : context.dm;
  const messages = useStore((s) => s.messages[channel.id]);
  const loaded = useStore((s) => s.messagesLoaded[channel.id]);
  const hasMore = useStore((s) => s.messagesHasMore[channel.id]);
  const typing = useStore((s) => s.typing[channel.id]);
  const user = useStore((s) => s.user)!;
  const listRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const prevHeight = useRef(0);
  const [showJump, setShowJump] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const sd = useStore((s) => s.serverData[context.serverId || '']);

  useEffect(() => {
    if (!loaded) loadMessagesIntoStore(channel.id);
  }, [channel.id, loaded]);

  // mark read on open
  useEffect(() => {
    const list = useStore.getState().messages[channel.id];
    const lastId = list?.length ? list[list.length - 1].id : '';
    gateway.send('READ', { channel_id: channel.id, message_id: lastId });
    useStore.setState((s) => ({
      readStates: { ...s.readStates, [channel.id]: { ...(s.readStates[channel.id] || {} as any), channel_id: channel.id, mention_count: 0 } },
    }));
  }, [channel.id]);

  const scrollToBottom = (smooth = false) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  };

  // follow new messages while pinned to bottom
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (channel.id !== (listRef.current as any)._channelId) {
      (listRef.current as any)._channelId = channel.id;
      atBottom.current = true;
    }
    const grew = el.scrollHeight - prevHeight.current;
    prevHeight.current = el.scrollHeight;
    if (atBottom.current && grew >= 0) {
      // keep the view pinned when the user is already at the bottom
      requestAnimationFrame(() => scrollToBottom(false));
    }
  }, [messages?.length, channel.id]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 150;
    atBottom.current = bottom;
    setShowJump(!bottom && (el.scrollHeight - el.scrollTop - el.clientHeight) > 400);
    // infinite scroll up: load older when reaching near the top (viewport stays anchored)
    if (el.scrollTop < 300 && hasMore && messages?.length && !(el as any)._loadingOlder) {
      (el as any)._loadingOlder = true;
      const beforeHeight = el.scrollHeight;
      const beforeTop = el.scrollTop;
      loadMessagesIntoStore(channel.id, { before: messages[0].id }).finally(() => {
        requestAnimationFrame(() => {
          const grew = listRef.current ? listRef.current.scrollHeight - beforeHeight : 0;
          if (listRef.current) listRef.current.scrollTop = beforeTop + grew;
          (el as any)._loadingOlder = false;
        });
      });
    }
  };

  const loadOlder = async () => {
    const first = messages?.[0];
    if (first) await loadMessagesIntoStore(channel.id, { before: first.id });
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight - (listRef.current.clientHeight + 40);
  };

  if (loaded && messages && messages.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="scroll-y flex-1">
          <WelcomeBlock context={context} />
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={listRef} onScroll={onScroll} className="scroll-y min-h-0 flex-1 overflow-x-hidden py-4">
        {hasMore && (
          <div className="flex justify-center pb-2">
            <Button variant="secondary" size="sm" onClick={loadOlder}>Load older messages</Button>
          </div>
        )}
        {(messages || []).map((m, i) => {
          const prev = i > 0 ? messages![i - 1] : undefined;
          const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
          return (
            <React.Fragment key={m.id}>
              {newDay && <DateDivider ts={m.created_at} />}
              <MessageRow
                msg={m}
                prev={newDay ? undefined : prev}
                onReply={onReply}
                onOpenThread={onOpenThread}
                onImageClick={setLightbox}
                context={context}
              />
            </React.Fragment>
          );
        })}
        {typing && Object.keys(typing).length > 0 && (
          <div className="flex items-center gap-2 px-4 pt-2 text-[14px] text-txt-muted">
            <span className="flex gap-0.5">
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-txt-muted" />
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-txt-muted" />
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-txt-muted" />
            </span>
            <span>
              <b>{Object.values(typing)[0]?.name}</b> {Object.keys(typing).length > 1 ? `and ${Object.keys(typing).length - 1} other${Object.keys(typing).length > 2 ? 's' : ''} are` : 'is'} typing…
            </span>
          </div>
        )}
        <div className="h-4" />
      </div>
      {showJump && (
        <button
          className="animate-pop absolute bottom-3 right-4 z-20 flex items-center gap-1.5 rounded-full border border-black/30 bg-[#111214] px-3 py-2 text-[13px] font-semibold text-txt shadow-xl hover:bg-[#1a1b1e]"
          onClick={() => { atBottom.current = true; setShowJump(false); scrollToBottom(true); }}
        >
          <Icon name="arrowDown" size={14} />
          Jump to present
        </button>
      )}
      {lightbox && <Lightbox url={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}

function ComposerSlot({ context, onReply, replyTo, onCancelReply, threadId }: any) {
  return <Composer context={context} replyTo={replyTo} onCancelReply={onCancelReply} threadId={threadId} />;
}

function WelcomeBlock({ context }: { context: NonNullable<ReturnType<typeof useChannelContext>> }) {
  if (context.kind === 'dm') {
    const dm = context.dm;
    const other = dm.recipients.find((r) => r.id !== context.user.id) || dm.recipients[0];
    return (
      <div className="px-4 pb-4 pt-10">
        {dm.type === 'dm' ? (
          <>
            <Avatar user={other} size={80} />
            <h2 className="mt-3 text-[32px] font-bold text-txt-head">{other?.display_name}</h2>
            <p className="mt-1 text-[16px] text-txt-muted">
              This is the beginning of your direct message history with <b>@{other?.username}</b>.
            </p>
          </>
        ) : (
          <>
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-hover text-txt-muted"><Icon name="people" size={40} /></div>
            <h2 className="mt-3 text-[32px] font-bold text-txt-head">{dm.display_name || 'Group'}</h2>
            <p className="mt-1 text-[16px] text-txt-muted">Welcome to the beginning of the {dm.display_name} group.</p>
          </>
        )}
      </div>
    );
  }
  const ch = context.channel as Channel;
  return (
    <div className="px-4 pb-4 pt-10">
      <Icon name={ch.type === 'announcement' ? 'megaphone' : ch.type === 'private' ? 'lock' : 'hash'} size={72} className="text-txt-faint" />
      <h2 className="mt-3 text-[32px] font-bold text-txt-head">Welcome to #{ch.name}!</h2>
      <p className="mt-1 text-[16px] text-txt-muted">{ch.topic ? ch.topic : `This is the start of the #${ch.name} channel.`}</p>
      <div className="mt-4 flex items-center gap-2 text-[14px] text-txt-muted">
        <Icon name="edit" size={16} />
        <button className="text-link hover:underline" onClick={() => { (document.querySelector('textarea') as HTMLTextAreaElement)?.focus(); }}>
          Edit Channel Profile
        </button>
      </div>
    </div>
  );
}

function Lightbox({ url, onClose }: { url: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 animate-fade" onClick={onClose}>
      <img src={url} className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} alt="Attachment" />
      <div className="absolute right-4 top-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
        <a href={url} target="_blank" rel="noreferrer" download className="rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20" aria-label="Download">
          <Icon name="download" size={20} />
        </a>
        <button className="rounded-full bg-white/10 p-2.5 text-white hover:bg-white/20" onClick={onClose} aria-label="Close">
          <Icon name="x" size={20} />
        </button>
      </div>
    </div>
  );
}

// ---------------- ChatView ----------------
export default function ChatView() {
  const context = useChannelContext();
  const navigate = useNavigate();
  const user = useStore((s) => s.user)!;
  const memberListOpen = useStore((s) => s.memberListOpen);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [threadParent, setThreadParent] = useState<Message | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [forumThreadId, setForumThreadId] = useState<string | null>(null);

  const setRoute = useStore((s) => s.setRoute);
  useEffect(() => {
    if (context) {
      const cid = context.kind === 'server' ? (context.channel as Channel).id : context.dm.id;
      setRoute(cid);
    }
  }, [context?.kind, context?.kind === 'server' ? (context.channel as Channel)?.id : context?.dm?.id]);

  if (!context) {
    // No channel selected: show home splash
    return <HomeSplash />;
  }

  const channel = context.kind === 'server' ? (context.channel as Channel) : context.dm;

  // Forum channel: card grid or open thread
  if (context.kind === 'server' && channel.type === 'forum' && !forumThreadId) {
    return (
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <ForumView context={context} onOpenThread={(tid) => setForumThreadId(tid)} />
        </div>
        {memberListOpen && <MemberListPanel context={context} />}
      </div>
    );
  }

  // Voice / stage channel body
  if (context.kind === 'server' && (channel.type === 'voice' || channel.type === 'stage')) {
    return (
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <VoiceStageView context={context} />
        </div>
        {memberListOpen && <MemberListPanel context={context} />}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        {context.kind === 'server' && channel.type === 'forum' && forumThreadId ? (
          <ForumThreadView context={context} threadId={forumThreadId} onBack={() => setForumThreadId(null)} />
        ) : (
          <>
            <TopNav context={context} onSearch={() => { setSearchOpen((v) => !v); setPinsOpen(false); }} onPins={() => { setPinsOpen((v) => !v); setSearchOpen(false); }} onToggleMembers={() => useStore.setState({ memberListOpen: !memberListOpen })} />
            {context.kind === 'dm' ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <DMCallView dm={context.dm} />
                <div className="flex min-h-0 flex-1 flex-col border-t border-black/30">
                  <MessageList context={context} onReply={setReplyTo} />
                  <Composer context={context} replyTo={replyTo} onCancelReply={() => setReplyTo(null)} />
                </div>
              </div>
            ) : (
              <MessageList context={context} onReply={setReplyTo} onOpenThread={(m) => setThreadParent(m)} />
            )}
            {context.kind === 'server' && <Composer context={context} replyTo={replyTo} onCancelReply={() => setReplyTo(null)} />}
          </>
        )}
      </div>
      {threadParent && context.kind === 'server' && (
        <ThreadPanel rootContext={context} parentMessage={threadParent} onClose={() => setThreadParent(null)} />
      )}
      {searchOpen && <SearchPanel context={context} onClose={() => setSearchOpen(false)} />}
      {pinsOpen && <PinsPanel context={context} onClose={() => setPinsOpen(false)} />}
      {context.kind === 'server' && memberListOpen && <MemberListPanel context={context} />}
      {context.kind === 'dm' && context.dm.type === 'group' && memberListOpen && <MemberListPanel context={context} />}
    </div>
  );
}

function ForumThreadView({ context, threadId, onBack }: { context: NonNullable<ReturnType<typeof useChannelContext>>; threadId: string; onBack: () => void }) {
  const messages = useStore((s) => s.messages[threadId]);
  const loaded = useStore((s) => s.messagesLoaded[threadId]);
  const user = useStore((s) => s.user)!;
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [threadMeta, setThreadMeta] = useState<any>(null);

  useEffect(() => {
    if (!loaded) loadThreadMessagesIntoStore(threadId).then(() => {
      const list = useStore.getState().messages[threadId];
      if (listRef.current && list?.length) listRef.current.scrollTop = listRef.current.scrollHeight;
    });
    api<{ threads: any[] }>(`/channels/${(context.channel as Channel).id}/threads`).then((r) => {
      setThreadMeta(r.threads.find((t) => t.id === threadId));
    });
    const off = gateway.on('MESSAGE_CREATE', (d: any) => {
      if (d.message.thread_id === threadId) {
        useStore.setState((s) => {
          const list = s.messages[threadId] || [];
          if (list.some((m) => m.id === d.message.id)) return {};
          return { messages: { ...s.messages, [threadId]: [...list, d.message] } };
        });
        setTimeout(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, 50);
      }
    });
    return () => { off(); };
  }, [threadId, loaded]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-black/20 px-4 shadow-sm">
        <button className="p-1 text-txt-muted hover:text-txt" onClick={onBack}><Icon name="chevronLeft" size={20} /></button>
        <Icon name="forum" size={20} className="text-txt-faint" />
        <span className="text-[16px] font-semibold text-txt-head">{threadMeta?.name || 'Thread'}</span>
        <span className="text-[13px] text-txt-muted">{messages?.length || 0} messages</span>
        {threadMeta && user.id === threadMeta.created_by && (
          <Tooltip label="Archive thread">
            <button className="p-1 text-txt-muted hover:text-txt" onClick={async () => { await api('PATCH', `/threads/${threadId}`, { archived: true }); onBack(); }}>
              <Icon name="warn" size={16} />
            </button>
          </Tooltip>
        )}
      </div>
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto py-4">
        {(messages || []).map((m, i) => (
          <MessageRow key={m.id} msg={m} prev={i > 0 ? messages![i - 1] : undefined} onReply={setReplyTo} onImageClick={() => {}} inThread context={context} />
        ))}
        {loaded && (messages || []).length === 0 && <div className="p-4 text-[15px] text-txt-muted">No messages in this thread yet.</div>}
      </div>
      <Composer context={context} replyTo={replyTo} onCancelReply={() => setReplyTo(null)} threadId={threadId} />
    </div>
  );
}

function HomeSplash() {
  const user = useStore((s) => s.user)!;
  const friends = useStore((s) => s.friends);
  const dmChannels = useStore((s) => s.dmChannels);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-chat">
      <div className="flex h-12 items-center border-b border-black/20 px-4 shadow-sm">
        <span className="text-[16px] font-semibold text-txt-head">Friends</span>
      </div>
      <div className="flex flex-1 items-center justify-center">
        <div className="max-w-[440px] p-8 text-center">
          <ReforgeLogoCenter />
          <h2 className="mt-4 text-[32px] font-bold text-txt-head">Welcome, {user.display_name}!</h2>
          <p className="mt-2 text-[16px] text-txt-muted">
            You're all set. Add friends, join a server, or start a conversation. Your messages and servers live on the left.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <span className="rounded bg-panel px-3 py-1.5 text-[14px] text-txt-muted">{friends.filter((f) => f.state === 'accepted').length} friends</span>
            <span className="rounded bg-panel px-3 py-1.5 text-[14px] text-txt-muted">{dmChannels.length} conversations</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ReforgeLogoCenter() {
  return (
    <div className="flex justify-center">
      <svg width="96" height="96" viewBox="0 0 64 64">
        <rect width="64" height="64" rx="16" fill="#5865F2" />
        <path d="M20 44 L20 20 Q20 16 24 16 L38 16 Q46 16 46 25 Q46 33 38 34 L46 44 L39 44 L31.5 34.5 L26 34.5 L26 44 Z M26 22 L26 28.5 L37 28.5 Q40 28.5 40 25.25 Q40 22 37 22 Z" fill="#ffffff" />
        <circle cx="47" cy="18" r="3" fill="#f0b232" />
      </svg>
    </div>
  );
}
