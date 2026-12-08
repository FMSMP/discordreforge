type Handler = (data: any) => void;

import { getServerUrl } from './api';
import { appPath } from './nav';

/** Gateway websocket client with automatic reconnection and offline awareness. */
class Gateway {
  private ws: WebSocket | null = null;
  private handlers = new Map<string, Set<Handler>>();
  private backoff = 1000;
  private closedByUser = false;
  private reconnectTimer: number | null = null;
  status: 'connecting' | 'connected' | 'disconnected' = 'disconnected';
  onStatusChange: ((s: Gateway['status']) => void) | null = null;

  connect() {
    this.closedByUser = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this.clearTimer();
    this.setStatus('connecting');
    const base = getServerUrl();
    const proto = base.startsWith('https:') || (!base && location.protocol === 'https:') ? 'wss:' : 'ws:';
    const host = base ? base.replace(/^https?:\/\//, '') : location.host;
    const url = `${proto}//${host}/ws`;
    try {
      this.ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws.onopen = () => {
      this.backoff = 1000;
      this.setStatus('connected');
    };
    this.ws.onmessage = (ev) => {
      try {
        const { t, d } = JSON.parse(ev.data);
        this.emit(t, d);
      } catch { /* ignore malformed */ }
    };
    this.ws.onclose = (ev) => {
      this.setStatus('disconnected');
      if (ev.code === 4001) { location.href = appPath('/login'); return; }
      if (!this.closedByUser) this.scheduleReconnect();
    };
    this.ws.onerror = () => this.ws?.close();
  }

  private scheduleReconnect() {
    this.clearTimer();
    // If the browser reports offline, wait for the online event instead of hammering.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      window.addEventListener('online', this.onOnline, { once: true });
      return;
    }
    this.reconnectTimer = window.setTimeout(() => this.connect(), this.backoff);
    this.backoff = Math.min(this.backoff * 2, 15000);
  }

  private onOnline = () => {
    this.backoff = 1000;
    this.connect();
  };

  private clearTimer() {
    if (this.reconnectTimer !== null) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
  }

  disconnect() {
    this.closedByUser = true;
    this.clearTimer();
    this.ws?.close();
    this.ws = null;
  }

  send(op: string, data: Record<string, unknown>) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ op, ...data }));
      return true;
    }
    return false;
  }

  on(event: string, h: Handler) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(h);
    return () => this.handlers.get(event)?.delete(h);
  }

  private emit(event: string, data: any) {
    this.handlers.get(event)?.forEach((h) => {
      try { h(data); } catch (e) { console.error(`[gateway] handler error for ${event}`, e); }
    });
  }

  private setStatus(s: Gateway['status']) {
    this.status = s;
    this.onStatusChange?.(s);
    this.emit('GATEWAY_STATUS', s);
  }
}

export const gateway = new Gateway();
