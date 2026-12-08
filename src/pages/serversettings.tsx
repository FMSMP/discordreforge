import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, apiForm, channelPerms, DEFAULT_PERMS, type ServerData } from '../lib/api';
import { useStore } from '../store';
import { Avatar, Button, Icon, Modal, Select, Switch, TextArea, TextField, Divider, formatDate, useContextMenu } from '../components/ui';

const PERM_LIST: { bit: number; label: string; group: string }[] = [
  { bit: 0, label: 'Administrator', group: 'General' },
  { bit: 1, label: 'Manage Server', group: 'General' },
  { bit: 2, label: 'Manage Roles', group: 'General' },
  { bit: 3, label: 'Manage Channels', group: 'General' },
  { bit: 21, label: 'Manage Emojis & Stickers', group: 'General' },
  { bit: 22, label: 'View Audit Log', group: 'General' },
  { bit: 20, label: 'Manage Nicknames', group: 'Membership' },
  { bit: 4, label: 'Kick Members', group: 'Membership' },
  { bit: 5, label: 'Ban Members', group: 'Membership' },
  { bit: 6, label: 'Timeout Members', group: 'Membership' },
  { bit: 7, label: 'Manage Messages', group: 'Text' },
  { bit: 8, label: 'View Channels', group: 'Text' },
  { bit: 9, label: 'Send Messages', group: 'Text' },
  { bit: 10, label: 'Embed Links', group: 'Text' },
  { bit: 11, label: 'Attach Files', group: 'Text' },
  { bit: 12, label: 'Add Reactions', group: 'Text' },
  { bit: 13, label: 'Mention @everyone', group: 'Text' },
  { bit: 23, label: 'Manage Threads', group: 'Text' },
  { bit: 24, label: 'Create Threads', group: 'Text' },
  { bit: 14, label: 'Create Invites', group: 'General' },
  { bit: 15, label: 'Connect (Voice)', group: 'Voice' },
  { bit: 16, label: 'Speak', group: 'Voice' },
  { bit: 17, label: 'Stream (Video)', group: 'Voice' },
  { bit: 18, label: 'Mute Members', group: 'Voice' },
  { bit: 19, label: 'Deafen Members', group: 'Voice' },
];

const ROLE_COLORS = ['', '#f23f43', '#faa61a', '#f0b232', '#23a55a', '#00a8fc', '#5865f2', '#eb459e', '#ff7847', '#9b84ee'];

