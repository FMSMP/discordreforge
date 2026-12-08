import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, apiForm, fixLink, getServerUrl, setServerUrl, type SelfUser } from '../lib/api';
import { appPath } from '../lib/nav';
import { useStore } from '../store';
import { gateway } from '../lib/gateway';
import { voice } from '../lib/voice';
import { Avatar, Button, Icon, Modal, PresenceDot, Select, Switch, TextArea, TextField, Divider, formatTime } from '../components/ui';

const SECTIONS = [
  { group: 'User Settings', items: [
    { id: 'account', label: 'My Account', icon: 'micHeadphoneSettings' },
    { id: 'profile', label: 'Profiles', icon: 'members' },
    { id: 'privacy', label: 'Privacy & Safety', icon: 'shield' },
    { id: 'apps', label: 'Authorized Apps', icon: 'apps' },
    { id: 'connections', label: 'Connections', icon: 'globe' },
  ] },
  { group: 'App Settings', items: [
    { id: 'notifications', label: 'Notifications', icon: 'bell' },
    { id: 'voice', label: 'Voice & Video', icon: 'headphones' },
    { id: 'appearance', label: 'Appearance', icon: 'boost' },
    { id: 'accessibility', label: 'Accessibility', icon: 'eye' },
    { id: 'keybinds', label: 'Keybinds', icon: 'keys' },
    { id: 'language', label: 'Language', icon: 'globe' },
    { id: 'advanced', label: 'Advanced', icon: 'settings' },
  ] },
];

export function UserSettingsModal({ initialSection }: { initialSection: string }) {
  const [section, setSection] = useState(initialSection);
  const user = useStore((s) => s.user)!;
  const settings = useStore((s) => s.settings);
  const logout = useStore((s) => s.logout);
  const nav = useNavigate0();
  const [escPressed, setEscPressed] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setEscPressed(true); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (escPressed) useStore.setState({ settingsModal: null });
  }, [escPressed]);

  const saveSettings = async (patch: Record<string, unknown>) => {
    const next = { ...settings, ...patch };
    useStore.setState({ settings: next });
    await api('/users/@me/settings', 'POST', next);
  };

  const close = () => useStore.setState({ settingsModal: null });

  return (
    <div className="fixed inset-0 z-40 flex bg-chat animate-fade">
      {/* sidebar */}
      <div className="hidden w-[232px] shrink-0 flex-col overflow-y-auto bg-sidebar pb-4 pt-10 md:flex">
        {SECTIONS.map((g) => (
          <div key={g.group} className="mb-4">
            <div className="px-4 pb-1 text-[12px] font-bold uppercase tracking-wide text-txt-muted">{g.group}</div>
            {g.items.map((item) => (
              <button
                key={item.id}
                onClick={() => setSection(item.id)}
                className={`mx-2 mb-0.5 flex w-[calc(100%-16px)] items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[15px] font-medium ${section === item.id ? 'bg-active text-txt-head' : 'text-txt-muted hover:bg-hover hover:text-txt'}`}
              >
                <Icon name={item.icon} size={18} />
                {item.label}
              </button>
            ))}
          </div>
        ))}
        <div className="mx-4 my-2 h-px bg-white/10" />
        <button className="mx-2 flex items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[15px] font-medium text-[#f23f43] hover:bg-[#f23f43] hover:text-white" onClick={logout}>
          <Icon name="logout" size={18} /> Log Out
        </button>
        {user.is_admin && (
          <button className="mx-2 mt-1 flex items-center gap-2.5 rounded-[4px] px-2.5 py-2 text-left text-[15px] font-medium text-txt-muted hover:bg-hover hover:text-txt" onClick={() => { close(); nav('/admin/overview'); }}>
            <Icon name="shield" size={18} /> Admin Dashboard
          </button>
        )}
      </div>

      {/* content */}
      <div className="flex min-w-0 flex-1 flex-col bg-chat">
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-10 py-10">
          <div className="mx-auto w-full max-w-[740px]">
            {section === 'account' && <AccountSection />}
            {section === 'profile' && <ProfileSection />}
            {section === 'privacy' && <PrivacySection saveSettings={saveSettings} />}
            {section === 'apps' && <EmptySection title="Authorized Apps" desc="Apps you've authorized have access to your account. You haven't authorized any apps yet." />}
            {section === 'connections' && <EmptySection title="Connections" desc="Connect your accounts to show them on your profile. No connection providers are configured on this instance." />}
            {section === 'notifications' && <NotificationsSection saveSettings={saveSettings} />}
            {section === 'voice' && <VoiceVideoSection saveSettings={saveSettings} />}
            {section === 'appearance' && <AppearanceSection saveSettings={saveSettings} />}
            {section === 'accessibility' && <AccessibilitySection saveSettings={saveSettings} />}
            {section === 'keybinds' && <KeybindsSection />}
            {section === 'language' && <LanguageSection saveSettings={saveSettings} />}
            {section === 'advanced' && <AdvancedSection saveSettings={saveSettings} />}
          </div>
        </div>
        {/* mobile section switcher + close */}
        <div className="flex items-center justify-between border-t border-black/20 px-6 py-3 md:hidden">
          <select value={section} onChange={(e) => setSection(e.target.value)} className="rounded bg-tertiary px-2 py-1.5 text-[14px]">
            {SECTIONS.flatMap((g) => g.items).map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
          </select>
          <Button variant="secondary" onClick={close}>Close</Button>
        </div>
        <div className="flex h-[52px] shrink-0 items-center justify-between border-t border-black/20 px-6 shadow-md">
          <span className="hidden items-center gap-2 text-[15px] font-semibold text-txt md:flex">
            <Icon name="chevronLeft" size={20} className="text-txt-muted" /> ESC to close
          </span>
          <Button variant="ghost" onClick={close} className="hidden md:inline-flex">Close settings</Button>
          <Button variant="secondary" onClick={close} className="md:hidden">Done</Button>
        </div>
      </div>
    </div>
  );
}

