import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type User } from '../lib/api';
import { useStore } from '../store';
import { Avatar, Button, Icon, formatTime } from '../components/ui';

export function AdminPage() {
  const user = useStore((s) => s.user)!;
  const nav = useNavigate();
  const location = window.location.pathname;
  const section = location.split('/')[2] || 'overview';

  if (!user.is_admin) {
    return (
      <div className="flex flex-1 items-center justify-center bg-chat">
        <div className="text-center">
          <Icon name="ban" size={48} className="mx-auto text-red" />
          <div className="mt-3 text-[20px] font-bold text-txt-head">Admin access required</div>
          <div className="mt-1 text-[15px] text-txt-muted">You do not have permission to view this page.</div>
          <Button className="mt-4" onClick={() => nav('/channels/@me')}>Back to app</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-chat">
      <div className="mx-auto max-w-[900px] px-8 py-10">
        {section === 'overview' && <Overview />}
        {section === 'users' && <Users />}
        {section === 'reports' && <Reports />}
      </div>
    </div>
  );
}

function Overview() {
  const [stats, setStats] = useState<any>(null);
  useEffect(() => { api('/admin/stats').then(setStats); }, []);
  if (!stats) return <div className="text-[15px] text-txt-muted">Loading…</div>;
  const cards = [
    { label: 'Registered users', value: stats.users, icon: 'members', color: '#5865f2' },
    { label: 'Servers', value: stats.servers, icon: 'crown', color: '#23a55a' },
    { label: 'Channels', value: stats.channels, icon: 'hash', color: '#00a8fc' },
    { label: 'Messages sent', value: stats.messages, icon: 'forum', color: '#f0b232' },
    { label: 'Active invites', value: stats.invites, icon: 'invite', color: '#eb459e' },
    { label: 'Open reports', value: stats.reports_open, icon: 'flag', color: '#f23f43' },
  ];
  return (
    <>
      <h1 className="mb-1 text-[24px] font-bold text-txt-head">Instance Overview</h1>
      <p className="mb-6 text-[15px] text-txt-muted">Live statistics for this Discord Reforge deployment.</p>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {cards.map((c) => (
          <div key={c.label} className="rounded-[8px] bg-panel p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full" style={{ background: `${c.color}22`, color: c.color }}>
                <Icon name={c.icon} size={20} />
              </div>
              <div>
                <div className="text-[28px] font-bold leading-none text-txt-head">{c.value}</div>
                <div className="text-[14px] text-txt-muted">{c.label}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-8 rounded-[8px] bg-panel p-4 text-[14px] text-txt-muted">
        <b className="text-txt">Instance admin tools:</b> manage users from the Users tab (disable abusive accounts), triage safety reports from the Reports tab, and audit messages through message reports. The first registered account on an instance is automatically the admin.
      </div>
    </>
  );
}

function Users() {
  const [users, setUsers] = useState<User[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => { api(`/admin/users?q=${encodeURIComponent(q)}`).then((r) => setUsers(r.users)); }, [q]);

  return (
    <>
      <h1 className="mb-1 text-[24px] font-bold text-txt-head">Users</h1>
      <p className="mb-4 text-[15px] text-txt-muted">{users.length} users registered on this instance.</p>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by username or email…"
        className="mb-4 w-full rounded bg-tertiary px-3 py-2.5 text-[15px] text-txt outline-none placeholder:text-txt-faint"
      />
      <div className="rounded-[8px] bg-panel p-2">
        {users.map((u) => (
          <div key={u.id} className="flex items-center gap-3 border-b border-white/5 px-3 py-2.5 last:border-b-0">
            <Avatar user={u} size={36} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[15px] font-medium text-txt">
                {u.display_name}
                {u.is_admin && <span className="rounded bg-brand/20 px-1.5 py-0.5 text-[11px] text-brand">admin</span>}
                {u.disabled && <span className="rounded bg-red/20 px-1.5 py-0.5 text-[11px] text-red">disabled</span>}
              </div>
              <div className="text-[13px] text-txt-muted">@{u.username} · {u.email} · joined {formatTime(u.created_at || 0)}</div>
            </div>
            {!u.is_admin && (
              <Button size="sm" variant={u.disabled ? 'success' : 'danger'} onClick={async () => {
                await api(`/admin/users/${u.id}/disable`, 'POST', { disabled: !u.disabled });
                setUsers(users.map((x) => (x.id === u.id ? { ...x, disabled: !u.disabled } : x)));
              }}>{u.disabled ? 'Enable' : 'Disable'}</Button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

function Reports() {
  const [reports, setReports] = useState<any[]>([]);
  useEffect(() => { api('/admin/reports').then((r) => setReports(r.reports)); }, []);
  const badge = (status: string) => ({
    open: 'bg-yellow/20 text-yellow', resolved: 'bg-green/20 text-green', dismissed: 'bg-white/10 text-txt-muted',
  } as Record<string, string>)[status] || 'bg-white/10 text-txt-muted';

  return (
    <>
      <h1 className="mb-1 text-[24px] font-bold text-txt-head">Safety Reports</h1>
      <p className="mb-4 text-[15px] text-txt-muted">Reports filed by users against messages, accounts or servers.</p>
      <div className="rounded-[8px] bg-panel p-2">
        {reports.length === 0 && <div className="p-6 text-center text-[15px] text-txt-muted">No reports filed. All quiet! 🎉</div>}
        {reports.map((r) => (
          <div key={r.id} className="border-b border-white/5 px-3 py-3 last:border-b-0">
            <div className="flex items-center gap-2">
              <span className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${badge(r.status)}`}>{r.status}</span>
              <span className="text-[14px] font-semibold uppercase text-txt-muted">{r.target_type}</span>
              <code className="text-[12px] text-txt-faint">{r.target_id}</code>
              <span className="flex-1" />
              <span className="text-[12px] text-txt-faint">{formatTime(r.created_at)}</span>
            </div>
            <div className="mt-1.5 text-[15px] text-txt">{r.reason}</div>
            <div className="mt-1 text-[13px] text-txt-muted">Reported by {r.reporter_name || r.reporter_display || 'a user'}</div>
            {r.status === 'open' && (
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={async () => {
                  await api(`/admin/reports/${r.id}/resolve`, 'POST', { status: 'resolved' });
                  setReports(reports.map((x) => (x.id === r.id ? { ...x, status: 'resolved' } : x)));
                }}>Resolve</Button>
                <Button size="sm" variant="secondary" onClick={async () => {
                  await api(`/admin/reports/${r.id}/resolve`, 'POST', { status: 'dismissed' });
                  setReports(reports.map((x) => (x.id === r.id ? { ...x, status: 'dismissed' } : x)));
                }}>Dismiss</Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
