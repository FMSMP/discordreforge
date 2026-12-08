import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal, TextField, Icon, Avatar } from '../components/ui';
import { useStore } from '../store';
import { ServerIcon } from '../components/ui';

export function QuickSwitcher({ onClose, nav }: { onClose: () => void; nav: (p: string) => void }) {
  const servers = useStore((s) => s.servers);
  const serverData = useStore((s) => s.serverData);
  const dmChannels = useStore((s) => s.dmChannels);
  const user = useStore((s) => s.user)!;
  const friends = useStore((s) => s.friends);
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: { type: 'channel' | 'server' | 'dm' | 'friend'; id: string; label: string; sub: string; path: string; icon?: React.ReactNode }[] = [];
    for (const srv of servers) {
      if (!q || srv.name.toLowerCase().includes(q)) {
        out.push({ type: 'server', id: srv.id, label: srv.name, sub: 'Server', path: `/channels/${srv.id}`, icon: <div className="h-6 w-6 overflow-hidden rounded-full"><ServerIcon server={srv} size={24} /></div> });
      }
      const sd = serverData[srv.id];
      if (!sd) continue;
      for (const ch of sd.channels) {
        if (q && !ch.name.includes(q.replace('#', ''))) continue;
        out.push({ type: 'channel', id: ch.id, label: `${ch.type === 'voice' ? '🔊' : '#'} ${ch.name}`, sub: srv.name, path: `/channels/${srv.id}/${ch.id}`, icon: <Icon name={ch.type === 'voice' ? 'volume' : 'hash'} size={20} className="text-txt-faint" /> });
      }
    }
    for (const dm of dmChannels) {
      const other = dm.recipients.find((r) => r.id !== user.id) || dm.recipients[0];
      const label = dm.type === 'dm' ? other?.display_name || other?.username : dm.display_name;
      if (q && !label.toLowerCase().includes(q)) continue;
      out.push({ type: 'dm', id: dm.id, label: `@ ${label}`, sub: dm.type === 'dm' ? 'Direct Message' : 'Group', path: `/channels/@me/${dm.id}`, icon: <Avatar user={other} size={22} /> });
    }
    for (const f of friends) {
      if (f.state !== 'accepted') continue;
      if (q && !f.user.display_name.toLowerCase().includes(q) && !f.user.username.includes(q)) continue;
      out.push({ type: 'friend', id: f.user.id, label: f.user.display_name, sub: 'Message', path: '', icon: <Avatar user={f.user} size={22} /> });
    }
    return out.slice(0, 24);
  }, [query, servers, serverData, dmChannels, friends, user]);

  const go = async (r: typeof results[number]) => {
    onClose();
    if (r.type === 'friend') {
      // open or create a DM
      const { api } = await import('../lib/api');
      const res = await api<{ channel: { id: string } }>('/users/@me/channels', 'POST', { recipient_ids: [r.id], type: 'dm' });
      nav(`/channels/@me/${res.channel.id}`);
    } else {
      nav(r.path);
    }
  };

  const [selected, setSelected] = useState(0);
  useEffect(() => { setSelected(0); }, [query]);

  return (
    <Modal open onClose={onClose} dismissable>
      <div className="p-4">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSelected((s) => Math.min(s + 1, results.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSelected((s) => Math.max(s - 1, 0)); }
            if (e.key === 'Enter' && results[selected]) { e.preventDefault(); go(results[selected]); }
          }}
          placeholder="Where would you like to go?"
          className="w-full rounded bg-tertiary px-3 py-2.5 text-[16px] text-txt outline-none placeholder:text-txt-faint"
        />
        <div className="mt-3 max-h-[320px] overflow-y-auto">
          {results.map((r, i) => (
            <button
              key={`${r.type}-${r.id}`}
              className={`flex w-full items-center gap-2.5 rounded px-2 py-1.5 text-left ${i === selected ? 'bg-hover' : 'hover:bg-hover/60'}`}
              onClick={() => go(r)}
              onMouseEnter={() => setSelected(i)}
            >
              <span className="flex h-6 w-6 items-center justify-center">{r.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] text-txt">{r.label}</span>
                <span className="block truncate text-[12px] text-txt-faint">{r.sub}</span>
              </span>
            </button>
          ))}
          {results.length === 0 && <div className="py-8 text-center text-[15px] text-txt-muted">No results. Try a server, channel or friend name.</div>}
        </div>
        <div className="mt-2 flex gap-4 border-t border-white/10 pt-2 text-[12px] text-txt-faint">
          <span><b className="text-txt-muted">↑↓</b> navigate</span>
          <span><b className="text-txt-muted">Enter</b> open</span>
          <span><b className="text-txt-muted">Esc</b> close</span>
        </div>
      </div>
    </Modal>
  );
}