function useNavigate0() {
  return useNavigate();
}

function SectionHeader({ title, desc }: { title: string; desc?: string }) {
  return (
    <div className="mb-6">
      <h2 className="text-[20px] font-bold text-txt-head">{title}</h2>
      {desc && <p className="mt-1 text-[15px] text-txt-muted">{desc}</p>}
    </div>
  );
}
function Row({ children }: { children: React.ReactNode }) {
  return <div className="border-b border-white/5 py-4">{children}</div>;
}
function EmptySection({ title, desc }: { title: string; desc: string }) {
  return (
    <>
      <SectionHeader title={title} />
      <div className="rounded-[8px] bg-panel p-8 text-center text-[15px] text-txt-muted">{desc}</div>
    </>
  );
}

function AccountSection() {
  const user = useStore((s) => s.user)!;
  const setUser = (u: SelfUser) => useStore.setState({ user: u });
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [sessions, setSessions] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [pw, setPw] = useState({ current: '', next: '' });
  const [em, setEm] = useState({ password: '', email: '' });
  const [del, setDel] = useState('');

  useEffect(() => { api('/users/@me/sessions').then((r) => setSessions(r.sessions)); }, []);
  void msg;

  return (
    <>
      <SectionHeader title="My Account" />
      <div className="overflow-hidden rounded-[8px] bg-panel">
        <div className="h-[100px]" style={{ background: user.banner_color || '#5865f2' }} />
        <div className="flex flex-wrap items-end gap-4 px-4 pb-4">
          <div className="-mt-[38px] rounded-full border-[6px] border-panel">
            <Avatar user={user} size={80} />
          </div>
          <div className="flex-1 pb-1">
            <div className="text-[20px] font-bold text-txt-head">{user.display_name}</div>
            <div className="text-[14px] text-txt-muted">{user.username}</div>
          </div>
          <div className="flex gap-2 pb-1">
            <Button variant="secondary" onClick={() => useStore.setState({ settingsModal: 'profile' })}>Edit User Profile</Button>
          </div>
        </div>
        <div className="bg-tertiary p-4">
          <Row>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[12px] font-bold uppercase text-txt-muted">Display name</div>
                <div className="text-[15px] text-txt">{user.display_name}</div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => useStore.setState({ settingsModal: 'profile' })}>Edit</Button>
            </div>
          </Row>
          <Row>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[12px] font-bold uppercase text-txt-muted">Email</div>
                <div className="text-[15px] text-txt">{user.email}</div>
                {user.email_verified ? (
                  <div className="mt-0.5 flex items-center gap-1 text-[13px] text-green"><Icon name="dblCheck" size={12} /> Verified</div>
                ) : (
                  <div className="mt-1 flex items-center gap-2 text-[13px] text-yellow">
                    <Icon name="warn" size={12} /> Not verified
                    <button className="text-link hover:underline" onClick={async () => {
                      const r = await api('/auth/resend-verification', 'POST', {});
                      setMsg(r.verification_link ? `Verification link: ${fixLink(r.verification_link)}` : 'Verification email sent.');
                    }}>Resend verification</button>
                  </div>
                )}
              </div>
              <Button variant="secondary" size="sm" onClick={() => setShowEmailForm((v) => !v)}>Edit</Button>
            </div>
            {showEmailForm && (
              <div className="mt-4 flex flex-col gap-3">
                <TextField label="Current password" type="password" value={em.password} onChange={(e) => setEm({ ...em, password: e.target.value })} />
                <TextField label="New email" type="email" value={em.email} onChange={(e) => setEm({ ...em, email: e.target.value })} />
                <Button variant="secondary" onClick={async () => {
                  const r = await api('/users/@me/email', 'POST', { password: em.password, email: em.email });
                  setUser({ ...user, email: em.email, email_verified: false });
                  setShowEmailForm(false);
                  setMsg(r.verification_link ? `Email updated. Verification link: ${fixLink(r.verification_link)}` : 'Email updated — check your inbox.');
                }}>Change Email</Button>
              </div>
            )}
          </Row>
          <Row>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[12px] font-bold uppercase text-txt-muted">Password</div>
                <div className="text-[15px] text-txt">••••••••••••</div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setShowPasswordForm((v) => !v)}>Change password</Button>
            </div>
            {showPasswordForm && (
              <div className="mt-4 flex flex-col gap-3">
                <TextField label="Current password" type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
                <TextField label="New password" type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
                <Button variant="secondary" onClick={async () => {
                  await api('/users/@me/password', 'POST', { current_password: pw.current, new_password: pw.next });
                  setShowPasswordForm(false);
                  setPw({ current: '', next: '' });
                  setMsg('Password changed.');
                }}>Update password</Button>
              </div>
            )}
          </Row>
          {msg && <div className="mb-4 break-all text-[13px] text-green">{msg}</div>}
        </div>
      </div>

      <Divider label="Two-factor authentication" className="mt-8 mb-4" />
      <div className="rounded-[8px] bg-panel p-4 text-[15px] text-txt-muted">2FA is not configured on this instance. Accounts are protected by secure session-based auth.</div>

      <Divider label="Password and authentication" className="mt-8 mb-4" />
      <div className="rounded-[8px] bg-panel p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="text-[15px] text-txt">Log out of all other sessions</div>
            <div className="text-[13px] text-txt-muted">{sessions.length} active session{sessions.length === 1 ? '' : 's'} — devices signed in to your account</div>
          </div>
          <Button variant="danger" onClick={async () => { await api('/users/@me/sessions/revoke-others', 'POST', {}); setMsg('Logged out other sessions.'); }}>Log out others</Button>
        </div>
        {sessions.map((s) => (
          <div key={s.id} className="border-t border-white/5 py-2 text-[13px] text-txt-muted">
            {s.device?.slice(0, 60) || 'Unknown device'} — signed in {formatTime(s.created_at)}
          </div>
        ))}
      </div>

      <Divider label="Account removal" className="mt-8 mb-4" />
      <div className="rounded-[8px] bg-panel p-4">
        <div className="mb-3 text-[15px] text-txt">Disable or permanently delete your account.</div>
        <Button variant="danger" onClick={() => setShowDelete((v) => !v)}>Delete Account</Button>
        {showDelete && (
          <div className="mt-4 flex flex-col gap-3">
            <div className="text-[14px] text-txt-muted">Enter your password to confirm. Your messages will be anonymized and your account permanently removed.</div>
            <TextField label="Password" type="password" value={del} onChange={(e) => setDel(e.target.value)} />
            <Button variant="danger" onClick={async () => {
              if (!confirm('Permanently delete your account? This cannot be undone.')) return;
              try {
                await api('/users/@me/delete', 'POST', { password: del });
                location.href = appPath('/login');
              } catch (e: any) { setMsg(e.message); }
            }}>Confirm deletion</Button>
          </div>
        )}
      </div>
    </>
  );
}

