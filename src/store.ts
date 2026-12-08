import { create } from 'zustand';
import { api, type SelfUser, type ServerData, type Server, type DMChannel, type FriendEntry, type Message, type ReadState, type Channel, type User, type Member } from './lib/api';
import { gateway } from './lib/gateway';
import { voice } from './lib/voice';

export interface Settings {
  appearance?: { theme?: string; font_scale?: number; message_display?: 'cozy' | 'compact' };
  notifications?: { sounds?: boolean; browser_notifications?: boolean; notify_mentions_only?: boolean };
  privacy?: { dm_from_servers?: 'friends' | 'server_members' | 'everyone' };
  voice?: { muted?: boolean; deafened?: boolean; input_volume?: number; output_volume?: number; input_device?: string; output_device?: string };
  accessibility?: { reduce_motion?: boolean; saturation?: boolean };
  advanced?: { dev_mode?: boolean; debug_ws?: boolean };
  language?: string;
  keybinds?: Record<string, string>;
}

interface StoreState {
  booted: boolean;
  user: SelfUser | null;
  settings: Settings;
  wsStatus: 'connecting' | 'connected' | 'disconnected';

  servers: Server[];
  serverData: Record<string, ServerData>;
  dmChannels: DMChannel[];
  friends: FriendEntry[];
  blockedIds: Set<string>;
  readStates: Record<string, ReadState>;
  presence: Record<string, string>;
  typing: Record<string, Record<string, { at: number; name: string }>>;

  messages: Record<string, Message[]>;       // key: channelId or threadId
  messagesLoaded: Record<string, boolean>;
  messagesHasMore: Record<string, boolean>;

  currentChannelId: string | null;
  memberListOpen: boolean;
  threadPanelMessageId: string | null;       // reply message id whose thread is open
  searchOpen: boolean;
  pinsOpen: boolean;
  inboxOpen: boolean;
  quickSwitcherOpen: boolean;
  settingsModal: null | string;              // user settings section id, '' = closed
  serverSettingsModal: null | string;        // server settings section id

  voice: { channelId: string | null; self_mute: boolean; self_deaf: boolean; self_video: boolean; self_stream: boolean; connected: boolean };
  remoteStreams: Record<string, MediaStream>;
  voiceVideos: Record<string, MediaStream>;
  localVideo: MediaStream | null;
  speaking: Record<string, boolean>;
  voiceStatesByChannel: Record<string, { user_id: string; state: any }[]>; // channelId -> states (from WS)
  voiceStatesByUser: Record<string, string>; // userId -> channelId
  threadRevisions: Record<string, number>;   // channel -> bump when threads change
  pendingVerifyLink: string | null;          // sandbox: verification link from registration

  setRemoteStream: (userId: string, stream: MediaStream) => void;
  setRoute: (channelId: string | null) => void;
  boot: () => Promise<void>;
  refreshServer: (serverId: string) => Promise<void>;
  refreshDMs: () => Promise<void>;
  refreshFriends: () => Promise<void>;
  refreshReadStates: () => Promise<void>;
  logout: () => Promise<void>;
}

