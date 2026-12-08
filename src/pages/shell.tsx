import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useStore } from '../store';
import { api, type Channel, type DMChannel, type User, type Server } from '../lib/api';
import { voice } from '../lib/voice';
import { gateway } from '../lib/gateway';
import { parseAppPath } from '../lib/nav';
import { Avatar, Button, Icon, PresenceDot, ReforgeLogo, ServerIcon, Tooltip, useContextMenu, Modal, TextField, TextArea, Select, useIsMobile, toast, Spinner } from '../components/ui';
import { QuickSwitcher } from './quickswitcher';
import { CreateServerModal, JoinServerModal, InviteModal, CreateChannelModal } from './modals';
import { ServerSettingsModal } from './serversettings';
import { UserSettingsModal } from './settings';
import { AdminPage } from './admin';
import ChatView from './chat';
import { FriendsPage } from './friends';
import { DiscoveryPage } from './discovery';
import { VerifyEmailModal } from './auth';

// ---------------- Server rail (far left) ----------------
function RailButton({ active, badge, children, onClick, label, onContextMenu }: { active?: boolean; badge?: number; children: React.ReactNode; onClick?: () => void; label: string; onContextMenu?: (e: React.MouseEvent) => void }) {
  return (
    <Tooltip label={label} side="right" className="w-full">
      <button
        onClick={onClick}
        onContextMenu={onContextMenu}
        className={`relative flex h-12 w-12 items-center justify-center overflow-hidden squircle no-select ${active ? 'active' : ''}`}
        style={{ background: active ? 'var(--brand)' : 'var(--bg-sidebar)' }}
      >
        {children}
        {badge ? (
          <span className="absolute -bottom-0.5 -right-0.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-[3px] px-1 text-[12px] font-bold text-white" style={{ background: 'var(--red)', borderColor: 'var(--bg-rail)' }}>
            {badge > 99 ? '99+' : badge}
          </span>
        ) : null}
      </button>
    </Tooltip>
  );
}

function ServerRail() {
  const nav = useNavigate();
  const location = useLocation();
  const { serverId } = parseAppPath(location.pathname);
  const servers = useStore((s) => s.servers);
  const serverData = useStore((s) => s.serverData);
  const user = useStore((s) => s.user)!;
  const dmChannels = useStore((s) => s.dmChannels);
  const readStates = useStore((s) => s.readStates);
  const voiceState = useStore((s) => s.voice);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const ctx = useContextMenu();

  const dmBadge = dmChannels.reduce((acc, d) => acc + (d.mention_count || 0), 0);
  const serverBadge = (sid: string) => {
    const sd = serverData[sid];
    if (!sd) return 0;
    return sd.channels.reduce((acc, c) => {
      const rs = readStates[c.id];
      return acc + (rs?.mention_count || 0);
    }, 0);
  };
  const dmActive = !serverId;
  const currentVoiceChannel = voiceState.channelId;
  void currentVoiceChannel;

  return (
    <div className="scrollbar-none flex w-[72px] shrink-0 flex-col items-center gap-2 overflow-y-auto overflow-x-hidden bg-rail pt-3 no-select" style={{ scrollbarWidth: 'none' }}>
      <RailButton label="Direct Messages" active={dmActive} badge={dmBadge} onClick={() => nav('/channels/@me')}>
        <ReforgeLogo size={28} />
      </RailButton>
      <div className="my-0.5 h-0.5 w-8 rounded bg-white/10" />
      {servers.map((srv) => (
        <div key={srv.id} className="relative w-full flex justify-center">
          <div
            className={`absolute -left-[13px] top-1/2 -translate-y-1/2 rounded-r-full bg-white transition-all ${serverId === srv.id ? 'h-10 w-1' : 'h-2 w-1 opacity-0 hover:opacity-100'}`}
          />
          <div className={serverId === srv.id ? '' : 'group'}>
            <div className={serverId === srv.id ? 'rounded-[16px]' : 'rounded-[50%] group-hover:rounded-[16px] transition-all duration-150'}>
              <RailButton
                label={srv.name}
                active={serverId === srv.id}
                badge={serverBadge(srv.id)}
                onClick={() => nav(`/channels/${srv.id}`)}
                onContextMenu={(e: any) => ctx.open(e, [
                  { label: 'Mark As Read', onClick: () => { serverData[srv.id]?.channels.forEach((c: Channel) => gateway.send('READ', { channel_id: c.id })); } },
                  { separator: true },
                  { label: 'Invite People', icon: 'invite', onClick: () => {} },
                  { label: 'Leave Server', icon: 'logout', danger: true, onClick: async () => {
                    if (serverData[srv.id]?.server.owner_id === user.id) { toast('Owners must delete the server instead.', 'error'); return; }
                    if (confirm(`Leave "${srv.name}"?`)) { await api(`/servers/${srv.id}/leave`, 'POST', {}); nav('/channels/@me'); }
                  } },
                ])}
              >
                <ServerIcon server={srv} size={48} />
              </RailButton>
            </div>
          </div>
        </div>
      ))}
      <RailButton label="Add a Server" onClick={() => setShowCreate(true)}>
        <span className="text-2xl font-light text-green">+</span>
      </RailButton>
      <RailButton label="Explore Discoverable Servers" onClick={() => nav('/servers/discover')}>
        <Icon name="compass" size={26} className="text-txt" />
      </RailButton>
      <div className="my-0.5 h-0.5 w-8 rounded bg-white/10" />
      <div className="pb-3" />
      <CreateServerModal open={showCreate} onClose={() => setShowCreate(false)} onOpenJoin={() => { setShowCreate(false); setShowJoin(true); }} />
      <JoinServerModal open={showJoin} onClose={() => setShowJoin(false)} />
    </div>
  );
}