function ProfileSection() {
  const user = useStore((s) => s.user)!;
  const [form, setForm] = useState({
    display_name: user.display_name, bio: user.bio || '', pronouns: user.pronouns || '',
    banner_color: user.banner_color || '#5865f2', custom_status: user.custom_status || '',
    custom_status_emoji: user.custom_status_emoji || '',
  });
  const [saved, setSaved] = useState(false);

  const save = async () => {
    const res = await api<{ user: SelfUser }>('/users/@me', 'PATCH', form);
    useStore.setState({ user: { ...user, ...res.user } });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <>
      <SectionHeader title="Profiles" desc="How your profile appears to other users." />
      <div className="rounded-[8px] bg-panel p-6">
        <div className="mb-6 flex items-center gap-6">
          <AvatarUpload />
          <div className="flex-1">
            <TextField label="Display name" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
          </div>
        </div>
        <TextArea label="About me" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} rows={4} />
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <TextField label="Pronouns" value={form.pronouns} onChange={(e) => setForm({ ...form, pronouns: e.target.value })} placeholder="e.g. she/her, they/them" />
          <div>
            <span className="mb-2 block text-[13px] font-semibold uppercase tracking-wide text-txt-muted">Banner color</span>
            <div className="flex items-center gap-3">
              <input type="color" value={form.banner_color} onChange={(e) => setForm({ ...form, banner_color: e.target.value })} className="h-9 w-14 cursor-pointer rounded bg-tertiary" />
              <span className="text-[15px] text-txt">{form.banner_color}</span>
            </div>
          </div>
        </div>
        <Divider label="Custom status" className="mt-6 mb-4" />
        <TextField label="What's happening?" value={form.custom_status} onChange={(e) => setForm({ ...form, custom_status: e.target.value })} placeholder="Set a status message" />
        <div className="mt-4 flex items-center gap-2">
          {(['online', 'idle', 'dnd', 'invisible'] as const).map((st) => (
            <button key={st} onClick={() => gateway.send('PRESENCE', { status: st })} className="flex items-center gap-1.5 rounded bg-tertiary px-3 py-1.5 text-[14px] text-txt hover:bg-hover">
              <PresenceDot status={st} size={10} /> <span className="capitalize">{st === 'dnd' ? 'DND' : st}</span>
            </button>
          ))}
        </div>
        <div className="mt-6 flex items-center gap-3">
          <Button onClick={save}>Save changes</Button>
          {saved && <span className="text-[14px] text-green">Saved!</span>}
        </div>
      </div>
    </>
  );
}