export const useStore = create<StoreState>((set, get) => ({
  booted: false,
  user: null,
  settings: {},
  wsStatus: 'disconnected',
  servers: [],
  serverData: {},
  dmChannels: [],
  friends: [],
  blockedIds: new Set(),
  readStates: {},
  presence: {},
  typing: {},
  messages: {},
  messagesLoaded: {},
  messagesHasMore: {},
  currentChannelId: null,
  memberListOpen: true,
  threadPanelMessageId: null,
  searchOpen: false,
  pinsOpen: false,
  inboxOpen: false,
  quickSwitcherOpen: false,
  settingsModal: null,
  serverSettingsModal: null,
  voice: { channelId: null, self_mute: false, self_deaf: false, self_video: false, self_stream: false, connected: false },
  remoteStreams: {},
  voiceVideos: {},
  localVideo: null,
  speaking: {},
  voiceStatesByChannel: {},
  voiceStatesByUser: {},
  threadRevisions: {},
  pendingVerifyLink: null,

  setRemoteStream: (userId, stream) => set((s) => ({ remoteStreams: { ...s.remoteStreams, [userId]: stream } })),

  setRoute: (channelId) => set({ currentChannelId: channelId }),

  boot: async () => {
    try {
      const me = await api<{ user: SelfUser; settings: Settings }>('/me');
      document.documentElement.classList.toggle('light', me.user.theme === 'light');
      set({ user: me.user, settings: me.settings || {} });
      gateway.onStatusChange = (s) => set({ wsStatus: s });
      registerGatewayHandlers(set, get);
      gateway.connect();
      const [{ servers }, { channels: dms }, { friends }, { states }, blocks] = await Promise.all([
        api<{ servers: Server[] }>('/users/@me/servers').catch(() => ({ servers: [] as Server[] })),
        api<{ channels: DMChannel[] }>('/users/@me/channels').catch(() => ({ channels: [] })),
        api<{ friends: FriendEntry[] }>('/users/@me/friends').catch(() => ({ friends: [] })),
        api<{ states: ReadState[] }>('/read-states').catch(() => ({ states: [] })),
        api<{ blocks: { blocked_id: string }[] }>('/users/@me/blocks').catch(() => ({ blocks: [] as { blocked_id: string }[] })),
      ]);
      // bootstrap each server's data
      const serverData: Record<string, ServerData> = {};
      await Promise.all(servers.map(async (s) => {
        try { serverData[s.id] = await api<ServerData>(`/servers/${s.id}`); } catch { /* left server meanwhile */ }
      }));
      set({
        servers: servers.filter((s) => serverData[s.id]),
        serverData,
        dmChannels: dms,
        friends,
        readStates: Object.fromEntries(states.map((r) => [r.channel_id, r])),
        blockedIds: new Set((blocks as { blocks: { blocked_id: string }[] }).blocks.map((b: { blocked_id: string }) => b.blocked_id)),
        booted: true,
      });
      // rejoin voice after reload
      const savedVoice = localStorage.getItem('reforge_voice_channel');
      if (savedVoice) voice.join(savedVoice).catch(() => {});
    } catch (e: any) {
      if (e?.status === 401) location.href = '/login';
      throw e;
    }
  },

  refreshServer: async (serverId) => {
    const sd = await api<ServerData>(`/servers/${serverId}`);
    set((s) => ({ serverData: { ...s.serverData, [serverId]: sd }, servers: s.servers.some(x => x.id === serverId) ? s.servers : [...s.servers, sd.server] }));
  },

  refreshDMs: async () => {
    const { channels } = await api<{ channels: DMChannel[] }>('/users/@me/channels');
    set({ dmChannels: channels });
  },

  refreshFriends: async () => {
    const [{ friends }, { blocks }] = await Promise.all([
      api<{ friends: FriendEntry[] }>('/users/@me/friends'),
      api<{ blocks: { blocked_id: string }[] }>('/users/@me/blocks'),
    ]);
    set({ friends, blockedIds: new Set(blocks.map((b) => b.blocked_id)) });
  },

  refreshReadStates: async () => {
    const { states } = await api<{ states: ReadState[] }>('/read-states');
    set({ readStates: Object.fromEntries(states.map((r) => [r.channel_id, r])) });
  },

  logout: async () => {
    voice.leave();
    gateway.disconnect();
    await api('/auth/logout', 'POST', {}).catch(() => {});
    localStorage.removeItem('reforge_voice_channel');
    location.href = '/login';
  },
}));

// wait for boot to define these message helpers used by gateway handlers

// ---------- gateway event wiring ----------
type SetFn = (partial: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;

function playNotificationSound() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 880; g.gain.value = 0.04;
    o.start();
    o.stop(ctx.currentTime + 0.15);
    setTimeout(() => ctx.close(), 300);
  } catch { /* ignore */ }
}

function notifyBrowser(title: string, body: string) {
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try { new Notification(title, { body, icon: '/favicon.svg' }); } catch { /* ignore */ }
  }
}

