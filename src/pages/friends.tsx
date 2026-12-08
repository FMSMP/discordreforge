import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useStore } from '../store';
import { gateway } from '../lib/gateway';
import { Avatar, Button, Icon, PresenceDot, TextField, Tooltip, useContextMenu } from '../components/ui';

type Tab = 'online' | 'all' | 'pending' | 'blocked' | 'add';

export function FriendsPage() {
  const user = useStore((s) => s.user)!;
  const friends = useStore((s) => s.friends);
  const blockedIds = useStore((s) => s.blockedIds);
  const dmChannels = useStore((s) => s.dmChannels);
  const refreshFriends = useStore((s) => s.refreshFriends);
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>('online');
  const [query, setQuery] = useState('');
  const [addName, setAddName] = useState('');
  const [addMsg, setAddMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ctx = useContextMenu();

  const accepted = friends.filter((f) => f.state === 'accepted');
  const online = accepted.filter((f) => (useStore.getState().presence[f.user.id] || 'offline') !== 'offline');
  const pending = friends.filter((f) => f.state === 'pending');
  const incoming = pending.filter((f) => f.incoming);
  const outgoing = pending.filter((f) => !f.incoming);
  const blocked = [...blockedIds].map((id) => friends.find((f) => f.user.id === id)?.user).filter(Boolean) as any[];

  const sendRequest = async () => {
    setAddMsg(null);
    try {
      await api('/users/@me/friends', 'POST', { username: addName.replace(/^@/, '') });
      setAddMsg({ ok: true, text: `Friend request sent to @${addName.replace(/^@/, '')}` });
      setAddName('');
      refreshFriends();
    } catch (e: any) {
      setAddMsg({ ok: false, text: e.message });
    }
  };

  const openDM = async (userId: string) => {
    const res = await api<{ channel: { id: string } }>('/users/@me/channels', 'POST', { recipient_ids: [userId], type: 'dm' });
    nav(`/channels/@me/${res.channel.id}`);
  };

  const accept = async (userId: string) => { await api(`/users/@me/friends/${userId}/accept`, 'PUT', {}); refreshFriends(); };
  const remove = async (userId: string) => { await api(`/users/@me/friends/${userId}`, 'DELETE'); refreshFriends(); };
  const block = async (userId: string) => { await api(`/users/@me/blocks/${userId}`, 'POST', {}); refreshFriends(); };
  const unblock = async (userId: string) => { await api(`/users/@me/blocks/${userId}`, 'DELETE', {}); refreshFriends(); };

  const list = useMemo(() => {
    if (tab === 'online') return online;
    if (tab === 'all') return accepted;
    return [];
  }, [tab, friends]);

  const rows = query
    ? list.filter((f) => f.user.display_name.toLowerCase().includes(query.toLowerCase()))
    : list;

  const friendMenu = (userId: string) => [
    { label: 'Message', onClick: () => openDM(userId) },
    { separator: true },
    { label: 'Remove Friend', danger: true, onClick: () => remove(userId) },
    { label: 'Block', danger: true, onClick: () => block(userId) },
  ];

  return (
    <div className="flex min-h-0 flex-1 bg-chat">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* header */}
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-black/20 px-3 shadow-sm sm:px-4">
          <button
            className="-ml-1 rounded p-1.5 text-txt-muted hover:bg-hover hover:text-txt md:hidden"
            onClick={() => useStore.setState({ mobileNavOpen: true })}
            aria-label="Open navigation"
          >
            <Icon name="menu" size={22} />
          </button>
          <Icon name="people" size={22} className="text-txt-faint" />
          <span className="text-[16px] font-semibold text-txt-head">Friends</span>
          <div className="mx-2 h-6 w-px bg-white/10" />
          <div className="scrollbar-none flex flex-1 items-center gap-1 overflow-x-auto">
          {(['online', 'all', 'pending', 'blocked', 'add'] as Tab[]).map((t) => {
            const counts: Record<string, number> = { online: online.length, all: accepted.length, pending: pending.length, blocked: blocked.length };
            const activeTab = tab === t;
            if (t === 'add') {
              return (
                <button
                  key={t}
                  onClick={() => setTab('add')}
                  className={`rounded-[4px] px-2 py-0.5 text-[14px] font-medium ${activeTab ? 'bg-transparent text-txt-head' : 'text-green hover:bg-hover'}`}
                  style={activeTab ? { background: 'var(--brand)', color: 'white' } : {}}
                >
                  Add Friend
                </button>
              );
            }
            return (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`relative rounded-[4px] px-2 py-0.5 text-[14px] font-medium capitalize ${activeTab ? 'bg-active text-txt-head' : 'text-txt-muted hover:bg-hover hover:text-txt'}`}
              >
                {t === 'pending' && incoming.length > 0 ? `${t} (${incoming.length})` : `${t} ${counts[t] && counts[t] > 0 ? `(${counts[t]})` : ''}`}
              </button>
            );
          })}
          </div>
        </div>

        {/* body */}
        {tab === 'add' ? (
          <div className="p-8">
            <h2 className="text-[16px] font-bold uppercase tracking-wide text-txt-head">Add Friend</h2>
            <p className="mt-1 text-[15px] text-txt-muted">You can add friends with their username.</p>
            <div className="mt-4 flex items-center gap-2 rounded-[8px] bg-tertiary p-2">
              <input
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendRequest()}
                placeholder="Enter a username"
                className="flex-1 bg-transparent px-2 text-[15px] text-txt outline-none placeholder:text-txt-faint"
              />
              <Button disabled={!addName.trim()} onClick={sendRequest}>Send Friend Request</Button>
            </div>
            {addMsg && <div className={`mt-3 text-[14px] ${addMsg.ok ? 'text-green' : 'text-red'}`}>{addMsg.text}</div>}
          </div>
        ) : tab === 'pending' ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6">
            <div className="mb-2 text-[12px] font-bold uppercase text-txt-muted">Incoming — {incoming.length}</div>
            {incoming.map((f) => (
              <div key={f.user.id} className="group flex items-center gap-3 border-t border-white/5 py-3 first:border-t-0">
                <Avatar user={f.user} size={32} showStatus status={f.presence} />
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold text-txt">{f.user.display_name}</div>
                  <div className="text-[13px] text-txt-muted">@{f.user.username}</div>
                </div>
                <Tooltip label="Accept"><button className="rounded-full bg-panel p-2 text-txt hover:text-green" onClick={() => accept(f.user.id)}><Icon name="dblCheck" size={18} /></button></Tooltip>
                <Tooltip label="Reject"><button className="rounded-full bg-panel p-2 text-txt hover:text-red" onClick={() => remove(f.user.id)}><Icon name="x" size={18} /></button></Tooltip>
              </div>
            ))}
            <div className="mb-2 mt-6 text-[12px] font-bold uppercase text-txt-muted">Outgoing — {outgoing.length}</div>
            {outgoing.map((f) => (
              <div key={f.user.id} className="flex items-center gap-3 border-t border-white/5 py-3 first:border-t-0">
                <Avatar user={f.user} size={32} showStatus status={f.presence} />
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold text-txt">{f.user.display_name}</div>
                  <div className="text-[13px] text-txt-muted">Outgoing friend request</div>
                </div>
                <Tooltip label="Cancel"><button className="rounded-full bg-panel p-2 text-txt hover:text-red" onClick={() => remove(f.user.id)}><Icon name="x" size={18} /></button></Tooltip>
              </div>
            ))}
            {pending.length === 0 && <div className="py-10 text-center text-[15px] text-txt-muted">There are no pending friend requests. <span className="text-txt-faint">Here's wumpus waiting for new friends!</span></div>}
          </div>
        ) : tab === 'blocked' ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6">
            {blocked.length === 0 && <div className="py-10 text-center text-[15px] text-txt-muted">You haven't blocked anyone.</div>}
            {blocked.map((u) => (
              <div key={u.id} className="flex items-center gap-3 border-t border-white/5 py-3 first:border-t-0">
                <Avatar user={u} size={32} />
                <div className="min-w-0 flex-1 text-[15px] font-semibold text-txt">{u.display_name}</div>
                <Button size="sm" variant="secondary" onClick={() => unblock(u.id)}>Unblock</Button>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div className="px-3 pt-4 sm:px-6">
              <div className="flex items-center gap-2 rounded-[4px] bg-tertiary px-3 py-2">
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={tab === 'online' ? 'Search online friends' : 'Search friends'}
                  className="w-full bg-transparent text-[15px] text-txt outline-none placeholder:text-txt-faint"
                />
                <Icon name="search" size={16} className="text-txt-faint" />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6">
              <div className="mb-2 text-[12px] font-bold uppercase text-txt-muted">{tab === 'online' ? `Online — ${online.length}` : `All friends — ${accepted.length}`}</div>
              {rows.map((f) => (
                <div
                  key={f.user.id}
                  className="group -mx-2 flex cursor-pointer items-center gap-3 rounded-[8px] border-t border-white/5 py-2.5 px-2 hover:bg-hover first:border-t-0"
                  onClick={() => openDM(f.user.id)}
                  onContextMenu={(e) => ctx.open(e, friendMenu(f.user.id))}
                >
                  <Avatar user={f.user} size={32} showStatus status={f.presence} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[15px] font-semibold text-txt">{f.user.display_name}</span>
                      {f.user.custom_status && <span className="truncate text-[13px] text-txt-muted">— {f.user.custom_status}</span>}
                    </div>
                    <div className="text-[13px] capitalize text-txt-muted">
                      {f.presence === 'dnd' ? 'Do Not Disturb' : f.presence === 'idle' ? 'Idle' : f.presence === 'offline' ? 'Offline' : 'Online'}
                    </div>
                  </div>
                  <Tooltip label="Message"><button className="rounded-full bg-panel p-2 text-txt hover:text-green" onClick={(e) => { e.stopPropagation(); openDM(f.user.id); }}><Icon name="forum" size={18} /></button></Tooltip>
                  <Tooltip label="More">
                    <button className="rounded-full bg-panel p-2 text-txt hover:text-txt" onClick={(e) => { e.stopPropagation(); ctx.open(e, friendMenu(f.user.id)); }}><Icon name="menu" size={18} /></button>
                  </Tooltip>
                </div>
              ))}
              {rows.length === 0 && (
                <div className="py-16 text-center">
                  <div className="text-[17px] font-semibold text-txt-head">No one's around</div>
                  <div className="mt-1 text-[15px] text-txt-muted">
                    {accepted.length === 0 ? 'Add a friend from the "Add Friend" tab to get started!' : 'Your friends are all offline right now.'}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
      {/* Active now panel */}
      <div className="hidden w-[360px] shrink-0 border-l border-black/20 bg-chat xl:block">
        <div className="p-4">
          <div className="mb-2 text-[16px] font-bold text-txt-head">Active Now</div>
          {online.length === 0 ? (
            <div className="rounded-[8px] bg-panel p-6 text-center">
              <div className="text-[15px] font-semibold text-txt">It's quiet for now…</div>
              <div className="mt-1 text-[14px] text-txt-muted">When a friend starts an activity, we'll show it here!</div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {online.slice(0, 6).map((f) => (
                <button key={f.user.id} className="flex items-center gap-3 rounded-[8px] bg-panel p-3 text-left hover:bg-hover" onClick={() => openDM(f.user.id)}>
                  <Avatar user={f.user} size={36} showStatus status={f.presence} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-semibold text-txt">{f.user.display_name}</div>
                    <div className="truncate text-[13px] text-txt-muted">{f.user.custom_status || 'Online'}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