// ---------------- Channel sidebar ----------------
function ChannelIcon({ type }: { type: Channel['type'] }) {
  const name = type === 'voice' ? 'volume' : type === 'announcement' ? 'megaphone' : type === 'forum' ? 'forum' : type === 'stage' ? 'volume' : type === 'private' ? 'lock' : 'hash';
  return <Icon name={name} size={20} className="shrink-0 text-txt-faint" />;
}

function ChannelRow({ channel, depth = 0 }: { channel: Channel; depth?: number }) {
  const nav = useNavigate();
  const location = useLocation();
  const { serverId, channelId } = parseAppPath(location.pathname);
  const user = useStore((s) => s.user)!;
  const serverData = useStore((s) => s.serverData[serverId!]);
  const readStates = useStore((s) => s.readStates);
  const voiceStatesByChannel = useStore((s) => s.voiceStatesByChannel);
  const voiceState = useStore((s) => s.voice);
  const speakingMap = useStore((s) => s.speaking);
  const ctx = useContextMenu();

  const active = channelId === channel.id;
  const mentionCount = readStates[channel.id]?.mention_count || 0;
  const isVoice = channel.type === 'voice' || channel.type === 'stage';
  const voiceMembers = voiceStatesByChannel[channel.id] || [];
  const amInVoice = voiceState.channelId === channel.id;
  const memberById = (uid: string) => serverData?.members.find((m) => m.user_id === uid);

  return (
    <div>
      <div
        className={`group mx-2 flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[6px] px-2 py-[6px] ${active ? 'bg-active text-txt-head' : 'text-txt-muted hover:bg-hover hover:text-txt'}`}
        onClick={() => nav(`/channels/${serverId}/${channel.id}`)}
        onContextMenu={(e) => {
          ctx.open(e, [
            { label: 'Mark As Read', onClick: () => gateway.send('READ', { channel_id: channel.id }) },
            ...(voiceState.channelId === channel.id ? [{ label: 'Disconnect', icon: 'phoneOff', danger: true, onClick: () => voice.leave() }] : isVoice ? [{ label: 'Join Voice', onClick: () => voice.join(channel.id) }] : []),
            { separator: true },
            { label: 'Copy Channel ID', onClick: () => navigator.clipboard.writeText(channel.id) },
          ]);
        }}
        style={{ paddingLeft: 8 + depth * 12 }}
      >
        <ChannelIcon type={channel.type} />
        <span className={`flex-1 truncate text-[15px] font-medium ${mentionCount ? 'text-txt-head' : ''}`}>{channel.name}</span>
        {mentionCount > 0 && (
          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-red px-1 text-[10px] font-bold text-white">{mentionCount}</span>
        )}
        {isVoice && !amInVoice && voiceMembers.length === 0 && (
          <Icon name="plus" size={16} className="text-txt-faint opacity-0 group-hover:opacity-100" />
        )}
      </div>
      {isVoice && voiceMembers.length > 0 && (
        <div className="mb-1 ml-[38px] mt-0.5 flex flex-col gap-0.5">
          {voiceMembers.map((v) => {
            const m = memberById(v.user_id);
            const speaking = speakingMap[v.user_id];
            return (
              <div key={v.user_id} className="flex items-center gap-2 rounded px-1 py-[2px] hover:bg-hover/50">
                <div className={speaking ? 'speaking-ring' : ''}>
                  <Avatar user={m} size={20} />
                </div>
                <span className="truncate text-[14px] text-txt-muted">{m?.nickname || m?.display_name || 'User'}</span>
                {v.state?.self_video && <Icon name="video" size={14} className="text-txt-faint" />}
                {v.state?.self_stream && <Icon name="screen" size={14} className="text-txt-faint" />}
                {v.state?.self_mute && <Icon name="micOff" size={14} className="text-txt-faint" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ChannelSidebar({ serverId }: { serverId: string }) {
  const sd = useStore((s) => s.serverData[serverId]);
  const user = useStore((s) => s.user)!;
  const refreshServer = useStore((s) => s.refreshServer);
  const nav = useNavigate();
  const [showCreateChannel, setShowCreateChannel] = useState<null | { type?: string; categoryId?: string }>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [showServerSettings, setShowServerSettings] = useState<null | string>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const ctx = useContextMenu();
  const [dragChannel, setDragChannel] = useState<string | null>(null);

  if (!sd) return <div className="w-60 bg-sidebar" />;

  const isOwner = sd.server.owner_id === user.id;
  const myPerms = useMemo(() => {
    const everyone = sd.roles.find((r) => r.is_everyone);
    let p = everyone ? everyone.permissions : 0;
    sd.roles.forEach((r) => { if (sd.my_member.roles.includes(r.id)) p |= r.permissions; });
    return p;
  }, [sd]);
  const canManage = isOwner || !!(myPerms & (1 << 0 | 1 << 3));

  const categories = [...sd.categories].sort((a, b) => a.position - b.position);
  const uncategorized = sd.channels.filter((c) => !c.category_id).sort((a, b) => a.position - b.position);

  const serverMenu = [
    { label: 'Invite People', icon: 'invite', onClick: () => setShowInvite(true) },
    ...(canManage ? [
      { label: 'Create Channel', icon: 'plus', onClick: () => setShowCreateChannel({}) },
      { label: 'Create Category', icon: 'folderPlus', onClick: async () => {
        const name = prompt('Category name');
        if (name?.trim()) await api(`/servers/${serverId}/categories`, 'POST', { name: name.trim() });
      } },
      { separator: true },
      { label: 'Server Settings', icon: 'settings', onClick: () => setShowServerSettings('overview') },
      { label: 'Create Role', onClick: async () => {
        await api(`/servers/${serverId}/roles`, 'POST', { name: 'New role' });
        setShowServerSettings('roles');
      } },
      { label: 'Audit Log', onClick: () => setShowServerSettings('audit') },
    ] : []),
    { separator: true },
    ...(isOwner ? [{ label: 'Delete Server', icon: 'trash', danger: true, onClick: () => setShowServerSettings('overview') }] : [{ label: 'Leave Server', icon: 'logout', danger: true, onClick: async () => {
      if (confirm(`Leave "${sd.server.name}"?`)) { await api(`/servers/${serverId}/leave`, 'POST', {}); nav('/channels/@me'); }
    } }]),
  ];

  const onDropReorder = async (targetChannel: Channel, targetCategoryId: string | null, position: number) => {
    if (!dragChannel || dragChannel === targetChannel.id) return;
    await api(`/servers/${serverId}/channel-positions`, 'PUT', {
      channels: [{ id: dragChannel, category_id: targetCategoryId, position }, { id: targetChannel.id, category_id: targetCategoryId }],
      categories: [],
    });
    await refreshServer(serverId);
    setDragChannel(null);
  };

  return (
    <div className="flex w-60 shrink-0 flex-1 flex-col bg-sidebar min-h-0">
      {/* server header */}
      <button
        className="group flex h-12 shrink-0 items-center justify-between px-4 text-left shadow-md hover:bg-hover/60"
        onClick={(e) => ctx.open(e, serverMenu)}
        onContextMenu={(e) => ctx.open(e, serverMenu)}
      >
        <span className="truncate text-[15px] font-semibold text-txt-head">{sd.server.name}</span>
        <Icon name="chevronDown" size={16} className="text-txt" />
      </button>

      {/* channels */}
      <div className="scroll-y min-h-0 flex-1 pb-2 pt-3">
        {!canManage && uncategorized.length > 0 && uncategorized.map((c) => <ChannelRow key={c.id} channel={c} />)}
        {canManage && uncategorized.length > 0 && (
          <div className="mb-2">
            <div className="flex items-center gap-0.5 px-2 py-1">
              <button className="flex flex-1 items-center gap-0.5 text-[12px] font-bold uppercase tracking-wide text-txt-muted hover:text-txt" onClick={() => { const name = prompt('Channel name'); if (name?.trim()) api(`/servers/${serverId}/channels`, 'POST', { name: name.trim(), type: 'text' }).then(() => refreshServer(serverId)); }}>
                <span className="text-base leading-none">＋</span> <span>Uncategorized</span>
              </button>
              <Tooltip label="Create channel"><button className="p-1 text-txt-faint hover:text-txt" onClick={() => setShowCreateChannel({})}><Icon name="plus" size={16} /></button></Tooltip>
            </div>
            {uncategorized.map((c) => (
              <div key={c.id} draggable onDragStart={() => setDragChannel(c.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => onDropReorder(c, null, c.position)}>
                <ChannelRow channel={c} />
              </div>
            ))}
          </div>
        )}
        {categories.map((cat) => {
          const chans = sd.channels.filter((c) => c.category_id === cat.id).sort((a, b) => a.position - b.position);
          const isCollapsed = collapsed[cat.id];
          return (
            <div key={cat.id} className="mb-2" onDragOver={(e) => e.preventDefault()}>
              <div className="group flex items-center gap-0.5 px-1.5 py-1">
                <button
                  className="flex flex-1 items-center gap-0.5 overflow-hidden text-[12px] font-bold uppercase tracking-wide text-txt-muted hover:text-txt"
                  onClick={() => setCollapsed((c) => ({ ...c, [cat.id]: !c[cat.id] }))}
                >
                  <Icon name="chevronDown" size={12} className={`transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
                  <span className="truncate">{cat.name}</span>
                </button>
                {canManage && (
                  <>
                    <Tooltip label="Create channel">
                      <button className="p-1 text-txt-faint opacity-0 hover:text-txt group-hover:opacity-100" onClick={() => setShowCreateChannel({ categoryId: cat.id })}><Icon name="plus" size={16} /></button>
                    </Tooltip>
                    <Tooltip label="Category options">
                      <button className="p-1 text-txt-faint opacity-0 hover:text-txt group-hover:opacity-100" onClick={(e) => ctx.open(e, [
                        { label: 'Rename Category', onClick: async () => { const name = prompt('Category name', cat.name); if (name?.trim()) await api(`/servers/${serverId}/categories/${cat.id}`, 'PATCH', { name }); } },
                        { label: 'Create Channel', onClick: () => setShowCreateChannel({ categoryId: cat.id }) },
                        { separator: true },
                        { label: 'Delete Category', icon: 'trash', danger: true, onClick: async () => { if (confirm(`Delete category "${cat.name}"?`)) await api(`/servers/${serverId}/categories/${cat.id}`, 'DELETE'); } },
                      ])}><Icon name="settings" size={14} /></button>
                    </Tooltip>
                  </>
                )}
              </div>
              {!isCollapsed && chans.map((c) => (
                <div key={c.id} draggable onDragStart={() => setDragChannel(c.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => onDropReorder(c, cat.id, c.position)}>
                  <ChannelRow channel={c} />
                </div>
              ))}
            </div>
          );
        })}
      </div>

      <CreateChannelModal
        open={!!showCreateChannel}
        onClose={() => setShowCreateChannel(null)}
        serverId={serverId}
        categoryId={showCreateChannel?.categoryId || null}
      />
      <InviteModal open={showInvite} onClose={() => setShowInvite(false)} serverId={serverId} />
      {showServerSettings && <ServerSettingsModal serverId={serverId} initialSection={showServerSettings} onClose={() => setShowServerSettings(null)} />}
    </div>
  );
}

// ---------------- DM sidebar (home) ----------------
function DMSidebar() {
  const nav = useNavigate();
  const location = useLocation();
  const { dmId } = parseAppPath(location.pathname);
  const dmChannels = useStore((s) => s.dmChannels);
  const user = useStore((s) => s.user)!;
  const presence = useStore((s) => s.presence);
  const ctx = useContextMenu();
  const [showNewGroup, setShowNewGroup] = useState(false);
  const friends = useStore((s) => s.friends);
  const [dmQuery, setDmQuery] = useState('');

  const openDM = async (u: User) => {
    const res = await api<{ channel: DMChannel }>('/users/@me/channels', 'POST', { recipient_ids: [u.id], type: 'dm' });
    nav(`/channels/@me/${res.channel.id}`);
    setShowNewGroup(false);
  };

  const filtered = dmChannels.filter((d) => d.display_name.toLowerCase().includes(dmQuery.toLowerCase()));

  return (
    <div className="flex w-60 shrink-0 flex-1 flex-col bg-sidebar min-h-0">
      <div className="flex h-12 shrink-0 items-center px-2.5 shadow-md">
        <button className="w-full rounded bg-tertiary px-2 py-[5px] text-left text-[14px] text-txt-faint hover:text-txt-muted" onClick={() => setShowNewGroup(true)}>
          Find or start a conversation
        </button>
      </div>
      <div className="scroll-y min-h-0 flex-1 pb-2 pt-3">
        <Link to="/channels/@me" className={`mx-2 mb-0.5 flex min-h-[36px] items-center gap-3 rounded-[6px] px-2 py-1.5 ${!dmId ? 'bg-active text-txt-head' : 'text-txt-muted hover:bg-hover hover:text-txt'}`}>
          <Icon name="people" size={22} /> <span className="text-[15px] font-medium">Friends</span>
        </Link>
        <Link to="/servers/discover" className="mx-2 mb-2 flex min-h-[36px] items-center gap-3 rounded-[6px] px-2 py-1.5 text-txt-muted hover:bg-hover hover:text-txt">
          <Icon name="compass" size={22} /> <span className="text-[15px] font-medium">Discover</span>
        </Link>
        <div className="flex items-center justify-between px-4 pb-1 pt-2">
          <span className="text-[12px] font-bold uppercase tracking-wide text-txt-muted">Direct Messages</span>
          <Tooltip label="Create Group DM">
            <button className="text-txt-faint hover:text-txt" onClick={() => setShowNewGroup(true)}><Icon name="plus" size={16} /></button>
          </Tooltip>
        </div>
        <div className="px-2 pb-1">
          <input value={dmQuery} onChange={(e) => setDmQuery(e.target.value)} placeholder="Filter…" className="w-full rounded bg-tertiary px-2 py-1.5 text-[13px] text-txt outline-none placeholder:text-txt-faint" />
        </div>
        {filtered.map((d) => {
          const other = d.recipients.find((r) => r.id !== user.id) || d.recipients[0];
          const active = dmId === d.id;
          const unreadBadge = d.mention_count || 0;
          return (
            <div
              key={d.id}
              className={`group mx-2 flex min-h-[44px] cursor-pointer items-center gap-3 rounded-[6px] px-2 py-1.5 ${active ? 'bg-active text-txt-head' : 'text-txt-muted hover:bg-hover hover:text-txt'}`}
              onClick={() => nav(`/channels/@me/${d.id}`)}
              onContextMenu={(e) => ctx.open(e, [
                { label: 'Mark As Read', onClick: () => gateway.send('READ', { channel_id: d.id }) },
                ...(d.type === 'group' ? [{ label: 'Leave Group', icon: 'logout', danger: true, onClick: async () => { await api(`/channels/${d.id}/group-leave`, 'POST', {}); } }] : []),
                { label: 'Copy DM ID', onClick: () => navigator.clipboard.writeText(d.id) },
              ])}
            >
              {d.type === 'dm' ? (
                <Avatar user={other} size={32} showStatus status={presence[other?.id || '']} />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-hover text-txt-muted"><Icon name="people" size={18} /></div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-medium">{d.type === 'dm' ? other?.display_name || other?.username : d.display_name}</div>
                {d.type === 'group' && <div className="truncate text-[12px] text-txt-faint">{d.recipients.length} members</div>}
              </div>
              {unreadBadge > 0 && <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-red px-1 text-[10px] font-bold text-white">{unreadBadge}</span>}
            </div>
          );
        })}
        {filtered.length === 0 && dmQuery === '' && (
          <div className="px-4 py-3 text-[13px] text-txt-faint">No conversations yet. Add friends or create a group!</div>
        )}
      </div>
      {showNewGroup && <NewGroupModal friends={friends} onClose={() => setShowNewGroup(false)} onOpenDM={openDM} />}
    </div>
  );
}

function NewGroupModal({ friends, onClose, onOpenDM }: { friends: FriendEntryLike[]; onClose: () => void; onOpenDM: (u: User) => void }) {
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const selectedIds = Object.entries(selected).filter(([, v]) => v).map(([k]) => k);
  const filteredFriends = friends.filter((f) => f.state === 'accepted' && f.user.display_name.toLowerCase().includes(query.toLowerCase()));
  const create = async () => {
    if (selectedIds.length === 0) return;
    if (selectedIds.length === 1 && !name) {
      const f = friends.find((x) => x.user.id === selectedIds[0])!;
      onOpenDM(f.user);
    } else {
      await api('/users/@me/channels', 'POST', { recipient_ids: selectedIds, name, type: 'group' });
    }
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Create Group DM" subtitle="Add friends to start a group conversation">
      <div className="p-4">
        <TextField label="Group name (optional)" value={name} onChange={(e) => setName(e.target.value)} placeholder="The Squad" />
        <div className="h-3" />
        <TextField label="Search friends" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Type a friend's name" />
        <div className="mt-3 max-h-[280px] overflow-y-auto rounded bg-modal-alt">
          {filteredFriends.map((f) => (
            <button
              key={f.user.id}
              className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-hover"
              onClick={() => setSelected((s) => ({ ...s, [f.user.id]: !s[f.user.id] }))}
            >
              <Avatar user={f.user} size={32} showStatus status={f.presence} />
              <span className="flex-1 text-[15px]">{f.user.display_name}</span>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${selected[f.user.id] ? 'border-brand bg-brand' : 'border-txt-faint'}`}>
                {selected[f.user.id] && <Icon name="dblCheck" size={10} className="text-white" />}
              </span>
            </button>
          ))}
          {filteredFriends.length === 0 && <div className="p-4 text-center text-[14px] text-txt-muted">No friends found. Add friends from the Friends page!</div>}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={create} disabled={selectedIds.length === 0}>Create Group</Button>
        </div>
      </div>
    </Modal>
  );
}
type FriendEntryLike = { user: User; presence: string; state: string; incoming: boolean };

// ---------------- User panel (bottom-left / drawer bottom) ----------------
function UserPanel() {
  const user = useStore((s) => s.user)!;
  const voiceState = useStore((s) => s.voice);
  const serverDataMap = useStore((s) => s.serverData);
  const settings = useStore((s) => s.settings);
  const openSettings = (v: string) => useStore.setState({ settingsModal: v });
  const ctx = useContextMenu();
  const nav = useNavigate();
  const myPresence = useStore((s) => s.presence[user.id] || user.status || 'online');

  // find voice channel display info
  const vch = useMemo(() => {
    if (!voiceState.channelId) return null;
    for (const sd of Object.values(serverDataMap)) {
      const c = sd.channels.find((ch) => ch.id === voiceState.channelId);
      if (c) return { name: c.name, server: sd.server.name, serverId: sd.server.id };
    }
    return null;
  }, [voiceState.channelId, serverDataMap]);

  const toggleMute = () => {
    const next = !voiceState.self_mute;
    voice.updateState({ self_mute: next });
    useStore.setState({ settings: { ...settings, voice: { ...settings.voice, muted: next } } });
  };
  const toggleDeaf = () => {
    const next = !voiceState.self_deaf;
    voice.updateState({ self_deaf: next, ...(next ? { self_mute: true } : {}) });
    useStore.setState({ settings: { ...settings, voice: { ...settings.voice, deafened: next } } });
  };

  const statusItems = (['online', 'idle', 'dnd', 'invisible'] as const).map((st) => ({
    label: st === 'online' ? 'Online' : st === 'idle' ? 'Idle' : st === 'dnd' ? 'Do Not Disturb' : 'Invisible',
    icon: st === 'invisible' ? 'eye' : undefined,
    onClick: () => gateway.send('PRESENCE', { status: st }),
  }));

  const panelItems = [
    ...statusItems,
    { separator: true } as any,
    { label: 'Profile Settings', icon: 'settings', onClick: () => openSettings('profile') },
    { label: 'Log Out', icon: 'logout', danger: true, onClick: () => useStore.getState().logout() },
    ...(user.is_admin ? [{ label: 'Admin Dashboard', icon: 'shield', onClick: () => nav('/admin/overview') } as any] : []),
  ];

  return (
    <div className="safe-bottom flex w-full shrink-0 flex-col bg-modal-alt">
      {/* voice connection status */}
      {vch && (
        <div className="flex flex-col gap-1 border-b border-black/20 px-2 py-2" style={{ background: 'var(--bg-tertiary)' }}>
          <div className="flex items-center justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[14px] font-semibold text-green">
                <span className="relative flex h-2 w-2"><span className="absolute h-full w-full animate-ping rounded-full bg-green opacity-60" /><span className="h-2 w-2 rounded-full bg-green" /></span>
                Voice Connected
              </div>
              <button className="block w-full truncate text-left text-[13px] text-txt-muted hover:text-txt hover:underline" onClick={() => nav(`/channels/${vch.serverId}/${voiceState.channelId}`)}>
                {vch.name} / {vch.server}
              </button>
            </div>
            <Tooltip label="Disconnect"><button className="p-1.5 text-txt-muted hover:text-red" onClick={() => voice.leave()}><Icon name="phoneOff" size={20} /></button></Tooltip>
          </div>
          <div className="flex gap-1">
            <button className={`flex min-h-[32px] flex-1 items-center justify-center gap-1.5 rounded bg-panel py-1.5 text-[13px] font-medium text-txt hover:bg-active ${voiceState.self_video ? 'text-txt-head' : ''}`} onClick={() => voice.toggleCamera()}>
              <Icon name={voiceState.self_video ? 'video' : 'videoOff'} size={16} /> {voiceState.self_video ? 'Turn Off' : 'Video'}
            </button>
            <button className={`flex min-h-[32px] flex-1 items-center justify-center gap-1.5 rounded bg-panel py-1.5 text-[13px] font-medium text-txt hover:bg-active ${voiceState.self_stream ? 'text-txt-head' : ''}`} onClick={() => voice.toggleScreen()}>
              <Icon name="screen" size={16} /> {voiceState.self_stream ? 'Stop' : 'Share'}
            </button>
          </div>
        </div>
      )}

      <div className="flex h-[52px] items-center gap-1 px-2">
        <button
          className="flex min-w-0 flex-1 items-center gap-2 rounded px-1.5 py-1 hover:bg-hover"
          onClick={(e) => ctx.open(e, panelItems)}
          onContextMenu={(e) => ctx.open(e, panelItems)}
        >
          <Avatar user={user} size={32} showStatus status={myPresence} />
          <span className="min-w-0 flex-1 text-left leading-tight">
            <span className="block truncate text-[14px] font-semibold text-txt-head">{user.display_name}</span>
            <span className="block truncate text-[12px] text-txt-muted">{user.custom_status || user.username}</span>
          </span>
        </button>
        <Tooltip label={voiceState.self_mute ? 'Unmute' : 'Mute'} side="top">
          <button className={`rounded p-1.5 hover:bg-hover ${voiceState.self_mute ? 'text-red' : 'text-txt-muted'}`} onClick={toggleMute}>
            <Icon name={voiceState.self_mute ? 'micOff' : 'mic'} size={18} />
          </button>
        </Tooltip>
        <Tooltip label={voiceState.self_deaf ? 'Undeafen' : 'Deafen'} side="top">
          <button className={`rounded p-1.5 hover:bg-hover ${voiceState.self_deaf ? 'text-red' : 'text-txt-muted'}`} onClick={toggleDeaf}>
            <Icon name={voiceState.self_deaf ? 'headphonesOff' : 'headphones'} size={18} />
          </button>
        </Tooltip>
        <Tooltip label="User Settings" side="top">
          <button className="rounded p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={() => openSettings('account')}>
            <Icon name="settings" size={18} />
          </button>
        </Tooltip>
      </div>
    </div>
  );
}

// ---------------- Verify email banner ----------------
function VerifyBanner() {
  const user = useStore((s) => s.user);
  const nav = useNavigate();
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const show = !!user && !user.email_verified;
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [cooldown]);
  if (!show || !user) return null;
  const resend = async () => {
    setBusy(true);
    try {
      const res = await api<{ email_sent?: boolean; verification_link?: string }>('/auth/resend-verification', 'POST', {});
      setCooldown(60);
      if (res.verification_link) {
        useStore.setState({ pendingVerifyLink: res.verification_link });
        toast('Verification link copied below — open it to verify.', 'success');
      } else {
        toast(res.email_sent ? `Verification email sent to ${user.email}` : 'Email queued — if no SMTP is configured, ask your admin.', 'success');
      }
    } catch (e: any) {
      toast(e?.message || 'Could not resend the email.', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-2 border-b border-black/20 px-3 py-2" style={{ background: 'rgba(240, 178, 50, 0.12)' }}>
      <Icon name="mailCheck" size={18} className="shrink-0 text-yellow" />
      <span className="min-w-0 flex-1 truncate text-[13px] text-txt">Verify your email to unlock messaging, voice and invites.</span>
      <Button size="sm" variant="secondary" disabled={busy || cooldown > 0} onClick={resend}>
        {busy ? <Spinner size={14} /> : cooldown > 0 ? `${cooldown}s` : 'Resend'}
      </Button>
      <Button size="sm" variant="primary" onClick={() => useStore.setState({ verifyModalOpen: true })}>Verify</Button>
      <button className="hidden p-1 text-txt-faint hover:text-txt sm:block" onClick={() => nav('/channels/@me')} aria-label="Dismiss"><Icon name="x" size={14} /></button>
    </div>
  );
}

// ---------------- Mobile bottom navigation ----------------
function MobileBottomNav() {
  const nav = useNavigate();
  const location = useLocation();
  const user = useStore((s) => s.user)!;
  const dmChannels = useStore((s) => s.dmChannels);
  const dmBadge = dmChannels.reduce((acc, d) => acc + (d.mention_count || 0), 0);
  const isHome = !location.pathname.startsWith('/servers/discover') && !location.pathname.startsWith('/admin');
  return (
    <nav className="safe-bottom flex shrink-0 items-stretch border-t border-black/30 bg-rail" style={{ height: 'calc(54px + env(safe-area-inset-bottom, 0px))' }}>
      {[
        { id: 'home', icon: 'people', label: 'Messages', badge: dmBadge, active: isHome, onClick: () => nav('/channels/@me') },
        { id: 'discover', icon: 'compass', label: 'Discover', active: location.pathname.startsWith('/servers/discover'), onClick: () => nav('/servers/discover') },
        ...(user.is_admin ? [{ id: 'admin', icon: 'shield', label: 'Admin', active: location.pathname.startsWith('/admin'), onClick: () => nav('/admin/overview') }] : []),
        { id: 'you', icon: 'settings', label: 'You', active: false, onClick: () => useStore.setState({ settingsModal: 'account' }) },
      ].map((t) => (
        <button key={t.id} onClick={t.onClick} className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 ${t.active ? 'text-txt-head' : 'text-txt-faint'}`}>
          <span className="relative">
            <Icon name={t.icon} size={22} />
            {!!t.badge && (
              <span className="absolute -right-2 -top-1 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-red px-1 text-[10px] font-bold text-white">
                {t.badge > 99 ? '99+' : t.badge}
              </span>
            )}
          </span>
          <span className="text-[10px] font-medium">{t.label}</span>
          {t.active && <span className="absolute top-0 h-[2px] w-8 rounded-full bg-brand" />}
        </button>
      ))}
    </nav>
  );
}

// ---------------- Main shell ----------------
export function AppShell() {
  const location = useLocation();
  const { serverId, discover } = parseAppPath(location.pathname);
  const user = useStore((s) => s.user)!;
  const quickSwitcherOpen = useStore((s) => s.quickSwitcherOpen);
  const settingsModal = useStore((s) => s.settingsModal);
  const mobileNavOpen = useStore((s) => s.mobileNavOpen);
  const verifyModalOpen = useStore((s) => s.verifyModalOpen);
  const nav = useNavigate();

  const isMobile = useIsMobile();

  // close the drawer on navigation
  useEffect(() => {
    useStore.setState({ mobileNavOpen: false });
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        useStore.setState({ quickSwitcherOpen: !useStore.getState().quickSwitcherOpen });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const isAdmin = location.pathname.startsWith('/admin');
  const sidebar = isAdmin ? (
    <AdminSidebar />
  ) : discover || !serverId ? (
    <DMSidebar />
  ) : (
    <ChannelSidebar serverId={serverId} />
  );

  const sideColumn = (
    <div className="flex h-full min-h-0 shrink-0 flex-col">
      {sidebar}
      <UserPanel />
    </div>
  );

  const main = (
    <div className="flex min-w-0 flex-1 flex-col">
      <VerifyBanner />
      {isAdmin ? <AdminPage /> : discover ? <DiscoveryPage /> : serverId || location.pathname.startsWith('/channels/@me/') ? <ChatView /> : <FriendsPage />}
      {isMobile && <MobileBottomNav />}
    </div>
  );

  if (isMobile) {
    return (
      <div className="flex h-full min-h-0 w-full flex-col">
        {main}
        {/* slide-in drawer with rail + sidebar + user panel */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-[60] flex">
            <div className="animate-fade absolute inset-0 bg-black/60 backdrop-blur-[1px]" onClick={() => useStore.setState({ mobileNavOpen: false })} />
            <div className="animate-drawer relative flex h-full w-[316px] max-w-[88vw] shadow-2xl">
              <ServerRail />
              {sideColumn}
            </div>
          </div>
        )}
        {quickSwitcherOpen && <QuickSwitcher onClose={() => useStore.setState({ quickSwitcherOpen: false })} nav={nav} />}
        {settingsModal !== null && <UserSettingsModal initialSection={settingsModal} />}
        {verifyModalOpen && <VerifyEmailModal onClose={() => useStore.setState({ verifyModalOpen: false })} />}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full">
      <ServerRail />
      {sideColumn}
      {main}
      {quickSwitcherOpen && <QuickSwitcher onClose={() => useStore.setState({ quickSwitcherOpen: false })} nav={nav} />}
      {settingsModal !== null && <UserSettingsModal initialSection={settingsModal} />}
      {verifyModalOpen && <VerifyEmailModal onClose={() => useStore.setState({ verifyModalOpen: false })} />}
    </div>
  );
}

function AdminSidebar() {
  const nav = useNavigate();
  const location = useLocation();
  const section = location.pathname.split('/')[2] || 'overview';
  return (
    <div className="flex w-60 shrink-0 flex-1 flex-col bg-sidebar min-h-0">
      <div className="flex h-12 shrink-0 items-center px-4 shadow-md">
        <span className="text-[15px] font-semibold text-txt-head">Instance Admin</span>
      </div>
      <div className="scroll-y min-h-0 flex-1 pt-3">
        {[
          { id: 'overview', label: 'Overview', icon: 'shield' },
          { id: 'users', label: 'Users', icon: 'members' },
          { id: 'reports', label: 'Reports', icon: 'flag' },
        ].map((s) => (
          <button
            key={s.id}
            onClick={() => nav(`/admin/${s.id}`)}
            className={`mx-2 mb-0.5 flex w-[calc(100%-16px)] items-center gap-3 rounded-[6px] px-2.5 py-2 text-left ${section === s.id ? 'bg-active text-txt-head' : 'text-txt-muted hover:bg-hover hover:text-txt'}`}
          >
            <Icon name={s.icon} size={20} />
            <span className="text-[15px] font-medium">{s.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