export function ServerSettingsModal({ serverId, initialSection, onClose }: { serverId: string; initialSection: string; onClose: () => void }) {
  const sd = useStore((s) => s.serverData[serverId]);
  const user = useStore((s) => s.user)!;
  const refreshServer = useStore((s) => s.refreshServer);
  const [section, setSection] = useState(initialSection);
  const nav = useNavigate0();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!sd) return null;
  const isOwner = sd.server.owner_id === user.id;

  const sections = [
    { id: 'overview', label: 'Overview', icon: 'settings' },
    { id: 'roles', label: 'Roles', icon: 'crown' },
    { id: 'emoji', label: 'Emoji', icon: 'emoji' },
    { id: 'stickers', label: 'Stickers', icon: 'sticker' },
    { id: 'members', label: 'Members', icon: 'members' },
    { id: 'invites', label: 'Invites', icon: 'invite' },
    { id: 'bans', label: 'Bans', icon: 'ban' },
    { id: 'audit', label: 'Audit Log', icon: 'clock' },
  ];

  return (
    <div className="fixed inset-0 z-40 flex bg-chat animate-fade">
      <div className="hidden w-[232px] shrink-0 flex-col overflow-y-auto bg-sidebar pb-4 pt-10 md:flex">
        <div className="px-4 pb-2 text-[12px] font-bold uppercase tracking-wide text-txt-muted">{sd.server.name}</div>
        {sections.map((s) => (
          <button
            key={s.id}
            onClick={() => setSection(s.id)}
            className={`mx-2 mb-0.5 flex items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[15px] font-medium ${section === s.id ? 'bg-active text-txt-head' : 'text-txt-muted hover:bg-hover hover:text-txt'}`}
          >
            <Icon name={s.icon} size={18} />
            {s.label}
          </button>
        ))}
        <div className="mx-4 my-2 h-px bg-white/10" />
        {isOwner && (
          <button className="mx-2 flex items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[15px] font-medium text-[#f23f43] hover:bg-[#f23f43] hover:text-white" onClick={() => setSection('overview')}>
            <Icon name="trash" size={18} /> Delete Server
          </button>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-chat">
        <div className="mx-auto w-full max-w-[740px] px-10 py-10">
          {section === 'overview' && <OverviewSection sd={sd} serverId={serverId} onClose={onClose} nav={nav} />}
          {section === 'roles' && <RolesSection sd={sd} serverId={serverId} />}
          {section === 'emoji' && <EmojiSection sd={sd} serverId={serverId} kind="emoji" />}
          {section === 'stickers' && <EmojiSection sd={sd} serverId={serverId} kind="sticker" />}
          {section === 'members' && <MembersSection sd={sd} serverId={serverId} />}
          {section === 'invites' && <InvitesSection serverId={serverId} />}
          {section === 'bans' && <BansSection sd={sd} serverId={serverId} />}
          {section === 'audit' && <AuditSection serverId={serverId} />}
        </div>
        <div className="flex h-[52px] shrink-0 items-center justify-between border-t border-black/20 px-6 shadow-md">
          <span className="hidden items-center gap-2 text-[15px] font-semibold text-txt md:flex"><Icon name="chevronLeft" size={20} className="text-txt-muted" /> ESC to close</span>
          <Button variant="ghost" onClick={onClose}>Close settings</Button>
        </div>
      </div>
    </div>
  );
}

function useNavigate0() { return useNavigate(); }

function OverviewSection({ sd, serverId, onClose, nav }: { sd: ServerData; serverId: string; onClose: () => void; nav: (p: string) => void }) {
  const refreshServer = useStore((s) => s.refreshServer);
  const user = useStore((s) => s.user)!;
  const isOwner = sd.server.owner_id === user.id;
  const [name, setName] = useState(sd.server.name);
  const [description, setDescription] = useState(sd.server.description || '');
  const [isPublic, setIsPublic] = useState(sd.server.is_public);
  const [saved, setSaved] = useState(false);
  const iconRef = React.useRef<HTMLInputElement>(null);
  const bannerRef = React.useRef<HTMLInputElement>(null);

  return (
    <>
      <h2 className="mb-1 text-[20px] font-bold text-txt-head">Server Overview</h2>
      <p className="mb-6 text-[15px] text-txt-muted">Customize how your server appears to everyone.</p>
      <div className="rounded-[8px] bg-panel p-6">
        <div className="mb-4 text-[12px] font-bold uppercase text-txt-muted">Server icon</div>
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-tertiary">
            {sd.server.icon
              ? <img src={`/uploads/${sd.server.icon}`} className="h-full w-full object-cover" alt="icon" />
              : <span className="text-[24px] font-semibold text-txt-muted">{sd.server.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}</span>}
          </div>
          <input ref={iconRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return;
            const fd = new FormData(); fd.append('icon', f);
            await apiForm('POST', `/servers/${serverId}/icon`, fd);
            await refreshServer(serverId);
          }} />
          <div className="flex flex-col gap-1">
            <Button variant="secondary" size="sm" onClick={() => iconRef.current?.click()}>Upload icon</Button>
          </div>
        </div>
        <div className="mt-6">
          <TextField label="Server name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="mt-4">
          <TextArea label="Description" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Tell people what your server is about" />
        </div>
        <div className="mt-4">
          <span className="mb-2 block text-[13px] font-semibold uppercase tracking-wide text-txt-muted">Server banner</span>
          <div className="flex items-center gap-4">
            <div className="h-16 w-56 rounded" style={{ background: sd.server.banner ? `url(/uploads/${sd.server.banner}) center/cover` : '#1e1f22' }} />
            <input ref={bannerRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              const fd = new FormData(); fd.append('banner', f);
              await apiForm('POST', `/servers/${serverId}/banner`, fd);
              await refreshServer(serverId);
            }} />
            <Button variant="secondary" size="sm" onClick={() => bannerRef.current?.click()}>Upload banner</Button>
          </div>
        </div>
        <div className="mt-6">
          <Switch checked={isPublic} onChange={setIsPublic} label="Public server" description="Show this server in Server Discovery so anyone can join" />
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button onClick={async () => {
            await api(`/servers/${serverId}`, 'PATCH', { name, description, is_public: isPublic });
            await refreshServer(serverId);
            setSaved(true); setTimeout(() => setSaved(false), 2000);
          }}>Save changes</Button>
          {saved && <span className="text-[14px] text-green">Saved!</span>}
        </div>
      </div>

      {isOwner && (
        <>
          <Divider label="Ownership" className="mt-8 mb-4" />
          <div className="rounded-[8px] bg-panel p-4">
            <div className="mb-3 text-[15px] text-txt">Transfer ownership to a member of your server.</div>
            <OwnerTransfer serverId={serverId} onClose={onClose} />
          </div>
          <Divider label="Danger zone" className="mt-8 mb-4" />
          <div className="rounded-[8px] bg-panel p-4">
            <div className="mb-3 text-[15px] text-txt">Permanently delete <b className="text-txt-head">{sd.server.name}</b>. All channels, messages and roles will be gone forever.</div>
            <Button variant="danger" onClick={async () => {
              if (!confirm(`Really delete "${sd.server.name}"? This cannot be undone.`)) return;
              await api(`/servers/${serverId}`, 'DELETE');
              onClose();
              nav('/channels/@me');
            }}>Delete server</Button>
          </div>
        </>
      )}
    </>
  );
}

