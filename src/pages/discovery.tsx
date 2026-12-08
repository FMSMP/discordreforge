import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useStore } from '../store';
import { Button, Icon, ReforgeLogo, ServerIcon } from '../components/ui';

export function DiscoveryPage() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [servers, setServers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const refreshServer = useStore((s) => s.refreshServer);

  useEffect(() => {
    setLoading(true);
    api<{ servers: any[] }>(`/discovery${q ? `?q=${encodeURIComponent(q)}` : ''}`)
      .then((r) => setServers(r.servers))
      .finally(() => setLoading(false));
  }, [q]);

  const join = async (serverId: string) => {
    const res = await api<{ server_id: string; already_member?: boolean }>(`/discovery/${serverId}/join`, 'POST', {});
    if (!res.already_member) await refreshServer(serverId);
    nav(`/channels/${serverId}`);
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-chat">
      <div className="border-b border-black/20 bg-chat px-4 py-5 shadow-sm sm:px-6 sm:py-6">
        <div className="flex items-center gap-3">
          <button
            className="-ml-1 rounded p-1.5 text-txt-muted hover:bg-hover hover:text-txt md:hidden"
            onClick={() => useStore.setState({ mobileNavOpen: true })}
            aria-label="Open navigation"
          >
            <Icon name="menu" size={22} />
          </button>
          <Icon name="compass" size={28} className="shrink-0 text-txt-muted" />
          <h1 className="text-[18px] font-bold leading-tight text-txt-head sm:text-[24px]">Find your community on Discord Reforge</h1>
        </div>
        <div className="mt-4 max-w-[640px]">
          <div className="flex items-center gap-2 rounded-[8px] bg-tertiary px-3 py-3">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search public servers…"
              className="w-full bg-transparent text-[16px] text-txt outline-none placeholder:text-txt-faint"
            />
            <Icon name="search" size={18} className="text-txt-faint" />
          </div>
        </div>
      </div>
      <div className="p-6">
        {loading ? (
          <div className="py-16 text-center text-[15px] text-txt-muted">Loading servers…</div>
        ) : servers.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <ReforgeLogo size={64} />
            <div className="text-[17px] font-semibold text-txt-head">No public servers yet</div>
            <div className="max-w-[440px] text-[15px] text-txt-muted">
              Public servers marked "Public" by their owners appear here. Create one from the + button on the left!
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {servers.map((s) => (
              <div key={s.id} className="overflow-hidden rounded-[8px] bg-panel">
                <div className="h-[105px]" style={{ background: s.banner ? `url(/uploads/${s.banner}) center/cover` : '#5865f2' }} />
                <div className="-mt-[38px] flex flex-col items-center px-4 pb-5">
                  <div className="h-[68px] w-[68px] overflow-hidden rounded-full border-[6px] border-panel">
                    <ServerIcon server={s} size={56} />
                  </div>
                  <div className="mt-2 text-[17px] font-bold text-txt-head">{s.name}</div>
                  <div className="mt-1 min-h-[40px] text-center text-[14px] text-txt-muted">{s.description || 'No description'}</div>
                  <div className="mt-2 flex items-center gap-1.5 text-[13px] text-txt-muted">
                    <span className="h-2 w-2 rounded-full bg-green" /> {s.member_count} member{s.member_count === 1 ? '' : 's'}
                  </div>
                  <Button className="mt-3 w-full" onClick={() => join(s.id)}>Join Server</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
