import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, apiForm } from '../lib/api';
import { useStore } from '../store';
import { Button, Icon, Modal, ReforgeLogo, TextField, TextArea, Select, ServerIcon } from '../components/ui';

export function CreateServerModal({ open, onClose, onOpenJoin }: { open: boolean; onClose: () => void; onOpenJoin: () => void }) {
  const [mode, setMode] = useState<'intro' | 'create'>('intro');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [iconPreview, setIconPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refreshServer = useStore((s) => s.refreshServer);
  const nav = useNavigate();

  const reset = () => { setMode('intro'); setName(''); setDescription(''); setIsPublic(false); setIconFile(null); setIconPreview(null); setError(''); };
  const close = () => { reset(); onClose(); };

  const create = async () => {
    setBusy(true); setError('');
    try {
      const res = await api<{ id: string }>('/servers/create', 'POST', { name, description, is_public: isPublic });
      await refreshServer(res.id);
      if (iconFile) {
        const fd = new FormData();
        fd.append('icon', iconFile);
        await apiForm('POST', `/servers/${res.id}/icon`, fd);
        await refreshServer(res.id);
      }
      close();
      nav(`/channels/${res.id}`);
    } catch (e: any) {
      setError(e.message || 'Failed to create server');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={close} size="sm">
      {mode === 'intro' ? (
        <div className="p-8 text-center">
          <h2 className="text-2xl font-bold text-txt-head">Create a server</h2>
          <p className="mx-auto mt-2 max-w-[360px] text-[15px] text-txt-muted">
            Your server is where you and your friends hang out. Make yours and start talking.
          </p>
          <button
            className="mt-6 flex w-full items-center gap-3 rounded-[3px] p-3 text-left text-[15px] font-medium text-txt hover:bg-hover"
            onClick={() => setMode('create')}
          >
            <Icon name="folderPlus" size={26} className="text-txt-muted" />
            Create My Own
          </button>
          <div className="my-4 h-px bg-white/10" />
          <p className="text-[13px] font-semibold text-txt-muted">Have an invite already?</p>
          <Button className="mt-2 w-full" variant="secondary" onClick={onOpenJoin}>Join a Server</Button>
        </div>
      ) : (
        <div className="p-6">
          <button className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-transparent text-txt hover:bg-hover" onClick={() => setMode('intro')}>
            <Icon name="x" size={20} />
          </button>
          <h2 className="text-center text-2xl font-bold text-txt-head">Customize your server</h2>
          <p className="mx-auto mt-1.5 max-w-[360px] text-center text-[15px] text-txt-muted">
            Give your new server a personality with a name and an icon. You can always change it later.
          </p>
          <div className="mt-6 flex justify-center">
            <label className="group relative cursor-pointer">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-tertiary">
                {iconPreview ? <img src={iconPreview} className="h-full w-full object-cover" /> : (
                  <span className="text-[11px] text-txt-muted group-hover:hidden">UPLOAD<br />IMAGE</span>
                )}
              </div>
              <div className="absolute inset-0 hidden items-center justify-center rounded-full bg-black/60 group-hover:flex">
                <span className="text-[10px] font-bold text-white">CHANGE ICON</span>
              </div>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) { setIconFile(f); setIconPreview(URL.createObjectURL(f)); }
              }} />
            </label>
          </div>
          {error && <div className="mt-3 rounded bg-[#f23f43]/10 px-3 py-2 text-[14px] text-[#fa777c]">{error}</div>}
          <div className="mt-5">
            <TextField label="Server name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </div>
          <div className="mt-4">
            <TextArea label="Description" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="What's this server about?" />
          </div>
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-[14px] text-txt">
            <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="h-4 w-4 accent-[var(--brand)]" />
            Public server (appears in Server Discovery)
          </label>
          <Button className="mt-5 w-full" size="lg" disabled={busy || name.trim().length < 2} onClick={create}>
            {busy ? 'Creating…' : 'Create'}
          </Button>
        </div>
      )}
    </Modal>
  );
}