function AvatarUpload() {
  const user = useStore((s) => s.user)!;
  const fileRef = React.useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col items-center">
      <Avatar user={user} size={92} />
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const fd = new FormData();
          fd.append('avatar', f);
          const r = await apiForm<{ user: SelfUser }>('POST', '/users/@me/avatar', fd);
          useStore.setState({ user: { ...user, ...r.user } });
        }}
      />
      <button className="mt-2 text-[13px] text-link hover:underline" onClick={() => fileRef.current?.click()}>Change avatar</button>
    </div>
  );
}

function PrivacySection({ saveSettings }: { saveSettings: (p: any) => void }) {
  const privacy = useStore((s) => s.settings.privacy) || { dm_from_servers: 'friends' };
  const blocks = useStore((s) => s.blockedIds);
  const friends = useStore((s) => s.friends);
  const blockedUsers = [...blocks].map((id) => friends.find((f) => f.user.id === id)?.user || { id, display_name: 'User' });
  const refreshFriends = useStore((s) => s.refreshFriends);
  return (
    <>
      <SectionHeader title="Privacy & Safety" desc="Manage who can contact you and what they can see." />
      <div className="rounded-[8px] bg-panel p-4">
        <div className="mb-2 text-[12px] font-bold uppercase text-txt-muted">Who can send you direct messages</div>
        <Select value={privacy.dm_from_servers || 'friends'} onChange={(v) => saveSettings({ privacy: { ...privacy, dm_from_servers: v } })} options={[
          { value: 'friends', label: 'Only friends' },
          { value: 'server_members', label: 'Members of shared servers' },
          { value: 'everyone', label: 'Everyone' },
        ]} />
        <div className="mt-2 text-[13px] text-txt-muted">Messages from people who are not allowed are still saved to your DM list but you control what you open.</div>
      </div>
      <Divider label="Blocked users" className="mt-8 mb-4" />
      <div className="rounded-[8px] bg-panel p-4">
        {blockedUsers.length === 0 ? <div className="text-[14px] text-txt-muted">You haven't blocked anyone.</div> : blockedUsers.map((u: any) => (
          <div key={u.id} className="flex items-center justify-between border-b border-white/5 py-2 last:border-b-0">
            <span className="text-[15px] text-txt">{u.display_name}</span>
            <Button size="sm" variant="secondary" onClick={async () => { await api(`/users/@me/blocks/${u.id}`, 'DELETE'); refreshFriends(); }}>Unblock</Button>
          </div>
        ))}
      </div>
      <Divider label="Reporting" className="mt-8 mb-4" />
      <div className="rounded-[8px] bg-panel p-4 text-[15px] text-txt-muted">
        You can report messages, users and servers from the context menu of any message or profile. Reports go to the instance admins.
      </div>
    </>
  );
}

