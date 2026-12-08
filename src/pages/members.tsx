import React, { useEffect, useMemo, useState } from 'react';
import { api, type Channel, type DMChannel } from '../lib/api';
import { useStore } from '../store';
import { gateway } from '../lib/gateway';
import { Avatar, Button, Icon, PresenceDot, formatDate, useContextMenu } from '../components/ui';

export function ProfilePopout({ userId, onClose }: { userId: string; onClose: () => void }) {
  const user = useStore((s) => s.user)!;
  const presence = useStore((s) => s.presence);
  const serverDataMap = useStore((s) => s.serverData);
  const [profile, setProfile] = useState<any>(null);
  const [mutuals, setMutuals] = useState<any>(null);
  const [note, setNote] = useState('');
  const ref = React.useRef<HTMLDivElement>(null);
  const ctx = useContextMenu();

  useEffect(() => {
    api(`/users/${userId}/profile`).then(setProfile).catch(() => {});
    api(`/users/${userId}/mutuals`).then(setMutuals).catch(() => {});
  }, [userId]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const t = setTimeout(() => window.addEventListener('mousedown', onDown), 0);
    return () => { clearTimeout(t); window.removeEventListener('mousedown', onDown); };
  }, [onClose]);

  if (!profile) return <div ref={ref} className="w-[320px] rounded-lg bg-modal-alt p-4 shadow-2xl" />;

  const u = profile.user;
  const st = presence[u.id] || 'offline';
  const isMe = u.id === user.id;

  const openDM = async () => {
    const res = await api<{ channel: { id: string } }>('/users/@me/channels', 'POST', { recipient_ids: [u.id], type: 'dm' });
    onClose();
    location.hash = '';
    window.history.pushState({}, '', `/channels/@me/${res.channel.id}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const friendActions = async (action: 'add' | 'accept' | 'remove' | 'block' | 'unblock') => {
    if (action === 'add') await api('/users/@me/friends', 'POST', { user_id: u.id });
    if (action === 'accept') await api(`/users/@me/friends/${u.id}/accept`, 'PUT', {});
    if (action === 'remove') await api(`/users/@me/friends/${u.id}`, 'DELETE');
    if (action === 'block') await api(`/users/@me/blocks/${u.id}`, 'POST', {});
    if (action === 'unblock') await api(`/users/@me/blocks/${u.id}`, 'DELETE', {});
    useStore.getState().refreshFriends();
  };

  const friendship = useStore.getState().friends.find((f) => f.user.id === u.id);
  const isBlocked = useStore.getState().blockedIds.has(u.id);

  return (
    <div ref={ref} className="animate-pop w-[320px] overflow-hidden rounded-lg bg-modal-alt shadow-2xl">
      <div className="h-[60px]" style={{ background: u.banner_color || '#5865f2' }} />
      <div className="px-4 pb-4">
        <div className="-mt-[38px] mb-3 rounded-full border-[6px] border-modal-alt w-fit">
          <Avatar user={u} size={72} />
        </div>
        <div className="rounded-[8px] bg-tertiary p-3">
          <div className="flex items-center gap-2">
            <span className="text-[20px] font-bold text-txt-head">{u.display_name}</span>
          </div>
          <div className="text-[14px] text-txt">{u.username}</div>
          <div className="mt-2 flex items-center gap-2 text-[13px]">
            <PresenceDot status={st} />
            <span className="text-txt-muted capitalize">{st === 'dnd' ? 'Do Not Disturb' : st}</span>
          </div>
          {u.pronouns && <div className="mt-1 text-[13px] text-txt-muted">{u.pronouns}</div>}
          <div className="my-3 h-px bg-white/10" />
          {u.custom_status && <div className="mb-2 text-[14px] text-txt">{u.custom_status}</div>}
          {u.bio && (
            <>
              <div className="mb-1 text-[12px] font-bold uppercase text-txt-muted">About me</div>
              <div className="whitespace-pre-wrap text-[14px] text-txt">{u.bio}</div>
            </>
          )}
          <div className="mb-1 mt-3 text-[12px] font-bold uppercase text-txt-muted">Member since</div>
          <div className="text-[14px] text-txt">{formatDate(u.created_at || Date.now())}</div>
          {mutuals && mutuals.servers?.length > 0 && (
            <>
              <div className="mb-1 mt-3 text-[12px] font-bold uppercase text-txt-muted">Mutual servers</div>
              <div className="flex flex-col gap-1">
                {mutuals.servers.slice(0, 5).map((s: any) => (
                  <div key={s.id} className="flex items-center gap-2 text-[14px] text-txt">{s.name}</div>
                ))}
              </div>
            </>
          )}
          {mutuals && mutuals.friends?.length > 0 && (
            <>
              <div className="mb-1 mt-3 text-[12px] font-bold uppercase text-txt-muted">Mutual friends — {mutuals.friends.length}</div>
              <div className="flex -space-x-2">
                {mutuals.friends.slice(0, 8).map((f: any) => <Avatar key={f.id} user={f} size={24} />)}
              </div>
            </>
          )}
          {/* note input */}
          <div className="mt-3">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 240))}
              placeholder="Add a note about this user (only you can see this)"
              className="w-full resize-none rounded bg-modal-alt px-2 py-1.5 text-[13px] text-txt outline-none border border-white/10 focus:border-brand"
              rows={2}
            />
          </div>
          {!isMe && (
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="secondary" className="flex-1" onClick={openDM}>Message</Button>
              {!friendship && !isBlocked && <Button size="sm" variant="secondary" className="flex-1" onClick={() => friendActions('add')}>Add Friend</Button>}
              {friendship?.state === 'pending' && friendship.incoming && <Button size="sm" className="flex-1" onClick={() => friendActions('accept')}>Accept</Button>}
              <Button size="sm" variant="secondary" onClick={(e) => ctx.open(e as any, [
                { label: isBlocked ? 'Unblock' : 'Block', onClick: () => friendActions(isBlocked ? 'unblock' : 'block') },
                ...(friendship ? [{ label: 'Remove Friend', onClick: () => friendActions('remove') }] : []),
                { separator: true },
                { label: 'Report User', danger: true, icon: 'flag', onClick: async () => {
                  const reason = prompt('Why are you reporting this user?');
                  if (reason) await api('/reports', 'POST', { target_type: 'user', target_id: u.id, reason });
                } },
              ])}><Icon name="menu" size={14} /></Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function MemberListPanel({ context }: { context: { kind: 'server' | 'dm'; channel: Channel | DMChannel; serverId?: string; dm?: DMChannel; user: any } }) {
  const sd = useStore((s) => s.serverData[context.serverId || '']);
  const presence = useStore((s) => s.presence);
  const voiceStatesByUser = useStore((s) => s.voiceStatesByUser);
  const voiceStatesByChannel = useStore((s) => s.voiceStatesByChannel);
  const [popoutUserId, setPopoutUserId] = useState<string | null>(null);
  const [popoutPos, setPopoutPos] = useState({ x: 0, y: 0 });

  const openPopout = (e: React.MouseEvent, userId: string) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setPopoutPos({ x: Math.min(r.right + 8, window.innerWidth - 340), y: Math.min(r.top, window.innerHeight - 420) });
    setPopoutUserId(userId);
  };

  const groups = useMemo(() => {
    if (context.kind === 'dm') {
      const dm = context.dm!;
      return [
        { label: `${dm.recipients.length} member${dm.recipients.length === 1 ? '' : 's'}`, members: dm.recipients.map((u) => ({ ...u, id: u.id, display_name: u.display_name || u.username, nickname: '' })) },
      ];
    }
    const ms = sd?.members || [];
    const online = ms.filter((m) => (presence[m.user_id] || 'offline') !== 'offline');
    const offline = ms.filter((m) => (presence[m.user_id] || 'offline') === 'offline');
    const sortByHoist = (a: any, b: any) => {
      const topA = topRolePos(sd, a), topB = topRolePos(sd, b);
      return topB - topA || a.display_name.localeCompare(b.display_name);
    };
    // hoisted roles first (roles with hoist flag), then other online
    const hoisted: { label: string; members: any[] }[] = [];
    if (sd) {
      const hoistRoles = sd.roles.filter((r) => r.hoist && r.name !== '@everyone').sort((a, b) => b.position - a.position);
      const assigned = new Set<string>();
      for (const role of hoistRoles) {
        const members = online
          .filter((m) => m.role_ids?.includes(role.id) && !assigned.has(m.user_id))
          .sort(sortByHoist);
        members.forEach((m) => assigned.add(m.user_id));
        if (members.length) hoisted.push({ label: role.name, members });
      }
      const rest = online.filter((m) => !assigned.has(m.user_id)).sort(sortByHoist);
      if (rest.length) hoisted.push({ label: 'Online', members: rest });
      if (offline.length) hoisted.push({ label: `Offline — ${offline.length}`, members: offline });
    }
    return hoisted;
  }, [context, sd, presence]);

  return (
    <div className="hidden w-60 shrink-0 flex-col overflow-y-auto bg-sidebar lg:flex">
      {groups.map((g) => (
        <div key={g.label} className="px-2 pt-4">
          <div className="px-2 pb-1.5 text-[12px] font-bold uppercase tracking-wide text-txt-muted">{g.label}</div>
          {g.members.map((m: any) => {
            const st = presence[m.user_id] || 'offline';
            const inVoice = voiceStatesByUser[m.user_id];
            const color = topRoleColor(sd, m.user_id);
            const speaking = useStore.getState().speaking[m.user_id];
            const timedOut = (m.timeout_until || 0) > Date.now();
            return (
              <button
                key={m.user_id}
                className={`mb-0.5 flex w-full items-center gap-3 rounded-[4px] px-2 py-1 text-left ${st === 'offline' ? 'opacity-40 hover:opacity-80' : ''} hover:bg-hover`}
                onClick={(e) => openPopout(e, m.user_id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openPopout(e as any, m.user_id);
                }}
              >
                <Avatar user={m} size={32} showStatus status={st} className={speaking ? 'speaking-ring' : ''} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1">
                    <span className="truncate text-[15px] font-medium" style={{ color: color || 'var(--text-normal)' }}>
                      {m.nickname || m.display_name}
                    </span>
                    {timedOut && <Icon name="clock" size={12} className="text-yellow" />}
                  </span>
                  {m.custom_status && <span className="block truncate text-[12px] text-txt-muted">{m.custom_status}</span>}
                  {inVoice && <span className="mt-0.5 flex items-center gap-1 text-[11px] text-green"><Icon name="volume" size={10} /> in voice</span>}
                </span>
              </button>
            );
          })}
        </div>
      ))}
      {popoutUserId && (
        <div className="fixed z-50" style={{ left: popoutPos.x, top: popoutPos.y }}>
          <ProfilePopout userId={popoutUserId} onClose={() => setPopoutUserId(null)} />
        </div>
      )}
    </div>
  );
}

function topRolePos(sd: any, member: any): number {
  if (!sd || !member?.role_ids?.length) return -1;
  const roles = sd.roles.filter((r: any) => member.role_ids.includes(r.id));
  return roles.length ? Math.max(...roles.map((r: any) => r.position)) : -1;
}
function topRoleColor(sd: any, userId: string): string | undefined {
  if (!sd) return undefined;
  const member = sd.members.find((m: any) => m.user_id === userId);
  if (!member?.role_ids?.length) return undefined;
  const colored = sd.roles.filter((r: any) => r.color && member.role_ids.includes(r.id)).sort((a: any, b: any) => b.position - a.position);
  return colored[0]?.color || undefined;
}
