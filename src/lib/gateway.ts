type Handler = (data: any) => void;

const PROTOCOL = location.protocol === 'https:' ? 'wss:' : 'ws:';

/** Gateway websocket client with automatic reconnection. */
class Gateway {
  private ws: WebSocket | null = null;
  private handlers = new Map<string, Set<Handler>>();
  private backoff = 1000;
  private closedByUser = false;
  status: 'connecting' | 'connected' | 'disconnected' = 'disconnected';
  onStatusChange: ((s: Gateway['status']) => void) | null = null;

  connect() {
    this.closedByUser = false;
    this.setStatus('connecting');
    const url = `${PROTOCOL}//${location.host}/ws`;
    this.ws = new WebSocket(url);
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
      if (ev.code === 4001) { location.href = '/login'; return; }
      if (!this.closedByUser) {
        setTimeout(() => this.connect(), this.backoff);
        this.backoff = Math.min(this.backoff * 2, 15000);
      }
    };
    this.ws.onerror = () => this.ws?.close();
  }

  disconnect() {
    this.closedByUser = true;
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