function NotificationsSection({ saveSettings }: { saveSettings: (p: any) => void }) {
  const n = useStore((s) => s.settings.notifications) || {};
  return (
    <>
      <SectionHeader title="Notifications" />
      <div className="rounded-[8px] bg-panel p-4">
        <Switch checked={n.sounds !== false} onChange={(v) => saveSettings({ notifications: { ...n, sounds: v } })} label="Notification sounds" description="Play a sound for mentions and new DMs" />
        <Switch
          checked={!!n.browser_notifications}
          onChange={async (v) => {
            if (v && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
              await Notification.requestPermission();
            }
            saveSettings({ notifications: { ...n, browser_notifications: v } });
          }}
          label="Browser notifications"
          description="Show desktop notifications when the app is in the background"
        />
        <Switch checked={!!n.notify_mentions_only} onChange={(v) => saveSettings({ notifications: { ...n, notify_mentions_only: v } })} label="Only @mentions" description="Only notify for direct mentions of you" />
      </div>
    </>
  );
}

function VoiceVideoSection({ saveSettings }: { saveSettings: (p: any) => void }) {
  const v = useStore((s) => s.settings.voice) || {};
  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [micLevel, setMicLevel] = useState(0);
  const [micOn, setMicOn] = useState(false);

  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices?.().then((devices) => {
      setInputDevices(devices.filter((d) => d.kind === 'audioinput'));
      setOutputDevices(devices.filter((d) => d.kind === 'audiooutput'));
    }).catch(() => {});
  }, []);

  const testMic = async () => {
    if (micOn) { setMicOn(false); setMicLevel(0); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setMicOn(true);
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!micOn) { stream.getTracks().forEach((t) => t.stop()); ctx.close(); return; }
        analyser.getByteFrequencyData(data);
        setMicLevel(data.reduce((a, b) => a + b, 0) / data.length / 128);
        setTimeout(tick, 100);
      };
      tick();
    } catch { /* no mic */ }
  };

  return (
    <>
      <SectionHeader title="Voice & Video" desc="Microphone, camera and connection preferences." />
      <div className="rounded-[8px] bg-panel p-4">
        <div className="mb-2 text-[12px] font-bold uppercase text-txt-muted">Input device</div>
        <Select value={String(v.input_device || 'default')} onChange={(val) => saveSettings({ voice: { ...v, input_device: val } })} options={[{ value: 'default', label: 'Default' }, ...inputDevices.map((d, i) => ({ value: d.deviceId, label: d.label || `Input ${i + 1}` }))]} />
        <div className="mb-2 mt-4 text-[12px] font-bold uppercase text-txt-muted">Output device</div>
        <Select value={String(v.output_device || 'default')} onChange={(val) => saveSettings({ voice: { ...v, output_device: val } })} options={[{ value: 'default', label: 'Default' }, ...outputDevices.map((d, i) => ({ value: d.deviceId, label: d.label || `Output ${i + 1}` }))]} />
        <div className="mt-4 text-[12px] font-bold uppercase text-txt-muted">Input level (mic test)</div>
        <div className="mt-2 flex items-center gap-3">
          <Button variant="secondary" size="sm" onClick={testMic}>{micOn ? 'Stop test' : 'Let\'s check'}</Button>
          <div className="h-2 flex-1 rounded-full bg-tertiary">
            <div className="h-full rounded-full bg-green transition-all" style={{ width: `${Math.min(100, micLevel * 100)}%` }} />
          </div>
        </div>
        <Divider label="Voice preferences" className="my-4" />
        <Switch checked={!!v.muted} onChange={(x) => { saveSettings({ voice: { ...v, muted: x } }); if (voice.channelId) voice.updateState({ self_mute: x }); }} label="Mute by default" description="Join voice channels muted" />
        <Switch checked={!!v.deafened} onChange={(x) => { saveSettings({ voice: { ...v, deafened: x } }); if (voice.channelId) voice.updateState({ self_deaf: x }); }} label="Deafen by default" description="Join voice channels deafened" />
      </div>
      <div className="mt-4 rounded-[8px] bg-panel p-4 text-[14px] text-txt-muted">
        Voice uses real WebRTC peer-to-peer connections with automatic renegotiation and reconnection. Screen sharing and cameras work inside voice channels and DM calls.
      </div>
    </>
  );
}

