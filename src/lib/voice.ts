import { gateway } from './gateway';
import { useStore } from '../store';

// Public STUN fallbacks. Google STUN is blocked on some networks (incl. Iran),
// so we carry several providers and allow a custom list via localStorage
// (reforge_ice_servers = JSON array of RTCIceServer).
const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.nextcloud.com:443' },
];

function iceServers(): RTCIceServer[] {
  try {
    const raw = localStorage.getItem('reforge_ice_servers');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) return parsed;
    }
  } catch { /* ignore */ }
  return DEFAULT_ICE_SERVERS;
}

// ---------------- synthesized sounds (no audio files needed — works offline / on filtered networks) ----------------
type SndName = 'message' | 'join' | 'leave' | 'mute' | 'unmute' | 'deafen' | 'undeafen' | 'connect' | 'disconnect' | 'success';

function playTone(ctx: AudioContext, freq: number, start: number, dur: number, vol = 0.08, type: OscillatorType = 'sine') {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, ctx.currentTime + start);
  g.gain.linearRampToValueAtTime(vol, ctx.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  o.connect(g); g.connect(ctx.destination);
  o.start(ctx.currentTime + start);
  o.stop(ctx.currentTime + start + dur + 0.05);
}

const SOUNDS: Record<SndName, (ctx: AudioContext) => void> = {
  message: (c) => { playTone(c, 660, 0, 0.09, 0.05); playTone(c, 880, 0.08, 0.14, 0.05); },
  join: (c) => { playTone(c, 440, 0, 0.1, 0.06); playTone(c, 660, 0.09, 0.12, 0.06); },
  leave: (c) => { playTone(c, 660, 0, 0.1, 0.05); playTone(c, 440, 0.09, 0.14, 0.05); },
  mute: (c) => playTone(c, 340, 0, 0.09, 0.06, 'triangle'),
  unmute: (c) => playTone(c, 560, 0, 0.09, 0.06, 'triangle'),
  deafen: (c) => { playTone(c, 340, 0, 0.08, 0.06, 'triangle'); playTone(c, 260, 0.08, 0.1, 0.06, 'triangle'); },
  undeafen: (c) => { playTone(c, 260, 0, 0.08, 0.06, 'triangle'); playTone(c, 420, 0.08, 0.1, 0.06, 'triangle'); },
  connect: (c) => { playTone(c, 523, 0, 0.1, 0.06); playTone(c, 659, 0.08, 0.1, 0.06); playTone(c, 784, 0.16, 0.16, 0.06); },
  disconnect: (c) => { playTone(c, 523, 0, 0.09, 0.05); playTone(c, 392, 0.08, 0.14, 0.05); },
  success: (c) => { playTone(c, 659, 0, 0.09, 0.06); playTone(c, 988, 0.09, 0.18, 0.06); },
};

/** Play a UI sound (respects the user's notification-sound setting). */
export function playSound(name: SndName, force = false) {
  try {
    if (!force && useStore.getState().settings.notifications?.sounds === false) return;
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    SOUNDS[name](ctx);
    setTimeout(() => ctx.close(), 500);
  } catch { /* audio unavailable */ }
}

/**
 * WebRTC mesh voice/video engine.
 * Signaling flows over the app gateway (VOICE_* ops). Each member of a voice
 * room builds a peer connection to every other member; the newest joiner sends
 * offers so negotiation always has a single initiator.
 *
 * Audio playback: every remote stream gets a dedicated hidden <audio> element
 * (created here, independent of the video UI) so audio-only peers are always
 * audible — even when nobody has a camera on.
 */
class VoiceEngine {
  channelId: string | null = null;
  selfState = { self_mute: false, self_deaf: false, self_video: false, self_stream: false };
  private peers = new Map<string, RTCPeerConnection>();
  private pendingCandidates = new Map<string, RTCIceCandidateInit[]>();
  private audioEls = new Map<string, HTMLAudioElement>();
  localStream: MediaStream | null = null;
  screenStream: MediaStream | null = null;
  cameraStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analysers = new Map<string, any>();
  private speakingTimers = new Map<string, number>();
  private localAnalyser: { analyser: AnalyserNode; data: Uint8Array } | null = null;
  speaking = new Map<string, boolean>(); // userId -> speaking
  connected = false;