export function JoinServerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refreshServer = useStore((s) => s.refreshServer);
  const nav = useNavigate();

  const lookup = async () => {
    setError(''); setPreview(null);
    if (!code.trim()) return;
    try {
      const res = await api<{ invite: any }>(`/invites/${encodeURIComponent(code.trim())}`);
      setPreview(res.invite);
    } catch (e: any) {
      setError(e.message);
    }
  };
  const join = async () => {
    setBusy(true); setError('');
    try {
      const res = await api<{ server_id: string; already_member?: boolean }>(`/invites/${encodeURIComponent(code.trim())}/join`, 'POST', {});
      if (!res.already_member) await refreshServer(res.server_id);
      onClose();
      nav(`/channels/${res.server_id}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} size="sm">
      <div className="p-6">
        <h2 className="text-center text-2xl font-bold text-txt-head">Join a server</h2>
        <p className="mt-1.5 text-center text-[15px] text-txt-muted">Enter an invite code below to join an existing server.</p>
        <div className="mt-6">
          <TextField label="Invite code" value={code} onChange={(e) => { setCode(e.target.value); setPreview(null); }} placeholder="e.g. hTKzmak8" autoFocus onBlur={lookup} />
        </div>
        {error && <div className="mt-3 rounded bg-[#f23f43]/10 px-3 py-2 text-[14px] text-[#fa777c]">{error}</div>}
        {preview && (
          <div className="mt-4 flex flex-col items-center rounded bg-modal-alt p-4 text-center">
            <div className="h-16 w-16 overflow-hidden rounded-[16px]">
              <ServerIcon server={preview.server} size={64} />
            </div>
            <div className="mt-2 text-[17px] font-semibold text-txt-head">{preview.server.name}</div>
            <div className="text-[13px] text-txt-muted">{preview.member_count} member{preview.member_count === 1 ? '' : 's'}</div>
            {preview.already_member && <div className="mt-1 text-[13px] text-green">You're already a member</div>}
          </div>
        )}
        <Button className="mt-5 w-full" size="lg" disabled={!code.trim() || busy} onClick={preview ? join : lookup}>
          {busy ? 'Joining…' : preview ? `Join ${preview.server.name}` : 'Check code'}
        </Button>
      </div>
    </Modal>
  );
}

export function InviteModal({ open, onClose, serverId, channelId }: { open: boolean; onClose: () => void; serverId: string; channelId?: string }) {
  const [invite, setInvite] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [maxUses, setMaxUses] = useState('0');
  const [maxAge, setMaxAge] = useState('0');

  const generate = async () => {
    setBusy(true);
    try {
      const res = await api<{ invite: { code: string } }>(`/servers/${serverId}/invites`, 'POST', {
        channel_id: channelId || null,
        max_uses: Number(maxUses), max_age: Number(maxAge),
      });
      setInvite(res.invite.code);
    } finally { setBusy(false); }
  };

  const link = invite ? `${location.origin}/invite/${invite}` : '';

  return (
    <Modal open={open} onClose={onClose} size="sm" title="Invite friends" subtitle="Share this invite link to let people join your server">
      <div className="p-6">
        {invite ? (
          <>
            <div className="flex items-center gap-2 rounded bg-tertiary px-3 py-2.5">
              <span className="flex-1 truncate text-[14px] text-txt">{link}</span>
              <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
                {copied ? 'Copied!' : 'Copy'}
              </Button>
            </div>
            <div className="mt-4 flex justify-end">
              <Button variant="ghost" onClick={() => { setInvite(null); onClose(); }}>Done</Button>
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Select label="Expire after" value={maxAge} onChange={setMaxAge} options={[
                { value: '0', label: 'Never' }, { value: '1800', label: '30 minutes' },
                { value: '3600', label: '1 hour' }, { value: '86400', label: '1 day' },
              ]} />
              <Select label="Max uses" value={maxUses} onChange={setMaxUses} options={[
                { value: '0', label: 'No limit' }, { value: '1', label: '1 use' }, { value: '5', label: '5 uses' }, { value: '25', label: '25 uses' },
              ]} />
            </div>
            <Button className="mt-5 w-full" size="lg" disabled={busy} onClick={generate}>{busy ? 'Generating…' : 'Generate Invite Link'}</Button>
          </>
        )}
      </div>
    </Modal>
  );
}

export function CreateChannelModal({ open, onClose, serverId, categoryId }: { open: boolean; onClose: () => void; serverId: string; categoryId: string | null }) {
  const [type, setType] = useState<'text' | 'voice' | 'announcement' | 'forum' | 'stage' | 'private'>('text');
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [slowmode, setSlowmode] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refreshServer = useStore((s) => s.refreshServer);

  const TYPE_OPTIONS = [
    { value: 'text', label: 'Text — send messages, images, GIFs, emoji, opinions, and puns' },
    { value: 'voice', label: 'Voice — hang out together with voice, video, and screen share' },
    { value: 'announcement', label: 'Announcement — publish important updates to your server' },
    { value: 'forum', label: 'Forum — create organized discussion posts' },
    { value: 'stage', label: 'Stage — for hosting events with an audience' },
    { value: 'private', label: 'Private — restricted to selected members and roles' },
  ];

  const create = async () => {
    setBusy(true); setError('');
    try {
      await api(`/servers/${serverId}/channels`, 'POST', {
        name, type, category_id: categoryId, topic, slowmode: Number(slowmode),
      });
      await refreshServer(serverId);
      onClose();
    } catch (e: any) {
      setError(e.message || 'Failed to create channel');
    } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} size="md">
      <div className="p-6">
        <h2 className="text-xl font-bold text-txt-head">Create channel</h2>
        <div className="mt-4 flex flex-col gap-1.5">
          {TYPE_OPTIONS.map((t) => (
            <button
              key={t.value}
              onClick={() => setType(t.value as any)}
              className={`flex items-center gap-3 rounded-[4px] px-3 py-2.5 text-left ${type === t.value ? 'bg-hover ring-1 ring-brand/60' : 'hover:bg-hover'}`}
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-txt-faint">
                {type === t.value && <span className="h-2.5 w-2.5 rounded-full bg-brand" />}
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold capitalize text-txt-head">{t.value} channel</span>
                <span className="block truncate text-[13px] text-txt-muted">{t.label.split(' — ')[1]}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="mt-4">
          <TextField
            label="Channel name"
            value={name}
            onChange={(e) => setName(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
            placeholder="new-channel"
            required
          />
        </div>
        {type !== 'voice' && type !== 'stage' && (
          <div className="mt-4">
            <TextField label="Channel topic (optional)" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="What is this channel about?" />
          </div>
        )}
        {type !== 'voice' && type !== 'stage' && (
          <div className="mt-4">
            <Select label="Slow mode" value={slowmode} onChange={setSlowmode} options={[
              { value: '0', label: 'Off' }, { value: '5', label: '5 seconds' }, { value: '10', label: '10 seconds' },
              { value: '30', label: '30 seconds' }, { value: '60', label: '1 minute' }, { value: '300', label: '5 minutes' },
            ]} />
          </div>
        )}
        {error && <div className="mt-3 text-[14px] text-red">{error}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || !name.trim()} onClick={create}>Create Channel</Button>
        </div>
      </div>
    </Modal>
  );
}

export function JoinInviteRoute() {
  // handled in App routes; placeholder
  return null;
}