function AppearanceSection({ saveSettings }: { saveSettings: (p: any) => void }) {
  const a = useStore((s) => s.settings.appearance) || {};
  const theme = useStore((s) => s.user?.theme || 'dark');
  const setTheme = async (t: 'dark' | 'light') => {
    document.documentElement.classList.toggle('light', t === 'light');
    const res = await api<{ user: SelfUser }>('/users/@me', 'PATCH', { theme: t });
    useStore.setState({ user: { ...useStore.getState().user!, ...res.user } });
  };
  return (
    <>
      <SectionHeader title="Appearance" />
      <div className="rounded-[8px] bg-panel p-4">
        <div className="mb-2 text-[12px] font-bold uppercase text-txt-muted">Theme</div>
        <div className="grid grid-cols-2 gap-3">
          {(['dark', 'light'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTheme(t)}
              className={`rounded-[8px] border-2 p-3 text-left ${theme === t ? 'border-brand' : 'border-transparent hover:border-white/20'}`}
              style={{ background: t === 'dark' ? '#313338' : '#f2f3f5' }}
            >
              <div className="mb-2 h-16 rounded" style={{ background: t === 'dark' ? '#1e1f22' : '#e3e5e8' }} />
              <span className="text-[15px] font-semibold" style={{ color: t === 'dark' ? '#f2f3f5' : '#060607' }}>{t === 'dark' ? 'Dark' : 'Light'} theme</span>
            </button>
          ))}
        </div>
        <Divider label="Message display" className="my-4" />
        <Switch
          checked={a.message_display !== 'compact'}
          onChange={(x) => saveSettings({ appearance: { ...a, message_display: x ? 'cozy' : 'compact' } })}
          label="Cozy message display"
          description="Show avatars beside messages instead of compact lines"
        />
      </div>
    </>
  );
}

function AccessibilitySection({ saveSettings }: { saveSettings: (p: any) => void }) {
  const a = useStore((s) => s.settings.accessibility) || {};
  return (
    <>
      <SectionHeader title="Accessibility" />
      <div className="rounded-[8px] bg-panel p-4">
        <Switch checked={!!a.reduce_motion} onChange={(x) => saveSettings({ accessibility: { ...a, reduce_motion: x } })} label="Reduce motion" description="Minimize animations across the app" />
        <Switch checked={false} onChange={() => {}} label="Text-to-speech" description="Not configured on this instance" />
        <Switch checked={!!a.saturation} onChange={(x) => saveSettings({ accessibility: { ...a, saturation: x } })} label="Boost saturation" description="Make UI colors more vivid" />
      </div>
    </>
  );
}

const DEFAULT_KEYBINDS = [
  { keys: 'Ctrl + K', desc: 'Quick switcher — jump to any channel, server or person' },
  { keys: 'Esc', desc: 'Close modals, panels and menus' },
  { keys: 'Enter', desc: 'Send message' },
  { keys: 'Shift + Enter', desc: 'New line in the message composer' },
  { keys: 'Up Arrow (in empty composer)', desc: 'Edit your last message' },
];