function OwnerTransfer({ serverId, onClose }: { serverId: string; onClose: () => void }) {
  const sd = useStore((s) => s.serverData[serverId]);
  const [target, setTarget] = useState('');
  return (
    <div className="flex items-center gap-2">
      <select value={target} onChange={(e) => setTarget(e.target.value)} className="flex-1 rounded bg-tertiary px-3 py-2 text-[15px] text-txt">
        <option value="">Select a member…</option>
        {sd.members.filter((m) => m.user_id !== sd.server.owner_id).map((m) => (
          <option key={m.user_id} value={m.user_id}>{m.nickname || m.display_name} (@{m.username})</option>
        ))}
      </select>
      <Button variant="danger" disabled={!target} onClick={async () => {
        if (!confirm('Transfer server ownership? You will lose owner privileges.')) return;
        await api(`/servers/${serverId}`, 'PATCH', { owner_id: target });
        onClose();
      }}>Transfer</Button>
    </div>
  );
}

function RolesSection({ sd, serverId }: { sd: ServerData; serverId: string }) {
  const refreshServer = useStore((s) => s.refreshServer);
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const role = sd.roles.find((r) => r.id === selectedRole);
  const membersOf = (roleId: string) => sd.members.filter((m) => (m as any).role_ids?.includes(roleId));

  return (
    <>
      <h2 className="mb-1 text-[20px] font-bold text-txt-head">Roles</h2>
      <p className="mb-6 text-[15px] text-txt-muted">Manage roles, their colors and permissions. Higher roles on top.</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[280px_1fr]">
        <div className="rounded-[8px] bg-panel p-3">
          <Button className="mb-3 w-full" size="sm" onClick={async () => {
            const r = await api<{ role: { id: string } }>(`/servers/${serverId}/roles`, 'POST', { name: 'New role' });
            await refreshServer(serverId);
            setSelectedRole(r.role.id);
          }}>Create role</Button>
          {[...sd.roles].sort((a, b) => b.position - a.position).map((r) => (
            <button
              key={r.id}
              onClick={() => setSelectedRole(r.id)}
              className={`flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left ${selectedRole === r.id ? 'bg-active' : 'hover:bg-hover'}`}
            >
              <span className="h-3 w-3 rounded-full" style={{ background: r.color || '#949ba4' }} />
              <span className="flex-1 truncate text-[15px] font-medium text-txt">{r.name}</span>
              <span className="text-[12px] text-txt-faint">{membersOf(r.id).length}</span>
            </button>
          ))}
        </div>
        <div className="rounded-[8px] bg-panel p-4">
          {role ? (
            role.is_everyone ? (
              <>
                <div className="mb-1 text-[16px] font-bold text-txt-head">@everyone</div>
                <p className="mb-4 text-[14px] text-txt-muted">Default permissions for all server members.</p>
                <PermEditor
                  value={role.permissions}
                  onChange={async (permissions) => {
                    await api(`/servers/${serverId}/roles/${role.id}`, 'PATCH', { permissions });
                    await refreshServer(serverId);
                  }}
                />
              </>
            ) : (
              <RoleEditor key={role.id} role={role} serverId={serverId} onDelete={async () => {
                if (!confirm(`Delete role "${role.name}"?`)) return;
                await api(`/servers/${serverId}/roles/${role.id}`, 'DELETE');
                setSelectedRole(null);
                await refreshServer(serverId);
              }} />
            )
          ) : (
            <div className="py-10 text-center text-[15px] text-txt-muted">Select a role to edit it, or create a new one.</div>
          )}
        </div>
      </div>
      {role && !role.is_everyone && (
        <>
          <Divider label="Role members" className="mt-8 mb-4" />
          <div className="rounded-[8px] bg-panel p-4">
            {sd.members.map((m) => {
              const has = (m as any).role_ids?.includes(role.id);
              return (
                <div key={m.user_id} className="flex items-center gap-3 border-b border-white/5 py-2 last:border-b-0">
                  <Avatar user={m} size={28} />
                  <span className="flex-1 text-[15px] text-txt">{m.nickname || m.display_name}</span>
                  <Switch
                    checked={!!has}
                    onChange={async (v) => {
                      if (v) await api(`/servers/${serverId}/roles/${role.id}/members/${m.user_id}`, 'PUT', {});
                      else await api(`/servers/${serverId}/roles/${role.id}/members/${m.user_id}`, 'DELETE');
                      await refreshServer(serverId);
                    }}
                  />
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

function RoleEditor({ role, serverId, onDelete }: { role: any; serverId: string; onDelete: () => void }) {
  const refreshServer = useStore((s) => s.refreshServer);
  const [name, setName] = useState(role.name);
  const [color, setColor] = useState(role.color || '');
  const [hoist, setHoist] = useState(!!role.hoist);
  const [saved, setSaved] = useState(false);
  return (
    <>
      <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <TextField label="Role name" value={name} onChange={(e) => setName(e.target.value)} />
        <div>
          <span className="mb-2 block text-[13px] font-semibold uppercase tracking-wide text-txt-muted">Role color</span>
          <div className="flex items-center gap-2">
            {ROLE_COLORS.map((c) => (
              <button key={c || 'none'} onClick={() => setColor(c)} className={`h-7 w-7 rounded-full border-2 ${color === c ? 'border-white' : 'border-transparent'}`} style={{ background: c || '#949ba4' }} />
            ))}
            <input type="color" value={color || '#5865f2'} onChange={(e) => setColor(e.target.value)} className="h-7 w-9 rounded bg-tertiary" title="Custom color" />
          </div>
        </div>
      </div>
      <Switch checked={hoist} onChange={setHoist} label="Display role members separately" description="Show members with this role in their own group in the member list" />
      <div className="my-4 flex items-center gap-3">
        <Button onClick={async () => {
          await api(`/servers/${serverId}/roles/${role.id}`, 'PATCH', { name, color, hoist });
          await refreshServer(serverId);
          setSaved(true); setTimeout(() => setSaved(false), 2000);
        }}>Save role</Button>
        {saved && <span className="text-[14px] text-green">Saved!</span>}
        <Button variant="danger" className="ml-auto" onClick={onDelete}>Delete role</Button>
      </div>
      <Divider label="Permissions" className="mb-3" />
      <PermEditor value={role.permissions} onChange={async (permissions) => {
        await api(`/servers/${serverId}/roles/${role.id}`, 'PATCH', { permissions });
        await refreshServer(serverId);
      }} />
    </>
  );
}

function PermEditor({ value, onChange }: { value: number; onChange: (permissions: number) => void }) {
  const [perm, setPerm] = useState(value);
  useEffect(() => { setPerm(value); }, [value]);
  const groups = [...new Set(PERM_LIST.map((p) => p.group))];
  return (
    <div className="rounded bg-tertiary/60 p-3">
      {groups.map((g) => (
        <div key={g} className="mb-3 last:mb-0">
          <div className="mb-1 text-[12px] font-bold uppercase text-txt-muted">{g} permissions</div>
          {PERM_LIST.filter((p) => p.group === g).map((p) => (
            <Switch
              key={p.bit}
              checked={!!(perm & (1 << p.bit))}
              onChange={(v) => {
                const next = v ? perm | (1 << p.bit) : perm & ~(1 << p.bit);
                setPerm(next);
                onChange(next);
              }}
              label={p.label}
            />
          ))}
        </div>
      ))}
      <div className="text-[12px] text-txt-faint">Bitfield: {perm}</div>
    </div>
  );
}

function EmojiSection({ sd, serverId, kind }: { sd: ServerData; serverId: string; kind: 'emoji' | 'sticker' }) {
  const refreshServer = useStore((s) => s.refreshServer);
  const items = kind === 'emoji' ? sd.emojis : sd.stickers;
  const endpoint = kind === 'emoji' ? 'emojis' : 'stickers';
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  return (
    <>
      <h2 className="mb-1 text-[20px] font-bold text-txt-head">{kind === 'emoji' ? 'Emoji' : 'Stickers'}</h2>
      <p className="mb-6 text-[15px] text-txt-muted">{kind === 'emoji' ? 'Custom emoji usable anywhere in this server via :name:' : 'Stickers appear below messages when sent from the composer.'}</p>
      <div className="mb-6 flex items-end gap-3 rounded-[8px] bg-panel p-4">
        <div className="flex-1">
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'emoji' ? 'my_emoji' : 'my_sticker'} />
        </div>
        <div>
          <span className="mb-2 block text-[13px] font-semibold uppercase tracking-wide text-txt-muted">Image</span>
          <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return;
            const fd = new FormData();
            fd.append('image', f);
            fd.append('name', name || f.name.replace(/\.[^.]+$/, ''));
            await apiForm('POST', `/servers/${serverId}/${endpoint}`, fd);
            setName('');
            await refreshServer(serverId);
            e.target.value = '';
          }} />
          <Button size="sm" onClick={() => inputRef.current?.click()}>Upload {kind}</Button>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-3 md:grid-cols-8">
        {items.map((e) => (
          <div key={e.id} className="group relative rounded-[8px] bg-panel p-2 text-center">
            <img src={e.path} className="mx-auto h-14 w-14 object-contain" alt={e.name} />
            <div className="truncate text-[12px] text-txt-muted">:{e.name}:</div>
            <button className="absolute right-1 top-1 hidden rounded-full bg-red p-1 text-white group-hover:block" onClick={async () => {
              await api(`/servers/${serverId}/${endpoint}/${e.id}`, 'DELETE');
              await refreshServer(serverId);
            }}><Icon name="x" size={12} /></button>
          </div>
        ))}
      </div>
      {items.length === 0 && <div className="py-8 text-center text-[15px] text-txt-muted">No {kind}s uploaded yet.</div>}
    </>
  );
}

function MembersSection({ sd, serverId }: { sd: ServerData; serverId: string }) {
  const refreshServer = useStore((s) => s.refreshServer);
  const ctx = useContextMenu();
  const myPerms = useMemo(() => {
    const everyone = sd.roles.find((r) => r.is_everyone);
    let p = everyone ? everyone.permissions : 0;
    sd.roles.forEach((r) => { if (sd.my_member.roles.includes(r.id)) p |= r.permissions; });
    return p;
  }, [sd]);
  const canKick = !!(myPerms & DEFAULT_PERMS.KICK_MEMBERS);
  const canBan = !!(myPerms & DEFAULT_PERMS.BAN_MEMBERS);
  const canTimeout = !!(myPerms & DEFAULT_PERMS.MOD_TIMEOUT);
  const canNick = !!(myPerms & DEFAULT_PERMS.MANAGE_NICKNAMES);
  const isOwner = sd.server.owner_id === sd.members.find((m) => m.user_id === sd.server.owner_id)?.user_id;

  const memberMenu = (m: any) => [
    ...(canNick ? [{ label: 'Change Nickname', onClick: async () => {
      const nick = prompt(`Nickname for ${m.display_name}`, m.nickname || '');
      if (nick !== null) await api(`/servers/${serverId}/member/${m.user_id}`, 'PATCH', { nickname: nick });
    } }] : []),
    ...(canTimeout ? [{ label: m.timeout_until > Date.now() ? 'Remove Timeout' : 'Timeout 10 minutes', onClick: async () => {
      await api(`/servers/${serverId}/timeout/${m.user_id}`, 'POST', { minutes: m.timeout_until > Date.now() ? 0 : 10 });
    } }] : []),
    { separator: true },
    ...(canKick ? [{ label: 'Kick from server', danger: true, onClick: async () => {
      if (!confirm(`Kick ${m.display_name}?`)) return;
      await api(`/servers/${serverId}/kick/${m.user_id}`, 'POST', {});
      await refreshServer(serverId);
    } }] : []),
    ...(canBan ? [{ label: 'Ban from server', danger: true, onClick: async () => {
      const reason = prompt(`Ban ${m.display_name}? Reason:`);
      if (reason === null) return;
      await api(`/servers/${serverId}/ban/${m.user_id}`, 'POST', { reason: reason || '' });
      await refreshServer(serverId);
    } }] : []),
    { label: 'Copy user ID', onClick: () => navigator.clipboard.writeText(m.user_id) },
  ];

  return (
    <>
      <h2 className="mb-1 text-[20px] font-bold text-txt-head">Members — {sd.members.length}</h2>
      <p className="mb-6 text-[15px] text-txt-muted">Right-click a member for moderation actions.</p>
      <div className="rounded-[8px] bg-panel p-2">
        {sd.members.map((m) => (
          <div
            key={m.user_id}
            className="flex cursor-pointer items-center gap-3 rounded px-3 py-2 hover:bg-hover"
            onContextMenu={(e) => ctx.open(e, memberMenu(m))}
          >
            <Avatar user={m} size={32} />
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-medium text-txt">
                {m.nickname || m.display_name} {m.user_id === sd.server.owner_id && <Icon name="crown" size={13} className="inline text-yellow" />}
              </div>
              <div className="text-[13px] text-txt-muted">@{m.username}{(m as any).role_ids?.length ? ` · ${(m as any).role_ids.length} role${(m as any).role_ids.length > 1 ? 's' : ''}` : ''}</div>
            </div>
            {!!m.timeout_until && m.timeout_until > Date.now() && <span className="rounded bg-yellow/20 px-2 py-0.5 text-[12px] text-yellow">timed out</span>}
          </div>
        ))}
      </div>
    </>
  );
}

function InvitesSection({ serverId }: { serverId: string }) {
  const [invites, setInvites] = useState<any[]>([]);
  const refreshServer = useStore((s) => s.refreshServer);
  useEffect(() => { api(`/servers/${serverId}/invites`).then((r) => setInvites(r.invites)); }, [serverId]);
  return (
    <>
      <h2 className="mb-1 text-[20px] font-bold text-txt-head">Invites</h2>
      <p className="mb-6 text-[15px] text-txt-muted">Active invite links to your server.</p>
      <div className="rounded-[8px] bg-panel p-2">
        {invites.length === 0 && <div className="p-4 text-[15px] text-txt-muted">No active invites. Create one from the server dropdown menu → Invite People.</div>}
        {invites.map((i) => (
          <div key={i.code} className="flex items-center gap-3 border-b border-white/5 px-3 py-2.5 last:border-b-0">
            <code className="rounded bg-tertiary px-2 py-1 font-mono text-[14px] text-link">{location.host}/invite/{i.code}</code>
            <span className="flex-1 text-[14px] text-txt-muted">
              by {i.inviter_name} · {i.uses} uses{i.max_uses ? ` / ${i.max_uses}` : ''}
            </span>
            <Button size="sm" variant="danger" onClick={async () => {
              await api(`/servers/${serverId}/invites/${i.code}`, 'DELETE');
              setInvites(invites.filter((x) => x.code !== i.code));
            }}>Revoke</Button>
          </div>
        ))}
      </div>
    </>
  );
}

function BansSection({ sd, serverId }: { sd: ServerData; serverId: string }) {
  const refreshServer = useStore((s) => s.refreshServer);
  return (
    <>
      <h2 className="mb-1 text-[20px] font-bold text-txt-head">Bans — {sd.bans.length}</h2>
      <div className="rounded-[8px] bg-panel p-2">
        {sd.bans.length === 0 && <div className="p-4 text-[15px] text-txt-muted">No bans. What a peaceful server!</div>}
        {sd.bans.map((b) => (
          <div key={b.id} className="flex items-center gap-3 border-b border-white/5 px-3 py-2.5 last:border-b-0">
            <Avatar user={b} size={30} />
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-medium text-txt">{b.display_name || b.username}</div>
              <div className="text-[13px] text-txt-muted">{b.reason || 'No reason given'}</div>
            </div>
            <Button size="sm" variant="secondary" onClick={async () => {
              await api(`/servers/${serverId}/ban/${b.user_id}`, 'DELETE');
              await refreshServer(serverId);
            }}>Unban</Button>
          </div>
        ))}
      </div>
    </>
  );
}

function AuditSection({ serverId }: { serverId: string }) {
  const [logs, setLogs] = useState<any[]>([]);
  useEffect(() => { api(`/servers/${serverId}/audit-logs`).then((r) => setLogs(r.logs)); }, [serverId]);
  const ACTION_LABELS: Record<string, string> = {
    SERVER_CREATE: 'created the server',
    SERVER_UPDATE: 'updated the server',
    CHANNEL_CREATE: 'created a channel',
    CHANNEL_UPDATE: 'updated a channel',
    CHANNEL_DELETE: 'deleted a channel',
    CHANNEL_ACL_UPDATE: 'updated channel permissions',
    ROLE_CREATE: 'created a role',
    ROLE_UPDATE: 'updated a role',
    ROLE_DELETE: 'deleted a role',
    ROLE_ASSIGN: 'assigned a role to',
    ROLE_UNASSIGN: 'removed a role from',
    MEMBER_KICK: 'kicked',
    MEMBER_BAN: 'banned',
    MEMBER_UNBAN: 'unbanned',
    MEMBER_TIMEOUT: 'timed out',
    EMOJI_CREATE: 'uploaded an emoji',
    CATEGORY_UPDATE: 'updated a category',
  };
  return (
    <>
      <h2 className="mb-1 text-[20px] font-bold text-txt-head">Audit Log</h2>
      <p className="mb-6 text-[15px] text-txt-muted">Who did what, when.</p>
      <div className="rounded-[8px] bg-panel p-2">
        {logs.length === 0 && <div className="p-4 text-[15px] text-txt-muted">No activity yet.</div>}
        {logs.map((l) => (
          <div key={l.id} className="flex items-start gap-3 border-b border-white/5 px-3 py-2.5 last:border-b-0">
            <Avatar user={l} size={28} />
            <div className="min-w-0 flex-1 text-[15px]">
              <span className="font-semibold text-txt">{l.actor_name}</span>{' '}
              <span className="text-txt-muted">{ACTION_LABELS[l.action] || l.action.toLowerCase()}</span>
              {l.target && <span className="font-medium text-txt"> {l.target.slice(0, 20)}</span>}
              {l.changes?.name && <span className="text-txt-muted"> — “{l.changes.name}”</span>}
              <div className="text-[12px] text-txt-faint">{formatDate(l.created_at)} at {new Date(l.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