  async join(channelId: string) {
    if (this.channelId === channelId) return;
    if (this.channelId) this.leave(true);
    this.channelId = channelId;
    this.connected = false;
    const st = useStore.getState();
    // restore persisted mute/deafen preferences + selected input device
    const prefs = st.settings.voice || {};
    this.selfState = { self_mute: !!prefs.muted, self_deaf: !!prefs.deafened, self_video: false, self_stream: false };
    const deviceId = prefs.input_device && prefs.input_device !== 'default' ? { deviceId: { exact: prefs.input_device } } : {};
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...deviceId },
        video: false,
      });
    } catch {
      this.localStream = null; // no mic permission: join as listen-only
    }
    this.startLocalAnalyser();
    gateway.send('VOICE_JOIN', { channel_id: channelId, ...this.selfState });
    this.connected = true;
    useStore.setState({ voice: { channelId, ...this.selfState, connected: true } });
    localStorage.setItem('reforge_voice_channel', channelId);
    playSound('connect');
  }

  leave(silent = false) {
    if (!this.channelId) return;
    const wasConnected = this.connected;
    if (!silent) gateway.send('VOICE_LEAVE', {});
    this.teardownPeers();
    this.stopLocalAnalyser();
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;
    this.stopScreen();
    this.stopCamera(true);
    this.channelId = null;
    this.connected = false;
    this.speaking.clear();
    useStore.setState({ voice: { channelId: null, self_mute: false, self_deaf: false, self_video: false, self_stream: false, connected: false } });
    localStorage.removeItem('reforge_voice_channel');
    if (wasConnected) playSound('disconnect');
  }

  updateState(patch: Partial<typeof this.selfState>) {
    const prevMute = this.selfState.self_mute;
    const prevDeaf = this.selfState.self_deaf;
    Object.assign(this.selfState, patch);
    gateway.send('VOICE_UPDATE', { ...this.selfState });
    useStore.setState({ voice: { channelId: this.channelId, ...this.selfState, connected: this.connected } });
    // apply mute to tracks
    this.localStream?.getAudioTracks().forEach((t) => { t.enabled = !this.selfState.self_mute; });
    if (this.selfState.self_deaf) {
      this.peers.forEach((pc) => {
        (pc.getReceivers() || []).forEach((r) => { if (r.track.kind === 'audio') r.track.enabled = false; });
      });
    } else {
      this.peers.forEach((pc) => {
        (pc.getReceivers() || []).forEach((r) => { if (r.track.kind === 'audio') r.track.enabled = true; });
      });
      this.audioEls.forEach((el) => { el.muted = false; });
    }
    if (patch.self_mute !== undefined && patch.self_mute !== prevMute) playSound(patch.self_mute ? 'mute' : 'unmute');
    if (patch.self_deaf !== undefined && patch.self_deaf !== prevDeaf) playSound(patch.self_deaf ? 'deafen' : 'undeafen');
  }

  /** Route all remote audio to a chosen output device (WebAudio setSinkId). */
  async applyOutputDevice(deviceId?: string) {
    const id = deviceId && deviceId !== 'default' ? deviceId : '';
    for (const el of this.audioEls.values()) {
      try {
        if (id && 'setSinkId' in el) await (el as any).setSinkId(id);
      } catch { /* device gone / unsupported */ }
    }
  }

  // ---------- peer management ----------
  private ensurePeer(userId: string, initiator: boolean): RTCPeerConnection {
    let pc = this.peers.get(userId);
    if (pc) return pc;
    pc = new RTCPeerConnection({ iceServers: iceServers() });
    this.peers.set(userId, pc);

    // attach local tracks (mic; video if enabled)
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) pc.addTrack(track, this.localStream);
    }
    if (this.selfState.self_video && this.cameraStream) {
      for (const track of this.cameraStream.getVideoTracks()) pc.addTrack(track, this.cameraStream);
    }
    if (this.selfState.self_stream && this.screenStream) {
      for (const track of this.screenStream.getTracks()) pc.addTrack(track, this.screenStream);
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) gateway.send('VOICE_SIGNAL', { to_user: userId, data: { type: 'ice', candidate: e.candidate.toJSON() } });
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0];
      this.attachRemoteMedia(userId, stream);
    };
    pc.onconnectionstatechange = () => {
      if (pc!.connectionState === 'failed') {
        // reconnection after interruption: renegotiate + try ICE restart
        try { pc!.restartIce(); } catch { /* ignore */ }
        this.negotiate(userId);
      }
    };

    if (initiator) this.negotiate(userId);
    return pc;
  }

  private async negotiate(userId: string) {
    const pc = this.peers.get(userId);
    if (!pc) return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      gateway.send('VOICE_SIGNAL', { to_user: userId, data: { type: 'offer', sdp: pc.localDescription?.sdp } });
    } catch (e) {
      console.error('[voice] negotiate failed', e);
    }
  }

  private attachRemoteMedia(userId: string, stream: MediaStream) {
    const st = useStore.getState();
    const hasVideo = stream.getVideoTracks().length > 0;
    st.setRemoteStream(userId, stream);
    if (hasVideo) useStore.setState((s) => ({ voiceVideos: { ...s.voiceVideos, [userId]: stream } }));

    // Dedicated audio element — audio-only peers must be heard even with no video UI.
    let el = this.audioEls.get(userId);
    if (!el) {
      el = document.createElement('audio');
      el.autoplay = true;
      el.muted = this.selfState.self_deaf;
      (el as any).playsInline = true;
      el.style.display = 'none';
      document.body.appendChild(el);
      this.audioEls.set(userId, el);
      el.play().catch(() => { /* autoplay guard: first gesture resumes */ });
    }
    el.srcObject = stream;
    el.muted = this.selfState.self_deaf;
    const out = useStore.getState().settings.voice?.output_device;
    if (out && out !== 'default' && 'setSinkId' in el) (el as any).setSinkId(out).catch(() => {});

    // audio analysis for speaking indicator
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length) {
      this.startRemoteAnalyser(userId, new MediaStream(audioTracks));
    }
  }

  private startRemoteAnalyser(userId: string, stream: MediaStream) {
    try {
      this.ensureAudioCtx();
      const ctx = this.audioCtx!;
      if (ctx.state === 'suspended') ctx.resume();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const entry: any = { analyser, data, stream, timer: 0 };
      this.analysers.set(userId, entry);
      let lastChange = 0;
      const tick = () => {
        const e = this.analysers.get(userId) as any;
        if (!e) return;
        e.analyser.getByteFrequencyData(e.data as any);
        const avg = e.data.reduce((a: number, b: number) => a + b, 0) / e.data.length;
        // hysteresis: speak on >14, stay "speaking" until <8 — stops flicker
        const prev = this.speaking.get(userId);
        const now = performance.now();
        const speakingNow = prev ? avg > 8 : avg > 14;
        if (speakingNow !== prev && now - lastChange > 120) {
          lastChange = now;
          this.speaking.set(userId, speakingNow);
          useStore.setState((s) => ({ speaking: { ...s.speaking, [userId]: speakingNow } }));
        }
        e.timer = window.setTimeout(tick, 100);
      };
      tick();
    } catch { /* audio ctx unavailable */ }
  }

  private ensureAudioCtx() {
    if (!this.audioCtx) this.audioCtx = new AudioContext();
    if (this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});
  }

  private startLocalAnalyser() {
    if (!this.localStream || !this.localStream.getAudioTracks().length) return;
    try {
      this.ensureAudioCtx();
      const ctx = this.audioCtx!;
      const src = ctx.createMediaStreamSource(this.localStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      this.localAnalyser = { analyser, data };
      const me = useStore.getState().user!.id;
      let lastChange = 0;
      const tick = () => {
        if (!this.localAnalyser) return;
        this.localAnalyser.analyser.getByteFrequencyData(this.localAnalyser.data as any);
        const avg = this.localAnalyser.data.reduce((a, b) => a + b, 0) / this.localAnalyser.data.length;
        const prev = this.speaking.get(me);
        const now = performance.now();
        const speakingNow = (prev ? avg > 8 : avg > 14) && !this.selfState.self_mute;
        if (speakingNow !== prev && now - lastChange > 120) {
          lastChange = now;
          this.speaking.set(me, speakingNow);
          useStore.setState((s) => ({ speaking: { ...s.speaking, [me]: speakingNow } }));
        }
        window.setTimeout(tick, 100);
      };
      tick();
    } catch { /* ignore */ }
  }

  private stopLocalAnalyser() {
    this.localAnalyser = null;
  }

  // ---------- gateway signal handling ----------
  async handleSignal(from: string, data: any) {
    if (!this.channelId) return;
    if (data.type === 'offer') {
      const pc = this.ensurePeer(from, false);
      await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
      const buffered = this.pendingCandidates.get(from) || [];
      for (const c of buffered) await pc.addIceCandidate(c).catch(() => {});
      this.pendingCandidates.delete(from);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      gateway.send('VOICE_SIGNAL', { to_user: from, data: { type: 'answer', sdp: pc.localDescription?.sdp } });
    } else if (data.type === 'answer') {
      const pc = this.peers.get(from);
      if (pc) {
        await pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
        const buffered = this.pendingCandidates.get(from) || [];
        for (const c of buffered) await pc.addIceCandidate(c).catch(() => {});
        this.pendingCandidates.delete(from);
      }
    } else if (data.type === 'ice') {
      const pc = this.peers.get(from);
      if (pc && pc.remoteDescription) {
        await pc.addIceCandidate(data.candidate).catch(() => {});
      } else {
        const buf = this.pendingCandidates.get(from) || [];
        buf.push(data.candidate);
        this.pendingCandidates.set(from, buf);
      }
    }
  }

  peerJoined(userId: string) {
    // newest joiner initiates: we are the existing peer, so wait for their offer.
    // Still create a dormant connection object to receive tracks.
    this.ensurePeer(userId, false);
    playSound('join');
  }

  peerLeft(userId: string) {
    const pc = this.peers.get(userId);
    pc?.close();
    this.peers.delete(userId);
    const entry = this.analysers.get(userId);
    if (entry) { clearTimeout(entry.timer); this.analysers.delete(userId); }
    const el = this.audioEls.get(userId);
    if (el) { el.srcObject = null; el.remove(); this.audioEls.delete(userId); }
    playSound('leave');
    useStore.setState((s) => {
      const remote = { ...s.remoteStreams }; delete remote[userId];
      const videos = { ...s.voiceVideos }; delete videos[userId];
      const speaking = { ...s.speaking }; delete speaking[userId];
      return { remoteStreams: remote, voiceVideos: videos, speaking };
    });
  }

  roomSync(room: { user_id: string; state: any }[]) {
    // authoritative reconciliation after reconnect
    const ids = new Set(room.map(r => r.user_id));
    this.peers.forEach((pc, uid) => {
      if (!ids.has(uid)) { pc.close(); this.peers.delete(uid); }
    });
    for (const r of room) this.ensurePeer(r.user_id, false);
    // I am likely the newest (re)joiner — re-offer to everyone
    for (const uid of ids) this.negotiate(uid);
  }

  private teardownPeers() {
    this.peers.forEach((pc) => pc.close());
    this.peers.clear();
    this.pendingCandidates.clear();
    this.analysers.forEach((a) => clearTimeout(a.timer));
    this.analysers.clear();
    this.audioEls.forEach((el) => { el.srcObject = null; el.remove(); });
    this.audioEls.clear();
    useStore.setState({ remoteStreams: {}, voiceVideos: {}, speaking: {} });
  }

  // ---------- camera & screen ----------
  async toggleCamera() {
    if (this.selfState.self_video) {
      this.stopCamera();
      this.selfState.self_video = false;
      // remove video sender tracks
      this.peers.forEach((pc) => {
        pc.getSenders().filter(s => s.track?.kind === 'video' && !s.track.label.includes('screen')).forEach(s => {
          try { pc.removeTrack(s); } catch { /* ignore */ }
        });
        this.renegotiateSilently(pc);
      });
      useStore.setState((s) => ({ voice: { ...s.voice, self_video: false }, localVideo: null }));
    } else {
      try {
        this.cameraStream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } });
        this.selfState.self_video = true;
        this.peers.forEach((pc) => {
          this.cameraStream!.getVideoTracks().forEach(t => pc.addTrack(t, this.cameraStream!));
          this.renegotiateSilently(pc);
        });
        useStore.setState((s) => ({ voice: { ...s.voice, self_video: true }, localVideo: this.cameraStream }));
      } catch (e) {
        console.error('[voice] camera failed', e);
        return;
      }
    }
    gateway.send('VOICE_UPDATE', { ...this.selfState });
  }

  private stopCamera(silentOnly = false) {
    this.cameraStream?.getTracks().forEach((t) => t.stop());
    this.cameraStream = null;
    void silentOnly;
  }

  async toggleScreen() {
    if (this.selfState.self_stream) {
      this.stopScreen();
      this.selfState.self_stream = false;
      this.peers.forEach((pc) => {
        pc.getSenders().filter(s => s.track?.kind === 'video' && s.track.label.includes('screen')).forEach(s => {
          try { pc.removeTrack(s); } catch { /* ignore */ }
        });
        this.renegotiateSilently(pc);
      });
    } else {
      try {
        const md = navigator.mediaDevices as any;
        this.screenStream = await (md.getDisplayMedia ? md.getDisplayMedia({ video: true, audio: false }) : Promise.reject(new Error('unsupported')));
        this.selfState.self_stream = true;
        const track = this.screenStream?.getVideoTracks()[0];
        track?.addEventListener('ended', () => { this.toggleScreen(); });
        this.peers.forEach((pc) => {
          this.screenStream!.getTracks().forEach(t => pc.addTrack(t, this.screenStream!));
          this.renegotiateSilently(pc);
        });
      } catch (e) {
        console.error('[voice] screen share failed/cancelled', e);
        return;
      }
    }
    gateway.send('VOICE_UPDATE', { ...this.selfState });
    useStore.setState((s) => ({ voice: { ...s.voice, self_stream: this.selfState.self_stream } }));
  }

  private stopScreen() {
    this.screenStream?.getTracks().forEach((t) => t.stop());
    this.screenStream = null;
  }

  private renegotiateSilently(pc: RTCPeerConnection) {
    // trigger renegotiation by recreating the offer for all peers of this pc
    const uid = [...this.peers.entries()].find(([, p]) => p === pc)?.[0];
    if (uid) this.negotiate(uid);
  }
}

export const voice = new VoiceEngine();