function KeybindsSection() {
  return (
    <>
      <SectionHeader title="Keybinds" desc="Keyboard shortcuts available across Discord Reforge." />
      <div className="rounded-[8px] bg-panel p-4">
        {DEFAULT_KEYBINDS.map((k) => (
          <div key={k.keys} className="flex items-center justify-between border-b border-white/5 py-2.5 last:border-b-0">
            <span className="text-[15px] text-txt">{k.desc}</span>
            <span className="rounded bg-tertiary px-2 py-1 font-mono text-[13px] text-txt-muted">{k.keys}</span>
          </div>
        ))}
        <div className="mt-3 text-[13px] text-txt-faint">Custom keybinds coming soon.</div>
      </div>
    </>
  );
}

function LanguageSection({ saveSettings }: { saveSettings: (p: any) => void }) {
  const user = useStore((s) => s.user)!;
  return (
    <>
      <SectionHeader title="Language" />
      <div className="rounded-[8px] bg-panel p-4">
        <Select
          label="App language"
          value={user.locale || 'en-US'}
          onChange={async (v) => {
            const res = await api<{ user: SelfUser }>('/users/@me', 'PATCH', { locale: v });
            useStore.setState({ user: { ...user, ...res.user } });
          }}
          options={[
            { value: 'en-US', label: 'English (US)' },
            { value: 'en-GB', label: 'English (UK)' },
            { value: 'de', label: 'Deutsch' },
            { value: 'es', label: 'Español' },
            { value: 'fr', label: 'Français' },
            { value: 'pt-BR', label: 'Português (Brasil)' },
            { value: 'zh-CN', label: '中文 (简体)' },
            { value: 'ja', label: '日本語' },
          ]}
        />
        <div className="mt-2 text-[13px] text-txt-muted">Sets your language preference on your profile.</div>
      </div>
    </>
  );
}

function AdvancedSection({ saveSettings }: { saveSettings: (p: any) => void }) {
  const a = useStore((s) => s.settings.advanced) || {};
  const [srvUrl, setSrvUrl] = useState(getServerUrl());
  const [saved, setSaved] = useState(false);
  const applyServer = () => {
    setServerUrl(srvUrl.trim());
    setSaved(true);
    setTimeout(() => { location.href = appPath('/channels/@me'); }, 700);
  };
  return (
    <>
      <SectionHeader title="Advanced" />
      <div className="rounded-[8px] bg-panel p-4">
        <Switch checked={!!a.dev_mode} onChange={(x) => saveSettings({ advanced: { ...a, dev_mode: x } })} label="Developer mode" description="Enables Copy ID options in context menus" />
        <Switch checked={!!a.debug_ws} onChange={(x) => saveSettings({ advanced: { ...a, debug_ws: x } })} label="Verbose gateway logging" description="Print realtime events to the browser console" />
      </div>
      <div className="mt-4 rounded-[8px] bg-panel p-4">
        <div className="mb-1 text-[15px] font-semibold text-txt-head">Server address</div>
        <p className="mb-2 text-[13px] text-txt-muted">
          The app talks to its own origin by default. If the frontend is hosted separately (GitHub Pages, CDN),
          point it at your backend here — e.g. <code className="rounded bg-tertiary px-1">https://chat.example.com</code>.
          The page reloads after saving.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={srvUrl}
            onChange={(e) => { setSrvUrl(e.target.value); setSaved(false); }}
            placeholder="https://your-backend.example.com"
            className="min-h-[44px] w-full flex-1 rounded-[8px] border-2 border-transparent bg-tertiary px-3 text-[15px] text-txt outline-none transition-colors placeholder:text-txt-faint focus:border-brand"
          />
          <Button variant="secondary" onClick={applyServer}>{saved ? 'Saved! Reloading…' : 'Save'}</Button>
          {(srvUrl || saved) && (
            <Button variant="ghost" onClick={() => { setServerUrl(''); setSrvUrl(''); setSaved(true); setTimeout(() => { location.href = appPath('/channels/@me'); }, 700); }}>
              Reset
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