function registerGatewayHandlers(set: SetFn, get: () => StoreState) {
  const registered = (gateway as any)._registered;
  if (registered) return;
  (gateway as any)._registered = true;

  gateway.on('READY', (d) => {
    const presence: Record<string, string> = {};
    d.presences.forEach((p: any) => { presence[p.user_id] = p.status; });
    set({ presence });
    // resume voice room sync
    const room = d.voice_rooms?.[voice.channelId || ''];
    if (room && voice.channelId) voice.roomSync(room);
  });

  gateway.on('PRESENCE_UPDATE', (d) => {
    set((s) => ({ presence: { ...s.presence, [d.user_id]: d.status } }));
  });

  gateway.on('USER_UPDATE', (d) => {
    set((s) => {
      const serverData = { ...s.serverData };
      for (const [sid, sd] of Object.entries(serverData)) {
        const idx = sd.members.findIndex((m) => m.user_id === d.user.id);
        if (idx >= 0) {
          const members = [...sd.members];
          members[idx] = { ...members[idx], ...d.user, display_name: d.user.display_name || d.user.username };
          serverData[sid] = { ...sd, members };
        }
      }
      return { serverData, ...(s.user?.id === d.user.id ? { user: { ...s.user, ...d.user } } : {}) };
    });
  });

  gateway.on('TYPING_START', (d) => {
    set((s) => ({
      typing: { ...s.typing, [d.channel_id]: { ...(s.typing[d.channel_id] || {}), [d.user_id]: { at: d.at, name: d.display_name } } },
    }));
    // auto-expire
    setTimeout(() => {
      set((s) => {
        const forCh = { ...(s.typing[d.channel_id] || {}) };
        const entry = forCh[d.user_id];
        if (entry && Date.now() - entry.at >= 8000) delete forCh[d.user_id];
        return { typing: { ...s.typing, [d.channel_id]: forCh } };
      });
    }, 8100);
  });

  gateway.on('READ_UPDATE', (d) => {
    set((s) => {
      const cur = s.readStates[d.channel_id];
      const next = {
        ...cur,
        channel_id: d.channel_id,
        last_read: d.last_read !== undefined ? d.last_read : cur?.last_read || '',
        mention_count: d.mention_bump ? (cur?.mention_count || 0) + 1 : 0,
      };
      return { readStates: { ...s.readStates, [d.channel_id]: next } };
    });
  });

  gateway.on('MESSAGE_CREATE', (d) => {
    const { message } = d;
    const st = get();
    const isCurrent = st.currentChannelId === message.channel_id;
    const listKey = message.thread_id || message.channel_id;
    set((s) => {
      const list = s.messages[listKey];
      const messages = list
        ? { ...s.messages, [listKey]: [...list.filter((m) => m.id !== message.id), message] }
        : s.messages;
      // dm preview update
      let dmChannels = s.dmChannels;
      if (message.channel_id.startsWith('') || !message.channel_id) dmChannels = s.dmChannels;
      return { messages };
    });
    if (!isCurrent) {
      // unread badge for dms and mentions
      const rs = get().readStates[message.channel_id];
      const mentionsMe = message.mention_ids?.includes(get().user!.id) || message.mention_everyone;
      const isDM = get().dmChannels.some((c) => c.id === message.channel_id);
      if (mentionsMe || isDM) {
        set((s) => ({
          readStates: { ...s.readStates, [message.channel_id]: { ...(rs || {} as any), channel_id: message.channel_id, last_read: rs?.last_read || '', mention_count: (rs?.mention_count || 0) + 1 } },
        }));
        if (get().settings.notifications?.sounds !== false) playNotificationSound();
        if (get().settings.notifications?.browser_notifications && document.hidden) {
          notifyBrowser(`${message.author.display_name} (${message.channel_name || 'DM'})`, message.content.slice(0, 120) || 'Sent an attachment');
        }
      }
      if (isDM) get().refreshDMs();
    } else {
      // mark read
      gateway.send('READ', { channel_id: message.channel_id, message_id: message.id });
    }
    // typing indicator cleanup for author
    set((s) => {
      const forCh = { ...(s.typing[message.channel_id] || {}) };
      delete forCh[message.author.id];
      return { typing: { ...s.typing, [message.channel_id]: forCh } };
    });
    // refresh thread metadata on parent message
    if (!message.thread_id && message.channel_id) {
      // THREAD_UPDATE events handle thread lists; also refresh thread count on the parent message lazily
    }
  });

  gateway.on('MESSAGE_UPDATE', (d) => {
    const { message } = d;
    set((s) => {
      const listKey = message.thread_id || message.channel_id;
      const list = s.messages[listKey];
      if (!list) return {};
      return { messages: { ...s.messages, [listKey]: list.map((m) => (m.id === message.id ? { ...m, ...message } : m)) } };
    });
  });

  gateway.on('MESSAGE_DELETE', (d) => {
    set((s) => {
      const listKey = d.thread_id || d.channel_id;
      const list = s.messages[listKey];
      if (!list) return {};
      return { messages: { ...s.messages, [listKey]: list.filter((m) => m.id !== d.id) } };
    });
  });

  gateway.on('REACTION_UPDATE', (d) => {
    set((s) => {
      const messages = { ...s.messages };
      for (const [key, list] of Object.entries(messages)) {
        const idx = list.findIndex((m) => m.id === d.message_id);
        if (idx >= 0) {
          const next = [...list];
          next[idx] = { ...next[idx], reactions: d.reactions };
          messages[key] = next;
        }
      }
      return { messages };
    });
  });

  gateway.on('SERVER_UPDATE', (d) => {
    set((s) => {
      const servers = s.servers.map((x) => (x.id === d.server.id ? { ...x, ...d.server } : x));
      const serverData = { ...s.serverData };
      if (serverData[d.server.id]) serverData[d.server.id] = { ...serverData[d.server.id], server: { ...serverData[d.server.id].server, ...d.server } };
      return { servers, serverData };
    });
  });

  gateway.on('SERVER_SYNC', (d) => {
    get().refreshServer(d.server_id);
  });

  gateway.on('SERVER_DELETE', (d) => {
    set((s) => ({
      servers: s.servers.filter((x) => x.id !== d.server_id),
      serverData: Object.fromEntries(Object.entries(s.serverData).filter(([k]) => k !== d.server_id)),
    }));
  });

  gateway.on('SERVER_MEMBERSHIP_END', (d) => {
    set((s) => ({
      servers: s.servers.filter((x) => x.id !== d.server_id),
      serverData: Object.fromEntries(Object.entries(s.serverData).filter(([k]) => k !== d.server_id)),
    }));
  });

  gateway.on('CHANNEL_CREATE', (d) => {
    set((s) => {
      const sd = s.serverData[d.server_id];
      if (!sd) return {};
      if (sd.channels.some((c) => c.id === d.channel.id)) return {};
      return { serverData: { ...s.serverData, [d.server_id]: { ...sd, channels: [...sd.channels, d.channel] } } };
    });
  });

  gateway.on('CHANNEL_UPDATE', (d) => {
    set((s) => {
      const sd = s.serverData[d.server_id];
      if (!sd) return {};
      return { serverData: { ...s.serverData, [d.server_id]: { ...sd, channels: sd.channels.map((c) => (c.id === d.channel.id ? { ...c, ...d.channel } : c)) } } };
    });
  });

  gateway.on('CHANNEL_DELETE', (d) => {
    set((s) => {
      const sd = s.serverData[d.server_id];
      if (!sd) return {};
      return { serverData: { ...s.serverData, [d.server_id]: { ...sd, channels: sd.channels.filter((c) => c.id !== d.channel_id) } } };
    });
  });

  gateway.on('CHANNEL_ACL_UPDATE', (d) => {
    get().refreshServer(d.server_id);
  });

  gateway.on('CATEGORY_CREATE', (d) => {
    set((s) => {
      const sd = s.serverData[d.server_id];
      if (!sd || sd.categories.some((c) => c.id === d.category.id)) return {};
      return { serverData: { ...s.serverData, [d.server_id]: { ...sd, categories: [...sd.categories, d.category] } } };
    });
  });
  gateway.on('CATEGORY_UPDATE', (d) => {
    set((s) => {
      const sd = s.serverData[d.server_id];
      if (!sd) return {};
      return { serverData: { ...s.serverData, [d.server_id]: { ...sd, categories: sd.categories.map((c) => (c.id === d.category.id ? { ...c, ...d.category } : c)) } } };
    });
  });
  gateway.on('CATEGORY_DELETE', (d) => {
    set((s) => {
      const sd = s.serverData[d.server_id];
      if (!sd) return {};
      return { serverData: { ...s.serverData, [d.server_id]: { ...sd, categories: sd.categories.filter((c) => c.id !== d.category_id), channels: sd.channels.map((c) => (c.category_id === d.category_id ? { ...c, category_id: null } : c)) } } };
    });
  });

  gateway.on('ROLE_UPDATE', (d) => {
    set((s) => {
      const sd = s.serverData[d.server_id];
      if (!sd) return {};
      return { serverData: { ...s.serverData, [d.server_id]: { ...sd, roles: d.roles } } };
    });
  });

  gateway.on('MEMBER_ADD', (d) => {
    get().refreshServer(d.server_id).catch(() => {});
  });

  gateway.on('MEMBER_REMOVE', (d) => {
    set((s) => {
      const sd = s.serverData[d.server_id];
      if (!sd) return {};
      return { serverData: { ...s.serverData, [d.server_id]: { ...sd, members: sd.members.filter((m) => m.user_id !== d.user_id) } } };
    });
  });

  gateway.on('MEMBER_UPDATE', (d) => {
    set((s) => {
      const sd = s.serverData[d.server_id];
      if (!sd) return {};
      let members = sd.members;
      const idx = members.findIndex((m) => m.user_id === d.user_id);
      if (d.roles) {
        if (idx >= 0) {
          members = [...members];
          members[idx] = { ...members[idx], ...(d.nickname !== undefined ? { nickname: d.nickname } : {}), ...(d.timeout_until !== undefined ? { timeout_until: d.timeout_until } : {}) };
        }
        const sdNext = { ...sd, members };
        if (d.user_id === s.user!.id) sdNext.my_member = { ...sd.my_member, roles: d.roles, ...(d.nickname !== undefined ? { nickname: d.nickname } : {}) };
        return { serverData: { ...s.serverData, [d.server_id]: sdNext } };
      }
      if (idx >= 0 && (d.nickname !== undefined || d.timeout_until !== undefined)) {
        members = [...members];
        members[idx] = { ...members[idx], ...(d.nickname !== undefined ? { nickname: d.nickname } : {}), ...(d.timeout_until !== undefined ? { timeout_until: d.timeout_until } : {}) };
      }
      return { serverData: { ...s.serverData, [d.server_id]: { ...sd, members } } };
    });
  });

  gateway.on('THREAD_UPDATE', (d) => {
    // refresh the channel's thread list lazily: bump a counter the UI watches
    set((s) => ({ threadRevisions: { ...s.threadRevisions, [d.channel_id]: (s.threadRevisions[d.channel_id] || 0) + 1 } }));
  });

  gateway.on('EMOJI_UPDATE', (d) => {
    get().refreshServer(d.server_id).catch(() => {});
  });

  gateway.on('FRIEND_REQUEST', () => {
    get().refreshFriends();
  });
  gateway.on('FRIEND_UPDATE', () => {
    get().refreshFriends();
  });

  gateway.on('DM_UPDATE', () => {
    get().refreshDMs();
  });

  // voice
  gateway.on('VOICE_ROOM', (d) => {
    voice.roomSync(d.room);
  });
  gateway.on('VOICE_PEER_JOIN', (d) => {
    voice.peerJoined(d.user_id);
  });
  gateway.on('VOICE_PEER_LEAVE', (d) => {
    voice.peerLeft(d.user_id);
  });
  gateway.on('VOICE_SIGNAL', (d) => {
    voice.handleSignal(d.from_user, d.data);
  });
  gateway.on('VOICE_STATES', (d) => {
    set((s) => {
      const voiceStatesByChannel = { ...s.voiceStatesByChannel, [d.channel_id]: d.states };
      const voiceStatesByUser: Record<string, string> = {};
      for (const [cid, states] of Object.entries(voiceStatesByChannel)) {
        (states as any[]).forEach((st) => { voiceStatesByUser[st.user_id] = cid; });
      }
      return { voiceStatesByChannel, voiceStatesByUser };
    });
  });
  gateway.on('VOICE_LEFT', () => {
    voice.leave(true);
  });
}
